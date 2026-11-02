-- Card payments, up to 5 people in a booking, and the owner's Visa last 4.

alter table public.bookings drop constraint if exists bookings_payment_method_check;
alter table public.bookings
  add constraint bookings_payment_method_check
  check (payment_method in ('pay_now', 'pay_later', 'visa', 'cash', 'apple_pay', 'jawwal_pay', 'debit'));

alter table public.profiles drop constraint if exists profiles_pref_occupants_check;
alter table public.profiles
  add constraint profiles_pref_occupants_check
  check (pref_occupants is null or pref_occupants between 1 and 5);

alter table public.profiles
  add column if not exists payout_visa_last4 text;

alter table public.profiles drop constraint if exists profiles_payout_visa_last4_check;
alter table public.profiles
  add constraint profiles_payout_visa_last4_check
  check (payout_visa_last4 is null or payout_visa_last4 ~ '^[0-9]{4}$');

create or replace function public.fill_booking_money()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  apt public.apartments;
  percent numeric;
begin
  select * into apt from public.apartments where id = new.apartment_id;
  if apt.id is null then
    raise exception 'Apartment not found';
  end if;
  select commission_percent into percent from public.app_settings where id = 1;
  new.owner_id := apt.owner_id;
  new.occupants := greatest(1, least(5, coalesce(new.occupants, 1)));
  new.rent_amount := apt.price_month * new.months;
  new.commission_percent := coalesce(percent, 6);
  new.commission_amount := round(new.rent_amount * new.commission_percent / 100 * new.occupants, 2);
  if new.payment_method in ('pay_now', 'visa', 'apple_pay', 'jawwal_pay', 'debit') then
    new.payment_status := 'paid';
  else
    new.payment_status := 'unpaid';
  end if;
  return new;
end;
$$;
