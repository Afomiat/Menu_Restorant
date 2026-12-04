import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import AdminSidebar from './AdminSidebar';
import type { RestaurantMeta } from '../types';

const baseMeta: RestaurantMeta = { name: 'Aura', tagline: '', themeColor: '#c9a876' };

afterEach(cleanup);

describe('AdminSidebar menu design switch', () => {
  it('does not expose the Modern/Classic design switch to restaurant staff', () => {
    render(<AdminSidebar meta={{ ...baseMeta, template: 'modern' }} slug="aura" />);

    expect(screen.queryByRole('radiogroup', { name: 'Menu design' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Modern' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Classic' })).toBeNull();
  });
});

describe('AdminSidebar plan badge', () => {
  it('marks Kitchen Orders as a Plus feature only on Basic', () => {
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'basic' }} slug="aura" />);
    expect(screen.getByText('PLUS')).toBeTruthy();
    cleanup();

    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" />);
    expect(screen.queryByText('PLUS')).toBeNull();
  });
});

describe('AdminSidebar by role', () => {
  const navItems = () => Array.from(document.querySelectorAll('.admin-nav-item')).map((el) => el.textContent?.trim());

  it('shows a manager everything, with Staff marked PRO below the Pro plan', () => {
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'plus' }} slug="aura" onOpenStaff={vi.fn()} onOpenSettings={vi.fn()} onLogout={vi.fn()} role="manager" />);

    expect(navItems()).toEqual(['Dashboard', 'Kitchen Orders', 'StaffPRO', 'Tables & QR Codes', 'Settings', 'Sign Out']);
    expect(screen.queryByRole('radiogroup', { name: 'Menu design' })).toBeNull();
  });

  it('drops the PRO mark on the Pro plan and opens the Staff screen', () => {
    const onOpenStaff = vi.fn();
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" onOpenStaff={onOpenStaff} role="manager" />);

    fireEvent.click(screen.getByText('Staff'));
    expect(screen.queryByText('PRO')).toBeNull();
    expect(onOpenStaff).toHaveBeenCalledTimes(1);
  });

  it('shows a chef only the kitchen and sign out', () => {
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" onOpenStaff={vi.fn()} onOpenSettings={vi.fn()} onLogout={vi.fn()} role="chef" />);

    expect(navItems()).toEqual(['Kitchen Orders', 'Sign Out']);
    expect(screen.queryByRole('radiogroup', { name: 'Menu design' })).toBeNull();
  });

  it('shows a waiter only sign out', () => {
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" onOpenStaff={vi.fn()} onLogout={vi.fn()} role="waiter" />);

    expect(navItems()).toEqual(['Sign Out']);
  });

  it('shows a Pro cashier Dashboard, Bills, History and Reports, and opens each page', () => {
    const onSelectView = vi.fn();
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" role="cashier" onSelectView={onSelectView} onLogout={vi.fn()} activeView="history" />);

    expect(navItems()).toEqual(['Dashboard', 'Bills', 'History', 'Reports', 'Sign Out']);
    expect(document.querySelector('.admin-nav-item.active')?.textContent).toBe('History');
    // Grouped like the manager's sidebar
    expect(screen.getByRole('button', { name: 'Overview' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Insights' })).toBeTruthy();
    // No menu tools for the cashier
    expect(screen.queryByText('Menu Status: Live')).toBeNull();

    for (const [label, view] of [['Dashboard', 'menu'], ['Bills', 'bills'], ['History', 'history'], ['Reports', 'reports']] as const) {
      fireEvent.click(screen.getByText(label));
      expect(onSelectView).toHaveBeenLastCalledWith(view);
    }
  });

  it('shows a cashier only Sign out below Pro', () => {
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'plus' }} slug="aura" role="cashier" onSelectView={vi.fn()} onLogout={vi.fn()} />);
    expect(navItems()).toEqual(['Sign Out']);
  });

  it('shows on Bills how many bills wait for the cashier', () => {
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" role="cashier" onSelectView={vi.fn()} billsCount={4} />);
    const badge = screen.getByTestId('bills-count');
    expect(badge.textContent).toBe('4');
    expect(badge.getAttribute('aria-label')).toBe('4 waiting for you to confirm');
    cleanup();
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" role="cashier" onSelectView={vi.fn()} billsCount={0} />);
    expect(screen.queryByTestId('bills-count')).toBeNull();
  });

  it('shows how many decisions wait on Alerts', () => {
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" role="manager" onSelectView={vi.fn()} alertsCount={3} />);
    expect(screen.getByTestId('alerts-count').textContent).toBe('3');
    cleanup();
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" role="manager" onSelectView={vi.fn()} alertsCount={0} />);
    expect(screen.queryByTestId('alerts-count')).toBeNull();
  });

  it('shows the Menu Status card to managers only', () => {
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" role="manager" />);
    expect(screen.getByText('Menu Status: Live')).toBeTruthy();
    cleanup();

    for (const role of ['chef', 'waiter', 'cashier'] as const) {
      render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" role={role} />);
      expect(screen.queryByText('Menu Status: Live')).toBeNull();
      cleanup();
    }
  });
});

describe('AdminSidebar Bills (Pro managers)', () => {
  it('shows Bills to managers on Pro only', () => {
    const onSelectView = vi.fn();
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" onSelectView={onSelectView} role="manager" />);
    fireEvent.click(screen.getByText('Bills'));
    expect(onSelectView).toHaveBeenCalledWith('bills');
    cleanup();

    render(<AdminSidebar meta={{ ...baseMeta, plan: 'plus' }} slug="aura" onSelectView={vi.fn()} role="manager" />);
    expect(screen.queryByText('Bills')).toBeNull();
    cleanup();

    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" onSelectView={vi.fn()} role="chef" />);
    expect(screen.queryByText('Bills')).toBeNull();
  });
});

describe('AdminSidebar Alerts and Finance (Pro managers)', () => {
  it('opens Alerts and Finance (which holds the daily report)', () => {
    const onSelectView = vi.fn();
    render(<AdminSidebar meta={{ ...baseMeta, plan: 'pro' }} slug="aura" onSelectView={onSelectView} role="manager" />);

    fireEvent.click(screen.getByText('Alerts'));
    fireEvent.click(screen.getByText('Finance'));
    expect(onSelectView.mock.calls.map((c) => c[0])).toEqual(['alerts', 'finance']);
    expect(screen.queryByText('Reports')).toBeNull();
    cleanup();

    render(<AdminSidebar meta={{ ...baseMeta, plan: 'plus' }} slug="aura" onSelectView={vi.fn()} role="manager" />);
    expect(screen.queryByText('Alerts')).toBeNull();
    expect(screen.queryByText('Finance')).toBeNull();
  });
});
