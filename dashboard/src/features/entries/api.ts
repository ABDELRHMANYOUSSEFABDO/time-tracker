import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage, keys } from '@/lib/core';
import type { Entry, EntryStatus, Page, Profile } from '@/lib/types';

export function useEmployees() {
  return useQuery({ queryKey: keys.employees, queryFn: () => api.get<Profile[]>('/employees'), staleTime: 5 * 60_000 });
}

export interface EntryFilters {
  userId?: string;
  status?: EntryStatus | '';
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export function useEntries(f: EntryFilters) {
  return useQuery({
    queryKey: keys.entries(f),
    queryFn: () =>
      api.get<Page<Entry>>('/time-entries', {
        userId: f.userId,
        status: f.status || undefined,
        from: f.from,
        to: f.to,
        page: f.page,
        pageSize: f.pageSize,
      }),
    placeholderData: keepPreviousData,
  });
}

/** Approve with an optimistic status flip across every cached entries page. */
export function useApprove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.patch<Entry>(`/time-entries/${id}/approve`),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ['entries'] });
      const snapshot = qc.getQueriesData<Page<Entry>>({ queryKey: ['entries'] });
      qc.setQueriesData<Page<Entry>>({ queryKey: ['entries'] }, (page) =>
        page ? { ...page, items: page.items.map((e) => (e.id === id ? { ...e, status: 'approved' as const } : e)) } : page,
      );
      return { snapshot };
    },
    onError: (e, _id, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data));
      toast.error('Approval failed', { description: errorMessage(e) });
    },
    onSuccess: () => toast.success('Entry approved'),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['entries'] });
      void qc.invalidateQueries({ queryKey: keys.overview });
    },
  });
}

export function useCorrect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; clockIn: string; clockOut: string; note: string }) =>
      api.patch<Entry>(`/time-entries/${input.id}`, { clockIn: input.clockIn, clockOut: input.clockOut, note: input.note }),
    onSuccess: () => {
      toast.success('Entry corrected', { description: 'Worked time and break compliance were recalculated.' });
      void qc.invalidateQueries({ queryKey: ['entries'] });
      void qc.invalidateQueries({ queryKey: keys.overview });
      void qc.invalidateQueries({ queryKey: ['report'] });
    },
  });
}

/** One request approves up to 100 entries; the cache flips optimistically. */
export function useBulkApprove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api.patch<{ approved: string[]; skipped: string[] }>('/time-entries/approve', { ids }),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: ['entries'] });
      const snapshot = qc.getQueriesData<Page<Entry>>({ queryKey: ['entries'] });
      const set = new Set(ids);
      qc.setQueriesData<Page<Entry>>({ queryKey: ['entries'] }, (page) =>
        page ? { ...page, items: page.items.map((e) => (set.has(e.id) && e.clockOut ? { ...e, status: 'approved' as const } : e)) } : page,
      );
      return { snapshot };
    },
    onError: (e, _ids, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data));
      toast.error('Bulk approval failed', { description: errorMessage(e) });
    },
    onSuccess: ({ approved, skipped }) =>
      toast.success(`${approved.length} ${approved.length === 1 ? 'entry' : 'entries'} approved`, {
        description: skipped.length ? `${skipped.length} skipped (still running or already approved)` : undefined,
      }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['entries'] });
      void qc.invalidateQueries({ queryKey: keys.overview });
    },
  });
}
