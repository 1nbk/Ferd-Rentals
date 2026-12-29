-- A real service can stop answering after it took a message. Trying again could send it
-- twice, so with p_retry false the message fails at once and staff decide.
drop function public.finish_message(uuid, text, boolean);
create function public.finish_message(p_message uuid, p_error text default null, p_test_mode boolean default false, p_retry boolean default true)
returns public.message_status language plpgsql security definer set search_path = '' as $$
declare m public.messages; address text;
begin
  select * into m from public.messages where id = p_message and status = 'sending' for update;
  if m.id is null then return null; end if;
  if p_error is null then
    update public.messages set status = 'sent', sent_at = now(), test_mode = p_test_mode, last_error = null where id = m.id;
    return 'sent';
  end if;
  if p_retry and m.attempts < 3 then
    update public.messages set status = 'queued', last_error = left(p_error, 300),
      next_attempt_at = now() + make_interval(mins => m.attempts * 5) where id = m.id;
    return 'queued';
  end if;
  update public.messages set status = 'failed', last_error = left(p_error, 300) where id = m.id;
  if p_retry and m.channel = 'sms' then
    select customer_email into address from public.bookings where id = m.booking_id;
    if address is not null then
      insert into public.messages (booking_id, event, event_key, channel, recipient, details)
        values (m.booking_id, m.event, m.event_key, 'email', address, m.details) on conflict do nothing;
    end if;
  end if;
  return 'failed';
end $$;
revoke all on function public.finish_message(uuid, text, boolean, boolean) from public, anon, authenticated, service_role;
grant execute on function public.finish_message(uuid, text, boolean, boolean) to service_role;
