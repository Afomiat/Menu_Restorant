import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Bill } from '../types';
import BillHistoryTable from './BillHistoryTable';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const base: Bill = {
  id: 'b1',
  tenant_id: 't1',
  table_id: null,
  table_number: '3',
  waiter_id: 'w1',
  waiter_name: 'Abebe Kebede',
  cashier_name: 'Liya Mekonnen',
  status: 'confirmed',
  total_amount: 2050,
  amount_paid: 2050,
  amount_owed: 0,
  requested_at: null,
  collected_at: null,
  confirmed_at: null,
  created_at: '2026-12-03T07:00:00Z',
  closed_at: '2026-12-03T07:12:00Z',
  payments: [
    { id: 'p1', amount: 2050, method: 'telebirr', reference: 'TXN-665410', collected_by: 'w1', collected_by_name: 'Abebe Kebede', collected_at: '2026-12-03T07:05:00Z' },
  ],
  items: [
    { name: 'Doro Wat', quantity: 2, unit_price: 800, removed: false },
    { name: 'Shiro', quantity: 1, unit_price: 450, removed: true },
  ],
};

const walkout: Bill = {
  ...base,
  id: 'b2',
  table_number: '8',
  waiter_name: 'Bereket Assefa',
  cashier_name: '',
  status: 'walkout',
  total_amount: 600,
  amount_paid: 0,
  amount_owed: 600,
  payments: [],
  items: [],
  not_received_at: '2026-12-03T08:00:00Z',
  not_received_by_name: 'Liya',
  not_received_note: 'Telebirr never arrived',
};

describe('BillHistoryTable', () => {
  it('lists every bill with its table, people, status, money and payment', () => {
    render(<BillHistoryTable bills={[base, walkout]} currency="ETB" />);
    const table = screen.getByRole('table', { name: 'Closed bills' });
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Table', 'Time', 'Waiter', 'Cashier', 'Status', 'Total', 'Paid', 'Owed', 'Method', 'Reference', 'Dishes']);

    const row = screen.getByTestId('history-b1');
    expect(row.textContent).toContain('Table 3');
    expect(row.textContent).toContain('Abebe Kebede');
    expect(row.textContent).toContain('Liya Mekonnen');
    expect(row.textContent).toContain('Confirmed');
    // Method and reference in their own columns; the amount is not repeated there
    const cells = within(row).getAllByRole('cell');
    expect(cells[8].textContent).toBe('Telebirr');
    expect(cells[9].textContent).toBe('TXN-665410');
    expect(row.textContent?.match(/2,050/g)?.length).toBe(2); // Total and Paid only

    const out = screen.getByTestId('history-b2');
    expect(out.textContent).toContain('Walkout');
    expect(out.querySelector('.fin-bad')?.textContent).toContain('600');
    expect(within(out).getByRole('note').textContent).toContain('Telebirr never arrived');
  });

  it('has no totals row', () => {
    render(<BillHistoryTable bills={[base, walkout]} currency="ETB" />);
    expect(document.querySelector('tfoot')).toBeNull();
    expect(screen.queryByText('2 bills')).toBeNull();
  });

  it('lists each payment of a split bill on its own line', () => {
    const split: Bill = {
      ...base,
      payments: [
        { ...base.payments[0], id: 'p1', method: 'cash', reference: '', amount: 1000 },
        { ...base.payments[0], id: 'p2', method: 'cbe_birr_bank', reference: 'FT-123', amount: 1050 },
      ],
    };
    render(<BillHistoryTable bills={[split]} />);
    const cells = within(screen.getByTestId('history-b1')).getAllByRole('cell');
    expect(within(cells[8]).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Cash', 'CBE Birr / bank']);
    expect(within(cells[9]).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['—', 'FT-123']);
  });

  it('opens and closes the dishes under the row, marking removed ones', () => {
    render(<BillHistoryTable bills={[base, walkout]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dishes (2)' }));

    const list = screen.getByRole('list', { name: 'Dishes (2)' });
    expect(list.textContent).toContain('2 × Doro Wat');
    expect(list.querySelector('.is-removed')?.textContent).toContain('Shiro (Removed)');

    fireEvent.click(screen.getByRole('button', { name: 'Hide dishes' }));
    expect(screen.queryByRole('list', { name: 'Dishes (2)' })).toBeNull();
  });

  it('copies a payment reference', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<BillHistoryTable bills={[base]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy TXN-665410' }));
    expect(writeText).toHaveBeenCalledWith('TXN-665410');
    // An icon button: its tooltip says it was copied
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copy TXN-665410' }).getAttribute('title')).toBe('Copied'));
    expect(screen.getByRole('button', { name: 'Copy TXN-665410' }).textContent).toBe('');
  });
});
