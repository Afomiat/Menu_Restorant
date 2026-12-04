import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { CartItem, MenuItem, OrderStatus, PlanTier, RestaurantMeta } from '../types';

// The hook result must keep the same objects between renders, like the real hook,
// or the dashboard's effects that depend on them would run on every render.
const NO_CATEGORIES: never[] = [];
const NO_ITEMS: MenuItem[] = [];
const metaByPlan: Record<PlanTier, RestaurantMeta> = {
  basic: { name: 'Bistro', tagline: '', themeColor: '#000', slug: 'bistro', plan: 'basic', template: 'modern' },
  plus: { name: 'Bistro', tagline: '', themeColor: '#000', slug: 'bistro', plan: 'plus', template: 'modern' },
  pro: { name: 'Bistro', tagline: '', themeColor: '#000', slug: 'bistro', plan: 'pro', template: 'modern' },
};
let currentPlan: PlanTier = 'pro';
vi.mock('../hooks/useRestaurantMenu', () => ({
  default: () => ({
    meta: metaByPlan[currentPlan],
    categories: NO_CATEGORIES,
    items: NO_ITEMS,
    loading: false,
    error: null,
    plan: currentPlan,
  }),
}));
// Keeps the options the dashboard passes, so a test can fire live events through them
let wsOptions: Record<string, (...args: never[]) => void> = {};
vi.mock('../hooks/useKitchenWebSocket', () => ({
  useKitchenWebSocket: (opts: typeof wsOptions) => {
    wsOptions = opts;
    return { isConnected: true };
  },
}));
vi.mock('../services/apiClient', async () => {
  const actual = await vi.importActual<typeof import('../services/apiClient')>('../services/apiClient');
  return { ...actual, getAdminToken: () => 'token', clearAdminToken: vi.fn() };
});
vi.mock('../services/menuService', async () => {
  const actual = await vi.importActual<typeof import('../services/menuService')>('../services/menuService');
  return { ...actual, fetchAdminTenantProfile: vi.fn().mockResolvedValue({ name: 'Bistro', slug: 'bistro' }) };
});

const dish = (name: string): MenuItem => ({
  id: name,
  name,
  price: 100,
  imageUrl: '',
  description: '',
  tags: [],
  available: true,
  categoryId: 'all',
});
const order = (name: string, status: OrderStatus): CartItem => ({
  item: dish(name),
  quantity: 1,
  orderId: `${name}-0000-0000-0000-000000000000`,
  status,
  tableNumber: '5',
  placedAt: Date.now(),
});
let kitchenOrders: CartItem[] = [];
const updateTableOrdersStatus = vi.fn();
const updateOrderStatus = vi.fn(async (..._args: unknown[]) => true);
const fetchMyTables = vi.fn(async () => [] as unknown[]);
const fetchAdminActiveOrders = vi.fn(async () => kitchenOrders.map((o) => ({ id: o.orderId })));
vi.mock('../services/orderService', async () => {
  const actual = await vi.importActual<typeof import('../services/orderService')>('../services/orderService');
  return {
    ...actual,
    fetchAdminActiveOrders: () => fetchAdminActiveOrders(),
    mapBackendOrderToCartItems: (bo: { id: string }) => kitchenOrders.filter((o) => o.orderId === bo.id),
    updateTableOrdersStatus: (...args: unknown[]) => updateTableOrdersStatus(...args),
    updateOrderStatus: (...args: unknown[]) => updateOrderStatus(...args),
    fetchMyTables: () => fetchMyTables(),
  };
});

const fetchStaff = vi.fn(async () => []);
vi.mock('../services/staffService', () => ({
  fetchStaff: () => fetchStaff(),
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
}));

const fetchBills = vi.fn(async () => [] as unknown[]);
vi.mock('../services/billService', () => ({
  fetchBills: () => fetchBills(),
  fetchMyShift: vi.fn(async () => null),
  startShift: vi.fn(),
  endShift: vi.fn(),
  requestBill: vi.fn(),
  collectBill: vi.fn(),
  confirmBill: vi.fn(),
  moveBill: vi.fn(),
  handoverBill: vi.fn(),
  fetchColleagues: vi.fn(async () => []),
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

import AdminDashboardPage from './AdminDashboardPage';
import { fetchAdminTenantProfile } from '../services/menuService';

/** Signs in as a staff member with this role, the way a successful login stores it. */
function signedInAs(role: string, full_name = 'Test Person') {
  localStorage.setItem('azai_staff_user', JSON.stringify({ id: 'u1', email: '', full_name, role, tenant_id: 't1' }));
}

function renderDashboard(path = '/bistro/admin') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/:restaurantName/admin" element={<AdminDashboardPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
  updateTableOrdersStatus.mockReset().mockResolvedValue(undefined);
  fetchAdminActiveOrders.mockClear();
  fetchStaff.mockClear();
  fetchBills.mockReset().mockResolvedValue([]);
  problemSvc.fetchDecisions.mockReset();
  updateOrderStatus.mockClear();
  fetchMyTables.mockReset().mockResolvedValue([]);
  wsOptions = {};
  kitchenOrders = [];
  currentPlan = 'pro';
});

afterEach(cleanup);

describe('AdminDashboardPage top bar', () => {
  it('shows the date pill across all dashboard views and hides any plan text badge', () => {
    currentPlan = 'pro';
    problemSvc.fetchDecisions.mockResolvedValue({ problems: [], walkouts: [] });
    renderDashboard();

    expect(screen.getByLabelText('Current date')).toBeTruthy();
    expect(screen.queryByText(/Pro/i)).toBeNull();

    for (const label of ['Kitchen Orders', 'Bills', 'Alerts', 'Staff', 'Tables & QR Codes', 'Settings']) {
      fireEvent.click(screen.getAllByText(label)[0].closest('button')!);
      expect(screen.getByLabelText('Current date')).toBeTruthy();
    }
  });

  it('adds the glowing golden ring to the manager avatar only on Pro', () => {
    currentPlan = 'pro';
    const { unmount } = renderDashboard();
    const proAccount = screen.getByLabelText('Signed in as Manager');
    expect(proAccount.querySelector('.admin-avatar-pro-glow')).toBeTruthy();
    unmount();

    currentPlan = 'basic';
    renderDashboard();
    const basicAccount = screen.getByLabelText('Signed in as Manager');
    expect(basicAccount.querySelector('.admin-avatar-pro-glow')).toBeNull();
  });
});

describe('AdminDashboardPage Start All (Plus kitchen)', () => {
  it('starts the new round without sending the ready dish back to cooking', async () => {
    currentPlan = 'plus';
    kitchenOrders = [order('Tibs', 'ready'), order('Coffee', 'not_started')];
    renderDashboard();

    fireEvent.click(screen.getAllByText('Kitchen Orders')[0].closest('button')!);
    fireEvent.click(await screen.findByText('Start All'));

    expect(updateTableOrdersStatus).toHaveBeenCalledWith('bistro', '5', 'preparing');
    // Coffee is now cooking (offers Mark Ready); Tibs is still ready (offers Served)
    expect(await screen.findByText('Mark Ready')).toBeTruthy();
    expect(screen.getByText('Served')).toBeTruthy();
    expect(screen.queryByText('Start Cooking')).toBeNull();
  });
});

describe('AdminDashboardPage screens by role', () => {
  const navItems = () => Array.from(document.querySelectorAll('.admin-nav-item')).map((el) => el.textContent?.trim());

  it('opens the kitchen for a chef and hides menu editing', async () => {
    currentPlan = 'plus';
    signedInAs('chef');
    kitchenOrders = [order('Coffee', 'not_started')];
    renderDashboard();

    expect(await screen.findByText('Start All')).toBeTruthy();
    // Kitchen Orders shows the number of open orders (1)
    expect(navItems()).toEqual(['Kitchen Orders1', 'Sign Out']);
    expect(screen.queryByLabelText('Add new dish')).toBeNull();
  });

  it('counts an order of two dishes once on the Kitchen Orders badge', async () => {
    signedInAs('chef');
    kitchenOrders = [
      { ...order('Tibs', 'not_started'), orderId: 'one-order' },
      { ...order('Buna', 'not_started'), orderId: 'one-order' },
    ];
    renderDashboard();

    await waitFor(() => expect(navItems()).toEqual(['Kitchen Orders1', 'Sign Out']));
  });

  it('treats a login from before the Pro roles (kitchen) as a chef', async () => {
    currentPlan = 'plus';
    signedInAs('kitchen');
    kitchenOrders = [order('Coffee', 'not_started')];
    renderDashboard();

    expect(await screen.findByText('Start All')).toBeTruthy();
  });

  it('shows a waiter their own screen and does not load kitchen orders', () => {
    currentPlan = 'plus';
    signedInAs('waiter', 'Abebe Kebede');
    renderDashboard();

    expect(screen.getByText('Hello, Abebe Kebede')).toBeTruthy();
    expect(screen.getByText('Signed in as Waiter')).toBeTruthy();
    expect(fetchAdminActiveOrders).not.toHaveBeenCalled();
  });

  it('shows a cashier their own screen', () => {
    currentPlan = 'plus';
    signedInAs('cashier', 'Liya');
    renderDashboard();

    expect(screen.getByText('Signed in as Cashier')).toBeTruthy();
  });

  it('gives waiters and cashiers no sidebar, only their own Sign out', () => {
    for (const role of ['waiter', 'cashier'] as const) {
      signedInAs(role, 'Liya');
      renderDashboard();
      // Their sidebar would hold nothing but Sign out, so it is left out (and so is its menu button on phones)
      expect(document.querySelector('.admin-sidebar')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Open navigation menu' })).toBeNull();
      expect(screen.getAllByRole('button', { name: /sign out/i }).length).toBeGreaterThan(0);
      cleanup();
    }
  });

  it('lets a manager open the Staff screen', async () => {
    signedInAs('manager');
    renderDashboard();

    fireEvent.click(screen.getByText('Staff', { selector: '.admin-nav-item span span' }));

    // Staff is its own page now, not a dialog over the dashboard
    expect(await screen.findByRole('region', { name: 'Staff' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Staff' })).toBeNull();
    expect(screen.getByText('Staff', { selector: '.admin-nav-item span span' }).closest('button')?.className).toContain('active');
    expect(fetchStaff).toHaveBeenCalledTimes(1);
  });

  it('opens Tables & QR Codes and Settings as pages', async () => {
    signedInAs('manager');
    renderDashboard();

    fireEvent.click(screen.getByText('Tables & QR Codes'));
    expect(await screen.findByRole('region', { name: 'Tables & QR Codes' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByText('Settings', { selector: '.admin-nav-item span' }));
    expect(await screen.findByRole('region', { name: 'Settings' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('opens the sidebar from the phone header, so a manager reaches every screen', () => {
    signedInAs('manager');
    renderDashboard();
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar Navigation' });
    expect(sidebar.className).not.toContain('mobile-open');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));

    expect(sidebar.className).toContain('mobile-open');
  });

  it('labels the phone tab for the dish list "Dishes", not "Staff"', () => {
    signedInAs('manager');
    renderDashboard();
    const tabs = within(screen.getByRole('navigation', { name: 'Mobile Navigation' }));

    expect(tabs.getByText('Dishes')).toBeTruthy();
    expect(tabs.queryByText('Staff')).toBeNull();
  });

  it('gives the dish editor the restaurant\'s default prep time', async () => {
    vi.mocked(fetchAdminTenantProfile).mockResolvedValueOnce({ name: 'Bistro', slug: 'bistro', settings: { default_prep_minutes: 20 } } as never);
    signedInAs('manager');
    renderDashboard();
    await waitFor(() => expect(fetchAdminTenantProfile).toHaveBeenCalled());

    fireEvent.click(screen.getAllByText('Add Dish')[0]);

    expect(await screen.findByText('Leave empty to use the restaurant default (20 min).')).toBeTruthy();
  });

  it('tells a turned-off staff member why they were signed out', async () => {
    currentPlan = 'plus';
    signedInAs('waiter');
    renderDashboard();

    act(() => {
      window.dispatchEvent(new CustomEvent('azai:auth:unauthorized', { detail: { code: 'STAFF_INACTIVE' } }));
    });

    expect(await screen.findByText(/Your account was turned off by a manager/)).toBeTruthy();
    expect(screen.getByLabelText('Phone number or email')).toBeTruthy();
  });
});

describe('AdminDashboardPage Pro screens', () => {
  it('gives a chef the Pro kitchen board and starts the whole order', async () => {
    signedInAs('chef');
    kitchenOrders = [order('Coffee', 'not_started')];
    renderDashboard();

    expect(await screen.findByLabelText('Current date')).toBeTruthy();
    expect(screen.queryByText('Tap to enable sound')).toBeNull();
    expect(screen.queryByRole('button', { name: /Sold out/ })).toBeNull();
    expect(screen.queryByText('Start All')).toBeNull();

    fireEvent.click(await screen.findByText('Start'));

    expect(updateOrderStatus).toHaveBeenCalledWith('bistro', 'Coffee-0000-0000-0000-000000000000', 'preparing');
    // Ticket moves to In Progress and displays Ordered time
    expect(await screen.findByText('In Progress')).toBeTruthy();
    expect(screen.getByText('Ordered time')).toBeTruthy();
    expect(screen.getByTestId('ticket-Coffee-0000-0000-0000-000000000000').getAttribute('data-timer')).toBe('green');
  });

  it('gives a waiter their tables and shows the food-ready bell as a banner', async () => {
    signedInAs('waiter', 'Abebe Kebede');
    renderDashboard();

    expect(await screen.findByText('My tables')).toBeTruthy();
    await waitFor(() => expect(fetchMyTables).toHaveBeenCalled());
    expect(fetchAdminActiveOrders).not.toHaveBeenCalled();

    act(() => wsOptions.onOrderReady?.({ order_id: 'o1', table_number: '5' } as never));

    expect((await screen.findByRole('alert')).textContent).toContain('Table 5: food is ready');
  });

  it('alerts a manager about an order cooking for twice its target', async () => {
    signedInAs('manager');
    renderDashboard();

    act(() => wsOptions.onOrderVeryLate?.({ order_id: 'o9', table_number: '7', target_minutes: 15, cooking_minutes: 31 } as never));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Table 7: cooking for 31 min (target 15 min)');
    fireEvent.click(within(alert).getByLabelText('Dismiss'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not show the very-late alert to a chef', async () => {
    signedInAs('chef');
    renderDashboard();

    act(() => wsOptions.onOrderVeryLate?.({ order_id: 'o9', table_number: '7', target_minutes: 15, cooking_minutes: 31 } as never));

    expect(screen.queryByText(/cooking for 31 min/)).toBeNull();
  });

  it('turns the old new-order chime off on Pro and keeps it below Pro', () => {
    signedInAs('chef');
    renderDashboard();
    expect(wsOptions.chimeOnNewOrder).toBe(false);
    cleanup();

    currentPlan = 'plus';
    signedInAs('chef');
    renderDashboard();
    expect(wsOptions.chimeOnNewOrder).toBe(true);
  });
});

describe('AdminDashboardPage bills (Pro)', () => {
  it('gives a cashier the Bills screen with the shift bar', async () => {
    signedInAs('cashier', 'Liya');
    renderDashboard();

    expect(await screen.findByRole('region', { name: 'Today at a glance' })).toBeTruthy();
    expect(screen.getByTestId('shift-status')).toBeTruthy();
    expect(fetchAdminActiveOrders).not.toHaveBeenCalled();
  });

  it('keeps a Plus cashier on the home screen', () => {
    currentPlan = 'plus';
    signedInAs('cashier', 'Liya');
    renderDashboard();

    expect(screen.getByText('Signed in as Cashier')).toBeTruthy();
  });

  it('lets a manager open Bills from the sidebar', async () => {
    signedInAs('manager');
    renderDashboard();

    fireEvent.click(screen.getByText('Bills', { selector: '.admin-nav-item span' }));

    expect(await screen.findByRole('region', { name: 'Today at a glance' })).toBeTruthy();
    expect(fetchBills).toHaveBeenCalled();
  });

  it('opens the page named in the address, so a reload stays on the same page', async () => {
    signedInAs('manager');
    renderDashboard('/bistro/admin?view=bills');

    expect(await screen.findByRole('region', { name: 'Today at a glance' })).toBeTruthy();
    expect(screen.getByText('Bills', { selector: '.admin-nav-item span' }).closest('button')?.className).toContain('active');
  });

  it('ignores an unknown page in the address and shows the dishes', () => {
    signedInAs('manager');
    renderDashboard('/bistro/admin?view=nonsense');

    expect(screen.getByText('Dashboard', { selector: '.admin-nav-item span' }).closest('button')?.className).toContain('active');
  });

  it('shows bill alerts as banners until dismissed', async () => {
    signedInAs('waiter', 'Abebe');
    renderDashboard();

    act(() => wsOptions.onStaffAlert?.('bill:requested' as never, { bill_id: 'b1', table_number: '5' } as never));
    act(() => wsOptions.onStaffAlert?.('table:long_open' as never, { bill_id: 'b2', table_number: '7' } as never));

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((a) => a.textContent)).toEqual([
      expect.stringContaining('Table 5 asks for the bill'),
      expect.stringContaining('Table 7 has been open a long time'),
    ]);
    fireEvent.click(within(alerts[0]).getByLabelText('Dismiss'));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
});

describe('AdminDashboardPage problems and reports (Pro)', () => {
  it('lets a manager open Alerts and Reports', async () => {
    problemSvc.fetchDecisions.mockResolvedValue({ problems: [], walkouts: [] });
    problemSvc.fetchDailyReport.mockResolvedValue({
      date: '2026-11-05', sales_by_method: [], sales_total: 0, waiters: [], walkouts: [], removed_dishes: [], kitchen: [], open_bills: [],
    });
    signedInAs('manager');
    renderDashboard();

    fireEvent.click(screen.getByText('Alerts', { selector: '.admin-nav-item span' }));
    expect(await screen.findByText('Nothing waiting for you.')).toBeTruthy();

    fireEvent.click(screen.getByText('Finance', { selector: '.admin-nav-item span' }));
    expect(await screen.findByRole('region', { name: 'Finance Dashboard' })).toBeTruthy();
  });

  it('shows problem and walkout alerts to the manager', async () => {
    signedInAs('manager');
    renderDashboard();

    act(() => wsOptions.onStaffAlert?.('problem:reported' as never, { table_number: '5' } as never));
    act(() => wsOptions.onStaffAlert?.('walkout:marked' as never, { bill_id: 'b7', table_number: '7' } as never));

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((a) => a.textContent)).toEqual([
      expect.stringContaining('Table 5 reported a problem with a dish'),
      expect.stringContaining('Table 7 left without paying'),
    ]);
  });

  it('hydrates seeded late orders, problems, walkouts, and bill requests into unified notice cards', async () => {
    kitchenOrders = [
      {
        ...order('Doro Wat', 'preparing'),
        tableNumber: '2',
        startedAt: Date.now() - 32 * 60_000,
        targetMinutes: 15,
      },
    ];
    problemSvc.fetchDecisions.mockResolvedValue({
      problems: [{ table_number: '5' }],
      walkouts: [{ bill_id: 'bw1', table_number: '2' }],
    });
    fetchBills.mockResolvedValue([{ id: 'b3', table_number: '3', status: 'bill_requested' }]);
    signedInAs('manager');
    renderDashboard();

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts.some((a) => a.className.includes('admin-notice-error') && a.textContent?.includes('Table 2: cooking for'))).toBe(true);
      expect(alerts.some((a) => a.className.includes('admin-notice-warning') && a.textContent?.includes('Table 5 reported a problem with a dish'))).toBe(true);
      expect(alerts.some((a) => a.className.includes('admin-notice-info') && a.textContent?.includes('Table 3 asks for the bill'))).toBe(true);
    });

    const alerts = screen.getAllByRole('alert');
    fireEvent.click(within(alerts[0]).getByLabelText('Dismiss'));
    expect(screen.getAllByRole('alert')).toHaveLength(alerts.length - 1);
  });

  it('animates and auto-dismisses notification cards after 6 seconds', () => {
    vi.useFakeTimers();
    try {
      signedInAs('manager');
      renderDashboard();

      act(() => wsOptions.onOrderVeryLate?.({ order_id: 'o99', table_number: '4', target_minutes: 15, cooking_minutes: 35 } as never));
      const alert = screen.getByRole('alert');
      expect(alert.className).not.toContain('is-leaving');

      act(() => {
        vi.advanceTimersByTime(5800);
      });
      expect(screen.getByRole('alert').className).toContain('is-leaving');

      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('connects Settings brand colors to the dashboard CSS variables live and on save', () => {
    signedInAs('manager');
    const { container } = renderDashboard();

    fireEvent.click(screen.getByText('Settings'));
    fireEvent.click(screen.getByRole('tab', { name: 'Appearance' }));

    const primaryInput = screen.getByLabelText('Colour code') as HTMLInputElement;
    const secondaryInput = screen.getByLabelText('Secondary colour code') as HTMLInputElement;
    expect(primaryInput.value).toBe('#FF5C60');
    expect(secondaryInput.value).toBe('#FF7B3D');

    fireEvent.change(primaryInput, { target: { value: '#2563EB' } });
    fireEvent.change(secondaryInput, { target: { value: '#0F766E' } });

    const root = container.querySelector('.admin-layout-root') as HTMLElement;
    expect(root.style.getPropertyValue('--admin-primary')).toBe('#2563EB');
    expect(root.style.getPropertyValue('--admin-secondary')).toBe('#0F766E');

    fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }));
    expect(root.style.getPropertyValue('--admin-primary')).toBe('#2563EB');
    expect(root.style.getPropertyValue('--admin-secondary')).toBe('#0F766E');
  });
});
