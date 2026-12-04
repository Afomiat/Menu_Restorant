import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Bill, BillStatus } from '../types';

const fetchBills = vi.fn();
vi.mock('../services/billService', () => ({ fetchBills: (...a: unknown[]) => fetchBills(...a) }));
vi.mock('../utils/kitchenTimer', () => ({ todayInEthiopia: () => '2026-12-04' }));

import BillHistoryScreen from './BillHistoryScreen';

const bill = (id: string, status: BillStatus, extra: Partial<Bill> = {}): Bill => ({
  id,
  tenant_id: 't1',
  table_id: null,
  table_number: id.replace(/\D/g, '') || '1',
  waiter_id: 'w1',
  waiter_name: 'Abebe Kebede',
  cashier_name: 'Liya Mekonnen',
  status,
  total_amount: 500,
  amount_paid: status === 'walkout' ? 0 : 500,
  amount_owed: status === 'walkout' ? 500 : 0,
  requested_at: null,
  collected_at: null,
  confirmed_at: null,
  created_at: '2026-12-03T07:00:00Z',
  closed_at: '2026-12-03T08:00:00Z',
  payments: [],
  ...extra,
});

beforeEach(() => {
  fetchBills.mockReset().mockResolvedValue([bill('b3', 'confirmed'), bill('b8', 'walkout', { waiter_name: 'Bereket Assefa' })]);
});
afterEach(cleanup);

const openFilter = () => fireEvent.click(screen.getByRole('button', { name: /Filter/ }));

describe('BillHistoryScreen', () => {
  it("opens on yesterday's closed bills as a table", async () => {
    render(<BillHistoryScreen currency="ETB" />);
    expect(fetchBills).toHaveBeenCalledWith({ from: '2026-12-03', to: '2026-12-03' });
    expect(await screen.findByRole('table', { name: 'Closed bills' })).toBeTruthy();
    expect(screen.getByTestId('history-showing').textContent).toBe('Yesterday (Dec 3, 2026) · 2 bills');
    // One day: only the time is shown
    expect(screen.getByRole('columnheader', { name: 'Time' })).toBeTruthy();
    expect(screen.queryByTestId('filter-count')).toBeNull();
  });

  it('loads a quick date range from the Filter panel and shows dates in the table', async () => {
    render(<BillHistoryScreen />);
    await screen.findByRole('table');
    openFilter();
    const panel = screen.getByRole('dialog', { name: 'Filter' });
    expect(within(panel).getAllByRole('button', { pressed: false }).map((b) => b.textContent)).toEqual(
      expect.arrayContaining(['Today', 'This week', 'Last week', 'Last 7 days', 'This month', 'Last month', 'Last 30 days', 'Last 3 months'])
    );

    fireEvent.click(within(panel).getByRole('button', { name: 'Last week' }));
    await waitFor(() => expect(fetchBills).toHaveBeenLastCalledWith({ from: '2026-11-23', to: '2026-11-29' }));
    expect(within(panel).getByRole('button', { name: 'Last week' }).getAttribute('aria-pressed')).toBe('true');
    expect(await screen.findByRole('columnheader', { name: 'Date & time' })).toBeTruthy();
    expect(screen.getByTestId('history-showing').textContent).toContain('Last week (Nov 23 – Nov 29, 2026)');
    expect(screen.getByTestId('filter-count').textContent).toBe('1');
  });

  it('applies a custom range, and explains a wrong one', async () => {
    render(<BillHistoryScreen />);
    await screen.findByRole('table');
    openFilter();

    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-02' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-11-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByRole('alert').textContent).toBe('The start date must be before the end date.');
    expect(fetchBills).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-11-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(fetchBills).toHaveBeenLastCalledWith({ from: '2026-11-10', to: '2026-11-20' }));
    expect(screen.getByTestId('history-showing').textContent).toContain('Nov 10 – Nov 20, 2026');
  });

  it('filters by status without loading again', async () => {
    render(<BillHistoryScreen />);
    await screen.findByTestId('history-b3');
    openFilter();
    fireEvent.click(screen.getByRole('button', { name: 'Walkout' }));

    await waitFor(() => expect(screen.queryByTestId('history-b3')).toBeNull());
    expect(screen.getByTestId('history-b8')).toBeTruthy();
    expect(fetchBills).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('filter-count').textContent).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByTestId('history-b3')).toBeTruthy();
  });

  it('searches by waiter, and closes the panel with Escape or the X', async () => {
    render(<BillHistoryScreen />);
    await screen.findByTestId('history-b3');
    fireEvent.change(screen.getByLabelText('Search bills'), { target: { value: 'bereket' } });
    expect(screen.queryByTestId('history-b3')).toBeNull();
    expect(screen.getByTestId('history-b8')).toBeTruthy();

    openFilter();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    openFilter();
    fireEvent.click(screen.getByRole('button', { name: 'Close filter' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says when a range has no bills or nothing matches', async () => {
    fetchBills.mockResolvedValue([]);
    render(<BillHistoryScreen />);
    expect(await screen.findByText('No closed bills for these dates.')).toBeTruthy();
    cleanup();

    fetchBills.mockResolvedValue([bill('b3', 'confirmed')]);
    render(<BillHistoryScreen />);
    await screen.findByTestId('history-b3');
    fireEvent.change(screen.getByLabelText('Search bills'), { target: { value: 'nobody' } });
    expect(screen.getByText('No bills match this filter.')).toBeTruthy();
  });

  it('shows the error when loading fails', async () => {
    fetchBills.mockRejectedValue(new Error('pick at most 93 days'));
    render(<BillHistoryScreen />);
    expect(await screen.findByText('pick at most 93 days')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
