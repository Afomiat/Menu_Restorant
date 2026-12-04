import type { Bill, BillStatus } from '../types';

export interface CashierOverview {
  /** Tables with a bill that is not yet closed (eating, asking for the bill, or collected) */
  openTables: number;
  billAsked: number;
  waiting: { count: number; amount: number };
  confirmed: { count: number; amount: number };
  walkouts: { count: number; amount: number };
  totalBills: number;
  byStatus: Record<BillStatus, number>;
  /** The newest bills first */
  latest: Bill[];
}

const OPEN: BillStatus[] = ['open', 'bill_requested', 'collected'];

/** Today's numbers for the cashier's Dashboard, worked out from today's bills. */
export function cashierOverview(bills: Bill[], latestCount = 7): CashierOverview {
  const byStatus: Record<BillStatus, number> = { open: 0, bill_requested: 0, collected: 0, confirmed: 0, walkout: 0 };
  const openTables = new Set<string>();
  const waiting = { count: 0, amount: 0 };
  const confirmed = { count: 0, amount: 0 };
  const walkouts = { count: 0, amount: 0 };

  for (const b of bills) {
    byStatus[b.status] = (byStatus[b.status] || 0) + 1;
    if (OPEN.includes(b.status)) openTables.add(b.table_number);
    if (b.status === 'collected') {
      waiting.count += 1;
      waiting.amount += b.amount_paid;
    } else if (b.status === 'confirmed') {
      confirmed.count += 1;
      confirmed.amount += b.amount_paid;
    } else if (b.status === 'walkout') {
      walkouts.count += 1;
      walkouts.amount += b.amount_owed;
    }
  }

  const latest = [...bills].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, latestCount);

  return {
    openTables: openTables.size,
    billAsked: byStatus.bill_requested,
    waiting,
    confirmed,
    walkouts,
    totalBills: bills.length,
    byStatus,
    latest,
  };
}
