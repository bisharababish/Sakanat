import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ListingVideo } from '@/components/ListingVideo';
import { SectionHead } from '@/components/profile/SectionHead';
import { OwnerSeenCard } from '@/components/profile/OwnerSeenCard';
import { ListingReviews } from '@/components/reviews/ListingReviews';
import { StarRow } from '@/components/reviews/StarRow';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChromeBar } from '@/components/ui/ChromeBar';
import { PhotoViewer } from '@/components/ui/PhotoViewer';
import { useLayout } from '@/src/hooks/useLayout';
import { useCatalog } from '@/src/hooks/useCatalog';
import { useToday } from '@/src/hooks/useToday';
import { useAuth } from '@/src/lib/auth';
import { MAX_OCCUPANTS } from '@/src/lib/booking';
import { formatKm, mapsUrl, type DistancePlace } from '@/src/lib/distance';
import { formatIls, localizedDescription, localizedName, localizedPair, localizedTitle } from '@/src/lib/format';
import { listingShareUrl } from '@/src/lib/pushRouting';
import { listingPlaceLine } from '@/src/lib/listingPlace';
import { publicAmenities, readOffer } from '@/src/lib/listingOffer';
import { displayName } from '@/src/lib/name';
import { ownerPublicLines } from '@/src/lib/ownerPublic';
import { loadApartmentReviews } from '@/src/lib/reviews';
import { elevation, radius, spacing } from '@/src/theme/colors';
import { useColors } from '@/src/theme/ThemeProvider';
import type { Apartment, ApartmentReview, University } from '@/src/types/database';

const PHOTO_WIDTH = Dimensions.get('window').width - spacing.lg * 2;

export type ListingBookGate = {
  kind: 'profile' | 'review' | 'stay' | 'gender' | 'occupied' | 'mine';
  title: string;
  body: string;
};

function Fact({
  icon,
  text,
  warn,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  text: string;
  warn?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={[styles.fact, { backgroundColor: warn ? colors.dangerSoft : colors.surfaceMuted }]}>
      <Ionicons name={icon} size={14} color={warn ? colors.danger : colors.primary} />
      <Text style={[styles.factText, { color: warn ? colors.danger : colors.text }]} numberOfLines={3}>
        {text}
      </Text>
    </View>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  const { rtlText } = useLayout();
  return (
    <View style={[styles.detail, { borderColor: colors.border }]}>
      <Text style={[styles.detailLabel, rtlText, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.detailValue, rtlText, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

export function ApartmentView({
  apartment,
  missing,
  university,
  distance,
  distancePlace = 'campus',
  mismatch,
  preview,
  saved,
  saving,
  busy,
  signedIn,
  asAdmin,
  onToggleSave,
  onChat,
  onBook,
  bookGate = null,
  onRequireAccount,
  children,
  refreshing = false,
  onRefresh,
  focusReviews = false,
}: {
  apartment: Apartment | null;
  missing?: boolean;
  university?: University | null;
  distance?: number | null;
  distancePlace?: DistancePlace;
  mismatch?: boolean;
  preview?: boolean;
  saved?: boolean;
  saving?: boolean;
  busy?: boolean;
  signedIn?: boolean;
  asAdmin?: boolean;
  onToggleSave?: () => void;
  onChat?: () => void;
  onBook?: () => void;
  bookGate?: ListingBookGate | null;
  onRequireAccount?: () => void;
  children?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  focusReviews?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { textAlign, writingDirection, lang, isRtl, row } = useLayout();
  const { profile } = useAuth();
  const { cities } = useCatalog();
  const today = useToday();
  const colors = useColors();
  const [photoIndex, setPhotoIndex] = useState(0);
  const [viewer, setViewer] = useState(false);
  const [viewKind, setViewKind] = useState<'listing' | 'owner'>('listing');
  const [reviews, setReviews] = useState<ApartmentReview[]>([]);
  const [amenityOpen, setAmenityOpen] = useState(false);
  const carouselRef = useRef<ScrollView>(null);
  const pageScrollRef = useRef<ScrollView>(null);
  const reviewsY = useRef(0);
  const wasViewer = useRef(false);
  const copy = { textAlign, writingDirection };
  const photos = apartment?.photos?.filter(Boolean) ?? [];
  const myReview = reviews.find((item) => item.student_id === profile?.id) ?? null;

  useEffect(() => {
    if (!apartment?.id) {
      setReviews([]);
      return;
    }
    let active = true;
    void loadApartmentReviews(apartment.id)
      .then((next) => {
        if (active) setReviews(next);
      })
      .catch(() => {
        if (active) setReviews([]);
      });
    return () => {
      active = false;
    };
  }, [apartment?.id]);

  useEffect(() => {
    if (wasViewer.current && !viewer) {
      carouselRef.current?.scrollTo({ x: photoIndex * PHOTO_WIDTH, animated: false });
    }
    wasViewer.current = viewer;
  }, [viewer, photoIndex]);

  useEffect(() => {
    if (!focusReviews || !apartment?.id) return;
    const timer = setTimeout(() => {
      pageScrollRef.current?.scrollTo({ y: Math.max(0, reviewsY.current - 12), animated: true });
    }, 350);
    return () => clearTimeout(timer);
  }, [focusReviews, apartment?.id, reviews.length]);

  const onPhotosScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / PHOTO_WIDTH);
    if (next !== photoIndex) setPhotoIndex(next);
  };

  const openPhoto = (next: number) => {
    setViewKind('listing');
    setPhotoIndex(next);
    setViewer(true);
  };

  if (!apartment) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
        <ChromeBar back compactBack />
        <View style={styles.center}>
          {missing ? (
            <Text style={[styles.muted, copy, { color: colors.textMuted }]}>{t('listing.notFound')}</Text>
          ) : (
            <ActivityIndicator color={colors.primary} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const city = localizedName(apartment.cities, i18n.language);
  const offer = readOffer(apartment.amenities);
  const placeRows = [
    offer.area ? [t('offer.area'), offer.area] : null,
    offer.street ? [t('offer.streetName'), offer.street] : null,
    offer.housing ? [t('offer.housingLabel'), t(`offer.housing.${offer.housing}`)] : null,
    offer.furnish ? [t('offer.furnishLabel'), t(`offer.furnish.${offer.furnish}`)] : null,
    offer.condition ? [t('offer.conditionLabel'), t(`offer.condition.${offer.condition}`)] : null,
    offer.availableFrom ? [t('offer.availableLabel'), offer.availableFrom] : null,
    offer.minStay ? [t('offer.minStayLabel'), t('offer.minStay', { count: offer.minStay })] : null,
    offer.occupants
      ? [
          t('offer.occupantsLabel'),
          Number(offer.occupants) === 2 ? t('offer.occupantsTwo') : t('offer.occupants', { count: offer.occupants }),
        ]
      : null,
  ].filter((row): row is [string, string] => row != null);
  const billRows = [
    offer.water ? [t('offer.water'), t(`offer.billMode.${offer.water}`)] : null,
    offer.power ? [t('offer.power'), t(`offer.billMode.${offer.power}`)] : null,
    offer.net ? [t('offer.internet'), t(`offer.billMode.${offer.net}`)] : null,
    offer.deposit ? [t('offer.depositLabel'), `₪${offer.deposit}`] : null,
  ].filter((row): row is [string, string] => row != null);
  const shareListing = async () => {
    try {
      const link = listingShareUrl(apartment.id);
      await Share.share({
        message: t('listing.shareMessage', {
          title: localizedTitle(apartment, i18n.language),
          city: city || t('listing.location'),
          price: formatIls(apartment.price_month, lang),
          name: t('appName'),
          link,
        }),
        url: link,
      });
    } catch {
      // user dismissed the sheet
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ChromeBar
        back
        compactBack
        extra={
          <View style={styles.chromeActions}>
            <Pressable
              onPress={() => void shareListing()}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('listing.share')}
              style={[styles.heartBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="share-outline" size={20} color={colors.primary} />
            </Pressable>
            {preview || !onToggleSave ? null : (
              <Pressable
                onPress={onToggleSave}
                disabled={saving}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={saved ? t('listing.saved') : t('listing.save')}
                style={[styles.heartBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name={saved ? 'heart' : 'heart-outline'} size={22} color={saved ? colors.danger : colors.primary} />
              </Pressable>
            )}
          </View>
        }
      />
      <ScrollView
        ref={pageScrollRef}
        contentContainerStyle={styles.content}
        bounces
        alwaysBounceVertical={Boolean(onRefresh)}
        overScrollMode={onRefresh ? 'always' : 'auto'}
        nestedScrollEnabled
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          ) : undefined
        }
      >
        {preview ? (
          <View style={[styles.previewBanner, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}>
            <Ionicons name="eye-outline" size={18} color={colors.primaryDark} />
            <Text style={[styles.previewText, copy, { color: colors.primaryDark }]}>{t('owner.previewHint')}</Text>
          </View>
        ) : null}

        <View style={[styles.hero, { backgroundColor: colors.surface, borderColor: colors.border, shadowColor: colors.text }]}>
          {photos.length > 0 ? (
            <ScrollView
              ref={carouselRef}
              horizontal
              pagingEnabled
              style={styles.ltr}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={onPhotosScroll}
            >
              {photos.map((uri, index) => (
                <Pressable
                  key={uri}
                  onPress={() => openPhoto(index)}
                  accessibilityRole="button"
                  accessibilityLabel={t('listing.viewPhoto')}
                >
                  <Image
                    source={{ uri }}
                    style={[styles.cover, { width: PHOTO_WIDTH, backgroundColor: colors.surfaceMuted }]}
                    contentFit="cover"
                  />
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <View style={[styles.cover, styles.coverFallback, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="home" size={40} color={colors.primary} />
            </View>
          )}
          <View style={[styles.pricePill, isRtl ? styles.pillStart : styles.pillEnd, { backgroundColor: colors.primary }]}>
            <Text style={[styles.pricePillText, { color: colors.white }]}>
              {formatIls(apartment.price_month, lang)} / {t('common.perMonth')}
            </Text>
          </View>
          {photos.length > 0 ? (
            <View
              style={[
                styles.countPill,
                isRtl ? styles.pillEnd : styles.pillStart,
                { backgroundColor: 'rgba(28, 36, 30, 0.72)' },
              ]}
            >
              <Text style={[styles.pricePillText, { color: colors.white }]}>
                {t('listing.photoIndex', { current: photoIndex + 1, total: photos.length })}
              </Text>
            </View>
          ) : null}
          {photos.length > 1 ? (
            <View style={styles.dots}>
              {photos.map((uri, index) => (
                <View
                  key={uri}
                  style={[
                    styles.dot,
                    { backgroundColor: index === photoIndex ? colors.white : 'rgba(255,255,255,0.45)' },
                    index === photoIndex && styles.dotOn,
                  ]}
                />
              ))}
            </View>
          ) : null}
        </View>

        <Text style={[styles.title, copy, { color: colors.text }]}>{localizedTitle(apartment, i18n.language)}</Text>
        {city ? (
          <View style={[styles.cityRow, { justifyContent: isRtl ? 'flex-end' : 'flex-start' }]}>
            <Ionicons name="location-outline" size={16} color={colors.primary} />
            <Text style={[styles.city, copy, { color: colors.textMuted }]}>{city}</Text>
          </View>
        ) : null}

        <View style={[styles.facts, { justifyContent: isRtl ? 'flex-end' : 'flex-start' }]}>
          {listingPlaceLine(apartment, t) ? (
            <Fact icon="business-outline" text={listingPlaceLine(apartment, t)} />
          ) : null}
          <Fact icon="bed-outline" text={t('listing.roomsBaths', { rooms: apartment.rooms, baths: apartment.bathrooms })} />
          {apartment.area_m2 ? <Fact icon="resize-outline" text={t('listing.area', { area: apartment.area_m2 })} /> : null}
          <Fact icon="people-circle-outline" text={t('listing.fitsPeople', { count: MAX_OCCUPANTS })} />
          <Fact icon="people-outline" text={t(`gender.${apartment.gender_policy}`)} warn={mismatch} />
          {distance != null ? <Fact icon="navigate-outline" text={formatKm(distance, lang, distancePlace)} /> : null}
          {(apartment.review_count ?? reviews.length) > 0 ? (
            <View style={[styles.fact, { backgroundColor: colors.surfaceMuted }]}>
              <StarRow value={apartment.review_avg ?? 0} size={13} />
              <Text style={[styles.factText, { color: colors.text }]}>
                {(apartment.review_avg ?? 0).toFixed(1)}
              </Text>
            </View>
          ) : null}
        </View>
        {mismatch && !preview && !bookGate ? (
          <Text style={[styles.warn, copy, { color: colors.danger }]}>{t('listing.genderMismatch')}</Text>
        ) : null}

        {placeRows.length > 0 ? (
          <Card>
            <SectionHead icon="home-outline" title={t('offer.placeCard')} />
            {placeRows.map(([label, value]) => (
              <Detail key={label} label={label} value={value} />
            ))}
          </Card>
        ) : null}

        {billRows.length > 0 ? (
          <Card>
            <SectionHead icon="cash-outline" title={t('offer.moneyCard')} />
            {billRows.map(([label, value]) => (
              <Detail key={label} label={label} value={value} />
            ))}
          </Card>
        ) : null}

        {offer.video.startsWith('http') ? (
          <Card>
            <SectionHead icon="videocam-outline" title={t('offer.videoTitle')} />
            <ListingVideo uri={offer.video} />
          </Card>
        ) : null}

        {localizedDescription(apartment, i18n.language) ? (
          <Card>
            <SectionHead icon="document-text-outline" title={t('listing.details')} />
            <Text style={[styles.body, copy, { color: colors.text }]}>{localizedDescription(apartment, i18n.language)}</Text>
          </Card>
        ) : null}

        {localizedPair(apartment.house_rules_ar, apartment.house_rules_en, i18n.language) ? (
          <Card>
            <SectionHead icon="clipboard-outline" title={t('listing.houseRules')} />
            <Text style={[styles.body, copy, { color: colors.textMuted }]}>{t('listing.stayPublicHint')}</Text>
            <Text style={[styles.body, copy, { color: colors.text }]}>
              {localizedPair(apartment.house_rules_ar, apartment.house_rules_en, i18n.language)}
            </Text>
          </Card>
        ) : null}

        {localizedPair(apartment.check_in_notes_ar, apartment.check_in_notes_en, i18n.language) ? (
          <Card>
            <SectionHead icon="key-outline" title={t('listing.checkIn')} />
            {!localizedPair(apartment.house_rules_ar, apartment.house_rules_en, i18n.language) ? (
              <Text style={[styles.body, copy, { color: colors.textMuted }]}>{t('listing.stayPublicHint')}</Text>
            ) : null}
            <Text style={[styles.body, copy, { color: colors.text }]}>
              {localizedPair(apartment.check_in_notes_ar, apartment.check_in_notes_en, i18n.language)}
            </Text>
          </Card>
        ) : null}

        <Card>
          <View style={[styles.mapsRow, row]}>
            <Ionicons
              name={distancePlace === 'city' ? 'location-outline' : 'school-outline'}
              size={16}
              color={colors.primary}
            />
            <Text style={[styles.mapsCopy, copy, { color: colors.text }]} numberOfLines={2}>
              {distancePlace === 'city'
                ? city || t('listing.location')
                : university
                  ? localizedName(university, i18n.language)
                  : t('listing.location')}
              {distance != null ? ` · ${formatKm(distance, lang, distancePlace)}` : ''}
            </Text>
            <Button
              title={t('common.openMaps')}
              variant="ghost"
              compact
              pill
              onPress={() => Linking.openURL(mapsUrl(apartment.lat, apartment.lng, localizedTitle(apartment, i18n.language)))}
            />
          </View>
        </Card>

        <Card>
          <SectionHead icon="sparkles-outline" title={t('listing.amenities')} />
          {publicAmenities(apartment.amenities).length === 0 ? (
            <Text style={[styles.muted, copy, { color: colors.textMuted }]}>{t('listing.noAmenities')}</Text>
          ) : (
            <>
              <View style={[styles.facts, { justifyContent: isRtl ? 'flex-end' : 'flex-start' }]}>
                {(amenityOpen ? publicAmenities(apartment.amenities) : publicAmenities(apartment.amenities).slice(0, 4)).map((item) => (
                  <View key={item} style={[styles.fact, { backgroundColor: colors.primarySoft }]}>
                    <Text style={[styles.factText, { color: colors.primaryDark }]}>{t(`amenities.${item}`)}</Text>
                  </View>
                ))}
              </View>
              {publicAmenities(apartment.amenities).length > 4 ? (
                <Button
                  title={amenityOpen ? t('listing.hideAmenities') : t('listing.moreAmenities', { count: publicAmenities(apartment.amenities).length - 4 })}
                  variant="ghost"
                  compact
                  pill
                  onPress={() => setAmenityOpen((open) => !open)}
                />
              ) : null}
            </>
          )}
        </Card>

        <OwnerSeenCard
          title={t('listing.owner')}
          name={displayName(apartment.profiles, i18n.language) || t('listing.owner')}
          avatarUrl={apartment.profiles?.avatar_url ?? null}
          verifyStatus={apartment.profiles?.id_verify_status}
          verifyRole="owner"
          bio={apartment.profiles?.bio}
          lines={ownerPublicLines(apartment.profiles, t, {
            cityName: localizedName(
              cities.find((item) => item.id === apartment.profiles?.city_id),
              i18n.language,
            ),
            today,
            buildings: apartment.building_name ? [apartment.building_name] : [],
          })}
          onViewPhoto={
            apartment.profiles?.avatar_url
              ? () => {
                  setViewKind('owner');
                  setViewer(true);
                }
              : undefined
          }
        />
        <View
          onLayout={(event) => {
            reviewsY.current = event.nativeEvent.layout.y;
          }}
        >
          {myReview ? (
            <Card>
              <SectionHead icon="star" title={t('listing.yourReview')} />
              <StarRow value={myReview.stars} />
              <Text style={[styles.body, copy, { color: colors.text }]}>{myReview.note}</Text>
            </Card>
          ) : null}
          <ListingReviews
            reviews={reviews}
            average={apartment.review_avg}
            count={apartment.review_count}
            asAdmin={asAdmin}
            ownerApartmentIds={
              profile?.role === 'owner' && profile.id === apartment.owner_id ? [apartment.id] : undefined
            }
            onChanged={() => {
              if (!apartment?.id) return;
              void loadApartmentReviews(apartment.id).then(setReviews).catch(() => setReviews([]));
              onRefresh?.();
            }}
          />
        </View>
        {children}
      </ScrollView>

      <PhotoViewer
        photos={viewKind === 'owner' && apartment.profiles?.avatar_url ? [apartment.profiles.avatar_url] : photos}
        index={viewKind === 'owner' ? 0 : photoIndex}
        visible={viewer}
        onIndexChange={(next) => {
          if (viewKind === 'listing') setPhotoIndex(next);
        }}
        onClose={() => {
          setViewer(false);
          setViewKind('listing');
        }}
      />

      {preview ? null : (
        <SafeAreaView edges={['bottom']} style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          {bookGate ? (
            <Pressable
              onPress={onBook}
              style={[
                styles.gate,
                row,
                {
                  backgroundColor: bookGate.kind === 'gender' ? colors.dangerSoft : colors.warningSoft,
                  borderColor: bookGate.kind === 'gender' ? colors.danger : colors.warning,
                },
              ]}
            >
              <Ionicons
                name={
                  bookGate.kind === 'profile'
                    ? 'person-outline'
                    : bookGate.kind === 'review'
                      ? 'star-outline'
                      : bookGate.kind === 'stay' || bookGate.kind === 'mine'
                        ? 'home-outline'
                        : bookGate.kind === 'occupied'
                          ? 'calendar-outline'
                          : 'warning-outline'
                }
                size={18}
                color={bookGate.kind === 'gender' ? colors.danger : colors.warning}
              />
              <View style={styles.gateCopy}>
                <Text
                  style={[
                    styles.gateTitle,
                    copy,
                    { color: bookGate.kind === 'gender' ? colors.danger : colors.text },
                  ]}
                >
                  {bookGate.title}
                </Text>
                <Text style={[styles.gateBody, copy, { color: colors.textMuted }]}>{bookGate.body}</Text>
              </View>
              {bookGate.kind === 'gender' ? (
                <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.danger} />
              ) : (
                <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.warning} />
              )}
            </Pressable>
          ) : null}
          <View style={styles.footerPriceRow}>
            <Text style={[styles.footerPrice, { color: colors.primary }]}>{formatIls(apartment.price_month, lang)}</Text>
            <Text style={[styles.footerPer, { color: colors.textMuted }]}>/ {t('common.perMonth')}</Text>
          </View>
          <View style={[styles.actions, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <View style={styles.action}>
              <Button
                title={signedIn ? t('listing.chat') : t('listing.chatGuest')}
                variant="secondary"
                onPress={onChat}
                loading={busy}
                pill
              />
            </View>
            <View style={styles.action}>
              <Button
                title={
                  !signedIn
                    ? t('listing.bookGuest')
                    : bookGate?.kind === 'profile'
                      ? t('booking.needProfile')
                      : bookGate?.kind === 'review'
                        ? t('review.goWrite')
                        : bookGate?.kind === 'stay'
                      ? t('booking.myBookings')
                      : bookGate?.kind === 'mine'
                        ? t('listing.viewStay')
                        : bookGate?.kind === 'gender'
                            ? t('booking.findPlace')
                            : t('listing.book')
                }
                onPress={onBook}
                pill
              />
            </View>
          </View>
        </SafeAreaView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  chromeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heartBtn: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 24 },
  previewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  previewText: { flex: 1, minWidth: 0, fontSize: 13, fontFamily: 'Cairo_600SemiBold' },
  hero: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    ...elevation.card,
  },
  cover: { height: 200 },
  coverFallback: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  ltr: { direction: 'ltr' },
  pricePill: {
    position: 'absolute',
    top: 14,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  countPill: {
    position: 'absolute',
    top: 14,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillStart: { start: 14 },
  pillEnd: { end: 14 },
  pricePillText: { fontSize: 13, fontWeight: '800', fontFamily: 'Cairo_700Bold' },
  dots: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotOn: { width: 16 },
  title: { fontSize: 22, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold' },
  cityRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -8 },
  city: { fontSize: 14, fontFamily: 'Cairo_400Regular' },
  muted: { fontFamily: 'Cairo_400Regular' },
  body: { fontSize: 16, lineHeight: 24, fontFamily: 'Cairo_400Regular' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  fact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  factText: { fontSize: 12, fontWeight: '700', fontFamily: 'Cairo_700Bold' },
  detail: {
    gap: 2,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detailLabel: { fontSize: 12, fontFamily: 'Cairo_600SemiBold' },
  detailValue: { fontSize: 16, lineHeight: 22, fontFamily: 'Cairo_700Bold' },
  mapsRow: { alignItems: 'center', gap: 8 },
  mapsCopy: { flex: 1, minWidth: 0, fontSize: 13, fontFamily: 'Cairo_600SemiBold' },
  warn: { fontFamily: 'Cairo_600SemiBold', fontSize: 14 },
  gate: {
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  gateCopy: { flex: 1, minWidth: 0, gap: 2 },
  gateTitle: { fontSize: 13, fontFamily: 'Cairo_800ExtraBold' },
  gateBody: { fontSize: 12, lineHeight: 16, fontFamily: 'Cairo_400Regular' },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    ...elevation.toast,
    shadowOffset: { width: 0, height: -4 },
  },
  footerPriceRow: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginBottom: 8,
  },
  footerPrice: { fontSize: 22, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold' },
  footerPer: { fontSize: 13, fontFamily: 'Cairo_400Regular' },
  actions: { gap: 8 },
  action: { flex: 1 },
});
