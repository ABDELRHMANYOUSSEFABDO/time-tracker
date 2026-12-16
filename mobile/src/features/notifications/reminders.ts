import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Shift, Today } from '@/core/api/types';
import { formatTime } from '@/core/time/format';
import { translate } from '@/i18n/I18nProvider';

/**
 * Local reminders (work offline and in Expo Go):
 *   • 15 min before each upcoming shift
 *   • when the next break becomes due while clocked in
 * Re-synced whenever the clock data changes; idempotent.
 */
const SHIFT_LEAD_MIN = 15;
const CHANNEL = 'reminders';
let configured = false;
let lastSignature = '';

async function ensureReady(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!configured) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Shift & break reminders',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    configured = true;
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function syncReminders(today: Today, upcoming: Shift[], serverSkewMs: number) {
  const now = Date.now() + serverSkewMs;
  const plans: { id: string; at: number; title: string; body: string }[] = [];

  for (const s of upcoming) {
    const at = new Date(s.plannedStart).getTime() - SHIFT_LEAD_MIN * 60_000;
    if (at > now && s.status === 'scheduled') {
      plans.push({
        id: `shift-${s.id}`,
        at,
        title: translate('nShiftSoon'),
        body: `${formatTime(s.plannedStart)} – ${formatTime(s.plannedEnd)}${s.location ? ` · ${s.location}` : ''}`,
      });
    }
  }

  const next = today.breakStatus?.next;
  if (today.openEntry && !today.openEntry.live.onBreak && next && next.inMinutes > 0) {
    plans.push({
      id: 'break-due',
      at: now + next.inMinutes * 60_000,
      title: translate('nBreakTitle'),
      body: translate('nBreakBody', { minutes: next.requiredMinutes }),
    });
  }

  const signature = plans.map((p) => `${p.id}@${Math.round(p.at / 60_000)}`).join('|');
  if (signature === lastSignature) return;
  if (!(await ensureReady())) return;
  lastSignature = signature;

  await Notifications.cancelAllScheduledNotificationsAsync();
  await Promise.all(
    plans.slice(0, 40).map((p) =>
      Notifications.scheduleNotificationAsync({
        identifier: p.id,
        content: { title: p.title, body: p.body },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(p.at - serverSkewMs),
          channelId: CHANNEL,
        },
      }),
    ),
  );
}

export async function cancelReminders() {
  lastSignature = '';
  if (Platform.OS !== 'web') await Notifications.cancelAllScheduledNotificationsAsync();
}
