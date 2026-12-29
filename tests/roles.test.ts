import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { sandboxRunner } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

describe('accounts and roles', () => {
  test('a profile needs a verified email and an age of 18', run(async (s) => {
    const eighteenToday = new Date();
    eighteenToday.setUTCFullYear(eighteenToday.getUTCFullYear() - 18);
    const tomorrow = new Date(eighteenToday.getTime() + 86_400_000);
    const unverified = await s.authUser({}, false);
    await s.refused('email_not_verified', () => s.call(unverified, 'complete_sign_up'));
    await s.refused('sign_in_needed', async () => s.request(unverified, await s.car()));
    const young = await s.authUser({ date_of_birth: tomorrow.toISOString().slice(0, 10) });
    await s.refused('under_18', () => s.call(young, 'complete_sign_up'));
    const adult = await s.authUser({ date_of_birth: eighteenToday.toISOString().slice(0, 10), role: 'superadmin' });
    expect((await s.call(adult, 'complete_sign_up')).role).toBe('customer');
  }));

  test('the last superadmin cannot be removed or downgraded', run(async (s) => {
    const [first, second] = [await s.person('superadmin'), await s.person('superadmin')];
    // Real superadmins are never touched. Inside this rolled-back test, the rule counts only test accounts.
    const [{ rule }] = await s.sql(`select pg_get_functiondef('private.guard_profile()'::regprocedure) as rule`);
    const counted = "where role = 'superadmin' and id <> old.id";
    expect(rule).toContain(counted);
    await s.sql((rule as string).replace(counted, `${counted} and email like 'ferds-test-%'`));
    // Nobody changes their own role, not even a superadmin.
    await s.refused('own_role', () => s.call(first, 'set_user_role', { p_user: first, p_role: 'customer' }));
    await s.call(first, 'set_user_role', { p_user: second, p_role: 'admin' });
    await s.refused('last_superadmin', () => s.sql(`update public.profiles set role = 'customer' where id = $1`, [first]));
    await s.refused('last_superadmin', () => s.sql('delete from auth.users where id = $1', [first]));
    await s.refused('already_set_up', () => s.sql(
      `select public.create_first_superadmin($1, 'Test', '1990-01-01', '+233200000000')`, [second]));
  }));

  test('the setup function makes a superadmin only when there is none', run(async (s) => {
    const keep = await s.person('superadmin');
    await s.refused('42501', () => s.call(keep, 'create_first_superadmin',
      { p_user: keep, p_full_name: 'Test', p_date_of_birth: '1990-01-01', p_phone: '+233200000000' }));
    const [{ allowed }] = await s.sql(`select has_function_privilege('service_role',
      'public.create_first_superadmin(uuid, text, date, text)', 'execute') as allowed, 1 as id`);
    expect(allowed).toBe(true);
  }));

  test('admins add hidden cars, and only a superadmin sets the price', run(async (s) => {
    const [admin, boss, me] = [await s.person('admin'), await s.person('superadmin'), await s.person()];
    await s.refused('42501', () => s.as(admin, `insert into public.cars (make, model, daily_price_pesewas) values ('TEST', 'x', 1)`));
    await s.refused('42501', () => s.as(me, `insert into public.cars (make, model) values ('TEST', 'x')`));
    const [car] = await s.as(admin, `insert into public.cars (make, model) values ('TEST', 'new') returning id`);
    await s.refused('23514', () => s.as(admin, 'update public.cars set is_hidden = false where id = $1', [car.id]));
    expect(await s.as(null, 'select id from public.cars where id = $1', [car.id])).toHaveLength(0);
    await s.refused('not_allowed', () => s.call(admin, 'set_car_price', { p_car: car.id, p_daily_price_pesewas: 5000 }));
    await s.refused('not_allowed', () => s.call(admin, 'archive_car', { p_car: car.id }));
    await s.call(boss, 'set_car_price', { p_car: car.id, p_daily_price_pesewas: 5000 });
    expect(await s.as(null, 'select id from public.cars where id = $1', [car.id])).toHaveLength(1);
    await s.call(boss, 'archive_car', { p_car: car.id });
    expect(await s.as(null, 'select id from public.cars where id = $1', [car.id])).toHaveLength(0);
  }));

  test('roles, settings, terms and the log are superadmin only', run(async (s) => {
    const [admin, boss, me] = [await s.person('admin'), await s.person('superadmin'), await s.person()];
    for (const who of [admin, me]) {
      await s.refused('not_allowed', () => s.call(who, 'set_user_role', { p_user: who, p_role: 'superadmin' }));
      await s.refused('42501', () => s.as(who, `update public.profiles set role = 'superadmin' where id = $1`, [who]));
      await s.refused('not_allowed', () => s.call(who, 'publish_terms', { p_body: 'x' }));
      expect(await s.as(who, 'update public.business_settings set preparation_gap_minutes = 0 returning id')).toHaveLength(0);
      expect(await s.as(who, 'select id from public.activity_log')).toHaveLength(0);
    }
    expect(await s.as(boss, 'update public.business_settings set preparation_gap_minutes = 60 returning id')).toHaveLength(1);
    const log = await s.as(boss, `select action, actor_id, id from public.activity_log order by id desc limit 1`);
    expect(log[0]).toMatchObject({ action: 'settings_changed', actor_id: boss });
    await s.refused('42501', () => s.as(boss, 'delete from public.activity_log'));
    await s.refused('read_only', () => s.sql('delete from public.activity_log'));
    await s.refused('read_only', () => s.sql(`update public.terms_versions set body = 'x'`));
  }));

  test('people can change their own contact choice', run(async (s) => {
    const me = await s.person();
    const [row] = await s.as(me, `update public.profiles set contact_method = 'whatsapp', whatsapp = '+233200000009'
      where id = $1 returning id, contact_method`, [me]);
    expect(row.contact_method).toBe('whatsapp');
    const other = await s.person();
    expect(await s.as(me, `update public.profiles set phone = '+233200000008' where id = $1 returning id`, [other])).toHaveLength(0);
  }));
});

describe('every table is locked down', () => {
  test('has row level security, and visitors reach only public information', run(async (s) => {
    const open = await s.sql(`select relname as id from pg_class where relnamespace = 'public'::regnamespace
      and relkind = 'r' and not relrowsecurity`);
    expect(open).toHaveLength(0);
    const visible = await s.sql(`select relname as id from pg_class where relnamespace = 'public'::regnamespace
      and relkind = 'r' and has_any_column_privilege('anon', oid, 'select') order by 1`);
    expect(visible.map((t) => t.id)).toEqual(['business_settings', 'car_photos', 'cars', 'terms_versions']);
    const callable = await s.sql(`select proname as id from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
      and p.prorettype <> 'event_trigger'::regtype`);
    expect(callable.map((f) => f.id)).toEqual(['browse_cars']);
    await s.refused('42501', () => s.as(null, 'select late_return_charge_pesewas from public.business_settings'));
  }));
});
