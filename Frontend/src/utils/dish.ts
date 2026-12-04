import type { MenuItem } from '../types';

type DishState = Partial<Pick<MenuItem, 'available' | 'soldOut' | 'hidden'>>;

/**
 * Sold out = temporarily out, still shown with a badge. It is not the same as hidden.
 * Demo menus from JSON files only have `available`, so there it alone means sold out.
 */
export function isSoldOut(item: DishState): boolean {
  if (item.soldOut !== undefined) return item.soldOut;
  return item.available === false && item.hidden !== true;
}

/** The dish with a new sold-out and/or hidden state; customers can order it only when it is neither. */
export function withDishState<T extends MenuItem>(item: T, change: { soldOut?: boolean; hidden?: boolean }): T {
  const soldOut = change.soldOut ?? isSoldOut(item);
  const hidden = change.hidden ?? item.hidden === true;
  return { ...item, soldOut, hidden, available: !soldOut && !hidden };
}
