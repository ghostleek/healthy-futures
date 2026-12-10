begin;

create schema health_private;
revoke all on schema health_private from public, anon, authenticated;

-- Only the consented room projection is available to guests and Realtime.
create table public.rooms (
  slug text primary key,
  challenger_name text not null,
  loss_kg numeric not null check (loss_kg > 0),
  weeks integer not null check (weeks > 0),
  opened_at timestamptz not null,
  cutoff_at timestamptz not null check (cutoff_at > opened_at),
  goal_date date not null,
  stake_chips integer not null check (stake_chips between 500 and 5000 and stake_chips % 500 = 0),
  status text not null default 'open' check (status in ('open', 'locked', 'void')),
  back_total bigint not null default 0,
  doubt_total bigint not null default 0,
  participant_count bigint not null default 0,
  backers jsonb not null default '[]',
  doubters jsonb not null default '[]',
  activity jsonb not null default '[]',
  revision bigint not null default 0
);

alter table public.rooms enable row level security;
revoke all on public.rooms from public, anon, authenticated;
grant select on public.rooms to anon, authenticated;
create policy rooms_are_public on public.rooms for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.rooms;

create table health_private.wallets (
  actor uuid primary key,
  alias text,
  balance integer not null default 1000 check (balance >= 0),
  restricted_reserve integer not null default 5000 check (restricted_reserve >= 0)
);

create table health_private.ownership (
  actor uuid primary key references health_private.wallets (actor),
  slug text not null unique references public.rooms (slug),
  charity text
);

create table health_private.positions (
  id uuid primary key default gen_random_uuid(),
  slug text not null references public.rooms (slug),
  actor uuid not null references health_private.wallets (actor),
  intent uuid not null,
  alias text not null,
  side text not null check (side in ('back', 'doubt')),
  amount integer not null check (amount in (10, 50, 100)),
  balance_after integer not null check (balance_after >= 0),
  revision_after bigint not null,
  placed_at timestamptz not null default clock_timestamp(),
  unique (actor, intent)
);
create index positions_room_actor on health_private.positions (slug, actor);

alter table health_private.wallets enable row level security;
alter table health_private.ownership enable row level security;
alter table health_private.positions enable row level security;

create function public.assess_goal(
  p_height_cm numeric, p_start_kg numeric, p_loss_kg numeric, p_weeks integer
) returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  height_squared numeric;
  max_loss numeric;
  min_weeks numeric;
  example_loss numeric;
  breaches text[] := '{}';
  reason text;
begin
  if p_height_cm is null or p_start_kg is null or p_loss_kg is null or p_weeks is null
    or p_height_cm::text in ('NaN', 'Infinity', '-Infinity')
    or p_start_kg::text in ('NaN', 'Infinity', '-Infinity')
    or p_loss_kg::text in ('NaN', 'Infinity', '-Infinity')
    or p_height_cm <= 0 or p_start_kg <= 0 or p_loss_kg <= 0 or p_weeks <= 0
  then
    return jsonb_build_object('eligible', false, 'reason', 'invalid', 'breaches', breaches);
  end if;

  -- Multiplying by 0.01 and comparing products keeps the BMI boundary exact.
  height_squared := (p_height_cm * 0.01) * (p_height_cm * 0.01);
  max_loss := greatest(0, floor(least(p_start_kg * 0.10, p_start_kg - 18.5 * height_squared) * 2) / 2);
  min_weeks := ceil(p_loss_kg);

  if p_start_kg < 23 * height_squared or max_loss = 0 then
    reason := 'below_threshold';
  else
    if p_loss_kg > max_loss then breaches := array_append(breaches, 'loss_limit'); end if;
    if p_weeks < min_weeks then breaches := array_append(breaches, 'pace_limit'); end if;
    reason := breaches[1];
    example_loss := least(max_loss, round(p_start_kg * 0.075 * 2) / 2);
  end if;

  return jsonb_build_object(
    'eligible', reason is null,
    'reason', reason,
    'breaches', breaches,
    'max_loss_kg', max_loss,
    'min_weeks', min_weeks,
    'example_loss_kg', example_loss,
    'example_weeks', ceil(example_loss / 0.5)
  );
exception when numeric_value_out_of_range then
  return jsonb_build_object('eligible', false, 'reason', 'invalid', 'breaches', '[]'::jsonb);
end;
$$;

create function public.open_market(
  p_slug text, p_challenger_name text, p_height_cm numeric, p_start_kg numeric,
  p_loss_kg numeric, p_weeks integer, p_stake_percent integer, p_cutoff_at timestamptz,
  p_is_adult boolean, p_not_pregnant boolean, p_no_disorder_history boolean,
  p_no_contraindication boolean, p_public_consent boolean, p_charity text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
  if caller is null then raise exception 'Sign in before opening a room.'; end if;
  if not coalesce(p_is_adult and p_not_pregnant and p_no_disorder_history and p_no_contraindication, false) then
    raise exception 'This goal needs a clinician’s advice before listing.';
  end if;
  if p_public_consent is not true then raise exception 'Approve the public preview before opening.'; end if;
  if public.assess_goal(p_height_cm, p_start_kg, p_loss_kg, p_weeks)->>'eligible' <> 'true' then
    raise exception 'The goal does not meet the demo eligibility limits.';
  end if;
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
    if room.slug = p_slug and room.challenger_name = public_alias and room.loss_kg = p_loss_kg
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

  insert into public.rooms (slug, challenger_name, loss_kg, weeks, opened_at, cutoff_at, goal_date, stake_chips)
  values (p_slug, public_alias, p_loss_kg, p_weeks, opened, p_cutoff_at, deadline, stake)
  returning * into room;
  insert into health_private.ownership (actor, slug, charity) values (caller, p_slug, nomination);
  update health_private.wallets set restricted_reserve = restricted_reserve - stake where actor = caller;
  return to_jsonb(room);
end;
$$;

create function public.place_bet(
  p_slug text, p_side text, p_amount integer, p_alias text, p_intent_id uuid, p_is_adult boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.rooms%rowtype;
  wallet health_private.wallets%rowtype;
  receipt health_private.positions%rowtype;
  public_alias text;
  prior_side text;
  participants bigint;
  back_list jsonb;
  doubt_list jsonb;
  latest jsonb;
begin
  if caller is null then raise exception 'Sign in before placing chips.'; end if;
  select * into room from public.rooms where slug = p_slug for update;
  if not found then raise exception 'Challenge not found.'; end if;

  insert into health_private.wallets (actor) values (caller) on conflict (actor) do nothing;
  select * into wallet from health_private.wallets where actor = caller for update;

  -- Check replays after acquiring both locks so simultaneous requests reserve once.
  select * into receipt from health_private.positions where actor = caller and intent = p_intent_id;
  if found then
    if receipt.slug is distinct from p_slug or receipt.side is distinct from p_side
      or receipt.amount is distinct from p_amount
    then
      raise exception 'This request was already used for a different position.';
    end if;
  else
    if room.status <> 'open' or room.cutoff_at <= clock_timestamp() then raise exception 'Betting is closed.'; end if;
    if p_intent_id is null or not coalesce(p_side in ('back', 'doubt') and p_amount in (10, 50, 100), false) then
      raise exception 'Choose Back or Doubt and 10, 50 or 100 chips.';
    end if;
    if p_is_adult is not true and wallet.alias is null then raise exception 'Confirm you are at least 18.'; end if;
    if exists (select 1 from health_private.ownership where slug = p_slug and actor = caller) then
      raise exception 'You cannot take a side on your own challenge.';
    end if;
    select side into prior_side from health_private.positions where slug = p_slug and actor = caller limit 1;
    if prior_side is not null and prior_side <> p_side then raise exception 'You already picked the other side.'; end if;
    if wallet.balance < p_amount then raise exception 'Your wallet does not have enough play chips.'; end if;

    public_alias := coalesce(wallet.alias, btrim(p_alias));
    if public_alias is null or char_length(public_alias) not between 1 and 24 or public_alias ~ '[[:cntrl:]]' then
      raise exception 'Enter a public alias from 1 to 24 characters.';
    end if;

    update health_private.wallets set balance = balance - p_amount, alias = public_alias
    where actor = caller returning * into wallet;

    insert into health_private.positions (slug, actor, intent, alias, side, amount, balance_after, revision_after)
    values (p_slug, caller, p_intent_id, public_alias, p_side, p_amount, wallet.balance, room.revision + 1)
    returning * into receipt;

    with roster as (
      select actor, side, alias, sum(amount) as chips, min(placed_at) as joined_at
      from health_private.positions where slug = p_slug group by actor, side, alias
    )
    select count(*),
      coalesce(jsonb_agg(jsonb_build_object('alias', alias, 'chips', chips)
        order by joined_at, actor) filter (where side = 'back'), '[]'),
      coalesce(jsonb_agg(jsonb_build_object('alias', alias, 'chips', chips)
        order by joined_at, actor) filter (where side = 'doubt'), '[]')
    into participants, back_list, doubt_list from roster;

    select jsonb_agg(jsonb_build_object('alias', alias, 'side', side, 'chips', amount, 'at', placed_at)
      order by placed_at desc, id desc) into latest
    from (
      select id, alias, side, amount, placed_at from health_private.positions
      where slug = p_slug order by placed_at desc, id desc limit 5
    ) recent;

    update public.rooms set
      back_total = back_total + case when p_side = 'back' then p_amount else 0 end,
      doubt_total = doubt_total + case when p_side = 'doubt' then p_amount else 0 end,
      participant_count = participants,
      backers = back_list,
      doubters = doubt_list,
      activity = latest,
      revision = receipt.revision_after
    where slug = p_slug;
  end if;

  return jsonb_build_object('balance', receipt.balance_after, 'side', receipt.side,
    'amount', receipt.amount, 'receipt_id', receipt.id, 'revision', receipt.revision_after);
end;
$$;

create function public.get_my_position(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'alias', (select alias from health_private.wallets where actor = auth.uid()),
    'balance', coalesce((select balance from health_private.wallets where actor = auth.uid()), 1000),
    'side', (select side from health_private.positions where slug = p_slug and actor = auth.uid() limit 1),
    'is_owner', exists (select 1 from health_private.ownership where slug = p_slug and actor = auth.uid())
  ) where auth.uid() is not null;
$$;

create function public.lock_if_due(p_slug text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  room public.rooms%rowtype;
begin
  update public.rooms set status = 'locked', revision = revision + 1
  where slug = p_slug and status = 'open' and cutoff_at <= clock_timestamp()
  returning * into room;
  if not found then select * into room from public.rooms where slug = p_slug; end if;
  if room.slug is null then return null; end if;
  return to_jsonb(room) || jsonb_build_object('server_now', clock_timestamp());
end;
$$;

create function public.void_market(p_slug text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.rooms%rowtype;
begin
  if not exists (select 1 from health_private.ownership where slug = p_slug and actor = caller) then
    raise exception 'Only the challenger can withdraw their goal.';
  end if;
  select * into room from public.rooms where slug = p_slug for update;
  if room.status = 'void' then return to_jsonb(room); end if;

  -- A consistent order lets two rooms refund overlapping wallets safely.
  perform actor from health_private.wallets
  where actor = caller or actor in (select actor from health_private.positions where slug = p_slug)
  order by actor for update;

  update health_private.wallets wallets set balance = wallets.balance + refunds.chips
  from (
    select actor, sum(amount)::integer as chips from health_private.positions where slug = p_slug group by actor
  ) refunds where wallets.actor = refunds.actor;
  update health_private.wallets set restricted_reserve = restricted_reserve + room.stake_chips where actor = caller;
  update public.rooms set status = 'void', revision = revision + 1 where slug = p_slug returning * into room;
  return to_jsonb(room);
end;
$$;

revoke all on function public.assess_goal(numeric, numeric, numeric, integer),
  public.open_market(text, text, numeric, numeric, numeric, integer, integer, timestamptz, boolean, boolean, boolean, boolean, boolean, text),
  public.place_bet(text, text, integer, text, uuid, boolean),
  public.get_my_position(text), public.lock_if_due(text), public.void_market(text)
from public, anon, authenticated;
grant execute on function public.assess_goal(numeric, numeric, numeric, integer),
  public.lock_if_due(text) to anon, authenticated;
grant execute on function
  public.open_market(text, text, numeric, numeric, numeric, integer, integer, timestamptz, boolean, boolean, boolean, boolean, boolean, text),
  public.place_bet(text, text, integer, text, uuid, boolean),
  public.get_my_position(text), public.void_market(text)
to authenticated;

-- The pinned room is illustrative. No identities, guest actions or health inputs are seeded.
with demo as (
  select clock_timestamp() as opened
)
insert into public.rooms (slug, challenger_name, loss_kg, weeks, opened_at, cutoff_at, goal_date, stake_chips)
select 'alex', 'Alex', 5, 10, opened,
  case when (opened at time zone 'Asia/Singapore')::date = date '2026-12-10'
    then timestamptz '2026-12-13 21:00:00+08'
    else opened + interval '3 days'
  end,
  (opened at time zone 'Asia/Singapore')::date + 70, 5000
from demo;

commit;
