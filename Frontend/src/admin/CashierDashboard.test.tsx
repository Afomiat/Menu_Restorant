import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Bill, BillStatus } from '../types';

vi.mock('./PushButton', () => ({ default: () => null }));

import CashierDashboard from './CashierDashboard';

afterEach(cleanup);

let seq = 0;
const bill = (table: string, status: BillStatus, waiter: string, extra: Partial<Bill> = {}): Bill => ({
  id: `b${++seq}`,
  tenant_id: 't1',
  table_id: null,
  table_number: table,
  waiter_id: `w-${waiter}`,
  waiter_name: waiter,
  status,
  total_amount: 100,
  amount_paid: 0,
  amount_owed: 100,
  requested_at: null,
  collected_at: null,
  confirmed_at: null,
  created_at: '2026-12-04T08:00:00Z',
  closed_at: null,
  payments: [],
  ...extra,
});

const today = () => [
  bill('3', 'open', 'Abebe', { created_at: '2026-12-04T09:00:00Z' }),
  bill('5', 'bill_requested', 'Abebe', { created_at: '2026-12-04T10:00:00Z' }),
  bill('6', 'collected', 'Bereket', { amount_paid: 250, amount_owed: 0, total_amount: 250, created_at: '2026-12-04T11:00:00Z' }),
  bill('1', 'confirmed', 'Bereket', { amount_paid: 400, amount_owed: 0, total_amount: 400, created_at: '2026-12-04T07:00:00Z' }),
  bill('8', 'walkout', 'Abebe', { amount_owed: 180, total_amount: 180, created_at: '2026-12-04T06:00:00Z' }),
];

describe('CashierDashboard', () => {
  it("shows today's open tables, money waiting, confirmed and walkouts in cards", () => {
    render(<CashierDashboard bills={today()} onOpenBills={vi.fn()} currency="ETB" />);

    expect(screen.getByTestId('kpi-open-tables').textContent).toBe('3');
    expect(screen.getByText('1 asking for the bill')).toBeTruthy();
    expect(screen.getByTestId('kpi-waiting').textContent).toContain('250');
    expect(screen.getByTestId('kpi-confirmed').textContent).toContain('400');
    expect(screen.getByTestId('kpi-walkouts').textContent).toBe('1');
    expect(screen.getByText(/180.*not paid/)).toBeTruthy();
  });

  it('breaks the bills down by where they stand', () => {
    render(<CashierDashboard bills={today()} onOpenBills={vi.fn()} />);
    const chart = screen.getByRole('region', { name: 'Bills today' });
    expect(within(chart).getByTestId('status-confirmed').textContent).toMatch(/Confirmed\s*1\s*20%/);
    expect(within(chart).getByTestId('status-open').textContent).toContain('Eating');
  });

  it('lists the latest bills newest first and opens Bills from "more"', () => {
    const onOpenBills = vi.fn();
    render(<CashierDashboard bills={today()} onOpenBills={onOpenBills} />);

    const table = screen.getByRole('table', { name: 'Latest bills' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.querySelector('.cd-table-chip')?.textContent)).toEqual(['Table 6', 'Table 5', 'Table 3', 'Table 1', 'Table 8']);
    expect(rows[0].textContent).toContain('Collected');

    fireEvent.click(screen.getByRole('button', { name: /more/ }));
    expect(onOpenBills).toHaveBeenCalledTimes(1);
  });

  it('leaves out the waiting banner, the waiters table and the shift', () => {
    render(<CashierDashboard bills={today()} onOpenBills={vi.fn()} />);
    expect(screen.queryByText(/waiting for you to confirm/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open Bills' })).toBeNull();
    expect(screen.queryByText('Your shift')).toBeNull();
    expect(screen.queryByTestId('shift-status')).toBeNull();
    expect(screen.queryByText('Waiters and their tables')).toBeNull();
    expect(screen.getByTestId('kpi-waiting').textContent).toContain('250');
  });

  it('says so on a day without bills, and shows loading until the bills arrive', () => {
    render(<CashierDashboard bills={[]} onOpenBills={vi.fn()} />);
    expect(screen.getByTestId('kpi-open-tables').textContent).toBe('0');
    expect(screen.getAllByText('No bills yet today.').length).toBe(2);
    cleanup();

    render(<CashierDashboard bills={null} onOpenBills={vi.fn()} />);
    expect(screen.queryByTestId('kpi-open-tables')).toBeNull();
    expect(screen.getByRole('status')).toBeTruthy();
  });
});
