import { describe, expect, it } from 'vitest';
import { HISTORY_PRESETS, MAX_HISTORY_DAYS, customRangeProblem, formatRange, presetRange, rangeDays } from './historyRange';

// Friday 4 December 2026
const today = '2026-12-04';

describe('presetRange', () => {
  it('works out each quick range from today, weeks starting on Monday', () => {
    expect(presetRange('today', today)).toEqual({ from: '2026-12-04', to: '2026-12-04' });
    expect(presetRange('yesterday', today)).toEqual({ from: '2026-12-03', to: '2026-12-03' });
    expect(presetRange('thisWeek', today)).toEqual({ from: '2026-11-30', to: '2026-12-04' });
    expect(presetRange('lastWeek', today)).toEqual({ from: '2026-11-23', to: '2026-11-29' });
    expect(presetRange('last7', today)).toEqual({ from: '2026-11-28', to: '2026-12-04' });
    expect(presetRange('thisMonth', today)).toEqual({ from: '2026-12-01', to: '2026-12-04' });
    expect(presetRange('lastMonth', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('last30', today)).toEqual({ from: '2026-11-05', to: '2026-12-04' });
  });

  it('handles a Monday, a Sunday, January and leap years', () => {
    expect(presetRange('thisWeek', '2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-11-30' });
    expect(presetRange('thisWeek', '2026-12-06')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(presetRange('lastMonth', '2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(presetRange('lastMonth', '2028-03-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(presetRange('yesterday', '2027-01-01')).toEqual({ from: '2026-12-31', to: '2026-12-31' });
  });

  it('keeps every preset within what the server allows', () => {
    for (const p of HISTORY_PRESETS) {
      expect(rangeDays(presetRange(p, today))).toBeLessThanOrEqual(MAX_HISTORY_DAYS);
    }
    expect(rangeDays(presetRange('last3Months', today))).toBe(MAX_HISTORY_DAYS);
  });
});

describe('customRangeProblem', () => {
  it('accepts a sensible range and explains a wrong one', () => {
    expect(customRangeProblem({ from: '2026-11-01', to: '2026-11-30' }, today)).toBeNull();
    expect(customRangeProblem({ from: '2026-11-01' }, today)).toBe('missing');
    expect(customRangeProblem({ from: '2026-12-02', to: '2026-12-01' }, today)).toBe('backwards');
    expect(customRangeProblem({ from: '2026-12-01', to: '2026-12-05' }, today)).toBe('future');
    expect(customRangeProblem({ from: '2026-08-01', to: '2026-12-01' }, today)).toBe('tooLong');
  });
});

describe('formatRange', () => {
  it('names one day or a span', () => {
    expect(formatRange({ from: '2026-12-03', to: '2026-12-03' })).toBe('Dec 3, 2026');
    expect(formatRange({ from: '2026-11-23', to: '2026-11-29' })).toBe('Nov 23 – Nov 29, 2026');
    expect(formatRange({ from: '2026-12-28', to: '2027-01-03' })).toBe('Dec 28, 2026 – Jan 3, 2027');
  });
});
