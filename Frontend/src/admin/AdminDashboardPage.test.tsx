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
// The manager's full menu (hidden dishes included); by default the same empty menu as the public one
const fetchAdminMenu = vi.fn();
const updateAdminItem = vi.fn(async (..._args: unknown[]) => ({ id: 'saved' }));
const deleteAdminCategory = vi.fn(async (..._args: unknown[]) => true);
vi.mock('../services/menuService', async () => {
  const actual = await vi.importActual<typeof import('../services/menuService')>('../services/menuService');
  return {
    ...actual,
    fetchAdminTenantProfile: vi.fn().mockResolvedValue({ name: 'Bistro', slug: 'bistro' }),
    fetchAdminMenu: () => fetchAdminMenu(),
    updateAdminItem: (...args: unknown[]) => updateAdminItem(...args),
    deleteAdminCategory: (...args: unknown[]) => deleteAdminCategory(...args),
  };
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
const toggleAdminItemSoldOut = vi.fn(async (..._args: unknown[]) => true);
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
    toggleAdminItemSoldOut: (...args: unknown[]) => toggleAdminItemSoldOut(...args),
  };
});

const fetchStaff = vi.fn(async () => []);
vi.mock('../services/staffService', () => ({
  fetchStaff: () => fetchStaff(),
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
}));

const fetchBills = vi.fn(async (_range?: { from: string; to: string }) => [] as unknown[]);
vi.mock('../services/billService', () => ({
  fetchBills: (range?: { from: string; to: string }) => fetchBills(range),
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
  // The cashier's shift panel asks for its report as soon as it opens
  problemSvc.fetchMyShiftReport.mockReset().mockRejectedValue(new Error('no shift yet'));
  updateOrderStatus.mockClear();
  fetchMyTables.mockReset().mockResolvedValue([]);
  fetchAdminMenu.mockReset().mockImplementation(async () => ({ meta: metaByPlan[currentPlan], categories: NO_CATEGORIES, items: NO_ITEMS }));
  updateAdminItem.mockClear();
  deleteAdminCategory.mockClear();
  toggleAdminItemSoldOut.mockClear();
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
    signedInAs('chef');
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

  it('puts a dish back to New when the server refuses to start it', async () => {
    currentPlan = 'plus';
    signedInAs('chef');
    kitchenOrders = [order('Coffee', 'not_started')];
    updateOrderStatus.mockRejectedValueOnce(new Error('insufficient permissions'));
    renderDashboard();

    fireEvent.click(await screen.findByText('Start Cooking'));

    await waitFor(() => expect(updateOrderStatus).toHaveBeenCalled());
    expect(await screen.findByText(/The server refused the change, so it was undone/)).toBeTruthy();
    expect(screen.getByText('Start Cooking')).toBeTruthy();
    expect(screen.queryByText('Mark Ready')).toBeNull();
  });

  it('puts back the dishes the server refuses after Start All', async () => {
    currentPlan = 'plus';
    signedInAs('chef');
    kitchenOrders = [order('Coffee', 'not_started')];
    updateTableOrdersStatus.mockResolvedValueOnce([kitchenOrders[0].orderId]);
    renderDashboard();

    fireEvent.click(await screen.findByText('Start All'));

    expect(await screen.findByText(/The server refused one dish at this table, so it was undone/)).toBeTruthy();
    expect(screen.getByText('Start Cooking')).toBeTruthy();
  });

  it('lets a Plus manager run the kitchen, since Plus has no chef or waiter accounts', async () => {
    currentPlan = 'plus';
    signedInAs('manager');
    kitchenOrders = [order('Tibs', 'ready'), order('Coffee', 'not_started')];
    renderDashboard('/bistro/admin?view=kitchen');

    fireEvent.click(await screen.findByText('Start All'));
    expect(updateTableOrdersStatus).toHaveBeenCalledWith('bistro', '5', 'preparing');
    expect(screen.getByText('Clear Kitchen')).toBeTruthy();

    // The manager also marks food served, as there are no waiters on Plus
    fireEvent.click(await screen.findByText('Served'));
    await waitFor(() => expect(updateOrderStatus).toHaveBeenCalledWith('bistro', kitchenOrders[0].orderId, 'complete'));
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

  it('gives waiters (and cashiers below Pro) no sidebar, only their own Sign out', () => {
    for (const [role, plan] of [['waiter', 'pro'], ['cashier', 'plus']] as const) {
      currentPlan = plan;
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
  it('gives a Pro cashier the manager-style sidebar, opening on the Dashboard', async () => {
    signedInAs('cashier', 'Liya');
    renderDashboard();

    const nav = Array.from(document.querySelectorAll('.admin-sidebar .admin-nav-item')).map((el) => el.textContent?.trim());
    expect(nav).toEqual(['Dashboard', 'Bills', 'History', 'Reports', 'Sign Out']);
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeTruthy();
    expect(await screen.findByTestId('kpi-open-tables')).toBeTruthy();
    // The bill board is on the Bills page; cashiers have no shift
    expect(screen.queryByRole('region', { name: 'Today at a glance' })).toBeNull();
    expect(screen.queryByTestId('shift-status')).toBeNull();
    expect(fetchAdminActiveOrders).not.toHaveBeenCalled();
    // The manager's menu tools stay out of the cashier's dashboard
    expect(screen.queryByText('Categories')).toBeNull();
  });

  it('moves a cashier between Bills, History and Reports, keeping the page in the address', async () => {
    signedInAs('cashier', 'Liya');
    renderDashboard();
    const open = (label: string) => fireEvent.click(document.querySelector(`.admin-sidebar`)!.querySelectorAll('.admin-nav-item')[['Dashboard', 'Bills', 'History', 'Reports'].indexOf(label)]);

    open('Bills');
    expect(screen.getByRole('heading', { level: 1, name: 'Bills' })).toBeTruthy();
    expect(await screen.findByRole('region', { name: 'Today at a glance' })).toBeTruthy();
    // Cashiers do not work in shifts: no shift bar on the board
    expect(screen.queryByTestId('shift-status')).toBeNull();
    expect(screen.queryByText('Start shift')).toBeNull();
    // Today's board only: the earlier days live on History
    expect(screen.queryByRole('group', { name: 'Earlier day' })).toBeNull();

    open('History');
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Filter/ })).toBeTruthy();
    // Opens on yesterday's closed bills
    await waitFor(() => expect(fetchBills).toHaveBeenCalledWith({ from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), to: expect.any(String) }));

    open('Reports');
    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Reports' })).toBeTruthy();
    expect(document.querySelector('.admin-nav-item.active')?.textContent).toBe('Reports');
  });

  it('reopens the cashier page from the address, and sends unknown or manager pages to the Dashboard', () => {
    signedInAs('cashier', 'Liya');
    renderDashboard('/bistro/admin?view=history');
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeTruthy();
    cleanup();

    for (const view of ['staff', 'kitchen', 'settings', 'nonsense']) {
      signedInAs('cashier', 'Liya');
      renderDashboard(`/bistro/admin?view=${view}`);
      expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeTruthy();
      cleanup();
    }
  });

  it('shows on the cashier sidebar how many bills wait for confirmation', async () => {
    fetchBills.mockResolvedValue([
      { id: 'b1', table_number: '1', status: 'collected', payments: [] },
      { id: 'b2', table_number: '2', status: 'collected', payments: [] },
      { id: 'b3', table_number: '3', status: 'open', payments: [] },
    ]);
    signedInAs('cashier', 'Liya');
    renderDashboard();

    expect((await screen.findByTestId('bills-count')).textContent).toBe('2');
    // The same bills fill the Dashboard's cards
    expect(screen.getByTestId('kpi-open-tables').textContent).toBe('3');
    fireEvent.click(screen.getByRole('button', { name: /more/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Bills' })).toBeTruthy();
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

  it('counts and shows money a cashier did not receive', async () => {
    problemSvc.fetchDecisions.mockResolvedValue({
      problems: [],
      walkouts: [],
      not_received: [{ id: 'nr1', table_number: '6', status: 'collected' }],
    });
    signedInAs('manager');
    renderDashboard();

    await waitFor(() =>
      expect(screen.getAllByRole('alert').some((a) => a.textContent?.includes('Table 6: the cashier did not receive the money'))).toBe(true)
    );
    expect(screen.getByTestId('alerts-count').textContent).toBe('1');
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

describe('AdminDashboardPage sold out and hidden dishes', () => {
  const buna: MenuItem = { ...dish('Buna'), id: 'buna', available: false, soldOut: true, hidden: false };
  const secret: MenuItem = { ...dish('Secret'), id: 'secret', available: false, soldOut: false, hidden: true };
  const tibs: MenuItem = { ...dish('Tibs'), id: 'tibs', available: true, soldOut: false, hidden: false };

  beforeEach(() => {
    signedInAs('manager');
    fetchAdminMenu.mockResolvedValue({ meta: metaByPlan.pro, categories: [], items: [buna, secret, tibs] });
  });

  async function editDish(name: string) {
    const card = (await screen.findByText(name)).closest('.admin-dish-card') as HTMLElement;
    fireEvent.click(within(card).getByLabelText('Dish actions'));
    fireEvent.click(within(card).getByText('Edit Dish'));
  }

  it('shows the manager hidden dishes from the full menu, marked Hidden', async () => {
    renderDashboard();
    expect(await screen.findByText('Secret')).toBeTruthy();
    expect(screen.getByText('HIDDEN')).toBeTruthy();
    expect(screen.getByText('SOLD OUT')).toBeTruthy();
  });

  it('does not load the full menu for staff who cannot edit it', async () => {
    signedInAs('chef');
    renderDashboard();
    await screen.findAllByText('Kitchen Orders');
    expect(fetchAdminMenu).not.toHaveBeenCalled();
  });

  it('keeps a sold-out dish shown on the menu when its price is edited', async () => {
    renderDashboard();
    await editDish('Buna');
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '65' } });
    fireEvent.click(screen.getByText('Save Changes'));

    await waitFor(() => expect(updateAdminItem).toHaveBeenCalledTimes(1));
    expect(updateAdminItem.mock.calls[0]).toEqual(['buna', expect.objectContaining({ price: 65, isAvailable: true })]);
    expect(toggleAdminItemSoldOut).not.toHaveBeenCalled();
  });

  it('hides a dish only through the Hide box, leaving its stock alone', async () => {
    renderDashboard();
    await editDish('Tibs');
    fireEvent.click(screen.getByLabelText('Hide from the customer menu'));
    fireEvent.click(screen.getByText('Save Changes'));

    await waitFor(() => expect(updateAdminItem).toHaveBeenCalledTimes(1));
    expect(updateAdminItem.mock.calls[0]).toEqual(['tibs', expect.objectContaining({ isAvailable: false })]);
    expect(toggleAdminItemSoldOut).not.toHaveBeenCalled();
  });

  it('shows a hidden dish again from the form', async () => {
    renderDashboard();
    await editDish('Secret');
    fireEvent.click(screen.getByLabelText('Hide from the customer menu'));
    fireEvent.click(screen.getByText('Save Changes'));

    await waitFor(() => expect(updateAdminItem).toHaveBeenCalledTimes(1));
    expect(updateAdminItem.mock.calls[0]).toEqual(['secret', expect.objectContaining({ isAvailable: true })]);
  });

  it('marks sold out from the form through the sold-out endpoint, not by hiding', async () => {
    renderDashboard();
    await editDish('Tibs');
    fireEvent.click(screen.getByLabelText('In stock (untick to show it as Sold Out)'));
    fireEvent.click(screen.getByText('Save Changes'));

    await waitFor(() => expect(toggleAdminItemSoldOut).toHaveBeenCalledWith('tibs', true));
    expect(updateAdminItem.mock.calls[0]).toEqual(['tibs', expect.objectContaining({ isAvailable: true })]);
  });

  it('toggles stock on the card without hiding the dish', async () => {
    renderDashboard();
    const card = (await screen.findByText('Buna')).closest('.admin-dish-card') as HTMLElement;
    fireEvent.click(within(card).getByText('Sold Out'));

    await waitFor(() => expect(toggleAdminItemSoldOut).toHaveBeenCalledWith('buna', false));
    expect(updateAdminItem).not.toHaveBeenCalled();
  });
});

describe('AdminDashboardPage stock filter and category delete', () => {
  const mains = { id: 'mains', name: 'Mains', sortOrder: 1 };
  const buna: MenuItem = { ...dish('Buna'), id: 'buna', categoryId: 'mains', available: false, soldOut: true, hidden: false };
  const secret: MenuItem = { ...dish('Secret'), id: 'secret', categoryId: 'mains', available: false, soldOut: false, hidden: true };
  const tibs: MenuItem = { ...dish('Tibs'), id: 'tibs', categoryId: 'mains', available: true, soldOut: false, hidden: false };

  beforeEach(() => signedInAs('manager'));

  const tab = (label: string) => within(screen.getByRole('group', { name: 'Show' })).getByText(label).closest('button') as HTMLElement;

  it('counts a hidden dish as in stock, not sold out', async () => {
    fetchAdminMenu.mockResolvedValue({ meta: metaByPlan.pro, categories: [mains], items: [buna, secret, tibs] });
    renderDashboard();
    await screen.findByText('Secret');
    expect(tab('Sold out').textContent).toBe('Sold out1');
    expect(tab('In stock').textContent).toBe('In stock2');
  });

  it('leaves hidden dishes out of the sold-out list', async () => {
    fetchAdminMenu.mockResolvedValue({ meta: metaByPlan.pro, categories: [mains], items: [secret, tibs] });
    renderDashboard();
    await screen.findByText('Secret');
    fireEvent.click(tab('Sold out'));
    fireEvent.click(await screen.findByText('Manage Sold Out Dishes'));
    expect(screen.getByText(/of 1 dishes marked as Sold Out/)).toBeTruthy();
  });

  it('warns that deleting a category deletes its dishes, then removes them from the screen', async () => {
    fetchAdminMenu.mockResolvedValue({ meta: metaByPlan.pro, categories: [mains], items: [buna, tibs] });
    renderDashboard();
    const card = (await screen.findByText('Mains')).closest('.admin-category-card') as HTMLElement;
    fireEvent.click(within(card).getByLabelText('Category options'));
    fireEvent.click(within(card).getByText('Delete'));

    expect(screen.getByText(/Deleting the category also deletes all of them, and this cannot be undone/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Category' }));

    await waitFor(() => expect(deleteAdminCategory).toHaveBeenCalledWith('mains'));
    await waitFor(() => expect(screen.queryByText('Tibs')).toBeNull());
    expect(screen.queryByText('Buna')).toBeNull();
  });
});
