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
          1, 4, 20, cutoff, true, false, true, 'Private charity');
        raise exception 'unguided clinical indicator was accepted';
      exception when raise_exception then
        assert sqlerrm = 'Confirm that you set this goal with a clinician before listing.';
      end;
    end if;

    begin
      perform public.open_indicator_market('indicator-' || metric, 'Test Host', metric,
        1, 4, 20, cutoff, true, clinician, false, 'Private charity');
      raise exception 'indicator goal was accepted without consent';
    exception when raise_exception then
      assert sqlerrm = 'Approve the public preview before opening.';
    end;

    -- Use a public slug without underscores.
    room := public.open_indicator_market('indicator-' || replace(metric, '_', '-'), 'Test Host', metric,
      1, 4, 20, cutoff, true, clinician, true, 'Private charity');
    assert room->>'goal_metric' = metric and room->>'goal_change' = '1';
    assert room->'loss_kg' = 'null'::jsonb;
    assert room->>'stake_chips' = '1000';
    assert room = public.open_indicator_market('indicator-' || replace(metric, '_', '-'), 'Test Host', metric,
      1, 4, 20, cutoff, true, clinician, true, 'Private charity'), 'retry returns the existing room';
    assert not (room ? 'clinician_guided' or room ? 'charity');
    assert position('Private charity' in room::text) = 0;
  end loop;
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
