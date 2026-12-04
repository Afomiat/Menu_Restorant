/** A range of whole days, both ends included, as YYYY-MM-DD (Ethiopian time). */
export interface DayRange {
  from: string;
  to: string;
}

export type HistoryPreset =
  | 'today'
  | 'yesterday'
  | 'thisWeek'
  | 'lastWeek'
  | 'last7'
  | 'thisMonth'
  | 'lastMonth'
  | 'last30'
  | 'last3Months';

export const HISTORY_PRESETS: HistoryPreset[] = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'last7', 'thisMonth', 'lastMonth', 'last30', 'last3Months'];

/** The server refuses longer ranges (see MaxHistoryDays in the backend). */
export const MAX_HISTORY_DAYS = 93;

const toDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
};

/** Monday of the week the day falls in (weeks start on Monday). */
const mondayOf = (iso: string) => {
  const weekday = (toDate(iso).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  return addDays(iso, -weekday);
};

/** The days a preset covers, counted from today. */
export function presetRange(preset: HistoryPreset, today: string): DayRange {
  const d = toDate(today);
  const firstOfMonth = toIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const y = addDays(today, -1);
      return { from: y, to: y };
    }
    case 'thisWeek':
      return { from: mondayOf(today), to: today };
    case 'lastWeek': {
      const monday = addDays(mondayOf(today), -7);
      return { from: monday, to: addDays(monday, 6) };
    }
    case 'last7':
      return { from: addDays(today, -6), to: today };
    case 'thisMonth':
      return { from: firstOfMonth, to: today };
    case 'lastMonth': {
      const lastDay = addDays(firstOfMonth, -1);
      return { from: lastDay.slice(0, 8) + '01', to: lastDay };
    }
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'last3Months':
      // Kept within what the server allows in one request
      return { from: addDays(today, -(MAX_HISTORY_DAYS - 1)), to: today };
  }
}

/** Number of days in a range, both ends included. */
export function rangeDays(range: DayRange): number {
  return Math.round((toDate(range.to).getTime() - toDate(range.from).getTime()) / 86_400_000) + 1;
}

/** Why a typed custom range cannot be used, or null when it is fine. */
export function customRangeProblem(range: Partial<DayRange>, today: string): 'missing' | 'backwards' | 'future' | 'tooLong' | null {
  if (!range.from || !range.to) return 'missing';
  if (range.from > range.to) return 'backwards';
  if (range.to > today) return 'future';
  if (rangeDays(range as DayRange) > MAX_HISTORY_DAYS) return 'tooLong';
  return null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 3, 2026" or "Nov 24 – Dec 3, 2026". */
export function formatRange(range: DayRange): string {
  const part = (iso: string, withYear: boolean) => {
    const [y, m, d] = iso.split('-').map(Number);
    return `${MONTHS[m - 1]} ${d}${withYear ? `, ${y}` : ''}`;
  };
  if (range.from === range.to) return part(range.from, true);
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `${part(range.from, !sameYear)} – ${part(range.to, true)}`;
}
