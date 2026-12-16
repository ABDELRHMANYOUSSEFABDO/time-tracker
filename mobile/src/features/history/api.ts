import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import type { EnrichedEntry, Page } from '@/core/api/types';
import { queryKeys } from '@/core/query';
import { formatDay, localDayKey, localWeekKey } from '@/core/time/format';
import { translate } from '@/i18n/I18nProvider';

const PAGE_SIZE = 40;

export function useHistory() {
  return useInfiniteQuery({
    queryKey: queryKeys.history,
    queryFn: ({ pageParam }) =>
      api.get<Page<EnrichedEntry>>('/time-entries/my', { query: { page: pageParam, pageSize: PAGE_SIZE } }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });
}

export type Grouping = 'day' | 'week';

export interface HistoryGroup {
  key: string;
  title: string;
  subtitle: string;
  workedMinutes: number;
  overtimeMinutes: number;
  lateCount: number;
  entries: EnrichedEntry[];
}

/** Groups newest-first entries by local day or ISO week. O(n). */
export function groupEntries(entries: EnrichedEntry[], by: Grouping): HistoryGroup[] {
  const groups = new Map<string, HistoryGroup>();
  for (const e of entries) {
    const d = new Date(e.clockIn);
    const key = by === 'day' ? localDayKey(d) : localWeekKey(d);
    let g = groups.get(key);
    if (!g) {
      const [y, m, day] = key.split('-').map(Number) as [number, number, number];
      const start = new Date(y, m - 1, day);
      const end = new Date(y, m - 1, day + 6);
      g = {
        key,
        title: by === 'day' ? formatDay(start) : translate('weekOf', { date: formatDay(start) }),
        subtitle: by === 'day' ? '' : `${formatDay(start)} – ${formatDay(end)}`,
        workedMinutes: 0,
        overtimeMinutes: 0,
        lateCount: 0,
        entries: [],
      };
      groups.set(key, g);
    }
    g.entries.push(e);
    g.workedMinutes += e.workedMinutes ?? 0;
    g.overtimeMinutes += e.overtimeMinutes;
    if (e.lateMinutes > 0) g.lateCount += 1;
  }
  return [...groups.values()];
}
