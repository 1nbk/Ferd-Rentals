-- Ferds Rentals: tables, constraints and starting settings.
-- Money is whole pesewas. Times are stored in UTC (timestamptz).

create extension if not exists btree_gist with schema extensions;

-- Helper functions live here. This schema is not exposed through the API.
create schema if not exists private;
revoke all on schema private from public;

-- New functions are callable by nobody until a migration grants them.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;

create type public.app_role as enum ('customer', 'admin', 'superadmin');
create type public.contact_method as enum ('email', 'sms', 'whatsapp');
create type public.transmission as enum ('automatic', 'manual');
create type public.booking_source as enum ('online', 'staff');
create type public.booking_status as enum
  ('pending', 'confirmed', 'active', 'completed', 'declined', 'cancelled', 'expired', 'no_show');
create type public.reservation_kind as enum ('booking', 'servicing');
create type public.call_channel as enum ('phone', 'whatsapp');
create type public.payment_method as enum ('cash', 'mobile_money', 'bank_transfer', 'card');
create type public.charge_kind as enum ('extension', 'damage', 'late', 'other');
create type public.photo_stage as enum ('handover', 'return');

-- International format. Ghana numbers must have exactly 9 digits after +233.
create function private.is_valid_phone(p text) returns boolean
language sql immutable set search_path = '' as $$
  select case when p like '+233%' then p ~ '^\+233[0-9]{9}$' else p ~ '^\+[1-9][0-9]{7,14}$' end
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  date_of_birth date not null,
  email text not null,
  phone text not null check (private.is_valid_phone(phone)),
  whatsapp text check (private.is_valid_phone(whatsapp)),
  contact_method public.contact_method not null default 'email',
  role public.app_role not null default 'customer',
  is_blocked boolean not null default false,
  blocked_reason text,
  created_at timestamptz not null default now(),
  check (contact_method <> 'whatsapp' or whatsapp is not null)
);
create unique index profiles_email_key on public.profiles (lower(email));

-- Exactly one row.
create table public.business_settings (
  id boolean primary key default true check (id),
  phone text check (private.is_valid_phone(phone)),
  whatsapp text check (private.is_valid_phone(whatsapp)),
  time_zone text not null default 'Africa/Accra' check (time_zone = 'Africa/Accra'),
  pickup_opens time not null default '07:00',
  pickup_closes time not null default '20:00',
  min_notice_minutes integer not null default 240 check (min_notice_minutes >= 0),
  pending_expiry_minutes integer not null default 1440 check (pending_expiry_minutes > 0),
  preparation_gap_minutes integer not null default 120 check (preparation_gap_minutes >= 0),
  max_pending_requests integer not null default 2 check (max_pending_requests > 0),
  -- Not decided yet. Empty means no late charge is suggested or shown.
  late_return_charge_pesewas bigint check (late_return_charge_pesewas > 0),
  check (pickup_opens < pickup_closes)
);
insert into public.business_settings default values;

create table public.terms_versions (
  id uuid primary key default gen_random_uuid(),
  version integer not null unique check (version > 0),
  body text not null check (length(btrim(body)) > 0),
  is_placeholder boolean not null default false,
  published_at timestamptz not null default now(),
  published_by uuid references public.profiles (id) on delete restrict
);
insert into public.terms_versions (version, body, is_placeholder) values
  (1, 'PLACEHOLDER ONLY. The real terms and conditions have not been supplied yet. This text has no legal meaning.', true);

create table public.cars (
  id uuid primary key default gen_random_uuid(),
  make text not null check (length(btrim(make)) > 0),
  model text not null check (length(btrim(model)) > 0),
  year integer check (year between 1980 and 2100),
  car_type text,
  transmission public.transmission,
  seats integer check (seats between 1 and 60),
  features text[] not null default '{}',
  description text,
  daily_price_pesewas bigint check (daily_price_pesewas > 0),
  is_hidden boolean not null default true,
  archived_at timestamptz,
  -- True while any detail is made up for testing. Pages must label it as a sample.
  has_sample_details boolean not null default false,
  created_at timestamptz not null default now(),
  -- A car can't be shown until a superadmin has set its price.
  constraint cars_visible_needs_price check (is_hidden or daily_price_pesewas is not null)
);

-- Staff-only details, kept apart so customers can never read the number plate.
create table public.car_private (
  car_id uuid primary key references public.cars (id) on delete cascade,
  number_plate text unique,
  staff_notes text
);

create table public.car_photos (
  id uuid primary key default gen_random_uuid(),
  car_id uuid not null references public.cars (id) on delete cascade,
  storage_path text not null unique,
  alt_text text not null,
  sort_order integer not null default 0,
  is_sample boolean not null default false
);
create index car_photos_car_idx on public.car_photos (car_id, sort_order);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default 'FR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  source public.booking_source not null,
  status public.booking_status not null,
  car_id uuid not null references public.cars (id) on delete restrict,
  customer_id uuid references public.profiles (id) on delete restrict,
  -- Copied at booking time, and typed by staff when there is no account.
  customer_name text not null check (length(btrim(customer_name)) > 0),
  customer_phone text not null check (private.is_valid_phone(customer_phone)),
  customer_whatsapp text check (private.is_valid_phone(customer_whatsapp)),
  customer_email text,
  contact_method public.contact_method not null,

  pickup_at timestamptz not null,
  return_at timestamptz not null,
  daily_price_pesewas bigint not null check (daily_price_pesewas > 0),
  rental_days integer not null check (rental_days >= 1),
  rental_total_pesewas bigint not null,

  pickup_place text,
  pickup_landmark text,
  pickup_map_url text check (pickup_map_url ~ '^https://'),
  return_place text,

  terms_version_id uuid references public.terms_versions (id) on delete restrict,
  terms_accepted_at timestamptz,
  licence_declared_at timestamptz,
  expires_at timestamptz,
  closed_reason text,
  created_by uuid references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),

  check (return_at > pickup_at),
  check (rental_total_pesewas = daily_price_pesewas * rental_days),
  check ((terms_version_id is null) = (terms_accepted_at is null)),
  check (contact_method <> 'whatsapp' or (customer_whatsapp is not null and customer_email is not null)),
  check (contact_method <> 'email' or customer_email is not null),
  constraint bookings_online_complete check (source <> 'online' or
    (customer_id is not null and terms_version_id is not null
     and licence_declared_at is not null and expires_at is not null)),
  constraint bookings_need_pickup_place check (
    status not in ('confirmed', 'active', 'completed', 'no_show')
    or coalesce(length(btrim(pickup_place)), 0) > 0)
);
create index bookings_customer_idx on public.bookings (customer_id, status);
create index bookings_status_idx on public.bookings (status, pickup_at);
create index bookings_car_idx on public.bookings (car_id, status);

-- Every period when a car is not free: bookings (with their preparation gap) and servicing.
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  car_id uuid not null references public.cars (id) on delete restrict,
  kind public.reservation_kind not null,
  booking_id uuid unique references public.bookings (id) on delete restrict,
  during tstzrange not null check (not isempty(during) and not lower_inf(during) and not upper_inf(during)),
  note text,
  released_at timestamptz,
  created_by uuid references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  check ((kind = 'booking') = (booking_id is not null)),
  constraint reservations_no_overlap
    exclude using gist (car_id with =, during with &&) where (released_at is null)
);

-- Staff-only handover and return details, one row per booking.
create table public.rental_records (
  booking_id uuid primary key references public.bookings (id) on delete restrict,
  staff_notes text,
  licence_expires_on date,
  licence_checked_at timestamptz,
  licence_checked_by uuid references public.profiles (id) on delete restrict,
  documents_signed_at timestamptz,
  documents_signed_by uuid references public.profiles (id) on delete restrict,
  document_photo_path text,
  handed_over_at timestamptz,
  handed_over_by uuid references public.profiles (id) on delete restrict,
  mileage_out integer check (mileage_out >= 0),
  fuel_out_percent integer check (fuel_out_percent between 0 and 100),
  returned_at timestamptz,
  returned_by uuid references public.profiles (id) on delete restrict,
  mileage_in integer check (mileage_in >= mileage_out),
  fuel_in_percent integer check (fuel_in_percent between 0 and 100),
  damage_notes text,
  gap_was_shortened boolean not null default false,
  check ((licence_checked_at is null) = (licence_expires_on is null)),
  check (documents_signed_at is null or licence_checked_at is not null),
  check (handed_over_at is null or
    (documents_signed_at is not null and mileage_out is not null and fuel_out_percent is not null)),
  check (returned_at is null or
    (handed_over_at is not null and mileage_in is not null and fuel_in_percent is not null))
);

create table public.condition_photos (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  stage public.photo_stage not null,
  storage_path text not null unique,
  created_at timestamptz not null default now()
);
create index condition_photos_booking_idx on public.condition_photos (booking_id);

create table public.contact_calls (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  called_by uuid not null references public.profiles (id) on delete restrict,
  called_at timestamptz not null default now(),
  channel public.call_channel not null,
  customer_reached boolean not null,
  notes text
);
create index contact_calls_booking_idx on public.contact_calls (booking_id);

-- Money owed on top of the rental total: extensions, damage, late returns, other.
create table public.charges (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  kind public.charge_kind not null,
  amount_pesewas bigint not null check (amount_pesewas > 0),
  extra_days integer check (extra_days > 0),
  note text,
  created_by uuid references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  check ((kind = 'extension') = (extra_days is not null))
);
create index charges_booking_idx on public.charges (booking_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  amount_pesewas bigint not null check (amount_pesewas > 0),
  method public.payment_method not null,
  reference text,
  recorded_by uuid references public.profiles (id) on delete restrict,
  recorded_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete restrict,
  void_reason text,
  check ((voided_at is null) = (void_reason is null))
);
create index payments_booking_idx on public.payments (booking_id);

-- Money given back to the customer. Kept apart from payments, and never edited.
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  amount_pesewas bigint not null check (amount_pesewas > 0),
  method public.payment_method not null,
  refunded_on date not null,
  reason text not null check (length(btrim(reason)) > 0),
  recorded_by uuid not null references public.profiles (id) on delete restrict,
  recorded_at timestamptz not null default now()
);
create index refunds_booking_idx on public.refunds (booking_id);

create table public.activity_log (
  id bigint generated always as identity primary key,
  happened_at timestamptz not null default now(),
  actor_id uuid,          -- no foreign key, so the log outlives accounts
  actor_role public.app_role,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'
);
create index activity_log_time_idx on public.activity_log (happened_at desc);

alter table public.profiles enable row level security;
alter table public.business_settings enable row level security;
alter table public.terms_versions enable row level security;
alter table public.cars enable row level security;
alter table public.car_private enable row level security;
alter table public.car_photos enable row level security;
alter table public.bookings enable row level security;
alter table public.reservations enable row level security;
alter table public.rental_records enable row level security;
alter table public.condition_photos enable row level security;
alter table public.contact_calls enable row level security;
alter table public.charges enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.activity_log enable row level security;
