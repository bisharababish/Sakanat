import { supabase } from '@/src/lib/supabase';
import type { Booking, BookingStatus } from '@/src/types/database';

export const MAX_OCCUPANTS = 5;
export const ACTIVE_BOOKING_STATUSES: BookingStatus[] = ['pending', 'confirmed'];

/** Stable codes from supabase/booking-student-gates.sql */
export type BookingGateCode =
  | 'BOOKING_NEED_PROFILE'
  | 'BOOKING_NEED_REVIEW'
  | 'BOOKING_GENDER_MISMATCH'
  | 'BOOKING_ACCOUNT_SUSPENDED'
  | 'BOOKING_ACTIVE_STAY'
  | 'BOOKING_LISTING_OCCUPIED'
  | 'BOOKING_FORBIDDEN'
  | 'BOOKING_CANCEL_REASON';

export function bookingGateCode(error: unknown): BookingGateCode | null {
  const message =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : error instanceof Error
        ? error.message
        : String(error ?? '');
  if (message.includes('BOOKING_NEED_PROFILE')) return 'BOOKING_NEED_PROFILE';
  if (message.includes('BOOKING_NEED_REVIEW')) return 'BOOKING_NEED_REVIEW';
  if (message.includes('BOOKING_GENDER_MISMATCH')) return 'BOOKING_GENDER_MISMATCH';
  if (message.includes('BOOKING_ACCOUNT_SUSPENDED')) return 'BOOKING_ACCOUNT_SUSPENDED';
  if (message.includes('BOOKING_ACTIVE_STAY')) return 'BOOKING_ACTIVE_STAY';
  if (message.includes('BOOKING_LISTING_OCCUPIED')) return 'BOOKING_LISTING_OCCUPIED';
  if (message.includes('BOOKING_FORBIDDEN')) return 'BOOKING_FORBIDDEN';
  if (message.includes('BOOKING_CANCEL_REASON')) return 'BOOKING_CANCEL_REASON';
  return null;
}

export const PAYMENT_CHOICES = ['cash', 'visa', 'apple_pay', 'jawwal_pay', 'debit'] as const;
export type PaymentChoice = (typeof PAYMENT_CHOICES)[number];

export function isCardPayment(method?: string | null) {
  return method === 'visa' || method === 'pay_now' || method === 'apple_pay' || method === 'jawwal_pay' || method === 'debit';
}

export function maxOccupants(_rooms?: number | null) {
  return MAX_OCCUPANTS;
}

export function occupantChoices(rooms?: number | null) {
  const max = maxOccupants(rooms);
  return Array.from({ length: max }, (_, index) => index + 1);
}

export function paymentI18nKey(method?: string | null) {
  if (method === 'pay_now' || method === 'visa') return 'payment.visa';
  if (method === 'apple_pay') return 'payment.apple_pay';
  if (method === 'jawwal_pay') return 'payment.jawwal_pay';
  if (method === 'debit') return 'payment.debit';
  if (method === 'pay_later' || method === 'check' || method === 'cash') return 'payment.cash';
  return 'payment.cash';
}

export function paymentHintKey(method?: string | null) {
  if (method === 'apple_pay') return 'payment.applePayHint';
  if (method === 'jawwal_pay') return 'payment.jawwalPayHint';
  if (method === 'debit') return 'payment.debitHint';
  if (isCardPayment(method)) return 'payment.visaHint';
  return 'payment.cashHint';
}

export function paymentBucket(method?: string | null): 'cash' | 'visa' {
  if (isCardPayment(method)) return 'visa';
  return 'cash';
}

function bookingStart(iso: string) {
  return new Date(`${iso}T00:00:00`);
}

function bookingEnd(iso: string, months: number) {
  const date = bookingStart(iso);
  date.setMonth(date.getMonth() + months);
  return date;
}

export function stayEndDate(booking: Pick<Booking, 'start_date' | 'months'>) {
  return bookingEnd(booking.start_date, booking.months);
}

export function isoDateOnly(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfDay(today = new Date()) {
  return new Date(today.getFullYear(), today.getMonth(), today.getDate());
}

/** Pending request, or confirmed stay that has not ended yet. */
export function isActiveStay(booking: Pick<Booking, 'status' | 'start_date' | 'months'>, today = new Date()) {
  if (booking.status === 'pending') return true;
  if (booking.status !== 'confirmed') return false;
  return stayEndDate(booking).getTime() > startOfDay(today).getTime();
}

/** Confirmed stay that has already started and has not ended. */
export function isOngoingStay(booking: Pick<Booking, 'status' | 'start_date' | 'months'>, today = new Date()) {
  if (booking.status !== 'confirmed') return false;
  const day = startOfDay(today);
  return bookingStart(booking.start_date).getTime() <= day.getTime() && stayEndDate(booking).getTime() > day.getTime();
}

/** Confirmed stay that has not ended, else an open pending request. */
export function currentStudentStay(bookings: Booking[], today = new Date()) {
  return (
    bookings.find((item) => item.status === 'confirmed' && isActiveStay(item, today)) ??
    bookings.find((item) => item.status === 'pending') ??
    null
  );
}

export function activeStayBooking(bookings: Booking[]) {
  return bookings.find((item) => isActiveStay(item)) ?? null;
}

export function currentOwnerStays(bookings: Booking[], today = new Date()) {
  return bookings.filter((item) => isOngoingStay(item, today));
}

export async function loadOwnerOccupiedApartmentIds(ownerId: string) {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, apartment_id, start_date, months, status')
    .eq('owner_id', ownerId)
    .eq('status', 'confirmed');
  if (error) throw error;
  return [
    ...new Set(
      currentOwnerStays((data as Booking[]) ?? [])
        .map((item) => item.apartment_id)
        .filter(Boolean),
    ),
  ];
}

export async function loadActiveStay(studentId: string) {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, apartment_id, student_id, owner_id, start_date, months, status')
    .eq('student_id', studentId)
    .in('status', ['pending', 'confirmed'])
    .order('start_date', { ascending: false });
  if (error) throw error;
  return activeStayBooking((data as Booking[]) ?? []);
}

export async function loadMyListingStay(studentId: string, apartmentId: string) {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, apartment_id, student_id, owner_id, start_date, months, status')
    .eq('student_id', studentId)
    .eq('apartment_id', apartmentId)
    .in('status', ['pending', 'confirmed'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as Booking | null) ?? null;
}

export function bookingsOverlap(
  a: Pick<Booking, 'start_date' | 'months'>,
  b: Pick<Booking, 'start_date' | 'months'>,
) {
  const aStart = bookingStart(a.start_date);
  const aEnd = bookingEnd(a.start_date, a.months);
  const bStart = bookingStart(b.start_date);
  const bEnd = bookingEnd(b.start_date, b.months);
  return aStart < bEnd && bStart < aEnd;
}

export function overlappingBookings(
  booking: Pick<Booking, 'id' | 'apartment_id' | 'start_date' | 'months'>,
  all: Booking[],
  statuses: BookingStatus[] = ACTIVE_BOOKING_STATUSES,
) {
  return all.filter(
    (item) =>
      item.id !== booking.id &&
      item.apartment_id === booking.apartment_id &&
      statuses.includes(item.status) &&
      bookingsOverlap(booking, item),
  );
}

export function hasConfirmedOverlap(booking: Booking, all: Booking[]) {
  return overlappingBookings(booking, all, ['confirmed']).length > 0;
}

export type OccupiedStay = {
  apartment_id: string;
  start_date: string;
  months: number;
};

export async function loadOccupiedStays(): Promise<OccupiedStay[]> {
  try {
    const { data, error } = await supabase.rpc('occupied_listing_ids');
    if (error || !Array.isArray(data)) return [];
    return (data as OccupiedStay[]).filter((row) => row.apartment_id);
  } catch {
    return [];
  }
}

export function occupiedUntil(stay: Pick<OccupiedStay, 'start_date' | 'months'>) {
  return stayEndDate(stay);
}

export function listingOccupiedStay(apartmentId: string, stays: OccupiedStay[]) {
  const mine = stays.filter((item) => item.apartment_id === apartmentId);
  if (!mine.length) return null;
  const today = new Date();
  const covering = mine.find((item) => {
    const start = bookingStart(item.start_date);
    const end = bookingEnd(item.start_date, item.months);
    return start <= today && today < end;
  });
  if (covering) return covering;
  return [...mine].sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
}

export function occupiedOverlap(
  booking: Pick<OccupiedStay, 'start_date' | 'months'>,
  stays: OccupiedStay[],
) {
  return stays.find((item) => bookingsOverlap(booking, item)) ?? null;
}

export function monthlyRent(booking: Pick<Booking, 'rent_amount' | 'months' | 'apartments'>) {
  const listed = Number(booking.apartments?.price_month);
  if (Number.isFinite(listed) && listed > 0) return listed;
  if (booking.months > 0) return Number(booking.rent_amount) / booking.months;
  return Number(booking.rent_amount) || 0;
}

export function extendedStayPatch(booking: Booking, extraMonths: number) {
  const extra = Math.max(1, Math.round(extraMonths));
  const months = booking.months + extra;
  return {
    months,
    rent_amount: Math.round(monthlyRent(booking) * months),
  };
}
