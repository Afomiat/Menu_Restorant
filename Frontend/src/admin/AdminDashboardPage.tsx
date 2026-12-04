import { useState, useEffect, useCallback, useMemo, useRef, type CSSProperties } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Plus, AlertCircle, Sparkles, ChefHat, ExternalLink, UtensilsCrossed, ChevronLeft, ChevronRight, Menu as MenuIcon } from 'lucide-react';
import useRestaurantMenu from '../hooks/useRestaurantMenu';
import { PlanProvider } from '../context/PlanContext';
import {
  saveRestaurantMenu,
  resetRestaurantMenu,
  createAdminItem,
  updateAdminItem,
  deleteAdminItem,
  createAdminCategory,
  updateAdminCategory,
  deleteAdminCategory,
  updateAdminTenantTheme,
  fetchAdminTenantProfile,
  fetchAdminMenu,
} from '../services/menuService';
import {
  saveRestaurantOrders,
  fetchAdminActiveOrders,
  fetchAdminTables,
  mapBackendOrderToCartItems,
  mapBackendStatusToFrontend,
  toggleAdminItemSoldOut,
  updateOrderStatus,
  updateTableOrdersStatus,
  isTableActionTarget,
  cancelTableOrders,
  cancelAllActiveOrders,
  clearCompletedOrders,
} from '../services/orderService';
import { getAdminToken, clearAdminToken, getStoredStaff, type StaffUser } from '../services/apiClient';
import { canManage, canUseKitchen, canViewFinance, normalizeRole, roleLabel } from '../utils/roles';
import { t } from '../i18n/en';
import AdminStaffModal from './AdminStaffModal';
import AdminRoleHome from './AdminRoleHome';
import ProKitchenBoard from './ProKitchenBoard';
import WaiterTablesScreen, { type ReadyAlert } from './WaiterTablesScreen';
import { isBillAlertResolved } from '../utils/orderBoards';
import BillsScreen from './BillsScreen';
import CashierDashboard from './CashierDashboard';
import BillHistoryScreen from './BillHistoryScreen';
import CashierReports from './CashierReports';
import DecisionsScreen from './DecisionsScreen';
import { fetchDecisions } from '../services/problemService';
import { fetchBills } from '../services/billService';
import NoticeBanner, { type NoticeTone } from './NoticeBanner';
import FinancePage from './FinancePage';
import { BoardDatePill } from './AdminPageShell';
import { isAdminView, type AdminView } from '../utils/adminViews';
import { isSoldOut, withDishState } from '../utils/dish';
import { useBell } from '../hooks/useBell';
import { hasPlan } from '../utils/plan';

/** When cooking started: kept while cooking or later, set now when it starts, cleared when moved back to new. */
function startedAtFor(row: CartItem, status: OrderStatus): number | undefined {
  if (status === 'preparing') return row.startedAt ?? Date.now();
  if (status === 'not_started' || status === 'pending_grace') return undefined;
  return row.startedAt;
}

/** A live bill, table or shift alert shown as a banner until dismissed. */
interface StaffAlert {
  key: string;
  event: string;
  tableNumber: string;
  billId?: string;
}

// Alerts that ring the friendly bell; the rest use the alert sound
const BELL_ALERTS = new Set(['bill:requested', 'bill:collected', 'bill:handed_over']);

function staffAlertTone(event: string): NoticeTone {
  if (BELL_ALERTS.has(event)) return 'info';
  if (event === 'walkout:marked') return 'error';
  return 'warning';
}

const LEADING_EMOJI = /^(?:🔔|⚠️|🔄|✅)\s*/u;

function parseToastNotice(raw: string): { tone: NoticeTone; message: string } {
  const trimmed = raw.trim();
  const message = trimmed.replace(LEADING_EMOJI, '').trim();
  if (trimmed.startsWith('⚠️') || /\b(failed|couldn't|error|rejected)\b/i.test(message)) {
    return { tone: 'error', message };
  }
  if (/\bcancelled\b/i.test(message)) {
    return { tone: 'warning', message };
  }
  if (trimmed.startsWith('🔔') || trimmed.startsWith('🔄') || /\bsigned out\b/i.test(message)) {
    return { tone: 'info', message };
  }
  return { tone: 'success', message };
}

interface VeryLateAlert {
  orderId: string;
  tableNumber: string;
  cookingMinutes: number;
  targetMinutes: number;
}
import { useKitchenWebSocket } from '../hooks/useKitchenWebSocket';
import type { MenuItem, Category, RestaurantMeta, RestaurantMenu, CartItem, OrderStatus, PlanTier, Bill, Decisions } from '../types';
import { matchesSearchQuery } from '../utils/search';
import { DashboardSkeleton } from './Loading';
import NotFoundPage from '../pages/NotFoundPage';
import AdminSidebar from './AdminSidebar';
import AdminDishCard from './AdminDishCard';
import AdminCategoryCard from './AdminCategoryCard';
import AdminCategoryModal from './AdminCategoryModal';
import AdminEditCategoryModal from './AdminEditCategoryModal';
import AdminItemModal from './AdminItemModal';
import AdminSoldOutModal from './AdminSoldOutModal';
import AdminConfirmModal from './AdminConfirmModal';
import AdminSettingsModal from './AdminSettingsModal';
import AdminTablesModal from './AdminTablesModal';
import AdminKitchenView from './AdminKitchenView';
import AdminLoginModal from './AdminLoginModal';
import SearchBar from '../components/common/SearchBar';
import OfflineBanner from '../components/common/OfflineBanner';
import './admin.css';
import { tableLabel } from '../utils/table';

export default function AdminDashboardPage() {
  const { restaurantName } = useParams<{ restaurantName: string }>();
  const slug = restaurantName?.toLowerCase().trim() || 'unknown';

  const { meta: initialMeta, categories: initialCategories, items: initialItems, loading, error } =
    useRestaurantMenu(slug);

  // The plan tier is derived exclusively from the backend API response (PostgreSQL tenants.plan).
  // It is NOT overridable from the UI — the backend RequirePlan middleware is the real gate.
  const planFromBackend: PlanTier = initialMeta?.plan || 'basic';

  // The open page lives in the address (?view=bills), so a reload or a shared link opens the same page.
  // Roles still decide what may be shown: an address naming a page a role cannot see falls back below.
  const [searchParams, setSearchParams] = useSearchParams();
  const viewParam = searchParams.get('view');
  const activeView: AdminView = isAdminView(viewParam) ? viewParam : 'menu';
  const setActiveView = useCallback(
    (view: AdminView) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (view === 'menu') next.delete('view');
        else next.set('view', view);
        return next;
      });
    },
    [setSearchParams]
  );
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Local editable state
  const [meta, setMeta] = useState<RestaurantMeta | null>(null);
  const [previewColors, setPreviewColors] = useState<{ primary: string; secondary: string } | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    if (activeView !== 'settings') setPreviewColors(null);
  }, [activeView]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [kitchenOrders, setKitchenOrders] = useState<CartItem[]>([]);
  // False until the first list of kitchen orders arrives, so the kitchen never flashes "No open orders"
  const [kitchenLoaded, setKitchenLoaded] = useState(false);
  const [focusedKitchenTarget, setFocusedKitchenTarget] = useState<{ tableNumber: string; orderId?: string; seq: number } | null>(null);
  const [focusedBillTarget, setFocusedBillTarget] = useState<{ billId: string; seq: number } | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in-stock' | 'out-of-stock'>('all');

  // Category carousel scroll ref and state
  const categoryScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkCategoryScroll = () => {
    if (categoryScrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = categoryScrollRef.current;
      setCanScrollLeft(scrollLeft > 6);
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 6);
    }
  };

  useEffect(() => {
    checkCategoryScroll();
    const el = categoryScrollRef.current;
    if (!el) return;
    el.addEventListener('scroll', checkCategoryScroll, { passive: true });
    window.addEventListener('resize', checkCategoryScroll);
    return () => {
      el.removeEventListener('scroll', checkCategoryScroll);
      window.removeEventListener('resize', checkCategoryScroll);
    };
  }, [categories]);

  // Auto-scroll active category into view
  useEffect(() => {
    if (categoryScrollRef.current) {
      const activeEl = categoryScrollRef.current.querySelector<HTMLElement>('.admin-category-card.active');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
      setTimeout(checkCategoryScroll, 300);
    }
  }, [selectedCategory]);

  const handleCategoryScrollLeft = () => {
    if (categoryScrollRef.current) {
      categoryScrollRef.current.scrollBy({ left: -240, behavior: 'smooth' });
    }
  };

  const handleCategoryScrollRight = () => {
    if (categoryScrollRef.current) {
      categoryScrollRef.current.scrollBy({ left: 240, behavior: 'smooth' });
    }
  };

  // Modals state
  const [isDishModalOpen, setIsDishModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isSoldOutModalOpen, setIsSoldOutModalOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<MenuItem | null>(null);
  const [categoryToEdit, setCategoryToEdit] = useState<Category | null>(null);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);

  // Toast message (NoticeBanner auto-dismisses with exit animation after 6s)
  const [toastState, setToastState] = useState<{ text: string; key: number } | null>(null);
  const toastSeqRef = useRef(0);

  const showToast = (msg: string) => {
    toastSeqRef.current += 1;
    setToastState({ text: msg, key: toastSeqRef.current });
  };

  const [adminToken, setAdminToken] = useState<string | null>(getAdminToken());
  const [staffUser, setStaffUser] = useState<StaffUser | null>(getStoredStaff());

  // Each role sees its own screen. The backend enforces the same rules on every request.
  const staffRole = adminToken ? normalizeRole(staffUser?.role) ?? 'manager' : null;
  const isManager = canManage(staffRole);

  // Sync loaded menu into local state. A manager of a live restaurant edits the full menu, which
  // keeps hidden dishes and categories that the public menu leaves out, so they can be shown again.
  useEffect(() => {
    if (!initialMeta) return;
    setMeta(initialMeta);
    if (!(adminToken && isManager && initialMeta.slug)) {
      setCategories(initialCategories);
      setItems(initialItems);
      return;
    }
    let cancelled = false;
    fetchAdminMenu()
      .then((full) => {
        if (cancelled) return;
        setCategories(full.categories);
        setItems(full.items);
      })
      .catch(() => {
        if (cancelled) return;
        setCategories(initialCategories);
        setItems(initialItems);
      });
    return () => {
      cancelled = true;
    };
  }, [initialMeta, initialCategories, initialItems, adminToken, isManager]);
  const isFinance = canViewFinance(staffRole);
  const isFinanceRole = staffRole === 'finance';
  // A Pro cashier has Dashboard, Bills, History and Reports in the sidebar, like the manager
  const isCashierPro = staffRole === 'cashier' && hasPlan(planFromBackend, 'pro');
  // Waiters (and cashiers and finance staff without Pro) have no pages to switch between,
  // so they get no sidebar: their screen has its own Sign out button
  const hasSidebar = isManager || canUseKitchen(staffRole) || isCashierPro || (isFinance && hasPlan(planFromBackend, 'pro'));
  const viewToShow: AdminView =
    staffRole === 'chef'
      ? 'kitchen'
      : isCashierPro
      ? // Any other page in the address (a manager's link, an old bookmark) opens the cashier's Dashboard
        activeView === 'bills' || activeView === 'history' || activeView === 'reports'
        ? activeView
        : 'menu'
      : isFinanceRole
      ? activeView === 'reports'
        ? 'reports'
        : 'finance'
      : activeView;

  // Pro screens: the kitchen board, the waiter's tables, bells and alerts
  const isPro = hasPlan(planFromBackend, 'pro');
  const topbarTitle =
    isCashierPro
      ? viewToShow === 'bills'
        ? t.bills.title
        : viewToShow === 'history'
        ? t.cashierNav.history
        : viewToShow === 'reports'
        ? t.cashierReports.title
        : t.cashierNav.dashboard
      : viewToShow === 'kitchen'
      ? isPro
        ? t.kitchen.title
        : 'Live Kitchen Dispatch'
      : isManager && isPro && viewToShow === 'bills'
      ? t.bills.title
      : isManager && isPro && viewToShow === 'alerts'
      ? t.decisionsScreen.title
      : isFinance && isPro && (viewToShow === 'finance' || viewToShow === 'reports')
      ? t.financePage.title
      : isManager && viewToShow === 'staff'
      ? t.staff.title
      : isManager && viewToShow === 'tables'
      ? 'Tables & QR Codes'
      : isManager && viewToShow === 'settings'
      ? t.settings.pageTitle
      : 'Dashboard';
  const bell = useBell();
  const [readyAlerts, setReadyAlerts] = useState<ReadyAlert[]>([]);
  const [veryLateAlerts, setVeryLateAlerts] = useState<VeryLateAlert[]>([]);
  const [staffAlerts, setStaffAlerts] = useState<StaffAlert[]>([]);
  const dismissedAlertsRef = useRef<Set<string>>(new Set());

  // Bill banners clear themselves once the bill has moved on (collected, confirmed, walkout)
  const dropResolvedBillAlerts = useCallback((bills: Bill[]) => {
    setStaffAlerts((prev) => {
      const next = prev.filter((a) => !isBillAlertResolved(a.event, a.billId, bills));
      return next.length === prev.length ? prev : next;
    });
  }, []);
  const [ordersChanged, setOrdersChanged] = useState(0);
  const markOrdersChanged = () => setOrdersChanged((n) => n + 1);

  // Cashier (Pro): bills collected by waiters that wait for confirmation, shown on the sidebar's Bills
  // Today's bills also fill the cashier's Dashboard
  const [cashierBills, setCashierBills] = useState<Bill[] | null>(null);
  const cashierWaitingCount = cashierBills ? cashierBills.filter((b) => b.status === 'collected').length : null;
  const handleCashierBillsLoaded = useCallback(
    (bills: Bill[]) => {
      dropResolvedBillAlerts(bills);
      setCashierBills(bills);
    },
    [dropResolvedBillAlerts]
  );
  useEffect(() => {
    if (!adminToken || staffRole !== 'cashier' || !isPro) return;
    let cancelled = false;
    const load = () =>
      fetchBills()
        .then((bills) => !cancelled && handleCashierBillsLoaded(bills))
        .catch(() => {
          // The badge just stays as it was; the Bills page shows the error
        });
    load();
    const id = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [adminToken, staffRole, isPro, ordersChanged, handleCashierBillsLoaded]);

  // How many problems and walkouts wait for the manager, shown on the sidebar's Alerts
  const [decisionsCount, setDecisionsCount] = useState(0);
  const updateDecisionsCount = useCallback(
    (d: Decisions) => setDecisionsCount(d.problems.length + d.walkouts.length + (d.not_received?.length ?? 0)),
    []
  );
  useEffect(() => {
    if (!adminToken || !isManager || !isPro) return;
    let cancelled = false;
    Promise.allSettled([fetchDecisions(), fetchBills()]).then(([decRes, billsRes]) => {
      if (cancelled) return;
      const seeded: StaffAlert[] = [];
      if (decRes.status === 'fulfilled' && decRes.value) {
        const d = decRes.value;
        updateDecisionsCount(d);
        for (const p of d.problems || []) {
          seeded.push({ key: `problem:reported:${p.table_number}`, event: 'problem:reported', tableNumber: p.table_number });
        }
        for (const w of d.walkouts || []) {
          seeded.push({ key: `walkout:marked:${w.bill_id || w.table_number}`, event: 'walkout:marked', tableNumber: w.table_number, billId: w.bill_id });
        }
        for (const b of d.not_received || []) {
          seeded.push({ key: `bill:not_received:${b.id}`, event: 'bill:not_received', tableNumber: b.table_number, billId: b.id });
        }
      }
      if (billsRes.status === 'fulfilled' && Array.isArray(billsRes.value)) {
        for (const b of billsRes.value) {
          if (b.status === 'bill_requested') {
            seeded.push({ key: `bill:requested:${b.id}`, event: 'bill:requested', tableNumber: b.table_number, billId: b.id });
          }
        }
      }
      if (seeded.length > 0) {
        setStaffAlerts((prev) => {
          const next = [...prev];
          for (const item of seeded) {
            if (!dismissedAlertsRef.current.has(item.key) && !next.some((a) => a.key === item.key)) {
              next.push(item);
            }
          }
          return next.length === prev.length ? prev : next;
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [adminToken, isManager, isPro, ordersChanged, updateDecisionsCount]);

  // Fallback map of table number -> assigned waiter name for Pro kitchen view
  const [tableWaiters, setTableWaiters] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!adminToken || !isManager || !isPro || viewToShow !== 'kitchen') return;
    let cancelled = false;
    Promise.resolve()
      .then(fetchAdminTables)
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return;
        const map: Record<string, string> = {};
        for (const r of rows) {
          if (r.table_number && r.assigned_waiter_name) {
            map[r.table_number] = r.assigned_waiter_name;
          }
        }
        setTableWaiters(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [adminToken, isManager, isPro, viewToShow]);


  // Live WebSocket feed for real-time Kitchen Display System (Plus and Pro)
  useKitchenWebSocket({
    token: adminToken,
    // Pro screens ring their own bell (the kitchen for new orders, waiters for their tables)
    chimeOnNewOrder: !isPro,
    onOrderReady: (data) => {
      if (!data?.order_id) return;
      setReadyAlerts((prev) =>
        prev.some((a) => a.orderId === data.order_id) ? prev : [...prev, { orderId: data.order_id, tableNumber: data.table_number }]
      );
      bell.ring('bell');
      markOrdersChanged();
    },
    onStaffAlert: (event, data) => {
      const key = `${event}:${data.bill_id || data.table_number || Date.now()}`;
      setStaffAlerts((prev) =>
        prev.some((a) => a.key === key) ? prev : [...prev, { key, event, tableNumber: data.table_number || '', billId: data.bill_id }]
      );
      bell.ring(BELL_ALERTS.has(event) ? 'bell' : 'alert');
      markOrdersChanged();
    },
    onOrderVeryLate: (data) => {
      if (!data?.order_id) return;
      setVeryLateAlerts((prev) =>
        prev.some((a) => a.orderId === data.order_id)
          ? prev
          : [...prev, { orderId: data.order_id, tableNumber: data.table_number, cookingMinutes: data.cooking_minutes, targetMinutes: data.target_minutes }]
      );
      bell.ring('alert');
    },
    onOrderCreated: (orderData: any) => {
      if (!orderData) return;
      markOrdersChanged();
      const newItems = mapBackendOrderToCartItems(orderData, items);
      setKitchenOrders((prev) => {
        const filtered = prev.filter((o) => o.orderId !== orderData.id);
        const updated = [...newItems, ...filtered];
        saveRestaurantOrders(slug, updated);
        return updated;
      });
      showToast(`🔔 New Order #${orderData.id?.slice(-4)} received (${orderData.table_number ? tableLabel(orderData.table_number) : 'Direct'})`);
    },
    onOrderCancelled: (cancelledOrderId: string) => {
      if (!cancelledOrderId) return;
      setKitchenOrders((prev) => {
        const updated = prev.map((o) =>
          o.orderId === cancelledOrderId ? { ...o, status: 'cancelled' as const } : o
        );
        saveRestaurantOrders(slug, updated);
        return updated;
      });
      showToast(`⚠️ Order #${cancelledOrderId.slice(-4)} cancelled`);
    },
    onOrderStatusUpdated: (orderId: string, status: string) => {
      if (!orderId || !status) return;
      markOrdersChanged();
      const mapped = mapBackendStatusToFrontend(status);
      setKitchenOrders((prev) => {
        const updated = prev.map((o) => (o.orderId === orderId ? { ...o, status: mapped, startedAt: startedAtFor(o, mapped) } : o));
        saveRestaurantOrders(slug, updated);
        return updated;
      });
    },
  });

  // Listen for unauthorized 401 events to prompt login
  useEffect(() => {
    const handleUnauthorized = (event: Event) => {
      setAdminToken(null);
      setStaffUser(null);
      if ((event as CustomEvent<{ code?: string }>).detail?.code === 'STAFF_INACTIVE') {
        setLoginNotice(t.inactiveNotice);
      }
    };
    window.addEventListener('azai:auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('azai:auth:unauthorized', handleUnauthorized);
  }, []);

  // The staff token is stored per browser, not per restaurant. Make sure it belongs to the
  // restaurant in the URL; otherwise every edit would be sent on behalf of another tenant.
  const liveTenantSlug = initialMeta?.slug?.toLowerCase();
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  // The restaurant's default prep time (Settings), shown in the dish editor for dishes without their own
  const [defaultPrepMinutes, setDefaultPrepMinutes] = useState(15);
  // The bill timings (Settings) that decide when a bill shows under Alerts
  const [billTimings, setBillTimings] = useState({ escalation: 20, confirm: 15 });

  useEffect(() => {
    if (!adminToken || !liveTenantSlug) return;

    let cancelled = false;
    fetchAdminTenantProfile().then((profile) => {
      if (cancelled) return;
      const prep = profile?.settings?.default_prep_minutes;
      if (prep) setDefaultPrepMinutes(prep);
      const s = profile?.settings;
      if (s?.bill_escalation_minutes && s?.confirm_reminder_minutes) {
        setBillTimings({ escalation: s.bill_escalation_minutes, confirm: s.confirm_reminder_minutes });
      }
      const profileSlug = profile?.slug?.toLowerCase();
      if (profileSlug && profileSlug !== liveTenantSlug) {
        clearAdminToken();
        setAdminToken(null);
        setLoginNotice(
          `You were signed in to "${profile?.name || profileSlug}". Sign in with a staff account for this restaurant to manage its menu.`
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [adminToken, liveTenantSlug]);

  // Authoritatively fetch active kitchen orders from PostgreSQL backend
  const canSeeKitchen = canUseKitchen(staffRole);
  useEffect(() => {
    if (!adminToken || !canSeeKitchen) {
      return;
    }

    fetchAdminActiveOrders()
      .then((backendOrders) => {
        if (backendOrders && backendOrders.length > 0) {
          const liveItems = backendOrders.flatMap((bo) => mapBackendOrderToCartItems(bo, items));
          setKitchenOrders(liveItems);
          saveRestaurantOrders(slug, liveItems);
        } else {
          setKitchenOrders([]);
          saveRestaurantOrders(slug, []);
        }
      })
      .finally(() => setKitchenLoaded(true));
  }, [slug, items, adminToken, canSeeKitchen]);

  useEffect(() => {
    if (!adminToken || !isManager || !isPro || kitchenOrders.length === 0) return;
    const now = Date.now();
    const lateFromOrders: VeryLateAlert[] = [];
    for (const o of kitchenOrders) {
      if (o.status !== 'preparing' || !o.orderId || !o.startedAt) continue;
      const target = o.targetMinutes || defaultPrepMinutes;
      const mins = Math.floor((now - o.startedAt) / 60_000);
      if (mins >= target * 2 && !dismissedAlertsRef.current.has(`late:${o.orderId}`) && !lateFromOrders.some((a) => a.orderId === o.orderId)) {
        lateFromOrders.push({ orderId: o.orderId, tableNumber: o.tableNumber || '', cookingMinutes: mins, targetMinutes: target });
      }
    }
    if (lateFromOrders.length > 0) {
      setVeryLateAlerts((prev) => {
        const next = [...prev];
        for (const item of lateFromOrders) {
          if (!next.some((a) => a.orderId === item.orderId)) next.push(item);
        }
        return next.length === prev.length ? prev : next;
      });
    }
  }, [adminToken, isManager, isPro, kitchenOrders, defaultPrepMinutes]);

  const handleLogout = () => {
    clearAdminToken();
    setAdminToken(null);
    setStaffUser(null);
    setActiveView('menu');
    showToast('Signed out of staff console');
  };

  // ── Optimistic Kitchen Order Handlers (Instant 0ms UI feedback) ───────────
  // Kitchen changes show at once; when the server refuses one, these put the orders back as they were
  const restoreKitchenOrders = (before: CartItem[], ids?: Set<string>) => {
    setKitchenOrders((current) => {
      const restored = ids
        ? current.map((o) => (o.orderId && ids.has(o.orderId) ? before.find((b) => b.orderId === o.orderId) ?? o : o))
        : before;
      saveRestaurantOrders(slug, restored);
      return restored;
    });
  };

  const handleKitchenOrderStatusChange = (orderId: string, status: OrderStatus) => {
    const before = kitchenOrders;
    // 1. Optimistically update local React state immediately (0ms perceived latency)
    setKitchenOrders((prev) => {
      const updated = prev.map((o) =>
        o.orderId === orderId ? { ...o, status, statusUpdatedAt: Date.now(), startedAt: startedAtFor(o, status) } : o
      );
      saveRestaurantOrders(slug, updated);
      return updated;
    });

    // 2. Persist to server; if it refuses, the order goes back to how it was
    updateOrderStatus(slug, orderId, status).catch((err) => {
      console.error('Failed to update order status on server:', err);
      restoreKitchenOrders(before, new Set([orderId]));
      showToast(`⚠️ The server refused the change, so it was undone: ${(err as Error)?.message || 'please try again'}`);
    });
  };

  const handleKitchenTableStatusChange = (tableNumber: string, status: OrderStatus) => {
    const before = kitchenOrders;
    // 1. Optimistically update the orders at this table that the action moves forward
    setKitchenOrders((prev) =>
      prev.map((o) =>
        isTableActionTarget(o, tableNumber, status) ? { ...o, status, statusUpdatedAt: Date.now(), startedAt: startedAtFor(o, status) } : o
      )
    );

    // 2. Save and persist to server; the service picks the same orders from saved state and returns the ones it refused
    updateTableOrdersStatus(slug, tableNumber, status)
      .then((refused) => {
        if (refused?.length) {
          restoreKitchenOrders(before, new Set(refused));
          showToast(`⚠️ The server refused ${refused.length === 1 ? 'one dish' : `${refused.length} dishes`} at this table, so ${refused.length === 1 ? 'it was' : 'they were'} undone`);
        }
      })
      .catch((err) => {
        console.error('Failed to update table orders on server:', err);
        restoreKitchenOrders(before);
        showToast('⚠️ The server refused the change, so it was undone');
      });
  };

  const handleKitchenTableCancel = (tableNumber: string) => {
    const before = kitchenOrders;
    // 1. Optimistic instant UI update
    setKitchenOrders((prev) => {
      const updated = prev.map((o) =>
        o.tableNumber === tableNumber && o.status !== 'complete' && o.status !== 'cancelled'
          ? { ...o, status: 'cancelled' as const }
          : o
      );
      saveRestaurantOrders(slug, updated);
      return updated;
    });

    cancelTableOrders(slug, tableNumber).catch((err) => {
      console.error('Failed to cancel table orders on server:', err);
      restoreKitchenOrders(before);
      showToast('⚠️ The server refused to cancel these orders, so they were put back');
    });
  };

  const handleKitchenClearAllQueue = () => {
    const before = kitchenOrders;
    // 1. Optimistic instant UI update
    setKitchenOrders((prev) => {
      const updated = prev.map((o) =>
        o.status !== 'complete' && o.status !== 'cancelled'
          ? { ...o, status: 'cancelled' as const }
          : o
      );
      saveRestaurantOrders(slug, updated);
      return updated;
    });

    cancelAllActiveOrders(slug).catch((err) => {
      console.error('Failed to clear kitchen queue on server:', err);
      restoreKitchenOrders(before);
      showToast('⚠️ The server refused to clear the kitchen, so the orders were put back');
    });
  };

  const handleKitchenClearHistory = () => {
    setKitchenOrders((prev) => {
      const updated = prev.filter((o) => o.status !== 'complete' && o.status !== 'cancelled');
      saveRestaurantOrders(slug, updated);
      return updated;
    });
    clearCompletedOrders(slug);
  };

  // Automatic live persistence helper
  const persistChanges = (
    updatedItems: MenuItem[],
    updatedCategories: Category[] = categories,
    updatedMeta: RestaurantMeta = meta!
  ) => {
    if (!updatedMeta) return;
    const currentMenu: RestaurantMenu = {
      meta: updatedMeta,
      categories: updatedCategories,
      items: updatedItems,
    };
    saveRestaurantMenu(slug, currentMenu);
  };

  // Connect saved (or live-previewed) brand colors to the admin CSS color system
  const adminThemeStyle = useMemo<CSSProperties>(() => {
    const primary = previewColors?.primary || meta?.colors?.primary || meta?.theme?.primary;
    const secondary = previewColors?.secondary || meta?.colors?.secondary || meta?.theme?.secondary;
    return {
      ...(primary ? { '--admin-primary': primary } : {}),
      ...(secondary ? { '--admin-secondary': secondary } : {}),
    } as CSSProperties;
  }, [previewColors, meta?.colors?.primary, meta?.colors?.secondary, meta?.theme?.primary, meta?.theme?.secondary]);

  const handleSaveSettings = async (updatedMeta: RestaurantMeta, successMessage = '✅ Restaurant settings saved') => {
    const previousMeta = meta;
    setPreviewColors(null);
    setMeta(updatedMeta);

    if (liveTenantSlug) {
      // The backend replaces theme_config as a whole, so send every branding field.
      const { primary, secondary, ...colorTokens } = updatedMeta.theme || updatedMeta.colors || { primary: '', secondary: '' };
      const themeToSave = {
        ...colorTokens,
        primaryColor: primary || undefined,
        secondaryColor: secondary || undefined,
        secondary: secondary || undefined,
        template: updatedMeta.template,
        tagline: updatedMeta.tagline || undefined,
        welcomeMessage: updatedMeta.heroSubtitle || undefined,
        bannerUrl: updatedMeta.heroImageUrl,
        logoUrl: updatedMeta.logoUrl,
        address: updatedMeta.deliveryAddress,
        openingHours: updatedMeta.openingHours,
        heroBadges: updatedMeta.heroBadges,
      };
      try {
        await updateAdminTenantTheme(themeToSave);
      } catch (err) {
        setMeta(previousMeta);
        showToast(`⚠️ Couldn't save settings: ${(err as Error)?.message || 'the server rejected the change'}`);
        return;
      }
    }

    persistChanges(items, categories, updatedMeta);
    showToast(successMessage);
  };

  const handleResetToDefault = () => {
    resetRestaurantMenu(slug);
    showToast('🔄 Restored menu from original JSON file');
    setTimeout(() => {
      window.location.reload();
    }, 400);
  };

  // Category name map for quick lookup
  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((cat) => map.set(cat.id, cat.name));
    return map;
  }, [categories]);

  // Category-scoped items (before applying search or stock filter)
  const categoryScopedItems = useMemo(() => {
    return selectedCategory === 'all'
      ? items
      : items.filter((item) => item.categoryId === selectedCategory);
  }, [items, selectedCategory]);

  const catTotalCount = categoryScopedItems.length;
  // Stock is about sold out only: a hidden dish is still in stock, it is just off the customer menu
  const catInStockCount = categoryScopedItems.filter((it) => !isSoldOut(it)).length;
  const catSoldOutCount = categoryScopedItems.filter((it) => isSoldOut(it)).length;

  // Filtered dishes with intelligent multi-field search and global matching
  const filteredItems = useMemo(() => {
    const isSearching = Boolean(searchQuery.trim());
    return items.filter((item) => {
      const catName = categoryNameMap.get(item.categoryId);
      const matchesSearch = matchesSearchQuery(item, searchQuery, catName);

      // When actively searching, search across all categories so the user finds any dish immediately
      const matchesCat = isSearching
        ? true
        : selectedCategory === 'all' || item.categoryId === selectedCategory;

      const matchesStock =
        stockFilter === 'all' ||
        (stockFilter === 'in-stock' && !isSoldOut(item)) ||
        (stockFilter === 'out-of-stock' && isSoldOut(item));

      return matchesSearch && matchesCat && matchesStock;
    });
  }, [items, searchQuery, selectedCategory, stockFilter, categoryNameMap]);

  if (error === 'not-found') {
    return <NotFoundPage />;
  }

  if (loading || !meta) {
    return <DashboardSkeleton />;
  }

  const activeCurrency = meta.currency || 'ETB';

  // ── Action Handlers with Automatic Real-Time Persistence ────────────────────

  // Applies a change on screen right away, then confirms it with the backend for live
  // (database) restaurants. Success is only reported once the backend accepts the change;
  // on failure the previous state is restored and the backend's error is shown.
  // Local demo menus (static JSON) have no backend and are persisted to this browser only.
  // A request may resolve with `partialError` when the backend accepted only part of a
  // batch; the confirmed part is kept and the error is shown instead of the success message.
  const commitChange = async (
    next: { items?: MenuItem[]; categories?: Category[] },
    request: () => Promise<{ items?: MenuItem[]; categories?: Category[]; partialError?: string } | void>,
    successMessage: string,
    failureMessage: string
  ): Promise<boolean> => {
    const previousItems = items;
    const previousCategories = categories;
    let finalItems = next.items ?? items;
    let finalCategories = next.categories ?? categories;
    let partialError: string | undefined;
    setItems(finalItems);
    setCategories(finalCategories);

    if (liveTenantSlug) {
      try {
        const confirmed = await request();
        if (confirmed?.items) finalItems = confirmed.items;
        if (confirmed?.categories) finalCategories = confirmed.categories;
        partialError = confirmed?.partialError;
      } catch (err) {
        setItems(previousItems);
        setCategories(previousCategories);
        showToast(`⚠️ ${failureMessage}: ${(err as Error)?.message || 'the server rejected the change'}`);
        return false;
      }
      setItems(finalItems);
      setCategories(finalCategories);
    }

    persistChanges(finalItems, finalCategories);
    if (partialError) {
      showToast(`⚠️ ${failureMessage}: ${partialError}`);
      return false;
    }
    showToast(successMessage);
    return true;
  };

  const toBackendItem = (item: MenuItem) => ({
    categoryId: item.categoryId,
    name: item.name,
    description: item.description,
    price: item.price,
    imageUrl: item.imageUrl,
    tags: item.tags,
    // "Available" on the server means shown on the menu; sold out is saved separately (setSoldOutOnBackend)
    isAvailable: item.hidden !== true,
    prepMinutes: item.prepMinutes ?? null,
  });

  const setSoldOutOnBackend = async (itemId: string, isSoldOut: boolean) => {
    if (!(await toggleAdminItemSoldOut(itemId, isSoldOut))) {
      throw new Error('the server rejected the change');
    }
  };

  const handleUpdatePrice = (itemId: string, newPrice: number) => {
    const updated = items.map((it) => (it.id === itemId ? { ...it, price: newPrice } : it));
    const it = updated.find((x) => x.id === itemId);
    if (!it) return;
    commitChange(
      { items: updated },
      () => updateAdminItem(itemId, toBackendItem(it)).then(() => undefined),
      `Updated price to ${newPrice} ${activeCurrency}`,
      `Couldn't update the price of "${it.name}"`
    );
  };

  const handleToggleStock = (itemId: string) => {
    const updated = items.map((it) => (it.id === itemId ? withDishState(it, { soldOut: !isSoldOut(it) }) : it));
    const toggled = updated.find((it) => it.id === itemId);
    if (!toggled) return;
    const nowSoldOut = isSoldOut(toggled);
    commitChange(
      { items: updated },
      () => setSoldOutOnBackend(itemId, nowSoldOut),
      nowSoldOut ? `"${toggled.name}" marked as Sold Out` : `"${toggled.name}" is now In Stock`,
      `Couldn't change stock for "${toggled.name}"`
    );
  };

  const handleDeleteItem = (itemId: string) => {
    const removed = items.find((it) => it.id === itemId);
    commitChange(
      { items: items.filter((it) => it.id !== itemId) },
      () => deleteAdminItem(itemId).then(() => undefined),
      'Dish removed from menu',
      `Couldn't remove "${removed?.name || 'dish'}"`
    );
  };

  const handleSaveItem = (savedItem: MenuItem) => {
    const previous = items.find((it) => it.id === savedItem.id);
    if (previous) {
      // Sold out has its own endpoint: the dish edit only saves it when the form changed it
      const soldOutChanged = isSoldOut(previous) !== isSoldOut(savedItem);
      commitChange(
        { items: items.map((it) => (it.id === savedItem.id ? savedItem : it)) },
        async () => {
          await updateAdminItem(savedItem.id, toBackendItem(savedItem));
          if (soldOutChanged) await setSoldOutOnBackend(savedItem.id, isSoldOut(savedItem));
        },
        `Saved "${savedItem.name}"`,
        `Couldn't save "${savedItem.name}"`
      );
      return;
    }

    const withNewItem = [savedItem, ...items];
    commitChange(
      { items: withNewItem },
      async () => {
        const created = await createAdminItem(toBackendItem(savedItem));
        if (!created?.id) throw new Error('the server did not return the new dish');
        // A new dish starts shown and in stock on the server; apply what the form chose
        if (savedItem.hidden) await updateAdminItem(created.id, toBackendItem(savedItem));
        if (isSoldOut(savedItem)) await setSoldOutOnBackend(created.id, true);
        // Swap the temporary client id for the database id so later edits reach the backend
        return { items: withNewItem.map((it) => (it.id === savedItem.id ? { ...it, id: created.id } : it)) };
      },
      `Added "${savedItem.name}"`,
      `Couldn't add "${savedItem.name}"`
    );
  };

  const handleUpdateCategories = (newCategories: Category[]) => {
    const existingCatIds = new Set(categories.map((c) => c.id));
    commitChange(
      { categories: newCategories },
      async () => {
        const confirmed = await Promise.all(
          newCategories.map(async (nc, idx) => {
            if (existingCatIds.has(nc.id)) return nc;
            const created = await createAdminCategory(nc.name, idx);
            if (!created?.id) throw new Error(`the server did not return category "${nc.name}"`);
            return { ...nc, id: created.id };
          })
        );
        return { categories: confirmed };
      },
      'Categories updated',
      "Couldn't update categories"
    );
  };

  const handleRenameCategory = (categoryId: string, newName: string) => {
    const category = categories.find((cat) => cat.id === categoryId);
    commitChange(
      { categories: categories.map((cat) => (cat.id === categoryId ? { ...cat, name: newName } : cat)) },
      () => updateAdminCategory(categoryId, newName, category?.sortOrder ?? 0).then(() => undefined),
      `Renamed category to "${newName}"`,
      `Couldn't rename category "${category?.name || ''}"`
    );
  };

  const confirmDeleteCategory = () => {
    if (!categoryToDelete) return;
    const deleting = categoryToDelete;
    setCategoryToDelete(null);
    commitChange(
      // The server deletes the category's dishes with it, so they leave the screen too
      { categories: categories.filter((c) => c.id !== deleting.id), items: items.filter((it) => it.categoryId !== deleting.id) },
      () => deleteAdminCategory(deleting.id).then(() => undefined),
      `Category "${deleting.name}" deleted`,
      `Couldn't delete category "${deleting.name}"`
    ).then((ok) => {
      if (ok && selectedCategory === deleting.id) {
        setSelectedCategory('all');
      }
    });
  };

  const handleSaveSoldOut = (soldOutIds: Set<string>) => {
    // Hidden dishes are not in the Sold Out list, so their state is left as it is
    const changed = items.filter((it) => !it.hidden && isSoldOut(it) !== soldOutIds.has(it.id));
    commitChange(
      { items: items.map((it) => (it.hidden ? it : withDishState(it, { soldOut: soldOutIds.has(it.id) }))) },
      async () => {
        const results = await Promise.allSettled(
          changed.map((it) => setSoldOutOnBackend(it.id, soldOutIds.has(it.id)))
        );
        const failed = results.filter((r) => r.status === 'rejected').length;
        if (failed === 0) return;
        if (failed === changed.length) throw new Error('the server rejected the change');
        // Keep the dishes the backend accepted; the rest stay as they were
        const accepted = new Set(changed.filter((_, i) => results[i].status === 'fulfilled').map((it) => it.id));
        return {
          items: items.map((it) => (accepted.has(it.id) ? { ...it, available: !soldOutIds.has(it.id) } : it)),
          partialError: `${failed} of ${changed.length} dishes were not updated`,
        };
      },
      `✅ Updated sold out items (${soldOutIds.size} sold out)`,
      "Couldn't update sold out items"
    );
  };

  const itemsInDeletingCat = categoryToDelete
    ? items.filter((it) => it.categoryId === categoryToDelete.id).length
    : 0;

  const soldOutCount = items.filter((it) => !it.hidden && isSoldOut(it)).length;
  // Hidden dishes are off the customer menu, so they cannot be sold out
  const soldOutListItems = items.filter((it) => !it.hidden);

  // Open orders (tickets), not dish lines: an order of Tibs and Buna counts once, like on the kitchen board
  const activeOrdersCount = new Set(
    kitchenOrders
      .filter((o) => o.status !== 'complete' && o.status !== 'cancelled' && o.status !== 'delivered')
      .map((o, i) => o.orderId || `row-${i}`)
  ).size;

  return (
    <PlanProvider plan={planFromBackend}>
    <div className="admin-layout-root" style={adminThemeStyle}>
      <OfflineBanner />
      {/* GoMeal Style Left Navigation Sidebar with Mobile Drawer Support */}
      {hasSidebar && (
      <AdminSidebar
        meta={meta!}
        slug={slug}
        activeView={viewToShow}
        onSelectView={(view) => setActiveView(view)}
        activeOrdersCount={activeOrdersCount}
        onOpenTables={() => setActiveView('tables')}
        onOpenSettings={() => setActiveView('settings')}
        onOpenStaff={() => setActiveView('staff')}
        onLogout={handleLogout}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        role={staffRole}
        fullName={staffUser?.full_name}
        alertsCount={decisionsCount}
        billsCount={cashierWaitingCount ?? 0}
      />
      )}

      {/* Mobile Top Header (Visible on screens <= 1024px) */}
      <header className="admin-mobile-header">
        <div className="admin-mobile-header-brand">
          {/* Opens the sidebar drawer: on phones and tablets it is the only way to Bills, Alerts,
              Reports, Staff, Tables, Settings and Sign Out */}
          {hasSidebar && (
            <button
              type="button"
              className="admin-mobile-menu-btn"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={isMobileSidebarOpen}
            >
              <MenuIcon size={22} />
            </button>
          )}
          <span className="admin-mobile-title-wrap">
            <span className="admin-mobile-title">{meta?.name || 'Dashboard'}</span>
            {staffRole && <span className="admin-mobile-role">{roleLabel(staffRole)}</span>}
          </span>
        </div>

        {isManager && (
          <div className="admin-mobile-header-actions">
            <button
              type="button"
              className="admin-mobile-header-add-btn"
              onClick={() => {
                setEditingItem(null);
                setIsDishModalOpen(true);
              }}
              aria-label="Add new dish"
            >
              <Plus size={20} strokeWidth={2.5} />
            </button>
          </div>
        )}
      </header>

      {/* Main Full-Width Edge-to-Edge Dashboard */}
      <main className="admin-main-viewport">
        {hasSidebar && (
          <div className="admin-topbar-meta admin-topbar-meta-with-title">
            <div className="admin-top-title-wrap admin-topbar-title">
              <h1 className="admin-top-title">{topbarTitle}</h1>
            </div>
            <div className="admin-topbar-meta-right">
              <BoardDatePill />
              {staffRole && (
                <div className="admin-account admin-topbar-account" aria-label={`Signed in as ${roleLabel(staffRole)}`}>
                  <span
                    className={`stf-avatar stf-avatar-${staffRole} ${isPro ? 'admin-avatar-pro-glow' : ''}`}
                    aria-hidden="true"
                  >
                    {(staffUser?.full_name || roleLabel(staffRole))
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase())
                      .join('')}
                  </span>
                  <span className="admin-account-text">
                    <span className="admin-account-name">{staffUser?.full_name || roleLabel(staffRole)}</span>
                    <span className="admin-account-role">{roleLabel(staffRole)}</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
        {isCashierPro && viewToShow === 'bills' ? (
          <BillsScreen
            hideHeader
            dayMode="today"
            role={staffRole}
            currency={meta.currency || 'ETB'}
            refreshSignal={ordersChanged}
            onBillsLoaded={handleCashierBillsLoaded}
            focusBillTarget={focusedBillTarget}
          />
        ) : isCashierPro && viewToShow === 'history' ? (
          <BillHistoryScreen currency={meta.currency || 'ETB'} />
        ) : isCashierPro && viewToShow === 'reports' ? (
          <CashierReports hideTitle currency={meta.currency || 'ETB'} />
        ) : isCashierPro ? (
          <CashierDashboard
            currency={meta.currency || 'ETB'}
            bills={cashierBills}
            onOpenBills={() => setActiveView('bills')}
          />
        ) : isManager && viewToShow === 'staff' ? (
          <AdminStaffModal
            asPage
            hideTitle
            isOpen
            onClose={() => setActiveView('menu')}
            plan={planFromBackend}
            currentUserId={staffUser?.id}
            onToast={showToast}
          />
        ) : isManager && viewToShow === 'tables' ? (
          <AdminTablesModal
            asPage
            hideTitle
            isOpen
            onClose={() => setActiveView('menu')}
            restaurantSlug={slug}
            plan={planFromBackend}
            restaurantName={meta?.name}
          />
        ) : isManager && viewToShow === 'settings' ? (
          <AdminSettingsModal
            asPage
            hideTitle
            isOpen
            meta={meta}
            onClose={() => setActiveView('menu')}
            onSave={handleSaveSettings}
            onPreviewColors={setPreviewColors}
            onResetToDefault={handleResetToDefault}
            showProTimings={isPro && isManager}
            bell={bell}
            onTimingsSaved={(settings) => {
              setDefaultPrepMinutes(settings.default_prep_minutes);
              setBillTimings({ escalation: settings.bill_escalation_minutes, confirm: settings.confirm_reminder_minutes });
            }}
          />
        ) : isManager && isPro && viewToShow === 'alerts' ? (
          <DecisionsScreen
            hideHeader
            currency={meta.currency || 'ETB'}
            refreshSignal={ordersChanged}
            kitchenOrders={kitchenOrders}
            defaultPrepMinutes={defaultPrepMinutes}
            billEscalationMinutes={billTimings.escalation}
            confirmReminderMinutes={billTimings.confirm}
            onLoaded={updateDecisionsCount}
            onOpenLateDish={(tableNumber, orderId) => {
              setFocusedKitchenTarget({ tableNumber, orderId, seq: Date.now() });
              setActiveView('kitchen');
            }}
            onOpenUnpaidBill={(billId) => {
              setFocusedBillTarget({ billId, seq: Date.now() });
              setActiveView('bills');
            }}
          />
        ) : isFinance && isPro && (viewToShow === 'finance' || viewToShow === 'reports') ? (
          // One Finance page; its Daily report tab keeps the old ?view=reports address, so a reload stays on it
          <FinancePage
            hideTitle
            tab={viewToShow === 'reports' ? 'daily' : 'overview'}
            onTabChange={(tab) => setActiveView(tab === 'daily' ? 'reports' : 'finance')}
            currency={meta.currency || 'ETB'}
          />
        ) : isManager && isPro && viewToShow === 'bills' ? (
          <BillsScreen
            hideHeader
            role={staffRole}
            currency={meta.currency || 'ETB'}
            refreshSignal={ordersChanged}
            onBillsLoaded={dropResolvedBillAlerts}
            focusBillTarget={focusedBillTarget}
          />
        ) : staffRole === 'waiter' && isPro ? (
          <WaiterTablesScreen
            currency={meta.currency || 'ETB'}
            fullName={staffUser?.full_name}
            onLogout={handleLogout}
            bell={bell}
            readyAlerts={readyAlerts}
            onDismissAlert={(orderId) => setReadyAlerts((prev) => prev.filter((a) => a.orderId !== orderId))}
            refreshSignal={ordersChanged}
            onOpenSoldOut={() => setIsSoldOutModalOpen(true)}
            soldOutCount={soldOutCount}
            onBillsLoaded={dropResolvedBillAlerts}
          />
        ) : staffRole === 'waiter' || staffRole === 'cashier' || staffRole === 'finance' ? (
          <AdminRoleHome role={staffRole} fullName={staffUser?.full_name} onLogout={handleLogout} />
        ) : viewToShow === 'kitchen' && isPro ? (
          <ProKitchenBoard
            hideHeader
            loading={!kitchenLoaded}
            orders={kitchenOrders}
            role={staffRole}
            bell={bell}
            onOrderStatusChange={handleKitchenOrderStatusChange}
            onCancelOrder={(orderId) => handleKitchenOrderStatusChange(orderId, 'cancelled')}
            tableWaiters={tableWaiters}
            focusTarget={focusedKitchenTarget}
          />
        ) : viewToShow === 'kitchen' ? (
          /* ── Full Dashboard Kitchen Orders View ────────────────────────────── */
          <AdminKitchenView
            hideTitle
            slug={slug}
            meta={meta!}
            orders={kitchenOrders}
            items={items}
            onBackToMenu={isManager ? () => setActiveView('menu') : undefined}
            onOrderStatusChange={handleKitchenOrderStatusChange}
            onTableStatusChange={handleKitchenTableStatusChange}
            onTableCancel={handleKitchenTableCancel}
            onClearAllQueue={handleKitchenClearAllQueue}
            onClearHistory={handleKitchenClearHistory}
            // This board is the Basic/Plus kitchen: there are no staff accounts below Pro, so the manager runs it too
            readOnly={!(staffRole === 'chef' || isManager)}
          />
        ) : (
          /* ── Full Dashboard Menu Management View ───────────────────────────── */
          <>
            {!hasSidebar && (
              <div className="admin-top-nav">
                <div className="admin-top-title-wrap">
                  <h1 className="admin-top-title">Dashboard</h1>
                </div>
              </div>
            )}

            {/* ── Category Horizontal Strip with Cute Nav Buttons ──────────────── */}
            <div className="admin-category-strip-wrap">
              <div className="admin-section-header menu-categories-head">
                <h2 className="admin-section-title">Categories</h2>
              </div>

              <div className="admin-category-strip-row">
                <div className="admin-category-carousel-wrap">
                  {/* Cute Left Nav Arrow Button */}
                  <button
                    type="button"
                    className={`admin-category-nav-btn admin-category-nav-left ${!canScrollLeft ? 'is-disabled' : ''}`}
                    onClick={handleCategoryScrollLeft}
                    aria-label="Previous categories"
                    disabled={!canScrollLeft}
                  >
                    <ChevronLeft size={16} />
                  </button>

                  <div
                    ref={categoryScrollRef}
                    className="admin-category-scroll-row hide-scrollbar"
                  >
                    {/* All Dishes Category Card */}
                    <AdminCategoryCard
                      category={{ id: 'all', name: 'All Dishes' }}
                      count={items.length}
                      isActive={selectedCategory === 'all'}
                      onClick={() => {
                        setSelectedCategory('all');
                        setStockFilter('all');
                      }}
                    />

                    {/* Dynamic Restaurant Category Cards (filter out any 'all' category to prevent duplicate cards) */}
                    {categories
                      .filter((cat) => cat.id.toLowerCase() !== 'all' && cat.name.toLowerCase() !== 'all' && cat.name.toLowerCase() !== 'all dishes')
                      .map((cat) => {
                        const count = items.filter((it) => it.categoryId === cat.id).length;
                        return (
                          <AdminCategoryCard
                            key={cat.id}
                            category={cat}
                            count={count}
                            isActive={selectedCategory === cat.id}
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setStockFilter('all');
                            }}
                            onEdit={(category) => setCategoryToEdit(category)}
                            onDelete={(category) => setCategoryToDelete(category)}
                          />
                        );
                      })}

                    {/* Quick + Add Category Card */}
                    <button
                      type="button"
                      className="admin-category-add-card"
                      onClick={() => setIsCategoryModalOpen(true)}
                      title="Add a new category"
                    >
                      <Plus size={24} />
                      <span style={{ fontSize: '12px', fontWeight: 700 }}>Add Category</span>
                    </button>
                  </div>

                  {/* Cute Right Nav Arrow Button */}
                  <button
                    type="button"
                    className={`admin-category-nav-btn admin-category-nav-right ${!canScrollRight ? 'is-disabled' : ''}`}
                    onClick={handleCategoryScrollRight}
                    aria-label="Next categories"
                    disabled={!canScrollRight}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <button
                  type="button"
                  className="admin-add-menu-btn menu-categories-add-btn"
                  onClick={() => {
                    setEditingItem(null);
                    setIsDishModalOpen(true);
                  }}
                >
                  <Plus size={16} />
                  <span>Add Dish</span>
                </button>
              </div>
            </div>

            {/* ── Dishes Cards Grid Section ─────────────────────────────────────── */}
            <div>
              <div className="menu-toolbar">
                {/* Stock filter scoped to the selected category: tabs with a count each */}
                <div className="kb-tabs" role="group" aria-label="Show">
                  {(
                    [
                      { id: 'all', label: 'All', count: catTotalCount },
                      { id: 'in-stock', label: 'In stock', count: catInStockCount },
                      { id: 'out-of-stock', label: 'Sold out', count: catSoldOutCount },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`kb-tab ${stockFilter === tab.id ? 'is-active' : ''}`}
                      aria-pressed={stockFilter === tab.id}
                      onClick={() => setStockFilter(tab.id)}
                    >
                      <span>{tab.label}</span>
                      <span className="kb-tab-count">{tab.count}</span>
                    </button>
                  ))}
                </div>

                <SearchBar
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Search dishes..."
                  variant="admin"
                />
              </div>

              {/* Dish Cards Grid */}
              {filteredItems.length === 0 ? (
                <div className="menu-empty">
                  <Sparkles size={36} color="var(--admin-text-subtle)" style={{ margin: '0 auto 12px auto' }} />
                  <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 6px 0' }}>
                    {stockFilter === 'out-of-stock'
                      ? 'No Sold Out Dishes'
                      : stockFilter === 'in-stock'
                      ? 'No In-Stock Dishes'
                      : searchQuery
                      ? 'No dishes found'
                      : 'No dishes in this category'}
                  </h3>
                  <p style={{ color: 'var(--admin-text-muted)', fontSize: '14px', margin: '0 0 20px 0' }}>
                    {stockFilter === 'out-of-stock'
                      ? 'All dishes in this category are currently available and in stock.'
                      : stockFilter === 'in-stock'
                      ? 'There are currently no in-stock dishes in this category.'
                      : searchQuery
                      ? `No dishes match "${searchQuery}". Try a different keyword.`
                      : 'Start by adding your first dish to this category!'}
                  </p>
                  {stockFilter === 'out-of-stock' ? (
                    <button
                      type="button"
                      className="admin-sec-pill-btn"
                      onClick={() => setIsSoldOutModalOpen(true)}
                    >
                      <AlertCircle size={15} />
                      <span>Manage Sold Out Dishes</span>
                    </button>
                  ) : searchQuery ? (
                    <button
                      type="button"
                      className="admin-sec-pill-btn"
                      onClick={() => setSearchQuery('')}
                    >
                      <span>Clear Search</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="admin-add-menu-btn"
                      onClick={() => {
                        setEditingItem(null);
                        setIsDishModalOpen(true);
                      }}
                    >
                      <Plus size={16} />
                      <span>Add Dish</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="admin-dishes-grid">
                  {filteredItems.map((dish) => (
                    <AdminDishCard
                      key={dish.id}
                      item={dish}
                      categoryName={categoryNameMap.get(dish.categoryId) || 'General'}
                      currency={activeCurrency}
                      onEdit={(it) => {
                        setEditingItem(it);
                        setIsDishModalOpen(true);
                      }}
                      onDelete={() => setItemToDelete(dish)}
                      onUpdatePrice={handleUpdatePrice}
                      showPrepTime
                      onToggleStock={handleToggleStock}
                    />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Dish Add/Edit Modal */}
      <AdminItemModal
        isOpen={isDishModalOpen}
        item={editingItem}
        categories={categories}
        currency={activeCurrency}
        defaultCategoryId={selectedCategory !== 'all' ? selectedCategory : undefined}
        onClose={() => {
          setIsDishModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveItem}
        showPrepTime
        defaultPrepMinutes={defaultPrepMinutes}
      />

      {/* Categories Add Modal */}
      <AdminCategoryModal
        isOpen={isCategoryModalOpen}
        categories={categories}
        items={items}
        onClose={() => setIsCategoryModalOpen(false)}
        onUpdateCategories={handleUpdateCategories}
      />

      {/* Rename Category Modal */}
      <AdminEditCategoryModal
        isOpen={Boolean(categoryToEdit)}
        category={categoryToEdit}
        onClose={() => setCategoryToEdit(null)}
        onSave={handleRenameCategory}
      />

      {/* Dedicated Sold Out Selection Modal */}
      <AdminSoldOutModal
        isOpen={isSoldOutModalOpen}
        items={soldOutListItems}
        currency={activeCurrency}
        onClose={() => setIsSoldOutModalOpen(false)}
        onSaveSoldOut={handleSaveSoldOut}
      />

      {/* In-App Confirmation Modal for Deleting Dishes */}
      <AdminConfirmModal
        isOpen={Boolean(itemToDelete)}
        title="Delete Dish"
        message="Are you sure you want to delete this dish from the menu? It will be removed immediately from both the dashboard and customer menu."
        itemName={itemToDelete?.name}
        confirmLabel="Delete Dish"
        onConfirm={() => {
          if (itemToDelete) {
            handleDeleteItem(itemToDelete.id);
            setItemToDelete(null);
          }
        }}
        onClose={() => setItemToDelete(null)}
      />

      {/* In-App Confirmation Modal for Deleting Categories */}
      <AdminConfirmModal
        isOpen={Boolean(categoryToDelete)}
        title="Delete Category"
        message={
          itemsInDeletingCat > 0
            ? `This category contains ${itemsInDeletingCat} ${itemsInDeletingCat === 1 ? 'dish' : 'dishes'}. Deleting the category also deletes ${itemsInDeletingCat === 1 ? 'that dish' : 'all of them'}, and this cannot be undone. To keep a dish, move it to another category first.`
            : `Are you sure you want to delete the category "${categoryToDelete?.name}"?`
        }
        itemName={categoryToDelete?.name}
        confirmLabel="Delete Category"
        onConfirm={confirmDeleteCategory}
        onClose={() => setCategoryToDelete(null)}
      />

      {/* Bottom-Right Floating Notification Stack */}
      {((isManager && veryLateAlerts.length > 0) || staffAlerts.length > 0 || toastState) && (
        <div className="admin-notice-stack">
          {isManager &&
            veryLateAlerts.map((alert) => (
              <NoticeBanner
                key={alert.orderId}
                tone="error"
                message={t.kitchen.veryLate(alert.tableNumber, alert.cookingMinutes, alert.targetMinutes)}
                onDismiss={() => {
                  dismissedAlertsRef.current.add(`late:${alert.orderId}`);
                  setVeryLateAlerts((prev) => prev.filter((a) => a.orderId !== alert.orderId));
                }}
              />
            ))}
          {staffAlerts.map((alert) => (
            <NoticeBanner
              key={alert.key}
              tone={staffAlertTone(alert.event)}
              message={(t.alerts[alert.event] || ((table: string) => `${alert.event} ${table}`))(alert.tableNumber)}
              onDismiss={() => {
                dismissedAlertsRef.current.add(alert.key);
                setStaffAlerts((prev) => prev.filter((a) => a.key !== alert.key));
              }}
            />
          ))}
          {toastState && (() => {
            const notice = parseToastNotice(toastState.text);
            return (
              <NoticeBanner
                key={toastState.key}
                tone={notice.tone}
                message={notice.message}
                onDismiss={() => setToastState(null)}
                role="status"
              />
            );
          })()}
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Visible on screens <= 1024px) */}
      <nav className="admin-mobile-bottom-nav" aria-label="Mobile Navigation">
        {isManager && (
          <button
            type="button"
            className={`admin-mobile-tab-btn ${viewToShow === 'menu' ? 'active' : ''}`}
            onClick={() => setActiveView('menu')}
          >
            <UtensilsCrossed size={19} />
            <span>Dishes</span>
          </button>
        )}

        {canSeeKitchen && (
        <button
          type="button"
          className={`admin-mobile-tab-btn ${viewToShow === 'kitchen' ? 'active' : ''}`}
          onClick={() => setActiveView('kitchen')}
        >
          <div style={{ position: 'relative', display: 'inline-flex' }}>
            <ChefHat size={19} />
            {activeOrdersCount > 0 && (
              <span className="admin-mobile-tab-badge">{activeOrdersCount}</span>
            )}
          </div>
          <span>Kitchen</span>
        </button>
        )}

        <a
          href={`/${slug}`}
          target="_blank"
          rel="noreferrer"
          className="admin-mobile-tab-btn"
          aria-label="View live customer menu"
        >
          <ExternalLink size={19} />
          <span>Menu</span>
        </a>
      </nav>

      {/* Staff Production Login Modal */}
      <AdminLoginModal
        isOpen={!adminToken}
        restaurantSlug={slug}
        notice={loginNotice}
        onSuccess={(token, user) => {
          setLoginNotice(null);
          setStaffUser(user ?? getStoredStaff());
          setActiveView('menu');
          setAdminToken(token);
          showToast(user?.full_name ? `Signed in as ${user.full_name}` : 'Signed in successfully');
        }}
      />
    </div>
    </PlanProvider>
  );
}
