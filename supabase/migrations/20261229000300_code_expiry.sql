-- Sign-up and password-reset codes stop working after a few minutes. The website asks this
-- before it checks a code. It uses the database clock, not the website computer's clock.
create function public.code_expired(p_email text, p_kind text, p_seconds integer)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case p_kind when 'signup' then confirmation_sent_at when 'recovery' then recovery_sent_at end
      < clock_timestamp() - make_interval(secs => p_seconds)
    from auth.users where lower(email) = lower(p_email) and not is_sso_user limit 1), false)
$$;

revoke all on function public.code_expired(text, text, integer) from public, anon, authenticated, service_role;
-- Only the website's server, with the secret key.
grant execute on function public.code_expired(text, text, integer) to service_role;
