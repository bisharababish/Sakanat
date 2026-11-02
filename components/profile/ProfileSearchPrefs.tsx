import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { SectionHead } from '@/components/profile/SectionHead';
import { Card } from '@/components/ui/Card';
import { DateField } from '@/components/ui/DateField';
import { FilterPills } from '@/components/ui/FilterPills';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { peopleCountLabel } from '@/src/lib/format';
import { useLayout } from '@/src/hooks/useLayout';
import { alert } from '@/src/lib/notice';
import { supabase } from '@/src/lib/supabase';
import { spacing } from '@/src/theme/colors';
import { useColors } from '@/src/theme/ThemeProvider';
import type { GenderPolicy, Profile } from '@/src/types/database';

const LEASE_MONTHS = [1, 2, 3, 4, 6, 9, 12];

type Props = {
  profile: Profile;
  onSaved: () => void | Promise<void>;
};

export function ProfileSearchPrefs({ profile, onSaved }: Props) {
  const { t } = useTranslation();
  const { rtlText } = useLayout();
  const colors = useColors();
  const [budget, setBudget] = useState(profile.pref_budget_max != null ? String(Math.round(Number(profile.pref_budget_max))) : '');
  const [gender, setGender] = useState<GenderPolicy | 'any'>(profile.pref_gender_policy ?? 'any');
  const [moveIn, setMoveIn] = useState(profile.pref_move_in ?? '');
  const [occupants, setOccupants] = useState(profile.pref_occupants != null ? String(profile.pref_occupants) : '');
  const [lease, setLease] = useState(profile.pref_lease_months != null ? String(profile.pref_lease_months) : '');

  useEffect(() => {
    setBudget(profile.pref_budget_max != null ? String(Math.round(Number(profile.pref_budget_max))) : '');
    setGender(profile.pref_gender_policy ?? 'any');
    setMoveIn(profile.pref_move_in ?? '');
    setOccupants(profile.pref_occupants != null ? String(profile.pref_occupants) : '');
    setLease(profile.pref_lease_months != null ? String(profile.pref_lease_months) : '');
  }, [
    profile.id,
    profile.pref_budget_max,
    profile.pref_gender_policy,
    profile.pref_move_in,
    profile.pref_occupants,
    profile.pref_lease_months,
  ]);

  const persist = async (patch: Record<string, unknown>, revert: () => void) => {
    try {
      const { error } = await supabase.from('profiles').update(patch).eq('id', profile.id);
      if (error) throw error;
      await onSaved();
    } catch (err) {
      revert();
      alert(t('common.error'), err instanceof Error ? err.message : t('profile.settingsSaveFailed'));
    }
  };

  return (
    <Card>
      <View style={styles.stack}>
        <View style={styles.field}>
          <SectionHead icon="options-outline" title={t('profile.prefsTitle')} />
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('profile.prefsIntro')}</Text>
        </View>

        <Input
          label={t('profile.budgetMax')}
          value={budget}
          onChangeText={(next) => setBudget(next.replace(/[^\d]/g, '').slice(0, 6))}
          keyboardType="number-pad"
          placeholder={t('profile.budgetPlaceholder')}
          hint={t('search.maxPriceHint')}
          ltr
          onBlur={() => {
            const prev = profile.pref_budget_max != null ? String(Math.round(Number(profile.pref_budget_max))) : '';
            if (budget === prev) return;
            if (budget && !Number.isFinite(Number(budget))) {
              setBudget(prev);
              return;
            }
            void persist({ pref_budget_max: budget ? Number(budget) : null }, () => setBudget(prev));
          }}
        />

        {profile.role === 'student' ? (
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('profile.genderLockedSearch')}</Text>
        ) : (
          <View style={styles.field}>
            <Text style={[styles.denseLabel, rtlText, { color: colors.text }]}>{t('profile.houseGender')}</Text>
            <FilterPills
              value={gender === 'any' ? 'family' : gender}
              onChange={(next) => {
                const prev = gender;
                const stored = next === 'family' ? 'any' : next;
                setGender(stored);
                void persist({ pref_gender_policy: stored }, () => setGender(prev));
              }}
              items={[
                { value: 'female', label: t('gender.female') },
                { value: 'male', label: t('gender.male') },
                { value: 'family', label: t('search.families') },
              ]}
            />
          </View>
        )}

        <View style={styles.field}>
          <DateField kind="booking" label={t('profile.moveInPref')} value={moveIn} onChange={(next) => {
            const prev = moveIn;
            setMoveIn(next);
            void persist({ pref_move_in: next || null }, () => setMoveIn(prev));
          }} />
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('profile.prefsMoveInHint')}</Text>
        </View>

        <View style={styles.field}>
          <Select
            label={t('profile.roommateCount')}
            value={occupants}
            placeholder={t('common.select')}
            options={[
              { value: '', label: t('profile.prefAny') },
              { value: '1', label: peopleCountLabel(1, t) },
              { value: '2', label: peopleCountLabel(2, t) },
              { value: '3', label: peopleCountLabel(3, t) },
              { value: '4', label: peopleCountLabel(4, t) },
              { value: '5', label: peopleCountLabel(5, t) },
            ]}
            onChange={(next) => {
              const prev = occupants;
              setOccupants(next);
              void persist({ pref_occupants: next ? Number(next) : null }, () => setOccupants(prev));
            }}
            clearable
          />
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('profile.prefsOccupantsHint')}</Text>
        </View>

        <View style={styles.field}>
          <Select
            label={t('profile.leasePref')}
            value={lease}
            placeholder={t('common.select')}
            options={[
              { value: '', label: t('profile.prefAny') },
              ...LEASE_MONTHS.map((value) => ({
                value: String(value),
                label: `${value} ${value === 1 ? t('common.month') : t('common.months')}`,
              })),
            ]}
            onChange={(next) => {
              const prev = lease;
              setLease(next);
              void persist({ pref_lease_months: next ? Number(next) : null }, () => setLease(prev));
            }}
            clearable
          />
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]}>{t('profile.prefsLeaseHint')}</Text>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md, maxWidth: '100%' },
  field: { gap: spacing.xs, maxWidth: '100%' },
  denseLabel: { fontWeight: '700', fontSize: 13, fontFamily: 'Cairo_700Bold' },
  hint: { fontSize: 13, lineHeight: 19, fontFamily: 'Cairo_400Regular' },
});
