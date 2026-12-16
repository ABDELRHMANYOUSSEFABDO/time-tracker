import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { api } from '@/core/api/client';
import type { Break, BreakStatus, Today, TimeEntry } from '@/core/api/types';
import { queryKeys } from '@/core/query';

/** `Today` plus the client↔server clock skew measured at fetch time. */
export interface TodayData extends Today {
  skewMs: number;
}

const fetchToday = async (): Promise<TodayData> => {
  const sentAt = Date.now();
  const data = await api.get<Today>('/time-entries/today');
  const receivedAt = Date.now();
  // Server time ≈ midpoint of the request; keeps the live timer honest on a wrong phone clock.
  return { ...data, skewMs: Date.parse(data.serverTime) - (sentAt + receivedAt) / 2 };
};

export function useToday() {
  return useQuery({
    queryKey: queryKeys.today,
    queryFn: fetchToday,
    refetchInterval: 60_000,
  });
}

function useInvalidateTime() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: queryKeys.today }), qc.invalidateQueries({ queryKey: queryKeys.history })]);
}

const success = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);

export function useClockIn() {
  const invalidate = useInvalidateTime();
  return useMutation({
    mutationFn: () => api.post<TimeEntry>('/time-entries/clock-in'),
    onSuccess: () => success(),
    onSettled: invalidate,
  });
}

export function useClockOut() {
  const invalidate = useInvalidateTime();
  return useMutation({
    mutationFn: () => api.post<{ entry: TimeEntry; breakStatus: BreakStatus }>('/time-entries/clock-out'),
    onSuccess: () => success(),
    onSettled: invalidate,
  });
}

/**
 * Breaks update the cache optimistically so the toggle feels instant;
 * the server response (or a rollback) reconciles it.
 */
export function useBreakToggle() {
  const qc = useQueryClient();
  const invalidate = useInvalidateTime();

  return useMutation({
    mutationFn: async (input: { action: 'start'; entryId: string } | { action: 'end'; breakId: string }) =>
      input.action === 'start'
        ? api.post<Break>(`/time-entries/${input.entryId}/breaks`)
        : api.patch<Break>(`/breaks/${input.breakId}/end`),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: queryKeys.today });
      const previous = qc.getQueryData<TodayData>(queryKeys.today);
      if (previous?.openEntry) {
        const nowIso = new Date(Date.now() + previous.skewMs).toISOString();
        const open = previous.openEntry;
        const breaks =
          input.action === 'start'
            ? [...open.breaks, { id: 'optimistic', timeEntryId: open.id, startAt: nowIso, endAt: null }]
            : open.breaks.map((b) => (b.endAt === null ? { ...b, endAt: nowIso } : b));
        qc.setQueryData<TodayData>(queryKeys.today, {
          ...previous,
          openEntry: {
            ...open,
            breaks,
            live: { ...open.live, onBreak: input.action === 'start', runningBreakId: input.action === 'start' ? 'optimistic' : null },
          },
        });
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      return { previous };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.today, ctx.previous);
    },
    onSettled: invalidate,
  });
}
