import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EnrichedEntry, EntryStatus } from '@/core/api/types';
import { formatDuration, formatLongDay, formatTime } from '@/core/time/format';
import { useI18n } from '@/i18n/I18nProvider';
import type { StringKey } from '@/i18n/strings';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Badge, Divider, Text, type Tone } from '@/ui';

export const STATUS: Record<EntryStatus, { label: StringKey; tone: Tone; icon: React.ComponentProps<typeof Ionicons>['name'] }> = {
  pending: { label: 'pending', tone: 'warning', icon: 'time-outline' },
  approved: { label: 'approved', tone: 'success', icon: 'checkmark-circle' },
  corrected: { label: 'corrected', tone: 'info', icon: 'create-outline' },
};

/** Bottom sheet with everything about one entry. */
export function EntrySheet({ entry, onClose }: { entry: EnrichedEntry | null; onClose: () => void }) {
  const t = useTheme();
  const s = useStyles();
  const { t: tr } = useI18n();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={!!entry} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel={tr('close')} />
      {entry ? (
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={s.grabber} />
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text variant="caption" color="textMuted">
                {formatLongDay(new Date(entry.clockIn))}
              </Text>
              <Text variant="monoStrong" tabular style={{ fontSize: 26, lineHeight: 32, marginTop: 2 }}>
                {formatTime(entry.clockIn)} → {entry.clockOut ? formatTime(entry.clockOut) : tr('now')}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={s.close} accessibilityRole="button" accessibilityLabel={tr('close')}>
              <Ionicons name="close" size={18} color={t.colors.text} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Badge tone={STATUS[entry.status].tone} icon={STATUS[entry.status].icon} label={tr(STATUS[entry.status].label)} />
            {entry.breakCompliant === false ? <Badge tone="danger" icon="cafe-outline" label={tr('shortBreak')} /> : null}
          </View>

          <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 0 }}>
            <View style={s.grid}>
              <Metric label={tr('legendWorked')} value={entry.clockOut ? formatDuration(entry.workedMinutes ?? 0) : tr('inProgress')} />
              <Metric label={tr('breaksTitle')} value={formatDuration(entry.breakMinutes ?? 0)} />
              <Metric label={tr('legendOvertime')} value={entry.overtimeMinutes ? `+${formatDuration(entry.overtimeMinutes)}` : '—'} />
              <Metric label={tr('legendLate')} value={entry.lateMinutes ? `${entry.lateMinutes}${tr('m')}` : '—'} tone={entry.lateMinutes ? 'danger' : undefined} />
            </View>

            {entry.shift ? (
              <Row icon="calendar-outline" label={tr('plannedShift')}>
                <Text variant="mono" tabular>
                  {formatTime(entry.shift.plannedStart)}–{formatTime(entry.shift.plannedEnd)}
                </Text>
              </Row>
            ) : null}
            <Divider />
            <Text variant="overline" color="textMuted" style={{ marginTop: 14, marginBottom: 6 }}>
              {tr('breaksTitle')}
            </Text>
            {entry.breaks.length === 0 ? (
              <Text variant="label" color="textSubtle">
                {tr('noBreaks')}
              </Text>
            ) : (
              entry.breaks.map((b) => (
                <View key={b.id} style={s.breakRow}>
                  <Ionicons name="cafe-outline" size={16} color={t.colors.warning} />
                  <Text variant="mono" tabular style={{ flex: 1 }}>
                    {formatTime(b.startAt)} → {b.endAt ? formatTime(b.endAt) : tr('now')}
                  </Text>
                  <Text variant="label" color="textMuted">
                    {formatDuration(((b.endAt ? Date.parse(b.endAt) : Date.now()) - Date.parse(b.startAt)) / 60_000)}
                  </Text>
                </View>
              ))
            )}
            {entry.correctionNote ? (
              <View style={s.note}>
                <Text variant="overline" color="info">
                  {tr('correctionNote')}
                </Text>
                <Text variant="body" style={{ marginTop: 4 }}>
                  {entry.correctionNote}
                </Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'danger' }) {
  const s = useStyles();
  return (
    <View style={s.metric}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text variant="monoStrong" tabular color={tone === 'danger' ? 'danger' : 'text'} style={{ fontSize: 18, marginTop: 2 }}>
        {value}
      </Text>
    </View>
  );
}

function Row({ icon, label, children }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 }}>
      <Ionicons name={icon} size={18} color={t.colors.textMuted} />
      <Text style={{ flex: 1 }} color="textMuted">
        {label}
      </Text>
      {children}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  backdrop: { flex: 1, backgroundColor: t.colors.overlay },
  sheet: {
    backgroundColor: t.colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.sm,
    gap: t.spacing.md,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.border, marginBottom: 4 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.md },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: t.colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: t.colors.surfaceMuted, borderRadius: 16, paddingVertical: 6, marginBottom: 4 },
  metric: { width: '50%', paddingHorizontal: 14, paddingVertical: 10 },
  breakRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  note: { marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: t.colors.infoMuted },
}));
