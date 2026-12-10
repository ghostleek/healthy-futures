begin;

-- Demo admission limits for the non-weight indicators. Sources and the reasoning
-- behind each number are in evidence.md. Baseline readings are never collected.
create function public.assess_indicator(p_goal_metric text, p_goal_change numeric, p_weeks integer)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  max_weeks constant integer := 26;
  max_change numeric;
  floor_weeks integer;
  pace numeric;
  example_change numeric;
  example_weeks integer;
  min_weeks integer;
  capped numeric;
  breaches text[] := '{}';
begin
  case p_goal_metric
    when 'weekly_activity' then
      -- Added minutes a week. WHO band tops out at 300; add at most 30 a week.
      max_change := 300; floor_weeks := 4; pace := 30; example_change := 60; example_weeks := 8;
    when 'systolic_bp' then
      -- mmHg. Single lifestyle changes lower systolic pressure by about 4 to 11 in trials of 8+ weeks.
      max_change := 10; floor_weeks := 8; example_change := 5; example_weeks := 8;
    when 'ldl' then
      -- mmol/L. Lipids are rechecked 4 to 12 weeks after a change in therapy.
      max_change := 1.0; floor_weeks := 6; example_change := 0.5; example_weeks := 12;
    else
      return jsonb_build_object('eligible', false, 'reason', 'invalid', 'breaches', '[]'::jsonb);
  end case;

  if p_goal_change is null or p_goal_change::text in ('NaN', 'Infinity', '-Infinity') or p_goal_change <= 0
    or p_weeks is null or p_weeks <= 0
  then
    return jsonb_build_object(
      'eligible', false, 'reason', 'invalid', 'breaches', '[]'::jsonb,
      'max_change', max_change, 'min_weeks', floor_weeks, 'max_weeks', max_weeks,
      'example_change', example_change, 'example_weeks', example_weeks
    );
  end if;

  min_weeks := floor_weeks;
  if pace is not null then
    -- Exact ceiling: numeric division rounds, so use the integer quotient and the remainder.
    capped := least(p_goal_change, max_change);
    min_weeks := greatest(
      floor_weeks, (div(capped, pace) + case when capped % pace > 0 then 1 else 0 end)::integer
    );
  end if;

  if p_goal_change > max_change then breaches := breaches || 'change_limit'::text; end if;
  if p_weeks < min_weeks then breaches := breaches || 'pace_limit'::text; end if;
  if p_weeks > max_weeks then breaches := breaches || 'duration_limit'::text; end if;

  return jsonb_build_object(
    'eligible', cardinality(breaches) = 0,
    'reason', breaches[1],
    'breaches', to_jsonb(breaches),
    'max_change', max_change, 'min_weeks', min_weeks, 'max_weeks', max_weeks,
    'example_change', example_change, 'example_weeks', example_weeks
  );
end;
$$;

create or replace function public.open_indicator_market(
  p_slug text, p_challenger_name text, p_goal_metric text, p_goal_change numeric,
  p_weeks integer, p_stake_percent integer, p_cutoff_at timestamptz,
  p_is_adult boolean, p_clinician_guided boolean, p_public_consent boolean, p_charity text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in before opening a room.'; end if;
  if p_is_adult is not true then raise exception 'Confirm you are at least 18.'; end if;
  if p_public_consent is not true then raise exception 'Approve the public preview before opening.'; end if;
  if not coalesce(p_goal_metric in ('ldl', 'systolic_bp', 'weekly_activity'), false)
    or p_goal_change is null or p_goal_change <= 0
    or p_goal_change::text in ('NaN', 'Infinity', '-Infinity')
    or p_weeks is null or p_weeks <= 0
  then
    raise exception 'Choose a health indicator, a positive change and whole weeks.';
  end if;
  if p_goal_metric in ('ldl', 'systolic_bp') and p_clinician_guided is not true then
    raise exception 'Confirm that you set this goal with a clinician before listing.';
  end if;
  -- Limits apply to new listings. An account that already owns a room cannot create another:
  -- the call below returns that room for an exact retry and refuses anything else.
  if not exists (select 1 from health_private.ownership where actor = auth.uid())
    and public.assess_indicator(p_goal_metric, p_goal_change, p_weeks)->>'eligible' is distinct from 'true'
  then
    raise exception 'The goal does not meet the demo limits for this indicator.';
  end if;

  return health_private.open_validated_market(
    p_slug, p_challenger_name, p_goal_metric, p_goal_change, p_weeks, p_stake_percent, p_cutoff_at, p_charity
  );
end;
$$;

revoke all on function public.assess_indicator(text, numeric, integer) from public, anon, authenticated;
grant execute on function public.assess_indicator(text, numeric, integer) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
