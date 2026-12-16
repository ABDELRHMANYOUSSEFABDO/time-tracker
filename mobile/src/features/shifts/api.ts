import { useQuery } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import type { Shift } from '@/core/api/types';
import { queryKeys } from '@/core/query';
import { addLocalDays, startOfLocalDay } from '@/core/time/format';

export const UPCOMING_DAYS = 14;

export function useUpcomingShifts(days = UPCOMING_DAYS) {
  const from = startOfLocalDay().toISOString();
  const to = addLocalDays(startOfLocalDay(), days).toISOString();
  return useQuery({
    queryKey: queryKeys.shifts(from, to),
    queryFn: () => api.get<Shift[]>('/shifts/my', { query: { from, to } }),
    staleTime: 5 * 60_000,
  });
}
