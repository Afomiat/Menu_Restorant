import { describe, expect, it } from 'vitest';
import { isSoldOut, withDishState } from './dish';
import type { MenuItem } from '../types';

const dish: MenuItem = { id: 'd1', categoryId: 'c1', name: 'Buna', description: '', price: 60, imageUrl: '', tags: [], available: true };

describe('isSoldOut', () => {
  it('reads the sold-out flag from the backend', () => {
    expect(isSoldOut({ ...dish, available: false, soldOut: true, hidden: false })).toBe(true);
    expect(isSoldOut({ ...dish, available: false, soldOut: false, hidden: true })).toBe(false);
  });

  it('treats a demo dish that is not available as sold out', () => {
    expect(isSoldOut({ ...dish, available: false })).toBe(true);
    expect(isSoldOut(dish)).toBe(false);
  });

  it('does not call a hidden demo dish sold out', () => {
    expect(isSoldOut({ ...dish, available: false, hidden: true })).toBe(false);
  });
});

describe('withDishState', () => {
  it('marks a dish sold out without hiding it', () => {
    const out = withDishState(dish, { soldOut: true });
    expect(out).toMatchObject({ soldOut: true, hidden: false, available: false });
  });

  it('keeps a sold-out dish sold out, not hidden, when something else changes', () => {
    const soldOut = withDishState(dish, { soldOut: true });
    const edited = withDishState({ ...soldOut, price: 65 }, {});
    expect(edited).toMatchObject({ soldOut: true, hidden: false, available: false, price: 65 });
  });

  it('hides a dish and shows it again without touching sold out', () => {
    const hidden = withDishState(dish, { hidden: true });
    expect(hidden).toMatchObject({ hidden: true, soldOut: false, available: false });
    expect(withDishState(hidden, { hidden: false })).toMatchObject({ hidden: false, soldOut: false, available: true });
  });
});
