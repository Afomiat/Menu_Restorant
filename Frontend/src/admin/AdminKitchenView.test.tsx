import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import AdminKitchenView from './AdminKitchenView';
import type { CartItem, RestaurantMeta } from '../types';

const baseMeta: RestaurantMeta = { name: 'Aura', tagline: '', themeColor: '#c9a876' };

afterEach(cleanup);

describe('AdminKitchenView plan check', () => {
  it('tells a Basic restaurant how to get Plus, without a fake instant-upgrade button', () => {
    render(<AdminKitchenView slug="aura" meta={{ ...baseMeta, plan: 'basic' }} orders={[]} onBackToMenu={() => {}} />);

    expect(screen.getByText('Plus Plan Feature')).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('contact the Azai team');
    expect(screen.queryByText(/Instant Activation/)).toBeNull();
    expect(screen.queryByRole('button', { name: /upgrade/i })).toBeNull();
    expect(screen.getByText('Back to Menu Management')).toBeTruthy();
  });

  it.each(['plus', 'pro'] as const)('opens the kitchen screen on %s', (plan) => {
    render(<AdminKitchenView slug="aura" meta={{ ...baseMeta, plan }} orders={[]} />);

    expect(screen.queryByText('Plus Plan Feature')).toBeNull();
  });
});

describe('AdminKitchenView view-only mode', () => {
  const order = (status: CartItem['status']): CartItem => ({
    item: { id: 'tibs', categoryId: 'c', name: 'Tibs', description: '', price: 450, imageUrl: '', tags: [], available: true },
    quantity: 1,
    orderId: `tibs-${status}`,
    status,
    tableNumber: '5',
    placedAt: Date.now(),
  });

  it('gives the chef the buttons to move and cancel orders', () => {
    render(<AdminKitchenView slug="aura" meta={{ ...baseMeta, plan: 'plus' }} orders={[order('not_started')]} />);

    expect(screen.getByText('Start Cooking')).toBeTruthy();
    expect(screen.getByText('Start All')).toBeTruthy();
    expect(screen.getByText('Clear Kitchen')).toBeTruthy();
    expect(screen.getByTitle('Cancel Tibs from table order')).toBeTruthy();
    expect(screen.getByTitle(/Remove \/ Clear all orders for/)).toBeTruthy();
  });

  it('shows someone who only watches each order status, without any button the server would refuse', () => {
    render(<AdminKitchenView slug="aura" meta={{ ...baseMeta, plan: 'plus' }} orders={[order('not_started'), order('preparing')]} readOnly />);

    expect(screen.getByText('New')).toBeTruthy();
    expect(screen.getByText('Cooking')).toBeTruthy();
    for (const label of ['Start Cooking', 'Mark Ready', 'Start All', 'Mark All Ready', 'Clear Kitchen', 'Undo']) {
      expect(screen.queryByText(label)).toBeNull();
    }
    expect(screen.queryByTitle('Cancel Tibs from table order')).toBeNull();
    expect(screen.queryByTitle(/Remove \/ Clear all orders for/)).toBeNull();
  });
});
