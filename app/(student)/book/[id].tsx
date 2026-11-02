import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { SectionHead } from '@/components/profile/SectionHead';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DateField } from '@/components/ui/DateField';
import { FilterPills } from '@/components/ui/FilterPills';
import { PhotoViewer } from '@/components/ui/PhotoViewer';
import { Screen } from '@/components/ui/Screen';
import { useLayout } from '@/src/hooks/useLayout';
import { useLiveReload } from '@/src/hooks/useLiveReload';
import { useAuth } from '@/src/lib/auth';
import {
  bookingGateCode,
  isCardPayment,
  loadActiveStay,
  loadOccupiedStays,
  listingOccupiedStay,
  occupantChoices,
  occupiedOverlap,
  occupiedUntil,
  PAYMENT_CHOICES,
  paymentHintKey,
  paymentI18nKey,
  type OccupiedStay,
} from '@/src/lib/booking';
import { openListingChat } from '@/src/lib/chat';
import { DEFAULT_COMMISSION_PERCENT, commissionAmount, loadCommissionPercent } from '@/src/lib/commission';
import { formatBookingDate, formatIls, localizedName, localizedTitle, peopleCountLabel } from '@/src/lib/format';
import { alert } from '@/src/lib/notice';
import { notifyUser } from '@/src/lib/push';
import { trackEvent } from '@/src/lib/analytics';
import { loadPendingReview } from '@/src/lib/reviews';
import { isStudentReady, listingFitsStudent, seekerProfileGapTab } from '@/src/lib/studentProfile';
import { supabase } from '@/src/lib/supabase';
import { radius, spacing } from '@/src/theme/colors';
import { useColors } from '@/src/theme/ThemeProvider';
import type { Apartment, Booking, PaymentMethod } from '@/src/types/database';

const MONTHS = [1, 2, 3, 4, 6, 9, 12];
const BOOK_STEPS = ['stay', 'people', 'pay'] as const;
type BookStep = (typeof BOOK_STEPS)[number];

function isoDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function defaultStart() {
  const date = new Date();
  date.setDate(date.getDate() + 3);
  return isoDate(date);
}

function SummaryRow({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  const { textAlign, writingDirection, row } = useLayout();
  const colors = useColors();
  const copy = { textAlign, writingDirection };
  return (
    <View style={[styles.summaryRow, row]}>
      <Text style={[styles.summaryLabel, copy, { color: strong ? colors.primary : colors.textMuted }]}>{label}</Text>
      <Text style={[styles.summaryValue, copy, { color: strong ? colors.primary : colors.text }]}>{value}</Text>
    </View>
  );
}

export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { rtlText, isRtl, lang, row, textAlign, writingDirection } = useLayout();
  const rowCopy = { textAlign, writingDirection };
  const colors = useColors();
  const { profile } = useAuth();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [missing, setMissing] = useState(false);
  const [startDate, setStartDate] = useState(defaultStart());
  const [months, setMonths] = useState(1);
  const [occupants, setOccupants] = useState(1);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [step, setStep] = useState<BookStep>('stay');
  const [loading, setLoading] = useState(false);
  const [pendingReview, setPendingReview] = useState<Pick<Booking, 'id'> | null>(null);
  const [activeStay, setActiveStay] = useState<Pick<Booking, 'id'> | null>(null);
  const [occupiedStays, setOccupiedStays] = useState<OccupiedStay[]>([]);
  const [commissionPercent, setCommissionPercent] = useState(DEFAULT_COMMISSION_PERCENT);
  const [viewingPhoto, setViewingPhoto] = useState(false);
  const [ownerVisaLast4, setOwnerVisaLast4] = useState('');
  const prefsApplied = useRef(false);

  useEffect(() => {
    if (!profile || prefsApplied.current) return;
    prefsApplied.current = true;
    if (profile.pref_move_in) setStartDate(profile.pref_move_in);
    if (profile.pref_occupants) setOccupants(profile.pref_occupants);
    if (profile.pref_lease_months) setMonths(profile.pref_lease_months);
  }, [profile]);

  useEffect(() => {
    const ownerId = apartment?.owner_id;
    if (!ownerId) return;
    let alive = true;
    void supabase
      .from('profiles')
      .select('payout_visa_last4')
      .eq('id', ownerId)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setOwnerVisaLast4(data?.payout_visa_last4 ?? '');
      });
    return () => {
      alive = false;
    };
  }, [apartment?.owner_id]);

  const load = useCallback(async () => {
    if (!id) return;
    const [{ data }, review, stay, occupied, percent] = await Promise.all([
      supabase.from('apartments').select('*, cities(*)').eq('id', id).single(),
      profile?.id ? loadPendingReview(profile.id) : Promise.resolve(null),
      profile?.id ? loadActiveStay(profile.id) : Promise.resolve(null),
      loadOccupiedStays(),
      loadCommissionPercent(),
    ]);
    if (data) {
      const next = data as Apartment;
      setApartment(next);
      setMissing(false);
      setOccupants((current) => Math.min(current, occupantChoices(next.rooms).length));
    } else {
      setMissing(true);
    }
    setPendingReview(review ? { id: review.id } : null);
    setActiveStay(stay ? { id: stay.id } : null);
    setOccupiedStays(occupied.filter((item) => item.apartment_id === id));
    setCommissionPercent(percent);
  }, [id, profile?.id]);

  const { refreshing, refresh } = useLiveReload(load, ['apartments', 'bookings', 'apartment_reviews'], `book:${id ?? ''}`);

  const today = isoDate(new Date());
  const people = occupantChoices(apartment?.rooms);
  const headcount = Math.min(occupants, people.length || 1);
  const total = apartment ? apartment.price_month * months : 0;
  const fee = commissionAmount(total, headcount, commissionPercent);
  const photo = apartment?.photos[0];
  const city = apartment ? localizedName(apartment.cities, i18n.language) : '';
  const ready = isStudentReady(profile);
  const mismatch = Boolean(
    apartment && profile?.gender && !listingFitsStudent(apartment.gender_policy, profile.gender),
  );
  const needsReview = Boolean(pendingReview);
  const hasActiveStay = Boolean(activeStay);
  const occupiedStay = listingOccupiedStay(id ?? '', occupiedStays);
  const clash = occupiedOverlap({ start_date: startDate, months }, occupiedStays);
  const datesTaken = Boolean(clash);
  const occupiedMarker = clash ?? occupiedStay;
  const occupiedUntilLabel = occupiedMarker
    ? formatBookingDate(occupiedUntil(occupiedMarker), i18n.language)
    : '';
  const canSubmit = ready && !mismatch && !needsReview && !hasActiveStay;
  const stepIndex = BOOK_STEPS.indexOf(step);
  const stayOk = startDate >= today;
  const canNext = step === 'stay' ? stayOk && !datesTaken : true;

  const goProfile = () => {
    router.push({
      pathname: '/(student)/(tabs)/profile',
      params: {
        ...(apartment ? { resumeBook: apartment.id } : {}),
        tab: seekerProfileGapTab(profile),
      },
    });
  };

  const submit = async () => {
    if (!profile || !apartment) return;
    if (!isStudentReady(profile)) {
      alert(t('booking.needProfile'), t('profile.completeToBook'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('profile.title'), onPress: goProfile },
      ]);
      return;
    }
    const pending = pendingReview ?? (await loadPendingReview(profile.id));
    if (pending) {
      setPendingReview({ id: pending.id });
      alert(t('review.neededTitle'), t('review.neededBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('review.goWrite'),
          onPress: () => router.replace('/(student)/(tabs)/bookings'),
        },
      ]);
      return;
    }
    const stay = activeStay ?? (await loadActiveStay(profile.id));
    if (stay) {
      setActiveStay({ id: stay.id });
      alert(t('booking.activeStayTitle'), t('booking.activeStayBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('booking.myBookings'),
          onPress: () => router.replace('/(student)/(tabs)/bookings'),
        },
      ]);
      return;
    }
    if (!listingFitsStudent(apartment.gender_policy, profile.gender)) {
      alert(t('common.error'), t('listing.genderMismatch'));
      return;
    }
    if (startDate < today) {
      alert(t('common.error'), t('booking.pastDate'));
      return;
    }
    const latestOccupied = occupiedStays.length
      ? occupiedStays
      : (await loadOccupiedStays()).filter((item) => item.apartment_id === apartment.id);
    const taken = occupiedOverlap({ start_date: startDate, months }, latestOccupied);
    if (taken) {
      setOccupiedStays(latestOccupied);
      alert(t('booking.occupiedTitle'), t('booking.occupiedBody', { date: formatBookingDate(occupiedUntil(taken), i18n.language) }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('booking.findPlace'), onPress: () => router.replace('/(student)/(tabs)/search') },
      ]);
      return;
    }
    const place = async () => {
      setLoading(true);
      try {
        const { assertRateLimit, RATE, rateLimitMessage } = await import('@/src/lib/rateLimit');
        if (!(await assertRateLimit(`booking:${profile.id}`, RATE.bookingMs))) {
          alert(t('common.error'), rateLimitMessage('RATE_BOOKING', t));
          return;
        }
        const { error } = await supabase.from('bookings').insert({
          apartment_id: apartment.id,
          student_id: profile.id,
          owner_id: apartment.owner_id,
          start_date: startDate,
          months,
          occupants: headcount,
          payment_method: method,
          rent_amount: total,
          commission_percent: commissionPercent,
          commission_amount: fee,
        });
        if (error) throw error;
        void notifyUser(apartment.owner_id, t('push.bookingRequestTitle'), t('push.bookingRequestBody'), 'booking');
        void trackEvent(
          'booking_request',
          { apartmentId: apartment.id, universityId: apartment.nearest_university_id },
          profile.id,
        );

        const visa = isCardPayment(method);
        alert(t('booking.success'), visa ? t('booking.successVisa') : t('booking.successBody'), [
          {
            text: t('booking.messageOwner'),
            onPress: () => {
              void (async () => {
                try {
                  const conversationId = await openListingChat(apartment, profile);
                  router.replace({ pathname: '/(student)/conversation/[id]', params: { id: conversationId } });
                } catch {
                  router.replace('/(student)/(tabs)/bookings');
                }
              })();
            },
          },
          { text: t('booking.myBookings'), onPress: () => router.replace('/(student)/(tabs)/bookings') },
        ]);
      } catch (err) {
        const gate = bookingGateCode(err);
        if (gate === 'BOOKING_NEED_PROFILE') {
          alert(t('booking.needProfile'), t('profile.completeToBook'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('profile.title'), onPress: goProfile },
          ]);
        } else if (gate === 'BOOKING_NEED_REVIEW') {
          setPendingReview({ id: 'pending' });
          alert(t('review.neededTitle'), t('review.neededBody'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('review.goWrite'),
              onPress: () => router.replace('/(student)/(tabs)/bookings'),
            },
          ]);
        } else if (gate === 'BOOKING_GENDER_MISMATCH') {
          alert(t('common.error'), t('listing.genderMismatch'));
        } else if (gate === 'BOOKING_ACCOUNT_SUSPENDED') {
          alert(t('common.error'), t('auth.accountSuspended'));
        } else if (gate === 'BOOKING_ACTIVE_STAY') {
          setActiveStay({ id: 'active' });
          alert(t('booking.activeStayTitle'), t('booking.activeStayBody'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('booking.myBookings'),
              onPress: () => router.replace('/(student)/(tabs)/bookings'),
            },
          ]);
        } else if (gate === 'BOOKING_LISTING_OCCUPIED') {
          alert(t('booking.occupiedTitle'), t('booking.occupiedBody', { date: occupiedUntilLabel || t('booking.occupiedTitle') }), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('booking.findPlace'), onPress: () => router.replace('/(student)/(tabs)/search') },
          ]);
        } else {
          const message =
            err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
              ? (err as { message: string }).message
              : err instanceof Error
                ? err.message
                : '';
          const { rateLimitMessage } = await import('@/src/lib/rateLimit');
          alert(t('common.error'), rateLimitMessage(message, t) || message);
        }
      } finally {
        setLoading(false);
      }
    };
    if (method === 'visa' || method === 'pay_now') {
      alert(t('booking.payNow'), t('booking.confirmVisa'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.confirm'), onPress: () => void place() },
      ]);
      return;
    }
    void place();
  };

  if (!apartment) {
    return (
      <Screen back onRefresh={() => void refresh()} refreshing={refreshing}>
        {missing ? (
          <Card>
            <SectionHead icon="home-outline" title={t('listing.notFound')} />
            <Text style={[styles.muted, rtlText, { color: colors.textMuted }]}>{t('booking.empty')}</Text>
            <Button title={t('booking.findPlace')} onPress={() => router.replace('/(student)/(tabs)/search')} pill />
          </Card>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </Screen>
    );
  }

  const listingHero = (
    <View style={[styles.hero, { backgroundColor: colors.surface, borderColor: colors.border, shadowColor: colors.text }]}>
      {photo ? (
        <Pressable
          onPress={() => setViewingPhoto(true)}
          accessibilityRole="button"
          accessibilityLabel={t('profile.viewPhoto')}
        >
          <Image source={{ uri: photo }} style={[styles.photo, { backgroundColor: colors.surfaceMuted }]} contentFit="cover" />
        </Pressable>
      ) : (
        <View style={[styles.photo, styles.photoFallback, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="home" size={32} color={colors.primary} />
        </View>
      )}
      <View style={[styles.pricePill, isRtl ? styles.pillStart : styles.pillEnd, { backgroundColor: colors.primary }]}>
        <Text style={[styles.pricePillText, { color: colors.white }]}>
          {formatIls(apartment.price_month, lang)} / {t('common.perMonth')}
        </Text>
      </View>
      <View style={styles.heroBody}>
        <Text style={[styles.heroTitle, rtlText, { color: colors.text }]} numberOfLines={2}>
          {localizedTitle(apartment, i18n.language)}
        </Text>
        {city ? (
          <Text style={[styles.heroCity, rtlText, { color: colors.textMuted }]} numberOfLines={1}>
            {city}
          </Text>
        ) : null}
      </View>
    </View>
  );

  return (
    <>
    <Screen
      back
      onBack={stepIndex > 0 ? () => setStep(BOOK_STEPS[stepIndex - 1]) : undefined}
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      footer={
        canSubmit ? (
          <View style={styles.checkoutFoot}>
            <View style={[styles.footTotal, row]}>
              <Text style={[styles.footTotalLabel, rowCopy, { color: colors.textMuted }]}>{t('booking.total')}</Text>
              <Text style={[styles.footTotalValue, rowCopy, { color: colors.primary }]}>{formatIls(total, lang)}</Text>
            </View>
            <View style={[styles.footActions, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              {stepIndex > 0 ? (
                <View style={styles.footBtn}>
                  <Button
                    title={t('common.previous')}
                    variant="secondary"
                    pill
                    onPress={() => setStep(BOOK_STEPS[stepIndex - 1])}
                  />
                </View>
              ) : null}
              <View style={styles.footBtn}>
                {step === 'pay' ? (
                  <Button title={t('booking.submit')} onPress={() => void submit()} loading={loading} disabled={datesTaken} pill />
                ) : (
                  <Button
                    title={t('common.next')}
                    disabled={!canNext}
                    pill
                    onPress={() => setStep(BOOK_STEPS[stepIndex + 1])}
                  />
                )}
              </View>
            </View>
          </View>
        ) : null
      }
    >
      <Text style={[styles.kicker, rtlText, { color: colors.accent }]}>{t('tabs.bookings')}</Text>
      <Text style={[styles.title, rtlText, { color: colors.text }]}>{t('booking.title')}</Text>
      {listingHero}

      {!ready ? (
        <Card>
          <SectionHead icon="person-outline" title={t('booking.needProfile')} />
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('profile.completeToBook')}</Text>
          <Button title={t('profile.title')} onPress={goProfile} pill />
        </Card>
      ) : null}

      {ready && needsReview ? (
        <Card>
          <SectionHead icon="star-outline" title={t('review.neededTitle')} />
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('review.neededBody')}</Text>
          <Button
            title={t('review.goWrite')}
            onPress={() => router.replace('/(student)/(tabs)/bookings')}
            pill
          />
        </Card>
      ) : null}

      {ready && !needsReview && hasActiveStay ? (
        <Card>
          <SectionHead icon="home-outline" title={t('booking.activeStayTitle')} />
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('booking.activeStayBody')}</Text>
          <Button
            title={t('booking.myBookings')}
            onPress={() => router.replace('/(student)/(tabs)/bookings')}
            pill
          />
        </Card>
      ) : null}

      {mismatch ? (
        <Card>
          <SectionHead icon="warning-outline" title={t('listing.genderMismatch')} />
          <Button
            title={t('booking.findPlace')}
            variant="secondary"
            onPress={() => router.replace('/(student)/(tabs)/search')}
            pill
          />
        </Card>
      ) : null}

      {canSubmit ? (
        <>
          <Text style={[styles.contactNote, rtlText, { color: colors.danger }]}>{t('booking.contactFirst')}</Text>
          <Text style={[styles.stepHint, rtlText, { color: colors.textMuted }]}>
            {t('booking.stepOf', { step: stepIndex + 1, total: BOOK_STEPS.length })}
          </Text>
          <FilterPills
            compact
            value={step}
            onChange={setStep}
            items={[
              { value: 'stay', label: t('booking.stepStay') },
              { value: 'people', label: t('booking.stepPeople') },
              { value: 'pay', label: t('booking.stepPay') },
            ]}
          />

          {step === 'stay' ? (
            <Card>
              <SectionHead icon="calendar-outline" title={t('booking.stepStay')} />
              <DateField label={t('booking.startDate')} value={startDate} onChange={setStartDate} kind="booking" />
              {!stayOk ? (
                <Text style={[styles.note, rtlText, { color: colors.danger }]}>{t('booking.pastDate')}</Text>
              ) : null}
              {occupiedStay ? (
                <Text style={[styles.note, rtlText, { color: datesTaken ? colors.danger : colors.warning }]}>
                  {datesTaken
                    ? t('booking.occupiedBody', { date: occupiedUntilLabel })
                    : t('booking.occupiedUntil', { date: occupiedUntilLabel })}
                </Text>
              ) : null}
              <Text style={[styles.label, rtlText, { color: colors.text }]}>{t('booking.duration')}</Text>
              <FilterPills
                value={String(months)}
                onChange={(next) => setMonths(Number(next))}
                items={MONTHS.map((value) => ({
                  value: String(value),
                  label: `${value} ${value === 1 ? t('common.month') : t('common.months')}`,
                }))}
              />
            </Card>
          ) : null}

          {step === 'people' ? (
            <Card>
              <SectionHead icon="people-outline" title={t('booking.occupants')} />
              <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('booking.occupantsHint')}</Text>
              <FilterPills
                value={String(headcount)}
                onChange={(next) => setOccupants(Number(next))}
                items={people.map((value) => ({
                  value: String(value),
                  label: peopleCountLabel(value, t),
                }))}
              />
            </Card>
          ) : null}

          {step === 'pay' ? (
            <>
              <Card>
                <SectionHead icon="card-outline" title={t('booking.method')} />
                <FilterPills
                  value={method}
                  onChange={setMethod}
                  items={PAYMENT_CHOICES.map((value) => ({
                    value,
                    label: t(paymentI18nKey(value)),
                  }))}
                />
                <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t(paymentHintKey(method))}</Text>
                {isCardPayment(method) ? (
                  <Text style={[styles.hint, rtlText, { color: colors.text }]}>
                    {ownerVisaLast4
                      ? t('payment.ownerVisaPay', { last4: ownerVisaLast4 })
                      : t('payment.ownerVisaMissing')}
                  </Text>
                ) : null}
                <Text style={[styles.note, rtlText, { color: colors.textMuted }]}>{t('payment.simulated')}</Text>
              </Card>
              <Card>
                <SectionHead icon="receipt-outline" title={t('booking.summary')} />
                <SummaryRow
                  label={t('booking.startDate')}
                  value={formatBookingDate(startDate, i18n.language)}
                />
                <SummaryRow
                  label={t('booking.duration')}
                  value={`${months} ${months === 1 ? t('common.month') : t('common.months')}`}
                />
                <SummaryRow
                  label={t('booking.rent')}
                  value={formatIls(total, lang)}
                />
                <SummaryRow
                  label={t('booking.occupants')}
                  value={peopleCountLabel(headcount, t)}
                />
                <View style={[styles.totalBar, { backgroundColor: colors.primarySoft }, row]}>
                  <Text style={[styles.totalLabel, rowCopy, { color: colors.primary }]}>{t('booking.totalDue')}</Text>
                  <Text style={[styles.totalValue, rowCopy, { color: colors.primary }]}>
                    {formatIls(total, lang)}
                  </Text>
                </View>
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
    <PhotoViewer
      photos={apartment.photos?.filter(Boolean) ?? []}
      index={0}
      visible={viewingPhoto && Boolean(photo)}
      onIndexChange={() => {}}
      onClose={() => setViewingPhoto(false)}
    />
    </>
  );
}

const styles = StyleSheet.create({
  kicker: { fontSize: 12, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold', marginBottom: -8 },
  title: { fontSize: 22, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold' },
  muted: { fontSize: 15, fontFamily: 'Cairo_400Regular' },
  hero: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 4,
  },
  photo: { width: '100%', height: 168 },
  photoFallback: { alignItems: 'center', justifyContent: 'center' },
  pricePill: {
    position: 'absolute',
    top: 12,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pricePillText: { fontSize: 13, fontWeight: '800', fontFamily: 'Cairo_700Bold' },
  pillStart: { left: 12 },
  pillEnd: { right: 12 },
  heroBody: { padding: spacing.md, gap: 4 },
  heroTitle: { fontSize: 18, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold', lineHeight: 26 },
  heroCity: { fontSize: 13, fontFamily: 'Cairo_400Regular' },
  label: { fontWeight: '800', fontFamily: 'Cairo_700Bold' },
  note: { fontSize: 13, fontFamily: 'Cairo_400Regular' },
  hint: { fontSize: 13, fontFamily: 'Cairo_400Regular', lineHeight: 20, marginTop: -4 },
  contactNote: { fontSize: 14, lineHeight: 22, fontFamily: 'Cairo_700Bold' },
  summaryRow: { alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  summaryLabel: { flex: 1, minWidth: 0, fontSize: 14, fontFamily: 'Cairo_400Regular' },
  summaryValue: { flexShrink: 0, fontSize: 14, fontWeight: '700', fontFamily: 'Cairo_700Bold' },
  totalBar: {
    marginTop: 4,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  totalLabel: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold' },
  totalValue: { flexShrink: 0, fontSize: 20, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold' },
  stepHint: { fontSize: 12, fontFamily: 'Cairo_700Bold', marginBottom: -8 },
  checkoutFoot: { gap: 8 },
  footTotal: { alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  footTotalLabel: { flex: 1, minWidth: 0, fontSize: 13, fontFamily: 'Cairo_700Bold' },
  footTotalValue: { flexShrink: 0, fontSize: 22, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold' },
  footActions: { gap: 8 },
  footBtn: { flex: 1 },
});
