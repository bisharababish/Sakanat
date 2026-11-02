import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AuthCard } from '@/components/auth/AuthCard';
import { AuthHeading } from '@/components/auth/AuthHeading';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { NameField } from '@/components/profile/NameField';
import { PasswordChecks } from '@/components/auth/PasswordChecks';
import { LegalAcceptRow, LegalDocModal } from '@/components/LegalDocModal';
import { Button } from '@/components/ui/Button';
import { FilterPills } from '@/components/ui/FilterPills';
import { Input } from '@/components/ui/Input';
import { PhoneField } from '@/components/ui/PhoneField';
import { SearchSelect } from '@/components/ui/SearchSelect';
import { Select } from '@/components/ui/Select';
import { useCatalog } from '@/src/hooks/useCatalog';
import { useLayout } from '@/src/hooks/useLayout';
import { useAuth } from '@/src/lib/auth';
import { authErrorMessage, isEmailTakenError } from '@/src/lib/authErrors';
import { localizedName } from '@/src/lib/format';
import { cleanName, isValidArabicName, isValidEnglishName } from '@/src/lib/name';
import { isPasswordValid } from '@/src/lib/password';
import { sanitizeEmail, studentEmailError, formatEmailDomains, universityMatchingEmail } from '@/src/lib/eduEmail';
import { toE164, type PhoneRegion } from '@/src/lib/phone';
import { useColors } from '@/src/theme/ThemeProvider';
import type { PersonGender, PublicSignupRole } from '@/src/types/database';

export default function RegisterScreen() {
  const { t, i18n } = useTranslation();
  const { rtlText, row } = useLayout();
  const colors = useColors();
  const { signUp } = useAuth();
  const { cities, universities } = useCatalog();
  const [step, setStep] = useState<1 | 2>(1);
  const [kind, setKind] = useState<PublicSignupRole>('student');
  const [fullNameEn, setFullNameEn] = useState('');
  const [fullNameAr, setFullNameAr] = useState('');
  const [phoneRegion, setPhoneRegion] = useState<PhoneRegion>('ps');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cityId, setCityId] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [gender, setGender] = useState<PersonGender | ''>('');
  const [accepted, setAccepted] = useState(false);
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const lang = i18n.language;
  const isStudent = kind === 'student';

  const cityOptions = useMemo(
    () => cities.map((city) => ({ value: city.id, label: localizedName(city, lang) })),
    [cities, lang],
  );
  const universityOptions = useMemo(
    () =>
      universities.map((item) => ({
        value: item.id,
        label: item.cities
          ? `${localizedName(item, lang)} — ${localizedName(item.cities, lang)}`
          : localizedName(item, lang),
      })),
    [universities, lang],
  );
  const universityDomains = useMemo(
    () => formatEmailDomains(universities.find((item) => item.id === universityId)?.email_domains),
    [universities, universityId],
  );
  const studentEmailHint = t('auth.studentEmailHint');

  const pickKind = (next: PublicSignupRole) => {
    setKind(next);
    setError('');
    if (next === 'renter') setUniversityId('');
  };

  const goNext = () => {
    setError('');
    const missingUniversity = isStudent && !universityId;
    if (!fullNameEn || !fullNameAr || !gender || !phoneLocal.trim() || !cityId || missingUniversity) {
      setError(t('auth.missingFields'));
      return;
    }
    if (!isValidEnglishName(fullNameEn)) {
      setError(t('auth.invalidNameEn'));
      return;
    }
    if (!isValidArabicName(fullNameAr)) {
      setError(t('auth.invalidNameAr'));
      return;
    }
    const cleanPhone = toE164(phoneRegion, phoneLocal);
    if (!cleanPhone) {
      setError(t('phone.invalid'));
      return;
    }
    setStep(2);
  };

  const onSubmit = async () => {
    setError('');
    const missingUniversity = isStudent && !universityId;
    if (!fullNameEn || !fullNameAr || !email || !password || !confirmPassword || !gender || !phoneLocal.trim() || !cityId || missingUniversity) {
      setError(t('auth.missingFields'));
      return;
    }
    if (!isValidEnglishName(fullNameEn)) {
      setError(t('auth.invalidNameEn'));
      return;
    }
    if (!isValidArabicName(fullNameAr)) {
      setError(t('auth.invalidNameAr'));
      return;
    }
    if (isStudent) {
      const emailIssue = studentEmailError(email);
      if (emailIssue) {
        setError(t(`auth.${emailIssue}`));
        return;
      }
    }
    if (!isPasswordValid(password, confirmPassword)) {
      setError(t('auth.weakPassword'));
      return;
    }
    if (!accepted) {
      setError(t('auth.mustAccept'));
      return;
    }
    const cleanPhone = toE164(phoneRegion, phoneLocal);
    if (!cleanPhone) {
      setError(t('phone.invalid'));
      return;
    }
    const cleanEmail = sanitizeEmail(email);
    const matchedUniversity = isStudent ? universityMatchingEmail(cleanEmail, universities) : undefined;
    setLoading(true);
    try {
      const result = await signUp({
        email: cleanEmail,
        password,
        fullName: cleanName(fullNameAr),
        fullNameEn: cleanName(fullNameEn),
        phone: cleanPhone,
        role: kind,
        cityId,
        universityId: isStudent ? (matchedUniversity?.id ?? universityId) : undefined,
        universityDomains: isStudent ? universityDomains : undefined,
        gender,
        language: lang.startsWith('ar') ? 'ar' : 'en',
      });
      if (result === 'verify') {
        router.replace({ pathname: '/(auth)/verify-email', params: { email: sanitizeEmail(email) } });
      }
    } catch (err) {
      if (isEmailTakenError(err)) {
        router.replace({
          pathname: '/(auth)/verify-email',
          params: { email: sanitizeEmail(email), reason: 'exists' },
        });
        return;
      }
      setError(authErrorMessage(err, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScreen
      back
      onBack={
        step === 2
          ? () => {
              setError('');
              setStep(1);
            }
          : undefined
      }
      center={false}
      footer={
        <>
          {step === 1 ? (
            <Button title={t('common.next')} onPress={goNext} pill compact />
          ) : (
            <Button title={t('auth.register')} onPress={() => void onSubmit()} loading={loading} pill compact />
          )}
          {step === 2 ? (
            <Button
              title={t('common.previous')}
              variant="secondary"
              onPress={() => {
                setError('');
                setStep(1);
              }}
              pill
              compact
            />
          ) : null}
          <Pressable onPress={() => router.push('/(auth)/login')} style={styles.footer}>
            <Text style={[styles.footerText, rtlText, { color: colors.textMuted }]}>
              {t('auth.hasAccount')} <Text style={[styles.link, { color: colors.primary }]}>{t('auth.login')}</Text>
            </Text>
          </Pressable>
        </>
      }
    >
      <AuthCard dense>
        <AuthHeading
          dense
          title={t('auth.registerTitle')}
          hint={step === 1 ? t('auth.registerHint') : undefined}
        />
        {step === 1 ? (
          <>
            <View style={styles.pickers}>
              <View style={styles.pickerBlock}>
                <Text style={[styles.label, rtlText, { color: colors.text }]}>{t('auth.chooseRole')}</Text>
                <FilterPills
                  compact
                  stretch
                  leadOnRight
                  value={kind}
                  onChange={pickKind}
                  items={[
                    { value: 'student', label: t('auth.accountStudent') },
                    { value: 'renter', label: t('auth.accountRenter') },
                  ]}
                />
                <Text style={[styles.roleHint, rtlText, { color: colors.textMuted }]}>
                  {isStudent ? t('auth.studentHint') : t('auth.renterHint')}
                </Text>
              </View>
              <View style={styles.pickerBlock}>
                <Text style={[styles.label, rtlText, { color: colors.text }]}>{t('profile.gender')}</Text>
                <FilterPills
                  compact
                  stretch
                  value={gender}
                  onChange={setGender}
                  items={[
                    { value: 'male', label: t('profile.male') },
                    { value: 'female', label: t('profile.female') },
                  ]}
                />
              </View>
            </View>
            <NameField
              compact
              label={t('common.nameEn')}
              value={fullNameEn}
              onChangeText={setFullNameEn}
              script="en"
              soft
            />
            <NameField
              compact
              label={t('common.nameAr')}
              value={fullNameAr}
              onChangeText={setFullNameAr}
              script="ar"
              soft
            />
            <PhoneField
              compact
              label={t('common.phone')}
              region={phoneRegion}
              local={phoneLocal}
              onRegionChange={setPhoneRegion}
              onLocalChange={setPhoneLocal}
              soft
            />
            <Select
              dense
              label={t('auth.homeCity')}
              value={cityId}
              placeholder={t('common.select')}
              options={cityOptions}
              onChange={setCityId}
              soft
            />
            {isStudent ? (
              <SearchSelect
                dense
                label={t('auth.studyUniversity')}
                value={universityId}
                placeholder={t('common.select')}
                options={universityOptions}
                onChange={setUniversityId}
              />
            ) : null}
          </>
        ) : (
          <>
            <Text style={[styles.roleHint, rtlText, { color: colors.textMuted }]}>{t('auth.registerStep2')}</Text>
            <Input
              compact
              label={isStudent ? t('auth.studentEmail') : t('common.email')}
              value={email}
              onChangeText={(next) => {
                setEmail(next);
                if (!isStudent) return;
                const match = universityMatchingEmail(sanitizeEmail(next), universities);
                if (match?.id) setUniversityId(match.id);
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              ltr
              hint={isStudent ? studentEmailHint : t('auth.renterEmailHint')}
              soft
              wrap
            />
            <Input compact label={t('common.password')} value={password} onChangeText={setPassword} secureTextEntry ltr soft />
            <Input
              compact
              label={t('profile.confirmPassword')}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              ltr
              soft
            />
            <PasswordChecks password={password} confirm={confirmPassword} />
            <LegalAcceptRow accepted={accepted} onToggle={() => setAccepted((value) => !value)} onOpen={setLegal} />
            <View style={[styles.lockRow, row]}>
              <Ionicons name="lock-closed" size={12} color={colors.primary} />
              <Text style={[styles.lock, { color: colors.textMuted }]}>{t('auth.secureNote')}</Text>
            </View>
          </>
        )}
        {error ? <Text style={[styles.error, rtlText, { color: colors.danger }]}>{error}</Text> : null}
      </AuthCard>
      <LegalDocModal kind={legal} onClose={() => setLegal(null)} />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  pickers: { gap: 10 },
  pickerBlock: { gap: 6 },
  label: { fontWeight: '700', fontFamily: 'Cairo_700Bold', fontSize: 12 },
  roleHint: { fontSize: 11, fontFamily: 'Cairo_400Regular', lineHeight: 15, marginTop: -2 },
  error: { fontWeight: '600', fontFamily: 'Cairo_600SemiBold', fontSize: 12 },
  lockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  lock: { fontSize: 11, fontFamily: 'Cairo_400Regular' },
  footer: { alignItems: 'center', paddingVertical: 2 },
  footerText: { fontSize: 13, fontFamily: 'Cairo_400Regular', textAlign: 'center' },
  link: { fontWeight: '800', fontFamily: 'Cairo_700Bold' },
});

