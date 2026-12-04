import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { CartItem, MenuItem, OrderStatus } from '../types';
import ProKitchenBoard from './ProKitchenBoard';

const MIN = 60_000;
const NOW = 10_000_000;

const dish = (name: string): MenuItem => ({ id: name, name, price: 100, imageUrl: '', description: '', tags: [], available: true, categoryId: 'all' });
const row = (orderId: string, name: string, status: OrderStatus, extra: Partial<CartItem> = {}): CartItem => ({
  item: dish(name),
  quantity: 2,
  orderId,
  status,
  tableNumber: '5',
  placedAt: NOW - 5 * MIN,
  targetMinutes: 10,
  ...extra,
});

const makeBell = (enabled = true) => ({ enabled, enable: vi.fn(async () => true), ring: vi.fn() });

afterEach(cleanup);

function renderBoard(orders: CartItem[], opts: { role?: 'manager' | 'chef' | 'waiter'; bell?: ReturnType<typeof makeBell>; now?: number } = {}) {
  const onOrderStatusChange = vi.fn();
  const onCancelOrder = vi.fn();
  const bell = opts.bell ?? makeBell();
  const utils = render(
    <ProKitchenBoard
      orders={orders}
      role={opts.role ?? 'chef'}
      bell={bell}
      onOrderStatusChange={onOrderStatusChange}
      onCancelOrder={onCancelOrder}
      now={opts.now ?? NOW}
    />
  );
  return { ...utils, onOrderStatusChange, onCancelOrder, bell };
}

describe('ProKitchenBoard', () => {
  it('shows one ticket per order, grouped by table, with all its dishes', () => {
    renderBoard([row('a', 'Tibs', 'not_started'), row('a', 'Shiro', 'not_started'), row('b', 'Buna', 'not_started', { tableNumber: '7' })]);

    const table5 = screen.getByTestId('kitchen-table-5');
    const ticket = within(table5).getByTestId('ticket-a');
    expect(ticket.textContent).toContain('Tibs');
    expect(ticket.textContent).toContain('Shiro');
    expect(within(ticket).getByText('Ordered time')).toBeTruthy();
    expect(within(ticket).getByTestId('ticket-time').textContent).toBe('5m ago');
    expect(ticket.textContent).toContain('10 min');
    expect(screen.getByTestId('kitchen-table-7')).toBeTruthy();
  });

  it('starts and readies the whole order', () => {
    const { onOrderStatusChange, rerender, bell } = renderBoard([row('a', 'Tibs', 'not_started'), row('a', 'Shiro', 'not_started')]);

    fireEvent.click(screen.getByText('Start'));
    expect(onOrderStatusChange).toHaveBeenCalledWith('a', 'preparing');

    rerender(
      <ProKitchenBoard
        orders={[row('a', 'Tibs', 'preparing', { startedAt: NOW - MIN }), row('a', 'Shiro', 'preparing', { startedAt: NOW - MIN })]}
        role="chef"
        bell={bell}
        onOrderStatusChange={onOrderStatusChange}
        now={NOW}
      />
    );
    fireEvent.click(screen.getByText('Ready'));
    expect(onOrderStatusChange).toHaveBeenCalledWith('a', 'ready');
    expect(screen.queryByText('Start')).toBeNull();
  });

  it('colours the ordered time green, yellow and red against the target', () => {
    const cooking = (minutesAgo: number) => [row('a', 'Tibs', 'preparing', { startedAt: NOW - minutesAgo * MIN })];

    renderBoard(cooking(3));
    expect(screen.getByTestId('ticket-a').getAttribute('data-timer')).toBe('green');
    expect(screen.getByText('Ordered time')).toBeTruthy();
    expect(screen.getByTestId('ticket-time').textContent).toBe('5m ago');
    cleanup();

    renderBoard(cooking(8));
    expect(screen.getByTestId('ticket-a').getAttribute('data-timer')).toBe('yellow');
    cleanup();

    renderBoard(cooking(12));
    expect(screen.getByTestId('ticket-a').getAttribute('data-timer')).toBe('red');
  });

  it('lets only waiters mark food served, and shows Waiter and Not served to managers and chefs', () => {
    renderBoard([row('a', 'Tibs', 'ready', { waiterName: 'Abebe Kebede' })], { role: 'chef' });
    expect(within(screen.getByTestId('ticket-a')).queryByRole('button', { name: /Served/ })).toBeNull();
    expect(screen.getByText('Not served')).toBeTruthy();
    expect(screen.getByText('Waiter')).toBeTruthy();
    expect(screen.getByText('Abebe Kebede')).toBeTruthy();
    expect(screen.queryByText('Ready · waiting for the waiter')).toBeNull();
    cleanup();

    renderBoard([row('a', 'Tibs', 'ready')], { role: 'manager' });
    expect(within(screen.getByTestId('ticket-a')).queryByRole('button', { name: /Served/ })).toBeNull();
    expect(screen.getByText('Not served')).toBeTruthy();
    expect(screen.getByText('Unassigned')).toBeTruthy();
    cleanup();

    const { onOrderStatusChange } = renderBoard([row('a', 'Tibs', 'ready')], { role: 'waiter' });
    fireEvent.click(within(screen.getByTestId('ticket-a')).getByRole('button', { name: 'Served' }));
    expect(onOrderStatusChange).toHaveBeenCalledWith('a', 'complete');
  });

  it('shows Served tag and filters by Served orders', () => {
    renderBoard(
      [
        row('s1', 'Doro Wat', 'complete', { tableNumber: '3', waiterName: 'Abebe Kebede' }),
        row('r1', 'Tibs', 'ready', { tableNumber: '1', waiterName: 'Bereket Assefa' }),
        row('n1', 'Shiro', 'not_started', { tableNumber: '2', waiterName: 'Bereket Assefa' }),
      ],
      { role: 'manager' }
    );

    const summary = screen.getByRole('region', { name: 'Kitchen at a glance' });
    expect(summary.textContent).toContain('Served1');

    const table3 = screen.getByTestId('kitchen-table-3');
    expect(within(table3).getByText('Serving')).toBeTruthy();
    expect(within(table3).getAllByText('Served').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(within(summary).getByRole('button', { name: /Served/ }));
    expect(screen.getByTestId('kitchen-table-3')).toBeTruthy();
    expect(screen.queryByTestId('kitchen-table-1')).toBeNull();
    expect(screen.queryByTestId('kitchen-table-2')).toBeNull();
  });

  it('shows the assigned waiter or waitress on all table cards regardless of order status', () => {
    renderBoard(
      [
        row('a', 'Tibs', 'not_started', { waiterName: 'Abebe Kebede', tableNumber: '5' }),
        row('b', 'Shiro', 'preparing', { startedAt: NOW - MIN, waiterName: 'Bereket Assefa', tableNumber: '2' }),
      ],
      { role: 'manager' }
    );
    expect(within(screen.getByTestId('kitchen-table-5')).getByText('Waiter')).toBeTruthy();
    expect(within(screen.getByTestId('kitchen-table-5')).getByText('Abebe Kebede')).toBeTruthy();
    expect(within(screen.getByTestId('kitchen-table-2')).getByText('Waiter')).toBeTruthy();
    expect(within(screen.getByTestId('kitchen-table-2')).getByText('Bereket Assefa')).toBeTruthy();
  });

  it('shows Start, Cancel and Ready only to chefs, not managers', () => {
    renderBoard(
      [row('n', 'Tibs', 'not_started'), row('c', 'Shiro', 'preparing', { startedAt: NOW - MIN })],
      { role: 'manager' }
    );
    expect(screen.queryByText('Start')).toBeNull();
    expect(screen.queryByLabelText('Cancel order')).toBeNull();
    expect(screen.queryByText('Ready')).toBeNull();
  });

  it('cancels a new order', () => {
    const { onCancelOrder } = renderBoard([row('a', 'Tibs', 'not_started')]);
    fireEvent.click(screen.getByLabelText('Cancel order'));
    expect(onCancelOrder).toHaveBeenCalledWith('a');
  });

  it('keeps Sold out and sound enabler out of the kitchen header and shows the formatted date', () => {
    const bell = makeBell(false);
    renderBoard([], { bell });

    expect(screen.queryByRole('button', { name: /Sold out/ })).toBeNull();
    expect(screen.queryByText('Tap to enable sound')).toBeNull();
    expect(screen.getByLabelText('Current date')).toBeTruthy();
    expect(screen.getByText(/No open orders/)).toBeTruthy();
  });

  it('rings for orders that arrive after the screen opened, not for ones already there', () => {
    const bell = makeBell();
    const { rerender, onOrderStatusChange } = renderBoard([row('a', 'Tibs', 'not_started')], { bell });
    expect(bell.ring).not.toHaveBeenCalled();

    rerender(
      <ProKitchenBoard
        orders={[row('a', 'Tibs', 'not_started'), row('b', 'Buna', 'not_started')]}
        role="chef"
        bell={bell}
        onOrderStatusChange={onOrderStatusChange}
        now={NOW}
      />
    );
    expect(bell.ring).toHaveBeenCalledWith('bell');
  });

  it('sounds the alert once when an order reaches its prep time', () => {
    const bell = makeBell();
    const orders = [row('a', 'Tibs', 'preparing', { startedAt: NOW - 9 * MIN })];
    const { rerender, onOrderStatusChange } = renderBoard(orders, { bell });
    expect(bell.ring).not.toHaveBeenCalled();

    const at = (now: number) => (
      <ProKitchenBoard orders={orders} role="chef" bell={bell} onOrderStatusChange={onOrderStatusChange} now={now} />
    );
    rerender(at(NOW + MIN));
    rerender(at(NOW + 2 * MIN));
    expect(bell.ring).toHaveBeenCalledTimes(1);
    expect(bell.ring).toHaveBeenCalledWith('alert');
  });
});

describe('ProKitchenBoard remakes', () => {
  it('marks a remake ticket', () => {
    renderBoard([row('r', 'Tibs', 'not_started', { remakeOf: 'first' }), row('a', 'Shiro', 'not_started')]);

    expect(within(screen.getByTestId('ticket-r')).getByText('Remake')).toBeTruthy();
    expect(within(screen.getByTestId('ticket-a')).queryByText('Remake')).toBeNull();
  });
});

describe('ProKitchenBoard order inside a table', () => {
  it('shows remakes, cooking and new first, and dims food already ready at the end', () => {
    renderBoard([
      row('done', 'Tea', 'ready', { placedAt: NOW - 20 * MIN }),
      row('new', 'Buna', 'not_started', { placedAt: NOW - 3 * MIN }),
      row('cook', 'Shiro', 'preparing', { placedAt: NOW - 8 * MIN, startedAt: NOW - MIN }),
      row('again', 'Tibs', 'not_started', { placedAt: NOW - MIN, remakeOf: 'first' }),
    ]);

    const ids = Array.from(screen.getByTestId('kitchen-table-5').querySelectorAll('article')).map((el) => el.getAttribute('data-testid'));
    expect(ids).toEqual(['ticket-again', 'ticket-cook', 'ticket-new', 'ticket-done']);
    expect(screen.getByTestId('ticket-done').style.opacity).toBe('0.65');
    expect(screen.getByTestId('ticket-cook').style.opacity).toBe('1');
  });
});

describe('ProKitchenBoard counters', () => {
  it('counts new, cooking, late and ready tickets', () => {
    renderBoard([
      row('n', 'Buna', 'not_started'),
      row('c', 'Shiro', 'preparing', { startedAt: NOW - 3 * MIN }),
      row('l', 'Tibs', 'preparing', { startedAt: NOW - 12 * MIN }),
      row('r', 'Firfir', 'ready'),
    ]);

    const counts = screen.getByRole('region', { name: 'Kitchen at a glance' }).textContent;
    expect(counts).toContain('New1');
    expect(counts).toContain('Cooking2');
    expect(counts).toContain('Late1');
    expect(counts).toContain('Ready for the waiter1');
  });
});

describe('ProKitchenBoard while loading', () => {
  it('shows the outline, then does not ring for orders that were already there', () => {
    const bell = makeBell();
    const { rerender } = render(<ProKitchenBoard loading orders={[]} role="chef" bell={bell} onOrderStatusChange={vi.fn()} now={NOW} />);
    expect(screen.getByRole('status', { name: 'Kitchen' })).toBeTruthy();
    expect(screen.queryByText(/No open orders/)).toBeNull();

    rerender(<ProKitchenBoard orders={[row('a', 'Tibs', 'not_started')]} role="chef" bell={bell} onOrderStatusChange={vi.fn()} now={NOW} />);
    expect(bell.ring).not.toHaveBeenCalled();
  });
});
