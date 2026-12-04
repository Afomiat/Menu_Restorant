import { describe, expect, it } from 'vitest';
import type { Bill, BillStatus } from '../types';
import { cashierOverview } from './cashierOverview';

let seq = 0;
const bill = (table: string, status: BillStatus, waiter: string, extra: Partial<Bill> = {}): Bill => ({
  id: `b${++seq}`,
  tenant_id: 't1',
  table_id: null,
  table_number: table,
  waiter_id: waiter ? `w-${waiter}` : null,
  waiter_name: waiter,
  status,
  total_amount: 100,
  amount_paid: 0,
  amount_owed: 100,
  requested_at: null,
  collected_at: null,
  confirmed_at: null,
  created_at: `2026-12-04T0${seq % 10}:00:00Z`,
  closed_at: null,
  payments: [],
  ...extra,
});

describe('cashierOverview', () => {
  it("counts today's open tables, money waiting, confirmed and walkouts", () => {
    const o = cashierOverview([
      bill('3', 'open', 'Abebe'),
      bill('3', 'bill_requested', 'Abebe'), // the same table twice counts once
      bill('5', 'collected', 'Bereket', { amount_paid: 250, amount_owed: 0 }),
      bill('1', 'confirmed', 'Abebe', { amount_paid: 400, amount_owed: 0 }),
      bill('2', 'confirmed', 'Bereket', { amount_paid: 300, amount_owed: 0 }),
      bill('8', 'walkout', 'Bereket', { amount_owed: 180 }),
    ]);

    expect(o.openTables).toBe(2);
    expect(o.billAsked).toBe(1);
    expect(o.waiting).toEqual({ count: 1, amount: 250 });
    expect(o.confirmed).toEqual({ count: 2, amount: 700 });
    expect(o.walkouts).toEqual({ count: 1, amount: 180 });
    expect(o.totalBills).toBe(6);
    expect(o.byStatus).toEqual({ open: 1, bill_requested: 1, collected: 1, confirmed: 2, walkout: 1 });
  });

  it('keeps the newest bills first, up to the limit', () => {
    const bills = [
      bill('1', 'open', 'A', { created_at: '2026-12-04T08:00:00Z' }),
      bill('2', 'open', 'A', { created_at: '2026-12-04T10:00:00Z' }),
      bill('3', 'open', 'A', { created_at: '2026-12-04T09:00:00Z' }),
    ];
    expect(cashierOverview(bills, 2).latest.map((b) => b.table_number)).toEqual(['2', '3']);
  });

  it('gives zeros for a day without bills', () => {
    const o = cashierOverview([]);
    expect(o.openTables).toBe(0);
    expect(o.latest).toEqual([]);
  });

});
