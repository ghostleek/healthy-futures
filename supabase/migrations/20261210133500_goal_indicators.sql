begin;

alter table public.rooms
  add column goal_metric text not null default 'weight',
  add column goal_change numeric,
  alter column loss_kg drop not null;

update public.rooms set goal_change = loss_kg;

alter table public.rooms
  alter column goal_change set not null,
  add constraint rooms_goal_indicator check (
    goal_change > 0 and goal_change::text not in ('NaN', 'Infinity', '-Infinity')
    and (
      (goal_metric = 'weight' and loss_kg is not null and loss_kg = goal_change)
      or (goal_metric in ('ldl', 'systolic_bp', 'weekly_activity') and loss_kg is null)
    )
  );

create function health_private.open_validated_market(
  p_slug text, p_challenger_name text, p_goal_metric text, p_goal_change numeric,
  p_weeks integer, p_stake_percent integer, p_cutoff_at timestamptz, p_charity text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  caller uuid := auth.uid();
  public_alias text := btrim(p_challenger_name);
  nomination text := nullif(btrim(p_charity), '');
  opened timestamptz;
  deadline date;
  stake integer;
  room public.rooms%rowtype;
  reserve integer;
  prior_nomination text;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9][a-z0-9-]{0,63}$'
    or public_alias is null or char_length(public_alias) not between 1 and 40 or public_alias ~ '[[:cntrl:]]'
    or p_stake_percent is null or p_stake_percent not between 10 and 100 or p_stake_percent % 10 <> 0
    or p_cutoff_at is null or not isfinite(p_cutoff_at)
    or char_length(nomination) > 100 or nomination ~ '[[:cntrl:]]'
  then
    raise exception 'Enter a valid alias, stake, nomination and participation cutoff.';
  end if;

  stake := p_stake_percent * 50;
  insert into health_private.wallets (actor) values (caller) on conflict (actor) do nothing;
  select restricted_reserve into reserve from health_private.wallets where actor = caller for update;

  select rooms.* into room
  from health_private.ownership
  join public.rooms using (slug)
  where ownership.actor = caller;
  if found then
    select charity into prior_nomination from health_private.ownership where actor = caller;
    if room.slug = p_slug and room.challenger_name = public_alias
      and room.goal_metric = p_goal_metric and room.goal_change = p_goal_change
      and room.weeks = p_weeks and room.stake_chips = stake and room.cutoff_at = p_cutoff_at
      and prior_nomination is not distinct from nomination
    then
      return to_jsonb(room);
    end if;
    raise exception 'This account already has a challenge.';
  end if;
  if reserve < stake then raise exception 'Your fictional reserve cannot cover the stake.'; end if;

  opened := clock_timestamp();
  deadline := (opened at time zone 'Asia/Singapore')::date + p_weeks * 7;
  if p_cutoff_at <= opened or p_cutoff_at >= (deadline::timestamp at time zone 'Asia/Singapore') then
    raise exception 'Pick a cutoff after opening and before the goal date.';
  end if;

  insert into public.rooms (
    slug, challenger_name, loss_kg, weeks, opened_at, cutoff_at, goal_date, stake_chips, goal_metric, goal_change
  ) values (
    p_slug, public_alias, case when p_goal_metric = 'weight' then p_goal_change end,
    p_weeks, opened, p_cutoff_at, deadline, stake, p_goal_metric, p_goal_change
  ) returning * into room;
  insert into health_private.ownership (actor, slug, charity) values (caller, p_slug, nomination);
  update health_private.wallets set restricted_reserve = restricted_reserve - stake where actor = caller;
  return to_jsonb(room);
end;
$$;

create or replace function public.open_market(
  p_slug text, p_challenger_name text, p_height_cm numeric, p_start_kg numeric,
  p_loss_kg numeric, p_weeks integer, p_stake_percent integer, p_cutoff_at timestamptz,
  p_is_adult boolean, p_not_pregnant boolean, p_no_disorder_history boolean,
  p_no_contraindication boolean, p_public_consent boolean, p_charity text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in before opening a room.'; end if;
  if not coalesce(p_is_adult and p_not_pregnant and p_no_disorder_history and p_no_contraindication, false) then
    raise exception 'This goal needs a clinician’s advice before listing.';
  end if;
  if p_public_consent is not true then raise exception 'Approve the public preview before opening.'; end if;
  if public.assess_goal(p_height_cm, p_start_kg, p_loss_kg, p_weeks)->>'eligible' <> 'true' then
    raise exception 'The goal does not meet the demo eligibility limits.';
  end if;

  return health_private.open_validated_market(
    p_slug, p_challenger_name, 'weight', p_loss_kg, p_weeks, p_stake_percent, p_cutoff_at, p_charity
  );
end;
$$;

create function public.open_indicator_market(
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

  return health_private.open_validated_market(
    p_slug, p_challenger_name, p_goal_metric, p_goal_change, p_weeks, p_stake_percent, p_cutoff_at, p_charity
  );
end;
$$;

revoke all on function health_private.open_validated_market(text, text, text, numeric, integer, integer, timestamptz, text)
from public, anon, authenticated;
revoke all on function public.open_indicator_market(text, text, text, numeric, integer, integer, timestamptz, boolean, boolean, boolean, text)
from public, anon, authenticated;
grant execute on function public.open_indicator_market(text, text, text, numeric, integer, integer, timestamptz, boolean, boolean, boolean, text)
to authenticated;

notify pgrst, 'reload schema';

commit;
