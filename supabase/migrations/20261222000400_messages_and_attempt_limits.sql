-- Messages to customers, and limits on codes and passwords.

create type public.message_event as enum ('received', 'confirmed', 'changed', 'declined', 'cancelled',
  'expired', 'pickup_reminder', 'return_reminder', 'completed');
create type public.message_channel as enum ('email', 'sms', 'whatsapp');
-- staff_task: a WhatsApp message that staff send by hand.
create type public.message_status as enum ('queued', 'sending', 'sent', 'failed', 'staff_task');

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  event public.message_event not null,
  -- Tells two changes or two reminders apart. The unique rule below stops doubles.
  event_key text not null,
  channel public.message_channel not null,
  status public.message_status not null default 'queued',
  recipient text not null,
  -- The booking as it was when this happened. The website writes the text from it.
  details jsonb not null,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  sent_by uuid references public.profiles (id) on delete restrict,
  test_mode boolean not null default false,
  last_error text,
  created_at timestamptz not null default now(),
  unique (booking_id, event_key, channel)
);
create index messages_waiting_idx on public.messages (status, next_attempt_at);

alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated, service_role;
grant select on public.messages to authenticated;
create policy "Staff read messages" on public.messages for select to authenticated
  using ((select private.is_staff()));

create function private.message_details(b public.bookings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('reference', b.reference, 'name', b.customer_name, 'car', c.make || ' ' || c.model,
    'pickup_at', b.pickup_at, 'return_at', b.return_at, 'pickup_place', b.pickup_place,
    'pickup_landmark', b.pickup_landmark, 'pickup_map_url', b.pickup_map_url, 'return_place', b.return_place,
    'reason', b.closed_reason,
    'to_pay_pesewas', greatest(0, private.amount_due(b.id) - private.amount_held(b.id)))
  from public.cars c where c.id = b.car_id
$$;

-- A problem here must never stop the booking itself, so errors become warnings.
create function private.queue_message(b public.bookings, p_event public.message_event, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
  d := private.message_details(b);
  if b.contact_method = 'sms' then
    insert into public.messages (booking_id, event, event_key, channel, recipient, details)
      values (b.id, p_event, p_key, 'sms', b.customer_phone, d) on conflict do nothing;
  else
    insert into public.messages (booking_id, event, event_key, channel, recipient, details)
      values (b.id, p_event, p_key, 'email', b.customer_email, d) on conflict do nothing;
    if b.contact_method = 'whatsapp' then
      insert into public.messages (booking_id, event, event_key, channel, status, recipient, details)
        values (b.id, p_event, p_key, 'whatsapp', 'staff_task', b.customer_whatsapp, d) on conflict do nothing;
    end if;
  end if;
exception when others then
  raise warning 'Message % for booking % was not queued: %', p_event, b.id, sqlerrm;
end $$;

create function private.message_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.queue_message(new,
      case when new.status = 'pending' then 'received' else 'confirmed' end::public.message_event,
      case when new.status = 'pending' then 'received' else 'confirmed' end);
  elsif new.status <> old.status then
    if new.status in ('confirmed', 'declined', 'cancelled', 'expired', 'completed') then
      perform private.queue_message(new, new.status::text::public.message_event, new.status::text);
    end if;
  elsif new.status in ('confirmed', 'active') and
    (new.pickup_at, new.return_at, new.pickup_place, new.pickup_landmark, new.pickup_map_url, new.return_place)
    is distinct from
    (old.pickup_at, old.return_at, old.pickup_place, old.pickup_landmark, old.pickup_map_url, old.return_place) then
    perform private.queue_message(new, 'changed', 'changed:' || gen_random_uuid());
  end if;
  return null;
end $$;
create trigger bookings_message after insert or update on public.bookings
  for each row execute function private.message_booking();

-- A new phone number or contact choice also applies to the bookings still open.
create function private.sync_contact_details() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings set customer_phone = new.phone, customer_whatsapp = new.whatsapp,
    contact_method = new.contact_method
    where customer_id = new.id and status in ('pending', 'confirmed', 'active');
  return null;
end $$;
create trigger profiles_sync_contact after update on public.profiles
  for each row when ((old.phone, old.whatsapp, old.contact_method)
    is distinct from (new.phone, new.whatsapp, new.contact_method))
  execute function private.sync_contact_details();

-- When to remind someone about a return: 3 hours before, or the evening before a morning return.
create function private.return_reminder_at(p_return timestamptz) returns timestamptz
language sql immutable set search_path = '' as $$
  select case when (p_return at time zone 'Africa/Accra')::time < '12:00'
    then ((p_return at time zone 'Africa/Accra')::date - 1 + time '18:00') at time zone 'Africa/Accra'
    else p_return - interval '3 hours' end
$$;

-- Run every minute by the website: closes old requests and queues reminders.
create function public.queue_due_messages() returns integer
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; n integer := 0; here timestamp := now() at time zone 'Africa/Accra';
begin
  perform private.expire_requests();
  delete from private.attempts where last_at < now() - interval '2 days';
  -- The day before pickup, in the daytime, unless they heard from us in the last 3 hours.
  if here::time between '09:00' and '20:00' then
    for b in select * from public.bookings x where x.status = 'confirmed'
      and (x.pickup_at at time zone 'Africa/Accra')::date = here::date + 1
      and not exists (select 1 from public.messages m where m.booking_id = x.id
        and (m.event_key = 'pickup_reminder:' || x.pickup_at::text or m.created_at > now() - interval '3 hours'))
    loop
      perform private.queue_message(b, 'pickup_reminder', 'pickup_reminder:' || b.pickup_at::text);
      n := n + 1;
    end loop;
  end if;
  for b in select * from public.bookings x where x.status = 'active' and x.return_at > now()
    and private.return_reminder_at(x.return_at) <= now()
    and not exists (select 1 from public.messages m where m.booking_id = x.id
      and m.event_key = 'return_reminder:' || x.return_at::text)
  loop
    perform private.queue_message(b, 'return_reminder', 'return_reminder:' || b.return_at::text);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Hands out waiting messages. Each goes to one sender only, even if two ask together.
create function public.claim_messages(p_limit integer default 20) returns setof public.messages
language plpgsql security definer set search_path = '' as $$
begin
  -- The website stopped while sending. Trying again could send it twice, so staff decide.
  update public.messages set status = 'failed',
    last_error = 'Sending was interrupted. It may or may not have arrived'
    where status = 'sending' and claimed_at < now() - interval '10 minutes';
  return query update public.messages set status = 'sending', attempts = attempts + 1, claimed_at = now()
    where id in (select m.id from public.messages m where m.status = 'queued' and m.next_attempt_at <= now()
      order by m.created_at limit p_limit for update skip locked)
    returning *;
end $$;

-- Three tries. An SMS that still fails becomes an email, if there is an address.
create function public.finish_message(p_message uuid, p_error text default null, p_test_mode boolean default false)
returns public.message_status language plpgsql security definer set search_path = '' as $$
declare m public.messages; address text;
begin
  select * into m from public.messages where id = p_message and status = 'sending' for update;
  if m.id is null then return null; end if;
  if p_error is null then
    update public.messages set status = 'sent', sent_at = now(), test_mode = p_test_mode, last_error = null where id = m.id;
    return 'sent';
  end if;
  if m.attempts < 3 then
    update public.messages set status = 'queued', last_error = left(p_error, 300),
      next_attempt_at = now() + make_interval(mins => m.attempts * 5) where id = m.id;
    return 'queued';
  end if;
  update public.messages set status = 'failed', last_error = left(p_error, 300) where id = m.id;
  if m.channel = 'sms' then
    select customer_email into address from public.bookings where id = m.booking_id;
    if address is not null then
      insert into public.messages (booking_id, event, event_key, channel, recipient, details)
        values (m.booking_id, m.event, m.event_key, 'email', address, m.details) on conflict do nothing;
    end if;
  end if;
  return 'failed';
end $$;

------------------------------------------------------------------ sign-up and sign-in

-- Counts tries for codes and passwords. Keys are hashed, so no address is stored.
create table private.attempts (
  key text primary key,
  tries integer not null default 0,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);

-- Returns 0 and counts one try, or the seconds to wait.
create function public.take_attempt(p_key text, p_max integer, p_window_seconds integer, p_gap_seconds integer default 0)
returns integer language plpgsql security definer set search_path = '' as $$
declare a private.attempts; t timestamptz := clock_timestamp();
begin
  insert into private.attempts (key) values (p_key) on conflict do nothing;
  select * into a from private.attempts where key = p_key for update;
  t := clock_timestamp();
  if a.tries > 0 and t < a.last_at + make_interval(secs => p_gap_seconds) then
    return ceil(extract(epoch from a.last_at + make_interval(secs => p_gap_seconds) - t));
  end if;
  if t >= a.started_at + make_interval(secs => p_window_seconds) then
    a.tries := 0; a.started_at := t;
  end if;
  if a.tries >= p_max then
    return greatest(1, ceil(extract(epoch from a.started_at + make_interval(secs => p_window_seconds) - t)));
  end if;
  update private.attempts set tries = a.tries + 1, started_at = a.started_at, last_at = t where key = p_key;
  return 0;
end $$;

create function public.clear_attempts(p_key text) returns void
language sql security definer set search_path = '' as $$
  delete from private.attempts where key = p_key
$$;

-- Lets the server treat new, unfinished and existing addresses correctly. Never shown to visitors.
create function public.account_state(p_email text)
returns table (user_id uuid, verified boolean, details jsonb)
language sql stable security definer set search_path = '' as $$
  select id, email_confirmed_at is not null, raw_user_meta_data
  from auth.users where lower(email) = lower(p_email) and not is_sso_user limit 1
$$;

revoke all on function public.queue_due_messages(), public.claim_messages(integer),
  public.finish_message(uuid, text, boolean), public.take_attempt(text, integer, integer, integer),
  public.clear_attempts(text), public.account_state(text),
  private.message_details(public.bookings), private.message_booking(), private.sync_contact_details(),
  private.queue_message(public.bookings, public.message_event, text), private.return_reminder_at(timestamptz)
  from public, anon, authenticated, service_role;
-- Only the website's server, with the secret key.
grant execute on function public.queue_due_messages(), public.claim_messages(integer),
  public.finish_message(uuid, text, boolean), public.take_attempt(text, integer, integer, integer),
  public.clear_attempts(text), public.account_state(text) to service_role;
