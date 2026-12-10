-- Run with psql -v ON_ERROR_STOP=1 -f supabase/tests/timed_rooms.sql.
-- All changes roll back, including temporary guest identities and chip reservations.
begin;

set local role anon;
do $$
declare
  assessment jsonb;
  room jsonb;
begin
  assessment := public.assess_goal(200, 91.99, 5, 10);
  assert not (assessment->>'eligible')::boolean, 'raw BMI below 23 stays ineligible';
  assert assessment->>'reason' = 'below_threshold';
  assert (public.assess_goal(200, 92, 5, 10)->>'eligible')::boolean, 'exact BMI 23 passes';
  assessment := public.assess_goal(175, 80, 9, 5);
  assert assessment->'breaches' = '["loss_limit","pace_limit"]'::jsonb, 'show both limits';
  assert assessment->>'reason' = 'loss_limit', 'show total loss first';
  assert (public.assess_goal(175, 80, 8, 8)->>'eligible')::boolean, 'exact pace cap passes';
  assert public.assess_goal(0, 80, 8, 8)->>'reason' = 'invalid';
  assert public.assess_goal('NaN', 80, 8, 8)->>'reason' = 'invalid';

  room := public.lock_if_due('alex');
  assert room->>'challenger_name' = 'Alex';
  assert room ? 'server_now';
  assert not has_table_privilege('public.rooms', 'UPDATE');
  assert not has_schema_privilege('health_private', 'USAGE');
  assert not has_function_privilege('public.place_bet(text,text,integer,text,uuid,boolean)', 'EXECUTE');
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000001', true);
do $$
declare
  cutoff timestamptz := clock_timestamp() + interval '1 day';
  room jsonb;
  replay jsonb;
begin
  assert not has_schema_privilege('health_private', 'USAGE');
  assert not has_table_privilege('public.rooms', 'UPDATE');

  begin
    perform public.open_market('sql-fixture', 'Test Host', 175, 80, 5, 10, 10, cutoff,
      true, true, true, true, false, 'Private test charity');
    raise Exception 'a listing without consent was accepted';
  exception when raise_exception then
    assert sqlerrm = 'Approve the public preview before opening.';
  end;
  room := public.open_market('sql-fixture', 'Test Host', 175, 80, 5, 10, 10, cutoff,
    true, true, true, true, true, 'Private test charity');
  replay := public.open_market('sql-fixture', 'Test Host', 175, 80, 5, 10, 10, cutoff,
    true, true, true, true, true, 'Private test charity');
  assert room = replay, 'listing retries must not change public state';
  assert room->>'stake_chips' = '500';
  assert room->>'participant_count' = '0';
  assert position('Private test charity' in room::text) = 0, 'charity stays private';
  assert not (room ? 'actor' or room ? 'restricted_reserve'), 'owner and reserve stay private';
  assert (public.get_my_position('sql-fixture')->>'is_owner')::boolean;

  begin
    perform public.place_bet('sql-fixture', 'back', 50, 'Test Host', '40000000-0000-4000-8000-000000000005', true);
    raise exception 'owner position was accepted';
  exception when raise_exception then
    assert sqlerrm = 'You cannot take a side on your own challenge.';
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000002', true);
do $$
declare
  receipt jsonb;
  replay jsonb;
begin
  assert public.get_my_position('sql-fixture')->>'balance' = '1000';

  begin
    perform public.place_bet('sql-fixture', 'back', 50, 'Test Backer', '40000000-0000-4000-8000-000000000005', false);
    raise exception 'position without adult confirmation was accepted';
  exception when raise_exception then
    assert sqlerrm = 'Confirm you are at least 18.';
  end;
  receipt := public.place_bet('sql-fixture', 'back', 50, 'Test Backer', '40000000-0000-4000-8000-000000000005', true);
  replay := public.place_bet('sql-fixture', 'back', 50, 'Test Backer', '40000000-0000-4000-8000-000000000005', true);
  assert receipt = replay, 'retries must return the original receipt';
  assert receipt->>'balance' = '950';
  assert receipt->>'revision' = '1';

  begin
    perform public.place_bet('sql-fixture', 'back', 100, 'Test Backer', '40000000-0000-4000-8000-000000000005', true);
    raise exception 'changed retry was accepted';
  exception when raise_exception then
    assert sqlerrm = 'This request was already used for a different position.';
  end;
  begin
    perform public.place_bet('sql-fixture', 'doubt', 50, 'Test Backer', '40000000-0000-4000-8000-000000000006', true);
    raise exception 'changing sides was accepted';
  exception when raise_exception then
    assert sqlerrm = 'You already picked the other side.';
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000003', true);
do $$
declare
  receipt jsonb;
  room jsonb;
begin
  receipt := public.place_bet('sql-fixture', 'doubt', 100, 'Test Doubter', '40000000-0000-4000-8000-000000000005', true);
  assert receipt->>'balance' = '900', 'intent uniqueness is per guest';
  room := public.lock_if_due('sql-fixture');
  assert room->>'back_total' = '50' and room->>'doubt_total' = '100';
  assert room->>'participant_count' = '2';
  assert room->'backers' = '[{"alias":"Test Backer","chips":50}]'::jsonb;
  assert room->'doubters' = '[{"alias":"Test Doubter","chips":100}]'::jsonb;
  assert jsonb_array_length(room->'activity') = 2;
  assert not (room->'activity'->0 ? 'actor'), 'activity omits identity';
end;
$$;
reset role;

update public.rooms set opened_at = clock_timestamp() - interval '2 hours',
  cutoff_at = clock_timestamp() - interval '1 hour' where slug = 'sql-fixture';

set local role anon;
do $$
begin
  assert public.lock_if_due('sql-fixture')->>'status' = 'locked';
  assert public.lock_if_due('sql-fixture')->>'revision' = '3', 'close increments once';
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000002', true);
do $$
begin
  assert public.place_bet('sql-fixture', 'back', 50, 'Test Backer', '40000000-0000-4000-8000-000000000005', true)->>'balance' = '950',
    'an existing receipt can be retrieved after cutoff';
  begin
    perform public.place_bet('sql-fixture', 'back', 50, 'Test Backer', '40000000-0000-4000-8000-000000000007', true);
    raise exception 'a position after cutoff was accepted';
  exception when raise_exception then
    assert sqlerrm = 'Betting is closed.';
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000001', true);
do $$
begin
  assert public.void_market('sql-fixture')->>'status' = 'void';
  assert public.void_market('sql-fixture')->>'revision' = '4', 'void increments once';
end;
$$;
reset role;
do $$
begin
  assert (select count(*) from health_private.wallets where actor in (
      '40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000003') and balance = 1000 and restricted_reserve = 5000) = 3,
    'every wallet and the host reserve are restored once';
end;
$$;

rollback;
