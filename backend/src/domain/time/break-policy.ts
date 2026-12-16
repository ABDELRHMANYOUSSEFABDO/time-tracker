import type { BreakRule } from '../entities.js';

/**
 * Break policy — mirrors the database trigger `compute_time_entry_metrics`:
 * a rule applies once *net* worked minutes exceed `minWorkMinutes`.
 */
export function sortRules(rules: readonly BreakRule[]): BreakRule[] {
  return [...rules].sort((a, b) => a.minWorkMinutes - b.minWorkMinutes);
}

export function requiredBreakMinutes(workedMinutes: number, rules: readonly BreakRule[]): number {
  let required = 0;
  for (const rule of sortRules(rules)) {
    if (workedMinutes > rule.minWorkMinutes) required = rule.requiredBreakMinutes;
  }
  return required;
}

export type BreakState = 'ok' | 'due_soon' | 'required';

export interface BreakAssessment {
  state: BreakState;
  requiredMinutes: number;
  takenMinutes: number;
  missingMinutes: number;
  /** Next threshold that will raise the requirement, if any. */
  next: { atWorkedMinutes: number; requiredMinutes: number; inMinutes: number } | null;
  message: string | null;
}

const DUE_SOON_WINDOW_MIN = 30;

export function assessBreaks(
  workedMinutes: number,
  takenMinutes: number,
  rules: readonly BreakRule[],
): BreakAssessment {
  const required = requiredBreakMinutes(workedMinutes, rules);
  const missing = Math.max(0, required - takenMinutes);
  const upcoming = sortRules(rules).find(
    (r) => r.minWorkMinutes >= workedMinutes && r.requiredBreakMinutes > takenMinutes,
  );
  const next = upcoming
    ? {
        atWorkedMinutes: upcoming.minWorkMinutes,
        requiredMinutes: upcoming.requiredBreakMinutes,
        inMinutes: Math.ceil(upcoming.minWorkMinutes - workedMinutes),
      }
    : null;

  if (missing > 0) {
    return {
      state: 'required',
      requiredMinutes: required,
      takenMinutes,
      missingMinutes: Math.ceil(missing),
      next,
      message: `Break rule not met: ${required} min break required after ${formatHours(
        ruleThreshold(required, rules),
      )} of work — ${Math.ceil(missing)} min missing.`,
    };
  }
  if (next && next.inMinutes <= DUE_SOON_WINDOW_MIN) {
    return {
      state: 'due_soon',
      requiredMinutes: required,
      takenMinutes,
      missingMinutes: 0,
      next,
      message: `A ${next.requiredMinutes} min break is due in ${next.inMinutes} min.`,
    };
  }
  return { state: 'ok', requiredMinutes: required, takenMinutes, missingMinutes: 0, next, message: null };
}

function ruleThreshold(required: number, rules: readonly BreakRule[]): number {
  return rules.find((r) => r.requiredBreakMinutes === required)?.minWorkMinutes ?? 0;
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
