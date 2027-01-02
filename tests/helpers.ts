import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { expect } from 'vitest';
import { connect } from '../scripts/lib/db.mjs';

type Row = Record<string, unknown> & { id: string };
type Args = Record<string, unknown>;

/** A pickup or return time in Ghana (UTC all year), some days from today. */
export function at(days: number, time = '10:00'): string {
  const day = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  return `${day}T${time}:00Z`;
}

/** Everything done through this is rolled back, so it never stays in the database. */
export class Sandbox {
  constructor(private db: Client) {}

  async sql(text: string, values: unknown[] = []): Promise<Row[]> {
    return (await this.db.query(text, values)).rows;
  }

  /** Runs SQL exactly as the API would for this person (null = visitor). */
  async as(user: string | null, text: string, values: unknown[] = []): Promise<Row[]> {
    const role = user ? 'authenticated' : 'anon';
    await this.sql(`select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`,
      [role, JSON.stringify(user ? { sub: user, role } : { role })]);
    const rows = await this.sql(text, values);
    await this.sql(`select set_config('role', 'none', true), set_config('request.jwt.claims', '', true)`);
    return rows;
  }

  async call(user: string | null, name: string, args: Args = {}): Promise<Row> {
    const keys = Object.keys(args);
    const list = keys.map((key, i) => `${key} => $${i + 1}`).join(', ');
    return (await this.as(user, `select * from public.${name}(${list})`, Object.values(args)))[0];
  }

  /** Expects a refusal: either our own key or a Postgres error code. */
  async refused(reason: string, run: () => Promise<unknown>): Promise<void> {
    await this.sql('savepoint attempt');
    let error: { hint?: string; code?: string; message?: string } | undefined;
    try { await run(); } catch (caught) { error = caught as typeof error; }
    await this.sql('rollback to savepoint attempt');
    expect(error, `expected a refusal: ${reason}`).toBeDefined();
    expect([error?.hint, error?.code], error?.message).toContain(reason);
  }

  async authUser(details: Args = {}, verified = true): Promise<string> {
    const id = randomUUID();
    await this.sql(`insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, email_confirmed_at)
      values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, $3,
        case when $4::boolean then now() end)`,
      [id, `ferds-test-${id}@example.com`, JSON.stringify({ full_name: 'Test Person',
        date_of_birth: '1990-01-01', phone: '+233200000000', ...details }), verified]);
    return id;
  }

  async person(role = 'customer'): Promise<string> {
    const id = await this.authUser();
    await this.call(id, 'complete_sign_up');
    if (role !== 'customer') await this.sql('update public.profiles set role = $2 where id = $1', [id, role]);
    return id;
  }

  /** A listed car that no other car matches, unless you pass the same model. */
  async car(model = `TEST ${randomUUID()}`): Promise<string> {
    return (await this.sql(`insert into public.cars (make, model, daily_price_pesewas, is_hidden)
      values ('TEST', $1, 10000, false) returning id`, [model]))[0].id;
  }

  async request(user: string, car: string, pickup = at(5), back = at(7), changes: Args = {}): Promise<Row> {
    const [terms] = await this.sql('select id from public.terms_versions order by version desc limit 1');
    return this.call(user, 'request_booking', { p_car: car, p_pickup: pickup, p_return: back,
      p_terms_version: terms.id, p_accept_terms: true, p_has_valid_licence: true, ...changes });
  }

  async staffBooking(staff: string, car: string, pickup = at(5), back = at(7), changes: Args = {}): Promise<Row> {
    return this.call(staff, 'create_staff_booking', { p_car: car, p_pickup: pickup, p_return: back,
      p_pickup_place: 'Test place', p_name: 'Walk-in', p_phone: '+233200000001', p_contact_method: 'sms', ...changes });
  }

  async confirm(staff: string, booking: string, changes: Args = {}): Promise<Row> {
    await this.call(staff, 'log_contact_call', { p_booking: booking, p_channel: 'phone', p_reached: true });
    return this.call(staff, 'confirm_booking', { p_booking: booking, p_pickup_place: 'Test place', ...changes });
  }

  licence = (staff: string, booking: string, expires = '2099-01-01') =>
    this.call(staff, 'record_licence_check', { p_booking: booking, p_licence_expires_on: expires,
      p_id_checked: true, p_licence_checked: true, p_is_adult: true });
  documents = (staff: string, booking: string) =>
    this.call(staff, 'record_documents_signed', { p_booking: booking, p_customer_accepted_terms: true });
  pay = (staff: string, booking: string, amount: number) =>
    this.call(staff, 'record_payment', { p_booking: booking, p_amount_pesewas: amount, p_method: 'cash' });
  handOver = (staff: string, booking: string) =>
    this.call(staff, 'complete_handover', { p_booking: booking, p_mileage: 1000, p_fuel_percent: 80,
      p_photo_paths: [`test/${randomUUID()}.webp`] });

  refund = (who: string, booking: string, kind: 'goodwill' | 'due_back' | null, amount: number, changes: Args = {}) =>
    this.call(who, 'record_refund', { p_booking: booking, p_kind: kind, p_amount_pesewas: amount, p_method: 'mobile_money',
      p_refunded_on: at(0).slice(0, 10), p_reason: 'Test refund', ...changes });

  /** A confirmed booking with GH₵200 paid, ready for the keys. */
  async paidBooking(staff: string): Promise<{ id: string; payment: unknown }> {
    const { id } = await this.staffBooking(staff, await this.car());
    await this.licence(staff, id);
    await this.documents(staff, id);
    return { id, payment: (await this.pay(staff, id, 20000)).record_payment };
  }

  /** A rental the customer already has, for 2 days at GH₵100 a day. */
  async activeRental(staff: string, car: string): Promise<string> {
    const { id } = await this.staffBooking(staff, car, at(5), at(7));
    await this.licence(staff, id);
    await this.documents(staff, id);
    await this.pay(staff, id, 20000);
    await this.handOver(staff, id);
    return id;
  }

  /** Moves an active rental into the past, so it is now late by some hours. */
  async makeLate(booking: string, hours: number): Promise<void> {
    await this.sql(`update public.bookings set pickup_at = now() - interval '2 days' - make_interval(hours => $2),
      return_at = now() - make_interval(hours => $2) where id = $1`, [booking, hours]);
    await this.sql(`update public.reservations set during = tstzrange(now() - interval '2 days' - make_interval(hours => $2),
      now() - make_interval(hours => $2) + interval '2 hours') where booking_id = $1`, [booking, hours]);
    await this.sql(`update public.rental_records set handed_over_at = now() - interval '2 days' where booking_id = $1`, [booking]);
  }
}

export function sandboxRunner() {
  let db: Client;
  return {
    open: async () => { db = await connect(); },
    close: async () => { await db?.end(); },
    /** With steady, the test never sees rows that other test files save while it runs. */
    run: (test: (s: Sandbox) => Promise<void>, { steady = false } = {}) => async () => {
      await db.query(steady ? 'begin isolation level repeatable read' : 'begin');
      try { await test(new Sandbox(db)); } finally { await db.query('rollback'); }
    },
  };
}
