-- Who may read and write what. Nothing is allowed unless it is granted here.

revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all sequences in schema public from anon, authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated, service_role;
revoke all on all functions in schema private from public, anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
grant usage on schema private to authenticated;
grant execute on function private.is_staff(), private.is_superadmin() to authenticated;
-- Needed because the phone checks run as whoever saves the row.
grant execute on function private.is_valid_phone(text) to authenticated;

------------------------------------------------------------------ visitors and customers

grant select on public.cars, public.car_photos, public.terms_versions to anon, authenticated;

create policy "Visitors see listed cars" on public.cars for select to anon
  using (not is_hidden and archived_at is null);
create policy "Signed-in people see listed cars and cars they booked" on public.cars for select to authenticated
  using ((not is_hidden and archived_at is null)
    or (select private.is_staff())
    or exists (select 1 from public.bookings b
      where b.car_id = cars.id and b.customer_id = (select auth.uid())));

-- The inner read of cars follows the cars rules above.
create policy "Photos follow their car" on public.car_photos for select to anon, authenticated
  using (exists (select 1 from public.cars c where c.id = car_photos.car_id));

create policy "Everyone can read the terms" on public.terms_versions for select to anon, authenticated
  using (true);

-- Only the settings customers need. The rest come from get_all_settings().
grant select (id, phone, whatsapp, time_zone, pickup_opens, pickup_closes, min_notice_minutes)
  on public.business_settings to anon, authenticated;
create policy "Everyone can read public settings" on public.business_settings for select to anon, authenticated
  using (true);

grant select on public.profiles to authenticated;
grant update (phone, whatsapp, contact_method) on public.profiles to authenticated;
create policy "People see their own profile, staff see all" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_staff()));
create policy "People update their own contact details" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select on public.bookings to authenticated;
create policy "Customers see their own bookings, staff see all" on public.bookings for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.is_staff()));

------------------------------------------------------------------ staff

-- No price or archive columns here: those go through superadmin functions.
grant insert (make, model, year, car_type, transmission, seats, features, description, is_hidden, has_sample_details)
  on public.cars to authenticated;
grant update (make, model, year, car_type, transmission, seats, features, description, is_hidden, has_sample_details)
  on public.cars to authenticated;
create policy "Staff add cars" on public.cars for insert to authenticated
  with check ((select private.is_staff()));
create policy "Staff edit cars that are not archived" on public.cars for update to authenticated
  using ((select private.is_staff()) and archived_at is null)
  with check ((select private.is_staff()));

grant insert, update, delete on public.car_photos to authenticated;
create policy "Staff add car photos" on public.car_photos for insert to authenticated
  with check ((select private.is_staff()));
create policy "Staff edit car photos" on public.car_photos for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "Staff remove car photos" on public.car_photos for delete to authenticated
  using ((select private.is_staff()));

grant select, insert, update on public.car_private to authenticated;
create policy "Staff read private car details" on public.car_private for select to authenticated
  using ((select private.is_staff()));
create policy "Staff add private car details" on public.car_private for insert to authenticated
  with check ((select private.is_staff()));
create policy "Staff edit private car details" on public.car_private for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

grant select on public.reservations, public.rental_records, public.condition_photos,
  public.contact_calls, public.charges, public.payments, public.refunds to authenticated;
create policy "Staff read reservations" on public.reservations for select to authenticated
  using ((select private.is_staff()));
create policy "Staff read rental records" on public.rental_records for select to authenticated
  using ((select private.is_staff()));
create policy "Staff read condition photos" on public.condition_photos for select to authenticated
  using ((select private.is_staff()));
create policy "Staff read contact calls" on public.contact_calls for select to authenticated
  using ((select private.is_staff()));
create policy "Staff read charges" on public.charges for select to authenticated
  using ((select private.is_staff()));
create policy "Staff read payments" on public.payments for select to authenticated
  using ((select private.is_staff()));
create policy "Staff read refunds" on public.refunds for select to authenticated
  using ((select private.is_staff()));

------------------------------------------------------------------ superadmin

grant update (phone, whatsapp, pickup_opens, pickup_closes, min_notice_minutes, pending_expiry_minutes,
  preparation_gap_minutes, max_pending_requests, late_return_charge_pesewas)
  on public.business_settings to authenticated;
create policy "Superadmins change settings" on public.business_settings for update to authenticated
  using ((select private.is_superadmin())) with check ((select private.is_superadmin()));

grant select on public.activity_log to authenticated;
create policy "Superadmins read the activity log" on public.activity_log for select to authenticated
  using ((select private.is_superadmin()));

------------------------------------------------------------------ actions
-- Each function checks the caller's role inside. Visitors can call none of them.

grant execute on function
  public.complete_sign_up(),
  public.request_booking(uuid, timestamptz, timestamptz, uuid, boolean, boolean),
  public.cancel_booking(uuid, text),
  public.create_staff_booking(uuid, timestamptz, timestamptz, text, uuid, text, text,
    public.contact_method, text, text, text, text, text, text),
  public.log_contact_call(uuid, public.call_channel, boolean, text),
  public.confirm_booking(uuid, text, text, text, text, text, timestamptz, timestamptz),
  public.change_booking(uuid, text, text, text, text, text, timestamptz, timestamptz),
  public.decline_booking(uuid, text),
  public.mark_no_show(uuid),
  public.record_licence_check(uuid, date, boolean, boolean, boolean),
  public.record_documents_signed(uuid, boolean, text),
  public.record_payment(uuid, bigint, public.payment_method, text),
  public.complete_handover(uuid, integer, integer, text[]),
  public.add_charge(uuid, public.charge_kind, bigint, text),
  public.extend_rental(uuid, timestamptz),
  public.record_return(uuid, timestamptz, integer, integer, text, jsonb, text[]),
  public.staff_booking_summary(uuid),
  public.set_customer_blocked(uuid, boolean, text),
  public.block_car_for_servicing(uuid, timestamptz, timestamptz, text),
  public.remove_servicing_block(uuid),
  public.get_all_settings(),
  public.set_user_role(uuid, public.app_role),
  public.set_car_price(uuid, bigint),
  public.archive_car(uuid),
  public.void_payment(uuid, text),
  public.correct_payment(uuid, bigint, public.payment_method, text, text),
  public.record_refund(uuid, bigint, public.payment_method, date, text),
  public.publish_terms(text, boolean)
to authenticated;

-- The setup script is the only thing that uses the secret key on the database.
grant execute on function public.create_first_superadmin(uuid, text, date, text) to service_role;

------------------------------------------------------------------ file storage

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('car-photos', 'car-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('rental-documents', 'rental-documents', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('condition-photos', 'condition-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']);

create policy "Staff list car photos" on storage.objects for select to authenticated
  using (bucket_id = 'car-photos' and (select private.is_staff()));
create policy "Staff upload car photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'car-photos' and (select private.is_staff()));
create policy "Staff delete car photos" on storage.objects for delete to authenticated
  using (bucket_id = 'car-photos' and (select private.is_staff()));
create policy "Staff open private files" on storage.objects for select to authenticated
  using (bucket_id in ('rental-documents', 'condition-photos') and (select private.is_staff()));
create policy "Staff upload private files" on storage.objects for insert to authenticated
  with check (bucket_id in ('rental-documents', 'condition-photos') and (select private.is_staff()));
