import { describe, expect, it } from 'vitest';
import { minutesSince } from './cash';

describe('minutesSince', () => {
  const now = Date.parse('2026-12-04T10:30:00Z');

  it('counts whole minutes', () => {
    expect(minutesSince('2026-12-04T10:18:30Z', now)).toBe(11);
    expect(minutesSince('2026-12-04T10:30:00Z', now)).toBe(0);
  });

  it('returns null without a valid time, and never a negative number', () => {
    expect(minutesSince(null, now)).toBeNull();
    expect(minutesSince('not a time', now)).toBeNull();
    expect(minutesSince('2026-12-04T10:35:00Z', now)).toBe(0);
  });
});
