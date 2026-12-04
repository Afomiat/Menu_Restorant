import { describe, expect, it } from 'vitest';
import type { BackendOrder, Bill, CartItem, MenuItem, OrderStatus } from '../types';
import { groupTickets, isBillAlertResolved, tableState } from './orderBoards';

const dish = (name: string): MenuItem => ({ id: name, name, price: 100, imageUrl: '', description: '', tags: [], available: true, categoryId: 'all' });
const row = (orderId: string, name: string, status: OrderStatus, extra: Partial<CartItem> = {}): CartItem => ({
  item: dish(name),
  quantity: 1,
  orderId,
  status,
  tableNumber: '5',
  placedAt: 1000,
  ...extra,
});

describe('groupTickets', () => {
  it('makes one ticket per order with all its dishes', () => {
    const tickets = groupTickets([row('a', 'Tibs', 'not_started', { targetMinutes: 25 }), row('a', 'Shiro', 'not_started', { targetMinutes: 25 })]);

    expect(tickets).toHaveLength(1);
    expect(tickets[0].items.map((r) => r.item.name)).toEqual(['Tibs', 'Shiro']);
    expect(tickets[0].targetMinutes).toBe(25);
  });

  it('leaves out served and cancelled orders and sorts oldest first', () => {
    const tickets = groupTickets([
      row('late', 'Buna', 'not_started', { placedAt: 3000 }),
      row('done', 'Tibs', 'complete'),
      row('gone', 'Shiro', 'cancelled'),
      row('early', 'Firfir', 'preparing', { placedAt: 2000, startedAt: 2500 }),
    ]);

    expect(tickets.map((tk) => tk.orderId)).toEqual(['early', 'late']);
    expect(tickets[0].startedAt).toBe(2500);
  });

  it('can include served orders when requested and ranks them after ready', () => {
    const tickets = groupTickets(
      [
        row('served', 'Shiro', 'complete', { placedAt: 1000 }),
        row('ready', 'Tibs', 'ready', { placedAt: 2000 }),
        row('gone', 'Buna', 'cancelled', { placedAt: 500 }),
      ],
      15,
      { includeServed: true }
    );

    expect(tickets.map((tk) => tk.orderId)).toEqual(['ready', 'served']);
  });

  it('uses the default prep time for orders without a target', () => {
    expect(groupTickets([row('a', 'Tibs', 'not_started')], 12)[0].targetMinutes).toBe(12);
  });
});

describe('tableState', () => {
  const order = (status: OrderStatus) => ({ id: status, status }) as BackendOrder;

  it('shows the most urgent thing a table is waiting for', () => {
    expect(tableState([order('not_started'), order('ready'), order('preparing')])).toBe('ready');
    expect(tableState([order('not_started'), order('preparing')])).toBe('cooking');
    expect(tableState([order('pending_grace')])).toBe('ordered');
    expect(tableState([])).toBe('none');
  });
});

describe('remakes', () => {
  it('puts remakes first, then the oldest orders', () => {
    const tickets = groupTickets([
      row('old', 'Shiro', 'not_started', { placedAt: 1000 }),
      row('remake', 'Tibs', 'not_started', { placedAt: 5000, remakeOf: 'first-tibs' }),
      row('new', 'Buna', 'not_started', { placedAt: 3000 }),
    ]);

    expect(tickets.map((tk) => tk.orderId)).toEqual(['remake', 'old', 'new']);
    expect(tickets[0].remakeOf).toBe('first-tibs');
  });

  it('orders a table as remakes, cooking, new, then food already ready', () => {
    const tickets = groupTickets([
      row('ready', 'Tea', 'ready', { placedAt: 500 }),
      row('new', 'Buna', 'not_started', { placedAt: 900 }),
      row('cooking', 'Shiro', 'preparing', { placedAt: 2000, startedAt: 2100 }),
      row('remake', 'Tibs', 'not_started', { placedAt: 5000, remakeOf: 'first-tibs' }),
      row('ready-remake', 'Firfir', 'ready', { placedAt: 100, remakeOf: 'first-firfir' }),
    ]);

    expect(tickets.map((tk) => tk.orderId)).toEqual(['remake', 'cooking', 'new', 'ready-remake', 'ready']);
  });
});

describe('isBillAlertResolved', () => {
  const bills = [
    { id: 'b1', status: 'confirmed' },
    { id: 'b2', status: 'collected' },
  ] as Bill[];

  it('clears "money collected" once the cashier confirms, and "asks for the bill" once collected', () => {
    expect(isBillAlertResolved('bill:collected', 'b1', bills)).toBe(true);
    expect(isBillAlertResolved('bill:collected', 'b2', bills)).toBe(false);
    expect(isBillAlertResolved('bill:requested', 'b2', bills)).toBe(true);
  });

  it('clears "money not received" once someone confirms the money', () => {
    expect(isBillAlertResolved('bill:not_received', 'b1', bills)).toBe(true);
    expect(isBillAlertResolved('bill:not_received', 'b2', bills)).toBe(false);
  });

  it('keeps alerts that are not about a known bill', () => {
    expect(isBillAlertResolved('bill:collected', 'missing', bills)).toBe(false);
    expect(isBillAlertResolved('bill:collected', undefined, bills)).toBe(false);
    expect(isBillAlertResolved('problem:reported', 'b1', bills)).toBe(false);
  });
});
