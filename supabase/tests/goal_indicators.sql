-- Run after the timed-room and goal-indicator migrations. All changes roll back.
begin;

set local role anon;
do $$
begin
  assert exists (
    select 1 from public.rooms where slug = 'alex' and goal_metric = 'weight' and goal_change = loss_kg
  ), 'existing weight rooms keep their consented goal';
  assert not has_function_privilege(
    'public.open_indicator_market(text,text,text,numeric,integer,integer,timestamptz,boolean,boolean,boolean,text)', 'EXECUTE'
  ), 'only signed-in hosts can list a goal';
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  metric text;
  room jsonb;
  cutoff timestamptz := clock_timestamp() + interval '1 day';
  clinician boolean;
  counter integer := 0;
begin
  foreach metric in array array['ldl', 'systolic_bp', 'weekly_activity'] loop
    counter := counter + 1;
    clinician := metric in ('ldl', 'systolic_bp');
    perform set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-00000000000' || counter, true);

    if clinician then
      begin
        perform public.open_indicator_market('indicator-' || metric, 'Test Host', metric,
          1, 8, 20, cutoff, true, false, true, 'Private charity');
        raise exception 'unguided clinical indicator was accepted';
      exception when raise_exception then
        assert sqlerrm = 'Confirm that you set this goal with a clinician before listing.';
      end;
    end if;

    begin
      perform public.open_indicator_market('indicator-' || metric, 'Test Host', metric,
        1, 8, 20, cutoff, true, clinician, false, 'Private charity');
      raise exception 'indicator goal was accepted without consent';
    exception when raise_exception then
      assert sqlerrm = 'Approve the public preview before opening.';
    end;

    -- Use a public slug without underscores.
    room := public.open_indicator_market('indicator-' || replace(metric, '_', '-'), 'Test Host', metric,
      1, 8, 20, cutoff, true, clinician, true, 'Private charity');
    assert room->>'goal_metric' = metric and room->>'goal_change' = '1';
    assert room->'loss_kg' = 'null'::jsonb;
    assert room->>'stake_chips' = '1000';
    assert room = public.open_indicator_market('indicator-' || replace(metric, '_', '-'), 'Test Host', metric,
      1, 8, 20, cutoff, true, clinician, true, 'Private charity'), 'retry returns the existing room';
    assert not (room ? 'clinician_guided' or room ? 'charity');
    assert position('Private charity' in room::text) = 0;
  end loop;
end;
$$;
reset role;

set local role anon;
do $$
declare
  assessment jsonb;
begin
  -- Weekly activity: at most +300 minutes, at most +30 a week each week, 4 to 26 weeks.
  assert (public.assess_indicator('weekly_activity', 300, 10)->>'eligible')::boolean, 'exact activity cap and pace pass';
  assessment := public.assess_indicator('weekly_activity', 301, 11);
  assert assessment->>'reason' = 'change_limit' and assessment->>'max_change' = '300';
  assessment := public.assess_indicator('weekly_activity', 150, 4);
  assert assessment->>'reason' = 'pace_limit' and assessment->>'min_weeks' = '5', 'pace needs five weeks for +150';
  assert public.assess_indicator('weekly_activity', 60, 3)->>'min_weeks' = '4', 'four-week floor';
  assert (public.assess_indicator('weekly_activity', 120, 4)->>'eligible')::boolean, 'exact pace boundary passes';
  assert public.assess_indicator('weekly_activity', 120.01, 4)->>'min_weeks' = '5';
  assert public.assess_indicator('weekly_activity', 120.0000000000000001, 4)->>'reason' = 'pace_limit',
    'the pace ceiling is exact beyond 16 decimal places';
  assert public.assess_indicator('weekly_activity', 60, 27)->>'reason' = 'duration_limit';
  assert (public.assess_indicator('weekly_activity', 60, 26)->>'eligible')::boolean, 'exact duration cap passes';

  -- Systolic blood pressure: at most 10 mmHg, 8 to 26 weeks.
  assert (public.assess_indicator('systolic_bp', 10, 8)->>'eligible')::boolean, 'exact pressure cap passes';
  assert public.assess_indicator('systolic_bp', 10.1, 8)->>'reason' = 'change_limit';
  assert public.assess_indicator('systolic_bp', 5, 7)->>'reason' = 'pace_limit';
  assessment := public.assess_indicator('systolic_bp', 80, 1);
  assert assessment->'breaches' = '["change_limit","pace_limit"]'::jsonb, 'show both limits';

  -- LDL cholesterol: at most 1.0 mmol/L, 6 to 26 weeks.
  assert (public.assess_indicator('ldl', 1.0, 6)->>'eligible')::boolean, 'exact LDL cap passes';
  assert public.assess_indicator('ldl', 1.01, 6)->>'reason' = 'change_limit';
  assert public.assess_indicator('ldl', 0.5, 5)->>'reason' = 'pace_limit';

  assert public.assess_indicator('weight', 5, 10)->>'reason' = 'invalid', 'weight keeps its own assessment';
  assert public.assess_indicator('ldl', 0, 8)->>'reason' = 'invalid';
  assert public.assess_indicator('ldl', 'NaN', 8)->>'reason' = 'invalid';
  assert public.assess_indicator('weekly_activity', 'Infinity', 8)->>'reason' = 'invalid';
  assert public.assess_indicator('weekly_activity', 1e40, 8)->>'reason' = 'change_limit', 'huge input does not overflow';
  assert public.assess_indicator(null, 1, 8)->>'reason' = 'invalid';
end;
$$;
reset role;

set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000009', true);
  begin
    perform public.open_indicator_market('indicator-too-fast', 'Test Host', 'systolic_bp',
      80, 1, 20, clock_timestamp() + interval '1 day', true, true, true, null);
    raise exception 'unrealistic indicator goal was accepted';
  exception when raise_exception then
    assert sqlerrm = 'The goal does not meet the demo limits for this indicator.', sqlerrm;
  end;
  assert not exists (select 1 from public.rooms where slug = 'indicator-too-fast');
end;
$$;
reset role;

-- A room accepted before the limits existed: its owner's exact retry still returns it.
insert into health_private.wallets (actor, restricted_reserve)
values ('50000000-0000-4000-8000-000000000008', 4000);
insert into public.rooms (
  slug, challenger_name, loss_kg, weeks, opened_at, cutoff_at, goal_date, stake_chips, goal_metric, goal_change
) values (
  'indicator-legacy', 'Legacy Host', null, 4, clock_timestamp(), clock_timestamp() + interval '1 day',
  current_date + 28, 1000, 'ldl', 1
);
insert into health_private.ownership (actor, slug) values ('50000000-0000-4000-8000-000000000008', 'indicator-legacy');

set local role authenticated;
do $$
declare
  cutoff timestamptz;
  room jsonb;
begin
  select cutoff_at into cutoff from public.rooms where slug = 'indicator-legacy';
  perform set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000008', true);
  room := public.open_indicator_market('indicator-legacy', 'Legacy Host', 'ldl',
    1, 4, 20, cutoff, true, true, true, null);
  assert room->>'slug' = 'indicator-legacy' and room->>'weeks' = '4', 'exact retry returns the accepted room';

  perform set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000007', true);
  begin
    perform public.open_indicator_market('indicator-new-short', 'Test Host', 'ldl',
      1, 4, 20, cutoff, true, true, true, null);
    raise exception 'new four-week LDL goal was accepted';
  exception when raise_exception then
    assert sqlerrm = 'The goal does not meet the demo limits for this indicator.', sqlerrm;
  end;
end;
$$;
reset role;

do $$
begin
  assert (select count(*) from health_private.wallets where actor in (
    '50000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002',
    '50000000-0000-4000-8000-000000000003'
  ) and restricted_reserve = 4000) = 3, 'each host stake is reserved once';
end;
$$;

rollback;
