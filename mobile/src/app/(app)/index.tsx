import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { errorMessage } from '@/core/api/client';
import { formatLongDay, greeting } from '@/core/time/format';
import { useAuth } from '@/features/auth/AuthProvider';
import { useBreakToggle, useClockIn, useClockOut, useToday, type TodayData } from '@/features/clock/api';
import { BreakRulesCard, ClockHero, ClockSkeleton, PlannedVsActual, SessionsCard } from '@/features/clock/components';
import { assessBreaks, liveTotals, useNow } from '@/features/clock/live';
import { syncReminders } from '@/features/notifications/reminders';
import { useUpcomingShifts } from '@/features/shifts/api';
import { useI18n } from '@/i18n/I18nProvider';
import { Banner, ErrorState, Screen } from '@/ui';

export default function ClockScreen() {
  const { user } = useAuth();
  const { t } = useI18n();
  const today = useToday();
  const shifts = useUpcomingShifts();
  const [manualRefresh, setManualRefresh] = useState(false);

  // Keep local reminders in sync with the latest schedule / break state.
  useEffect(() => {
    if (today.data && shifts.data) syncReminders(today.data, shifts.data, today.data.skewMs).catch(() => undefined);
  }, [today.data, shifts.data]);

  const refresh = async () => {
    setManualRefresh(true);
    await Promise.all([today.refetch(), shifts.refetch()]);
    setManualRefresh(false);
  };

  const firstName = user?.name.split(' ')[0] ?? '';

  return (
    <Screen
      title={firstName ? t('greetingName', { greeting: greeting(), name: firstName }) : greeting()}
      subtitle={formatLongDay(new Date())}
      refreshing={manualRefresh}
      onRefresh={refresh}
    >
      {today.isPending ? (
        <ClockSkeleton />
      ) : today.isError ? (
        <ErrorState message={errorMessage(today.error)} onRetry={() => today.refetch()} retrying={today.isFetching} />
      ) : (
        <ClockContent today={today.data} />
      )}
    </Screen>
  );
}

function ClockContent({ today }: { today: TodayData }) {
  const { t } = useI18n();
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const breakToggle = useBreakToggle();
  const [celebrate, setCelebrate] = useState(0);
  const open = today.openEntry;
  const onBreak = open?.live.onBreak ?? false;

  const showError = (title: string) => (e: unknown) => Alert.alert(title, errorMessage(e));

  const handleClockIn = () =>
    clockIn.mutate(undefined, { onError: showError(t('couldntClockIn')), onSuccess: () => setCelebrate((n) => n + 1) });

  // The slide gesture is the confirmation — no extra dialog.
  const handleClockOut = () =>
    clockOut.mutate(undefined, {
      onError: showError(t('couldntClockOut')),
      onSuccess: ({ breakStatus }) => {
        if (breakStatus.state === 'required') {
          Alert.alert(t('breakRuleNotMet'), t('breakRequiredMsg', { required: breakStatus.requiredMinutes, missing: breakStatus.missingMinutes }));
        }
      },
    });

  function handleBreak() {
    if (!open) return;
    const running = open.breaks.find((b) => b.endAt === null);
    breakToggle.mutate(
      running && running.id !== 'optimistic' ? { action: 'end', breakId: running.id } : { action: 'start', entryId: open.id },
      { onError: showError(onBreak ? t('couldntEndBreak') : t('couldntStartBreak')) },
    );
  }

  return (
    <>
      <ClockHero
        today={today}
        celebrateKey={celebrate}
        clockInLoading={clockIn.isPending}
        clockOutLoading={clockOut.isPending}
        breakLoading={breakToggle.isPending}
        onClockIn={handleClockIn}
        onClockOut={handleClockOut}
        onToggleBreak={handleBreak}
      />
      <LiveBreakBanner today={today} />
      <PlannedVsActual today={today} />
      <SessionsCard entries={today.entries} />
      <BreakRulesCard rules={today.breakRules} />
      <View style={{ height: 8 }} />
    </>
  );
}

/** Re-evaluates the break rule every 15 s on the device between server refreshes. */
function LiveBreakBanner({ today }: { today: TodayData }) {
  const { t } = useI18n();
  const now = useNow(15_000);
  const open = today.openEntry;
  if (!open || open.live.onBreak) return null;
  const live = liveTotals(open.clockIn, open.breaks, now + today.skewMs);
  const status = assessBreaks(live.workedMs / 60_000, live.breakMs / 60_000, today.breakRules);
  if (status.state === 'ok') return null;
  return (
    <Banner
      tone={status.state === 'required' ? 'danger' : 'warning'}
      title={status.state === 'required' ? t('breakRequired') : t('breakDueSoon')}
      message={
        status.state === 'required'
          ? t('breakRequiredMsg', { required: status.requiredMinutes, missing: status.missingMinutes })
          : t('breakDueMsg', { required: status.next?.requiredMinutes ?? 0, minutes: status.next?.inMinutes ?? 0 })
      }
    />
  );
}
