import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { optionLabels, pickOption } from './selectTestUtils';
import type { Bill, BillStatus } from '../types';

const svc = {
  fetchBills: vi.fn(),
  collectBill: vi.fn(),
  confirmBill: vi.fn(),
  moveBill: vi.fn(),
  handoverBill: vi.fn(),
  fetchColleagues: vi.fn(),
  fetchMyShift: vi.fn(),
  startShift: vi.fn(),
  endShift: vi.fn(),
  markBillNotReceived: vi.fn(),
};
vi.mock('../services/billService', () => ({
  fetchBills: (...a: unknown[]) => svc.fetchBills(...a),
  markBillNotReceived: (...a: unknown[]) => svc.markBillNotReceived(...a),
  collectBill: (...a: unknown[]) => svc.collectBill(...a),
  confirmBill: (...a: unknown[]) => svc.confirmBill(...a),
  moveBill: (...a: unknown[]) => svc.moveBill(...a),
  handoverBill: (...a: unknown[]) => svc.handoverBill(...a),
  fetchColleagues: () => svc.fetchColleagues(),
  fetchMyShift: () => svc.fetchMyShift(),
  startShift: () => svc.startShift(),
  endShift: () => svc.endShift(),
}));

const problemSvc = { markWalkout: vi.fn(), fetchMyShiftReport: vi.fn(), fetchDecisions: vi.fn(), fetchDailyReport: vi.fn() };
vi.mock('../services/problemService', () => ({
  markWalkout: (...a: unknown[]) => problemSvc.markWalkout(...a),
  fetchMyShiftReport: () => problemSvc.fetchMyShiftReport(),
  fetchDecisions: () => problemSvc.fetchDecisions(),
  fetchDailyReport: (...a: unknown[]) => problemSvc.fetchDailyReport(...a),
  reportProblem: vi.fn(),
  decideProblem: vi.fn(),
  decideWalkout: vi.fn(),
}));

import BillCard from './BillCard';
import BillsScreen from './BillsScreen';
import ShiftBar from './ShiftBar';

const bill = (id: string, status: BillStatus, extra: Partial<Bill> = {}): Bill => ({
  id,
  tenant_id: 't',
  table_id: null,
  table_number: '5',
  waiter_id: 'w1',
  waiter_name: 'Abebe',
  status,
  total_amount: 670,
  amount_paid: 0,
  amount_owed: 670,
  requested_at: null,
  collected_at: null,
  confirmed_at: null,
  created_at: '',
  closed_at: null,
  payments: [],
  ...extra,
});

beforeEach(() => {
  Object.values(svc).forEach((f) => f.mockReset());
  svc.fetchMyShift.mockResolvedValue(null);
  Object.values(problemSvc).forEach((f) => f.mockReset());
  problemSvc.fetchMyShiftReport.mockRejectedValue(new Error('no shift yet'));
});
afterEach(cleanup);

describe('BillCard for a waiter', () => {
  it('shows the total, what is paid and what is owed', () => {
    render(
      <BillCard
        bill={bill('b1', 'bill_requested', {
          amount_paid: 300,
          amount_owed: 370,
          payments: [{ id: 'p1', amount: 300, method: 'cash', reference: '', collected_by: 'w1', collected_by_name: 'Abebe', collected_at: '' }],
        })}
        role="waiter"
        onChanged={vi.fn()}
      />
    );
    const card = screen.getByTestId('bill-b1');
    expect(card.textContent).toContain('Bill asked');
    expect(card.textContent).toContain('Owed');
    expect(card.textContent).toContain('Cash');
    expect(card.textContent).toContain('Abebe');
    expect(screen.queryByText('Ask for bill')).toBeNull();
    expect(screen.queryByText('Confirm money received')).toBeNull();
  });

  it('does not show Ask for bill on staff bill cards (only customers ask for the bill)', () => {
    render(<BillCard bill={bill('b1', 'open')} role="waiter" onChanged={vi.fn()} />);
    expect(screen.queryByText('Ask for bill')).toBeNull();
    cleanup();

    render(<BillCard bill={bill('b1', 'open')} role="manager" onChanged={vi.fn()} />);
    expect(screen.queryByText('Ask for bill')).toBeNull();
  });

  it('drops the table name inside a table card and suggests other tables to move to', () => {
    render(<BillCard bill={bill('b1', 'open')} role="waiter" onChanged={vi.fn()} showTable={false} tableSuggestions={['5', '6', 'Garden']} />);

    expect(screen.queryByText('Table 5')).toBeNull();
    expect(screen.getByText('Bill')).toBeTruthy();
    fireEvent.click(screen.getByText('Move or join table'));
    const options = Array.from(document.querySelectorAll('datalist option')).map((o) => o.getAttribute('value'));
    expect(options).toEqual(['6', 'Garden']);
  });

  it('collects by Telebirr with the reference, and by cash without one', async () => {
    svc.collectBill.mockResolvedValue(bill('b1', 'collected'));
    render(<BillCard bill={bill('b1', 'bill_requested')} role="waiter" onChanged={vi.fn()} />);

    fireEvent.click(screen.getByText('Collect'));
    const form = screen.getByRole('form', { name: 'Collect for Table 5' });
    expect((within(form).getByLabelText('Amount') as HTMLInputElement).value).toBe('670');
    expect(within(form).queryByLabelText('Transaction reference')).toBeNull();

    pickOption(within(form).getByLabelText('Paid by'), 'Telebirr');
    fireEvent.change(within(form).getByLabelText('Transaction reference'), { target: { value: 'TX123' } });
    fireEvent.submit(form);

    await waitFor(() => expect(svc.collectBill).toHaveBeenCalledWith('b1', { amount: 670, method: 'telebirr', reference: 'TX123' }));
  });

  it('shows the reason when collecting is refused', async () => {
    svc.collectBill.mockRejectedValue(new Error('the amount is more than the bill still owes'));
    render(<BillCard bill={bill('b1', 'open')} role="waiter" onChanged={vi.fn()} />);

    fireEvent.click(screen.getByText('Collect'));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '900' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Collect for Table 5' }));

    expect((await screen.findByRole('alert')).textContent).toBe('the amount is more than the bill still owes');
  });

  it('moves the bill to another table', async () => {
    svc.moveBill.mockResolvedValue(bill('b1', 'open', { table_number: '6' }));
    render(<BillCard bill={bill('b1', 'open')} role="waiter" onChanged={vi.fn()} />);

    fireEvent.click(screen.getByText('Move or join table'));
    fireEvent.change(screen.getByLabelText('To table'), { target: { value: '6' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Move or join table' }));

    await waitFor(() => expect(svc.moveBill).toHaveBeenCalledWith('b1', '6'));
  });

  it('hands the bill to a colleague, never back to its own waiter', async () => {
    svc.fetchColleagues.mockResolvedValue([
      { id: 'w1', full_name: 'Abebe', role: 'waiter' },
      { id: 'w2', full_name: 'Bereket', role: 'waiter' },
      { id: 'm1', full_name: 'Hana', role: 'manager' },
    ]);
    svc.handoverBill.mockResolvedValue(bill('b1', 'open', { waiter_id: 'w2' }));
    render(<BillCard bill={bill('b1', 'open')} role="waiter" onChanged={vi.fn()} />);

    fireEvent.click(screen.getByText('Hand over'));
    const select = screen.getByLabelText('Hand to');
    await waitFor(() => expect(optionLabels(select)).toEqual(['Hand to', 'Bereket (Waiter)', 'Hana (Manager)']));

    pickOption(select, 'Bereket (Waiter)');
    fireEvent.submit(screen.getByRole('form', { name: 'Hand over' }));
    await waitFor(() => expect(svc.handoverBill).toHaveBeenCalledWith('b1', 'w2'));
  });
});

describe('BillCard for a cashier', () => {
  it('confirms only collected bills and cannot collect', async () => {
    svc.confirmBill.mockResolvedValue(bill('b1', 'confirmed'));
    render(<BillCard bill={bill('b1', 'collected', { amount_paid: 670, amount_owed: 0 })} role="cashier" onChanged={vi.fn()} />);

    expect(screen.queryByText('Collect')).toBeNull();
    fireEvent.click(screen.getByText('Confirm money received'));
    await waitFor(() => expect(svc.confirmBill).toHaveBeenCalledWith('b1'));
    cleanup();

    render(<BillCard bill={bill('b2', 'open')} role="cashier" onChanged={vi.fn()} />);
    expect(screen.queryByText('Confirm money received')).toBeNull();
    expect(screen.queryByText('Ask for bill')).toBeNull();
  });
});

describe('BillCard for a manager', () => {
  it('confirms a collected bill when no cashier is on shift', async () => {
    svc.confirmBill.mockResolvedValue(bill('b1', 'confirmed'));
    const onChanged = vi.fn();
    render(<BillCard bill={bill('b1', 'collected', { amount_paid: 670, amount_owed: 0 })} role="manager" onChanged={onChanged} />);

    fireEvent.click(screen.getByText('Confirm money received'));
    await waitFor(() => expect(svc.confirmBill).toHaveBeenCalledWith('b1'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('marks an unpaid bill as a walkout after asking first', async () => {
    problemSvc.markWalkout.mockResolvedValue({});
    const onChanged = vi.fn();
    render(<BillCard bill={bill('b1', 'open', { amount_owed: 670 })} role="manager" onChanged={onChanged} />);

    fireEvent.click(screen.getByText('Left without paying'));
    const ask = screen.getByRole('group', { name: 'Left without paying' });
    fireEvent.click(within(ask).getByText('Left without paying'));

    await waitFor(() => expect(problemSvc.markWalkout).toHaveBeenCalledWith('b1'));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ status: 'walkout' })));
  });

  it('offers no walkout once nothing is owed', () => {
    render(<BillCard bill={bill('b1', 'open', { amount_owed: 0 })} role="manager" onChanged={vi.fn()} />);
    expect(screen.queryByText('Left without paying')).toBeNull();
  });
});

describe('BillCard for the cashier', () => {
  const collected = (extra: Partial<Bill> = {}) =>
    bill('b1', 'collected', {
      amount_paid: 670,
      amount_owed: 0,
      payments: [{ id: 'p1', amount: 670, method: 'telebirr', reference: 'TX12345', collected_by: 'w1', collected_by_name: 'Abebe', collected_at: '' }],
      ...extra,
    });

  it('lists the dishes on request, with removed ones marked', () => {
    render(
      <BillCard
        bill={collected({ items: [
          { name: 'Tibs', quantity: 1, unit_price: 450, removed: false },
          { name: 'Buna', quantity: 2, unit_price: 60, removed: true },
        ] })}
        role="cashier"
        onChanged={vi.fn()}
      />
    );
    expect(screen.queryByText(/Tibs/)).toBeNull();
    fireEvent.click(screen.getByText('Dishes (2)'));

    const list = screen.getByRole('list', { name: 'Dishes (2)' });
    expect(within(list).getByText(/1 × Tibs/).closest('li')?.textContent).toContain('450');
    const buna = within(list).getByText(/2 × Buna/).closest('li') as HTMLElement;
    expect(buna.className).toContain('is-removed');
    expect(buna.textContent).toContain('Removed');
  });

  it('shows how long collected money has waited, orange from the warning time', () => {
    const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
    render(<BillCard bill={collected({ collected_at: tenMinAgo })} role="cashier" onChanged={vi.fn()} />);
    const waiting = screen.getByTestId('bill-waiting');
    expect(waiting.textContent).toBe('Waiting 10 min');
    expect(waiting.className).not.toContain('is-late');
    cleanup();

    const twentyMinAgo = new Date(Date.now() - 20 * 60_000).toISOString();
    render(<BillCard bill={collected({ collected_at: twentyMinAgo })} role="cashier" onChanged={vi.fn()} />);
    expect(screen.getByTestId('bill-waiting').className).toContain('is-late');
  });

  it('words long waits in hours and days', () => {
    const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
    for (const [minutesAgo, text] of [[90, 'Waiting 1 h 30 min'], [3150, 'Waiting 2 days'], [1500, 'Waiting 1 day']] as const) {
      render(<BillCard bill={collected({ collected_at: at(minutesAgo) })} role="cashier" onChanged={vi.fn()} />);
      expect(screen.getByTestId('bill-waiting').textContent).toBe(text);
      cleanup();
    }
  });

  it('copies a Telebirr reference with one tap', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<BillCard bill={collected()} role="cashier" onChanged={vi.fn()} />);

    expect(screen.getByText('Ref TX12345')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Copy TX12345'));
    expect(writeText).toHaveBeenCalledWith('TX12345');
    expect(await screen.findByText('Copied')).toBeTruthy();
  });

  it('reports money as not received with a note, which is required', async () => {
    svc.markBillNotReceived.mockResolvedValue(collected({ not_received_at: 'x', not_received_note: 'only 600 arrived' }));
    const onChanged = vi.fn();
    render(<BillCard bill={collected()} role="cashier" onChanged={onChanged} />);

    fireEvent.click(screen.getByText('Not received'));
    const form = screen.getByRole('form', { name: 'Not received' });
    const send = within(form).getByRole('button', { name: 'Tell the manager' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);

    fireEvent.change(within(form).getByLabelText('What arrived, or what is wrong?'), { target: { value: ' only 600 arrived ' } });
    fireEvent.click(send);
    await waitFor(() => expect(svc.markBillNotReceived).toHaveBeenCalledWith('b1', 'only 600 arrived'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('shows who reported a bill as not received, and offers no second report', () => {
    render(<BillCard bill={collected({ not_received_at: 'x', not_received_note: 'only 600 arrived', not_received_by_name: 'Liya' })} role="manager" onChanged={vi.fn()} />);
    expect(screen.getByRole('note').textContent).toBe('Reported not received by Liya: only 600 arrived');
    expect(screen.queryByText('Not received')).toBeNull();
    expect(screen.getByText('Confirm money received')).toBeTruthy();
  });

  it('offers no Not received to waiters, or on bills not yet collected', () => {
    render(<BillCard bill={collected()} role="waiter" onChanged={vi.fn()} />);
    expect(screen.queryByText('Not received')).toBeNull();
    cleanup();
    render(<BillCard bill={bill('b2', 'open')} role="cashier" onChanged={vi.fn()} />);
    expect(screen.queryByText('Not received')).toBeNull();
  });

  it('shows an earlier day’s bill without any action', () => {
    render(<BillCard bill={collected()} role="cashier" onChanged={vi.fn()} readOnly />);
    expect(screen.queryByText('Confirm money received')).toBeNull();
    expect(screen.queryByText('Not received')).toBeNull();
  });
});

describe('BillsScreen', () => {
  it('shows bills in a Kitchen-style board ordered by urgency and filters by status and search', async () => {
    svc.fetchBills.mockResolvedValue([
      bill('open1', 'open', { table_number: '2', waiter_name: 'Bereket' }),
      bill('done1', 'confirmed', { table_number: '4', amount_owed: 0, amount_paid: 670 }),
      bill('coll1', 'collected', { table_number: '1', amount_owed: 0, amount_paid: 670 }),
      bill('ask1', 'bill_requested', { table_number: '3' }),
    ]);
    render(<BillsScreen role="cashier" refreshSignal={0} />);

    const summary = await screen.findByRole('region', { name: 'Today at a glance' });
    expect(summary.textContent).toContain('All4');
    expect(summary.textContent).toContain('To confirm1');
    expect(summary.textContent).toContain('Bill asked1');
    expect(summary.textContent).toContain('Eating1');
    expect(summary.textContent).toContain('Confirmed1');

    const ids = Array.from(document.querySelectorAll('[data-testid^="bill-"]')).map((el) => el.getAttribute('data-testid'));
    expect(ids).toEqual(['bill-coll1', 'bill-ask1', 'bill-open1', 'bill-done1']);
    expect(screen.queryByTestId('shift-status')).toBeNull();

    fireEvent.click(within(summary).getByRole('button', { name: /To confirm/ }));
    expect(screen.getByTestId('bill-coll1')).toBeTruthy();
    expect(screen.queryByTestId('bill-open1')).toBeNull();

    fireEvent.click(within(summary).getByRole('button', { name: /All/ }));
    fireEvent.change(screen.getByLabelText('Search bills'), { target: { value: 'Bereket' } });
    expect(screen.getByTestId('bill-open1')).toBeTruthy();
    expect(screen.queryByTestId('bill-coll1')).toBeNull();
  });

  it('shows counts per status tab and renders Walkout badge', async () => {
    svc.fetchBills.mockResolvedValue([
      bill('c1', 'collected', { amount_paid: 420, amount_owed: 0 }),
      bill('c2', 'collected', { amount_paid: 860, amount_owed: 0 }),
      bill('o1', 'open', { amount_owed: 300 }),
      bill('d1', 'confirmed', { amount_paid: 540, amount_owed: 0 }),
      bill('w1', 'walkout', { amount_owed: 1090 }),
    ]);
    render(<BillsScreen role="cashier" refreshSignal={0} currency="ETB" />);

    const summary = await screen.findByRole('region', { name: 'Today at a glance' });
    expect(summary.textContent).toContain('All5');
    expect(summary.textContent).toContain('To confirm2');
    expect(summary.textContent).toContain('Eating1');
    expect(summary.textContent).toContain('Confirmed1');
    expect(summary.textContent).toContain('Walkout1');
    expect(screen.getByTestId('bill-w1').textContent).toContain('Walkout');
  });

  it('shows the page outline, not an empty page, until the bills arrive', async () => {
    let resolve: (bills: Bill[]) => void = () => {};
    svc.fetchBills.mockReturnValue(new Promise<Bill[]>((r) => (resolve = r)));
    render(<BillsScreen role="cashier" refreshSignal={0} />);

    expect(screen.getByRole('status', { name: 'Bills' })).toBeTruthy();
    expect(screen.queryByText('Nothing here.')).toBeNull();

    await act(async () => resolve([bill('c1', 'collected', { amount_paid: 420, amount_owed: 0 })]));
    expect(screen.queryByRole('status', { name: 'Bills' })).toBeNull();
    expect(screen.getByTestId('bill-c1')).toBeTruthy();
  });

  it('spins only the pressed button while the money is confirmed', async () => {
    let resolve: (b: Bill) => void = () => {};
    svc.confirmBill.mockReturnValue(new Promise<Bill>((r) => (resolve = r)));
    render(<BillCard bill={bill('c1', 'collected', { amount_paid: 420, amount_owed: 0 })} role="cashier" onChanged={vi.fn()} />);

    fireEvent.click(screen.getByText('Confirm money received'));
    const button = screen.getByText('Confirm money received').closest('button') as HTMLButtonElement;
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.disabled).toBe(true);

    await act(async () => resolve(bill('c1', 'confirmed')));
    expect(button.getAttribute('aria-busy')).toBeNull();
  });

  it('reloads after confirming', async () => {
    svc.fetchBills.mockResolvedValueOnce([bill('coll1', 'collected', { amount_owed: 0 })]).mockResolvedValue([]);
    svc.confirmBill.mockResolvedValue(bill('coll1', 'confirmed'));
    render(<BillsScreen role="cashier" refreshSignal={0} />);

    fireEvent.click(await screen.findByText('Confirm money received'));
    await waitFor(() => expect(svc.fetchBills).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('shift-status')).toBeNull();
  });

  it('shows Cashier name under Waiter on confirmed bills', async () => {
    svc.fetchBills.mockResolvedValue([
      bill('d1', 'confirmed', { waiter_name: 'Abebe', cashier_name: 'Liya Tesfaye', amount_paid: 670, amount_owed: 0 }),
      bill('o1', 'open', { waiter_name: 'Abebe' }),
    ]);
    render(<BillsScreen role="manager" refreshSignal={0} />);

    const confirmed = await screen.findByTestId('bill-d1');
    expect(within(confirmed).getByText('Waiter')).toBeTruthy();
    expect(within(confirmed).getByText('Cashier')).toBeTruthy();
    expect(within(confirmed).getByText('Liya Tesfaye')).toBeTruthy();

    const open = screen.getByTestId('bill-o1');
    expect(within(open).queryByText('Cashier')).toBeNull();
  });

  it("gives managers Confirm and Walkout, but none of the waiter's table actions", async () => {
    svc.fetchBills.mockResolvedValue([
      bill('o1', 'open', { amount_owed: 670 }),
      bill('c1', 'collected', { amount_paid: 670, amount_owed: 0 }),
    ]);
    render(<BillsScreen role="manager" refreshSignal={0} />);

    const open = await screen.findByTestId('bill-o1');
    const collected = screen.getByTestId('bill-c1');
    expect(screen.queryByText('Collect')).toBeNull();
    expect(screen.queryByText('Move or join table')).toBeNull();
    expect(screen.queryByText('Hand over')).toBeNull();
    expect(within(open).getByText('Left without paying')).toBeTruthy();
    expect(within(open).queryByText('Confirm money received')).toBeNull();
    expect(within(collected).getByText('Confirm money received')).toBeTruthy();
    expect(within(collected).queryByText('Left without paying')).toBeNull();
  });

  it("shows the cashier's name and Sign out, and hands every loaded list on", async () => {
    const list = [bill('coll1', 'collected', { amount_owed: 0 })];
    svc.fetchBills.mockResolvedValue(list);
    const onLogout = vi.fn();
    const onBillsLoaded = vi.fn();
    render(<BillsScreen role="cashier" refreshSignal={0} fullName="Hana" onLogout={onLogout} onBillsLoaded={onBillsLoaded} />);

    expect(screen.getByText('Hana')).toBeTruthy();
    fireEvent.click(screen.getByText('Sign out'));
    expect(onLogout).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onBillsLoaded).toHaveBeenCalledWith(list));
  });
});

describe('BillsScreen earlier days and cashier shift', () => {
  it("shows an earlier day's closed bills, read only, and goes back to today", async () => {
    svc.fetchBills.mockResolvedValue([bill('c1', 'collected', { amount_paid: 670, amount_owed: 0 })]);
    const onBillsLoaded = vi.fn();
    render(<BillsScreen role="cashier" refreshSignal={0} onBillsLoaded={onBillsLoaded} />);
    expect(await screen.findByText('Confirm money received')).toBeTruthy();
    expect(svc.fetchBills).toHaveBeenLastCalledWith(undefined);

    const picker = screen.getByRole('group', { name: 'Earlier day' });
    fireEvent.change(within(picker).getByLabelText('Earlier day'), { target: { value: '2026-12-01' } });

    await waitFor(() => expect(svc.fetchBills).toHaveBeenLastCalledWith({ from: '2026-12-01', to: '2026-12-01' }));
    expect(await screen.findByText('Bills closed on 2026-12-01. Open bills are on Today.')).toBeTruthy();
    await screen.findByTestId('bill-c1');
    expect(screen.queryByText('Confirm money received')).toBeNull();
    expect(onBillsLoaded).toHaveBeenCalledTimes(1);

    fireEvent.click(within(picker).getByText('Today'));
    await waitFor(() => expect(svc.fetchBills).toHaveBeenLastCalledWith(undefined));
    expect(await screen.findByText('Confirm money received')).toBeTruthy();
  });

  it('does not let a future or today date be picked as an earlier day', () => {
    svc.fetchBills.mockResolvedValue([]);
    render(<BillsScreen role="cashier" refreshSignal={0} />);
    const input = within(screen.getByRole('group', { name: 'Earlier day' })).getByLabelText('Earlier day') as HTMLInputElement;
    const today = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    expect(input.max < today).toBe(true);
  });

  it("shows only today's live board on the cashier's Bills page", async () => {
    svc.fetchBills.mockResolvedValue([bill('c1', 'collected', { amount_paid: 670, amount_owed: 0 })]);
    const onBillsLoaded = vi.fn();
    render(<BillsScreen role="cashier" refreshSignal={0} dayMode="today" onBillsLoaded={onBillsLoaded} />);
    expect(await screen.findByText('Confirm money received')).toBeTruthy();
    expect(svc.fetchBills).toHaveBeenLastCalledWith(undefined);
    expect(screen.queryByRole('group', { name: 'Earlier day' })).toBeNull();
    expect(onBillsLoaded).toHaveBeenCalledTimes(1);
  });

  it('shows the shift bar only when asked (waiters), never the old cashier cash-count panel', async () => {
    svc.fetchBills.mockResolvedValue([]);
    render(<BillsScreen role="cashier" refreshSignal={0} dayMode="today" />);
    await screen.findByRole('region', { name: 'Today at a glance' });
    expect(screen.queryByTestId('shift-status')).toBeNull();
    cleanup();

    render(<BillsScreen role="waiter" refreshSignal={0} showShift />);
    await screen.findByTestId('shift-status');
    expect(screen.queryByRole('region', { name: 'Last shift' })).toBeNull();
  });
});

describe('ShiftBar', () => {
  it('starts a shift', async () => {
    svc.startShift.mockResolvedValue({ id: 's1', user_id: 'w1', started_at: '2026-11-05T09:00:00Z', ended_at: null });
    render(<ShiftBar />);

    fireEvent.click(await screen.findByText('Start shift'));
    expect(await screen.findByText('End shift')).toBeTruthy();
    expect(screen.getByTestId('shift-status').textContent).toMatch(/^On shift since/);
  });

  it('explains why a shift cannot end', async () => {
    svc.fetchMyShift.mockResolvedValue({ id: 's1', user_id: 'w1', started_at: '2026-11-05T09:00:00Z', ended_at: null });
    svc.endShift.mockRejectedValue(new Error('you still have 1 unpaid bill(s): collect them, hand them to another waiter, or hand them to a manager'));
    render(<ShiftBar />);

    fireEvent.click(await screen.findByText('End shift'));
    expect((await screen.findByRole('alert')).textContent).toContain('1 unpaid bill');
    expect(screen.getByText('End shift')).toBeTruthy();
  });
});

describe('Walkouts on the bill card', () => {
  it('marks a walkout only after confirming', async () => {
    problemSvc.markWalkout.mockResolvedValue({ bill_id: 'b1' });
    const onChanged = vi.fn();
    render(<BillCard bill={bill('b1', 'bill_requested')} role="waiter" onChanged={onChanged} />);

    fireEvent.click(screen.getByText('Left without paying'));
    const group = screen.getByRole('group', { name: 'Left without paying' });
    expect(group.textContent).toContain('Mark Table 5 as a walkout of');
    expect(problemSvc.markWalkout).not.toHaveBeenCalled();

    fireEvent.click(within(group).getByText('Left without paying'));
    await waitFor(() => expect(problemSvc.markWalkout).toHaveBeenCalledWith('b1'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('is not offered on a paid or closed bill, nor to a cashier', () => {
    render(<BillCard bill={bill('b1', 'collected', { amount_owed: 0 })} role="waiter" onChanged={vi.fn()} />);
    expect(screen.queryByText('Left without paying')).toBeNull();
    cleanup();

    render(<BillCard bill={bill('b2', 'open')} role="cashier" onChanged={vi.fn()} />);
    expect(screen.queryByText('Left without paying')).toBeNull();
  });
});

describe('ShiftBar totals', () => {
  const onShift = { id: 's1', user_id: 'w1', started_at: '2026-11-05T09:00:00Z', ended_at: null };

  it("shows a waiter's collected money and what is not confirmed yet", async () => {
    svc.fetchMyShift.mockResolvedValue(onShift);
    problemSvc.fetchMyShiftReport.mockResolvedValue({ role: 'waiter', started_at: '', ended_at: null, bills: 3, collected: 1470, not_confirmed: 270, confirmed: 0 });
    render(<ShiftBar role="waiter" />);

    const totals = await screen.findByTestId('shift-totals');
    expect(totals.textContent).toMatch(/^This shift: collected .*1,?470.* not confirmed yet .*270/);
  });

  it("shows a cashier's confirmed money", async () => {
    svc.fetchMyShift.mockResolvedValue(onShift);
    problemSvc.fetchMyShiftReport.mockResolvedValue({ role: 'cashier', started_at: '', ended_at: null, bills: 2, collected: 0, not_confirmed: 0, confirmed: 900 });
    render(<ShiftBar role="cashier" />);

    expect((await screen.findByTestId('shift-totals')).textContent).toMatch(/^This shift: confirmed .*900.* on 2 bill\(s\)$/);
  });

  it('shows no totals off shift or for a manager', async () => {
    render(<ShiftBar role="waiter" />);
    await screen.findByText('Start shift');
    expect(screen.queryByTestId('shift-totals')).toBeNull();
    expect(problemSvc.fetchMyShiftReport).not.toHaveBeenCalled();
  });
});
