import { useState, useMemo } from 'react';
import {
  ChefHat,
  Clock3,
  CheckCircle2,
  Flame,
  Check,
  CheckCheck,
  Trash2,
  Sparkles,
  Layers,
  Timer,
  UtensilsCrossed,
  RotateCcw,
} from 'lucide-react';
import type { CartItem, MenuItem, OrderStatus, RestaurantMeta } from '../types';
import {
  updateOrderStatus,
  updateTableOrdersStatus,
  clearCompletedOrders,
  cancelTableOrders,       // ← NEW (replaces deleteTableOrders)
  cancelAllActiveOrders,   // ← NEW (replaces clearAllRestaurantOrders)
} from '../services/orderService';

import { formatPrice } from '../utils/currency';
import { hasPlan } from '../utils/plan';
import AdminConfirmModal from './AdminConfirmModal';
import SearchBar from '../components/common/SearchBar';
import { groupLabel, tableLabel } from '../utils/table';
import { DISH_PLACEHOLDER } from '../utils/images';

interface AdminKitchenViewProps {
  slug: string;
  meta: RestaurantMeta;
  orders: CartItem[];
  items?: MenuItem[];
  onBackToMenu?: () => void;
  onOrderStatusChange?: (orderId: string, status: OrderStatus) => void;
  onTableStatusChange?: (tableNumber: string, status: OrderStatus) => void;
  onTableCancel?: (tableNumber: string) => void;
  onClearAllQueue?: () => void;
  onClearHistory?: () => void;
  /** Omit the inner h1 when the dashboard top bar already shows it. */
  hideTitle?: boolean;
  /** View only: for someone who may watch the kitchen but not move or cancel orders (the server enforces it). */
  readOnly?: boolean;
}

// What the view-only kitchen shows in place of the buttons
const READ_ONLY_STATUS_LABEL: Partial<Record<OrderStatus, string>> = {
  pending_grace: 'New',
  not_started: 'New',
  received: 'New',
  preparing: 'Cooking',
  ready: 'Ready',
  complete: 'Served',
  delivered: 'Served',
  cancelled: 'Cancelled',
};

export default function AdminKitchenView({
  slug,
  meta,
  orders = [],
  items = [],
  onBackToMenu,
  onOrderStatusChange,
  onTableStatusChange,
  onTableCancel,
  onClearAllQueue,
  onClearHistory,
  hideTitle = false,
  readOnly = false,
}: AdminKitchenViewProps) {
  const [filterTab, setFilterTab] = useState<'active' | 'cooking' | 'ready' | 'history'>('active');
  const [searchQuery, setSearchQuery] = useState('');

  // Confirmation Modals State
  const [isClearAllModalOpen, setIsClearAllModalOpen] = useState(false);
  const [isClearHistoryModalOpen, setIsClearHistoryModalOpen] = useState(false);
  const [tableToDelete, setTableToDelete] = useState<string | null>(null);
  const [orderToCancel, setOrderToCancel] = useState<{ orderId: string; dishName: string; tableNumber?: string } | null>(null);

  const activeCurrency = meta?.currency || 'ETB';

  // Safely hydrate all order items
  const safeOrders: CartItem[] = useMemo(() => {
    return (orders || [])
      .filter(Boolean)
      .map((order, index) => {
        const existingItem = order?.item;
        const matchedItem = items?.find((m) => m?.id === (existingItem?.id || (order as any)?.itemId));
        const fallbackItem: MenuItem = {
          id: existingItem?.id || (order as any)?.itemId || `unknown-${index}`,
          name: existingItem?.name || (order as any)?.name || 'Dish Item',
          price: typeof existingItem?.price === 'number' ? existingItem.price : (order as any)?.price || 0,
          imageUrl: existingItem?.imageUrl || DISH_PLACEHOLDER,
          description: existingItem?.description || '',
          tags: existingItem?.tags || [],
          available: existingItem?.available !== false,
          categoryId: existingItem?.categoryId || 'all',
          variants: existingItem?.variants || [],
        };

        return {
          ...order,
          orderId: order?.orderId || `ORD-${index}-${Date.now()}`,
          quantity: typeof order?.quantity === 'number' && order.quantity > 0 ? order.quantity : 1,
          variant: order?.variant || '',
          status: order?.status || 'not_started',
          placedAt: order?.placedAt || Date.now(),
          tableNumber: order?.tableNumber || null,
          item: matchedItem || existingItem || fallbackItem,
        };
      });
  }, [orders, items]);

  // Global counts for filter cards
  const cookingCount = useMemo(
    () => safeOrders.filter((o) => o.status === 'preparing').length,
    [safeOrders]
  );
  const readyCount = useMemo(
    () => safeOrders.filter((o) => o.status === 'ready').length,
    [safeOrders]
  );
  const activeOrdersCount = useMemo(
    () => safeOrders.filter((o) => o.status !== 'complete' && o.status !== 'cancelled').length,
    [safeOrders]
  );
  const historyCount = useMemo(
    () => safeOrders.filter((o) => o.status === 'complete' || o.status === 'cancelled').length,
    [safeOrders]
  );

  // Tab Filtering + Search Filtering
  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return safeOrders.filter((order) => {
      // 1. Tab Status Filter
      let matchesTab = true;
      if (filterTab === 'cooking') {
        matchesTab = order.status === 'preparing';
      } else if (filterTab === 'ready') {
        matchesTab = order.status === 'ready';
      } else if (filterTab === 'history') {
        matchesTab = order.status === 'complete' || order.status === 'cancelled';
      } else {
        // active queue
        matchesTab = order.status !== 'complete' && order.status !== 'cancelled';
      }

      if (!matchesTab) return false;

      // 2. Search Query Filter
      if (query) {
        const tableName = order.tableNumber ? `table ${order.tableNumber}` : 'direct order';
        const dishName = (order.item?.name || '').toLowerCase();
        const variantName = (order.variant || '').toLowerCase();
        const matchesSearch =
          tableName.includes(query) ||
          dishName.includes(query) ||
          variantName.includes(query);
        if (!matchesSearch) return false;
      }

      return true;
    });
  }, [safeOrders, filterTab, searchQuery]);

  // Group filtered orders by Table Number
  const ordersByTable = useMemo(() => {
    const map = new Map<string, CartItem[]>();
    filteredOrders.forEach((order) => {
      const tableKey = order.tableNumber ? `Table ${order.tableNumber}` : 'Direct Orders';
      const existing = map.get(tableKey) || [];
      map.set(tableKey, [...existing, order]);
    });
    return Array.from(map.entries());
  }, [filteredOrders]);

  const formatElapsed = (placedAt?: number) => {
    if (!placedAt) return 'Just now';
    const elapsedSec = Math.floor((Date.now() - placedAt) / 1000);
    if (elapsedSec < 60) return `${Math.max(1, elapsedSec)}s ago`;
    const elapsedMin = Math.floor(elapsedSec / 60);
    if (elapsedMin < 60) return `${elapsedMin}m ago`;
    const elapsedHr = Math.floor(elapsedMin / 60);
    return `${elapsedHr}h ago`;
  };

  const handleStatusChange = (orderId: string, status: OrderStatus) => {
    if (onOrderStatusChange) {
      onOrderStatusChange(orderId, status);
    } else {
      updateOrderStatus(slug, orderId, status);
    }
  };

  const handleStartTableCooking = (tableKey: string) => {
    const rawTable = tableKey.replace('Table ', '').trim();
    if (onTableStatusChange) {
      onTableStatusChange(rawTable, 'preparing');
    } else {
      updateTableOrdersStatus(slug, rawTable, 'preparing');
    }
  };

  const handleMarkTableReady = (tableKey: string) => {
    const rawTable = tableKey.replace('Table ', '').trim();
    if (onTableStatusChange) {
      onTableStatusChange(rawTable, 'ready');
    } else {
      updateTableOrdersStatus(slug, rawTable, 'ready');
    }
  };

  const handleCompleteTable = (tableKey: string) => {
    const rawTable = tableKey.replace('Table ', '').trim();
    if (onTableStatusChange) {
      onTableStatusChange(rawTable, 'complete');
    } else {
      updateTableOrdersStatus(slug, rawTable, 'complete');
    }
  };

// DELETE TABLE — cancels in PostgreSQL atomically
const confirmDeleteTable = async () => {
  if (!tableToDelete) return;
  const rawTable = tableToDelete.replace('Table ', '').trim();
  if (onTableCancel) {
    onTableCancel(rawTable);
  } else {
    try { await cancelTableOrders(slug, rawTable); } catch {}
  }
  setTableToDelete(null);
};

// CANCEL SINGLE ORDER — cancels one dish in PostgreSQL atomically
const confirmCancelSingleOrder = async () => {
  if (!orderToCancel) return;
  if (onOrderStatusChange) {
    onOrderStatusChange(orderToCancel.orderId, 'cancelled');
  } else {
    try {
      await updateOrderStatus(slug, orderToCancel.orderId, 'cancelled');
    } catch (err) {
      console.error('Failed to cancel order:', err);
    }
  }
  setOrderToCancel(null);
};

// CLEAR ALL QUEUE — cancels all active orders in PostgreSQL
const confirmClearAllQueue = async () => {
  if (onClearAllQueue) {
    onClearAllQueue();
  } else {
    try { await cancelAllActiveOrders(slug); } catch {}
  }
  setIsClearAllModalOpen(false);
};

// CLEAR HISTORY — local only (completed/cancelled already excluded by backend)
const confirmClearHistory = () => {
  if (onClearHistory) {
    onClearHistory();
  } else {
    clearCompletedOrders(slug);
  }
  setIsClearHistoryModalOpen(false);
};


  if (meta?.plan && !hasPlan(meta.plan, 'plus')) {
    return (
      <div className="admin-kitchen-page-view" style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
        <div
          style={{
            maxWidth: '680px',
            width: '100%',
            backgroundColor: '#ffffff',
            borderRadius: '24px',
            border: '1.5px solid var(--admin-border, #E9ECEE)',
            boxShadow: '0 20px 40px -15px rgba(0, 0, 0, 0.08)',
            padding: '48px 36px',
            textAlign: 'center',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Top Decorative Gradient Accent */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: '6px',
              background: 'linear-gradient(90deg, var(--admin-secondary), var(--admin-primary))',
            }}
          />

          {/* Badge Icon */}
          <div
            style={{
              width: '76px',
              height: '76px',
              margin: '0 auto 20px auto',
              borderRadius: '20px',
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.15), rgba(139, 92, 246, 0.15))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '36px',
            }}
          >
            👑
          </div>

          <span
            style={{
              fontSize: '12px',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '1px',
              padding: '4px 12px',
              borderRadius: '999px',
              backgroundColor: 'rgba(245, 158, 11, 0.15)',
              color: '#d97706',
              display: 'inline-block',
              marginBottom: '12px',
            }}
          >
            Plus Plan Feature
          </span>

          <h2
            style={{
              fontSize: '28px',
              fontWeight: 800,
              color: 'var(--admin-text-dark, #1C252E)',
              marginBottom: '12px',
              letterSpacing: '-0.5px',
            }}
          >
            Kitchen Display System (KDS)
          </h2>

          <p
            style={{
              fontSize: '15px',
              color: 'var(--admin-text-muted, #637381)',
              lineHeight: 1.6,
              maxWidth: '520px',
              margin: '0 auto 28px auto',
            }}
          >
            <strong>{meta.name || 'Your restaurant'}</strong> is currently on the <strong>Basic Plan (Digital QR Menu)</strong>. Upgrade to Plus to activate full contactless table ordering and kitchen dispatch tablets.
          </p>

          {/* Feature Comparison Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '14px',
              textAlign: 'left',
              marginBottom: '32px',
              padding: '20px',
              borderRadius: '16px',
              backgroundColor: '#F9FAFB',
              border: '1px solid #E9ECEE',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <span style={{ color: '#10b981', fontSize: '18px', fontWeight: 800 }}>✓</span>
              <div>
                <strong style={{ fontSize: '13px', color: '#1C252E', display: 'block' }}>Real-time Kitchen Tablets</strong>
                <span style={{ fontSize: '12px', color: '#637381' }}>Instant WebSocket dispatch with audio chime</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <span style={{ color: '#10b981', fontSize: '18px', fontWeight: 800 }}>✓</span>
              <div>
                <strong style={{ fontSize: '13px', color: '#1C252E', display: 'block' }}>Contactless Table Ordering</strong>
                <span style={{ fontSize: '12px', color: '#637381' }}>Guests send orders directly from their phone</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <span style={{ color: '#10b981', fontSize: '18px', fontWeight: 800 }}>✓</span>
              <div>
                <strong style={{ fontSize: '13px', color: '#1C252E', display: 'block' }}>Per-Dish Status Progression</strong>
                <span style={{ fontSize: '12px', color: '#637381' }}>Preparing, Ready, Served & 60s customer undo</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <span style={{ color: '#10b981', fontSize: '18px', fontWeight: 800 }}>✓</span>
              <div>
                <strong style={{ fontSize: '13px', color: '#1C252E', display: 'block' }}>Tamper-Proof Table QR</strong>
                <span style={{ fontSize: '12px', color: '#637381' }}>HMAC signed dine-in dining tokens</span>
              </div>
            </div>
          </div>

          {/* Plans are changed by the Azai team; there is no self-service upgrade */}
          <p role="note" style={{ fontSize: '14px', color: 'var(--admin-text-muted, #637381)', margin: '0 auto 20px auto', maxWidth: '520px' }}>
            To move to the Plus plan, contact the Azai team. They switch the plan for you, and the kitchen screen opens straight away.
          </p>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            {onBackToMenu && (
              <button
                type="button"
                className="admin-sec-pill-btn"
                onClick={onBackToMenu}
                style={{
                  padding: '14px 24px',
                  fontSize: '14px',
                  fontWeight: 600,
                  borderRadius: '12px',
                  borderColor: '#C4CDD5',
                }}
              >
                Back to Menu Management
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-kitchen-page-view">
      {/* ── Top Kitchen Header & Action Bar ───────────────────────────────── */}
      <div className="admin-kitchen-top-header">
        <div className="admin-kitchen-title-section">
          <div className="admin-kitchen-badge-icon">
            <ChefHat size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {!hideTitle && <h1 className="admin-kitchen-main-title">Live Kitchen Dispatch</h1>}
              <span className="admin-kitchen-live-pill">
                <span className="admin-kitchen-live-dot" />
                Live Sync
              </span>
            </div>
            <p className="admin-kitchen-subtitle">
              Manage incoming customer table orders in real time.
            </p>
          </div>
        </div>

        {/* Right Tools: Search Bar, Clear Kitchen & Back to Menu */}
        <div className="admin-kitchen-top-actions">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search by table or dish..."
            variant="admin"
            style={{ maxWidth: '280px' }}
          />

          {filterTab === 'history' && historyCount > 0 && (
            <button
              type="button"
              className="admin-sec-pill-btn"
              onClick={() => setIsClearHistoryModalOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: '#637381',
                borderColor: '#C4CDD5',
              }}
              title="Clear completed order history"
            >
              <Trash2 size={15} />
              <span>Clear History</span>
            </button>
          )}

          {!readOnly && safeOrders.length > 0 && (
            <button
              type="button"
              className="admin-sec-pill-btn"
              onClick={() => setIsClearAllModalOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: '#ef4444',
                borderColor: '#fecaca',
              }}
              title="Wipe and clear all kitchen orders"
            >
              <Trash2 size={15} />
              <span>Clear Kitchen</span>
            </button>
          )}

          {onBackToMenu && (
            <button
              type="button"
              className="admin-sec-pill-btn"
              onClick={onBackToMenu}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <UtensilsCrossed size={16} />
              <span>Back to Menu</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Unified Big Clickable Filter Cards Grid ─────────────────────────── */}
      <div className="admin-kitchen-filter-cards-grid">
        {/* Card 1: All Active Queue */}
        <button
          type="button"
          className={`admin-kitchen-filter-card ${filterTab === 'active' ? 'active tab-active' : ''}`}
          onClick={() => setFilterTab('active')}
        >
          <div className="admin-kitchen-filter-icon active">
            <Layers size={22} />
          </div>
          <div>
            <div className="admin-kitchen-filter-num">{activeOrdersCount}</div>
            <div className="admin-kitchen-filter-label">All Active Queue</div>
          </div>
        </button>

        {/* Card 2: Cooking in Kitchen */}
        <button
          type="button"
          className={`admin-kitchen-filter-card ${filterTab === 'cooking' ? 'active tab-cooking' : ''}`}
          onClick={() => setFilterTab('cooking')}
        >
          <div className="admin-kitchen-filter-icon cooking">
            <Flame size={22} />
          </div>
          <div>
            <div className="admin-kitchen-filter-num">{cookingCount}</div>
            <div className="admin-kitchen-filter-label">Cooking in Kitchen</div>
          </div>
        </button>

        {/* Card 3: Ready for Table */}
        <button
          type="button"
          className={`admin-kitchen-filter-card ${filterTab === 'ready' ? 'active tab-ready' : ''}`}
          onClick={() => setFilterTab('ready')}
        >
          <div className="admin-kitchen-filter-icon ready">
            <CheckCheck size={22} />
          </div>
          <div>
            <div className="admin-kitchen-filter-num">{readyCount}</div>
            <div className="admin-kitchen-filter-label">Ready for Table</div>
          </div>
        </button>

        {/* Card 4: History / Served */}
        <button
          type="button"
          className={`admin-kitchen-filter-card ${filterTab === 'history' ? 'active tab-history' : ''}`}
          onClick={() => setFilterTab('history')}
        >
          <div className="admin-kitchen-filter-icon history">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div className="admin-kitchen-filter-num">{historyCount}</div>
            <div className="admin-kitchen-filter-label">History / Served</div>
          </div>
        </button>
      </div>

      {/* ── Table Tickets Grid (Full Dashboard View) ──────────────────────── */}
      {ordersByTable.length === 0 ? (
        <div className="admin-kitchen-empty-state">
          <div className="admin-kitchen-empty-icon">
            <Sparkles size={38} />
          </div>
          <h3 className="admin-kitchen-empty-title">
            {filterTab === 'cooking'
              ? 'No Dishes Currently Cooking'
              : filterTab === 'ready'
              ? 'No Orders Ready for Pickup'
              : filterTab === 'history'
              ? 'Order History is Clear'
              : searchQuery
              ? `No tickets match "${searchQuery}"`
              : 'Kitchen Queue is Clear'}
          </h3>
          <p className="admin-kitchen-empty-desc">
            {searchQuery
              ? 'Try searching with another table number or dish name.'
              : 'When customers send food orders to the kitchen from the QR menu, tickets appear here in real time.'}
          </p>
          {searchQuery && (
            <button
              type="button"
              className="admin-sec-pill-btn"
              onClick={() => setSearchQuery('')}
              style={{ marginTop: '14px' }}
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <div className="admin-kitchen-tickets-grid">
          {ordersByTable.map(([tableLabel, tableOrders]) => {
            const hasNew = tableOrders.some((o) => !o.status || o.status === 'not_started');
            const hasCooking = tableOrders.some((o) => o.status === 'preparing');
            const allReady =
              tableOrders.length > 0 && tableOrders.every((o) => o.status === 'ready');
            const oldestPlacedAt = Math.min(...tableOrders.map((o) => o.placedAt || Date.now()));
            const totalTableSum = tableOrders.reduce((sum, order) => {
              const itemObj = order.item;
              const variantAdj =
                itemObj?.variants?.find((v) => v?.name === order.variant)?.priceAdjustment || 0;
              const itemBasePrice = typeof itemObj?.price === 'number' ? itemObj.price : 0;
              return sum + (itemBasePrice + variantAdj) * (order.quantity || 1);
            }, 0);

            return (
              <div key={tableLabel} className="admin-kitchen-table-card">
                {/* Table Ticket Header */}
                <div className="admin-kitchen-card-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div className="admin-kitchen-table-badge">
                      <span>{groupLabel(tableLabel)}</span>
                    </div>
                    <div className="admin-kitchen-card-meta">
                      <span className="admin-kitchen-card-time">
                        <Timer size={13} />
                        {formatElapsed(oldestPlacedAt)}
                      </span>
                      <span className="admin-kitchen-card-dot">•</span>
                      <span className="admin-kitchen-card-items-count">
                        {tableOrders.length} {tableOrders.length === 1 ? 'dish' : 'dishes'}
                      </span>
                    </div>
                  </div>

                  {/* Table-wide Batch Actions */}
                  {!readOnly && (
                  <div className="admin-kitchen-card-header-actions">
                    {hasNew && (
                      <button
                        type="button"
                        className="admin-kitchen-batch-btn cooking"
                        onClick={() => handleStartTableCooking(tableLabel)}
                        title="Start cooking all items for this table"
                      >
                        <Flame size={14} />
                        <span>Start All</span>
                      </button>
                    )}
                    {hasCooking && (
                      <button
                        type="button"
                        className="admin-kitchen-batch-btn ready"
                        onClick={() => handleMarkTableReady(tableLabel)}
                        title="Mark all cooking items as ready"
                      >
                        <CheckCheck size={14} />
                        <span>Mark All Ready</span>
                      </button>
                    )}
                    {allReady && (
                      <button
                        type="button"
                        className="admin-kitchen-batch-btn complete"
                        onClick={() => handleCompleteTable(tableLabel)}
                        title="Complete and serve all items for this table"
                      >
                        <CheckCircle2 size={14} />
                        <span>Served Table</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setTableToDelete(tableLabel)}
                      title={`Remove / Clear all orders for ${groupLabel(tableLabel)}`}
                      style={{
                        background: 'none',
                        border: '1px solid #E9ECEE',
                        color: '#919EAB',
                        borderRadius: '8px',
                        padding: '6px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        (e.currentTarget as HTMLElement).style.color = '#ef4444';
                        (e.currentTarget as HTMLElement).style.borderColor = '#fecaca';
                        (e.currentTarget as HTMLElement).style.backgroundColor = '#fee2e2';
                      }}
                      onMouseLeave={(e) => {
                        (e.currentTarget as HTMLElement).style.color = '#919EAB';
                        (e.currentTarget as HTMLElement).style.borderColor = '#E9ECEE';
                        (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  )}
                </div>

                {/* Table Dishes List */}
                <div className="admin-kitchen-card-items-list">
                  {tableOrders.map((order) => {
                    const status = order.status || 'not_started';
                    const itemObj = order.item;
                    const variantAdj =
                      itemObj?.variants?.find((v) => v?.name === order.variant)?.priceAdjustment || 0;
                    const itemBasePrice = typeof itemObj?.price === 'number' ? itemObj.price : 0;
                    const itemTotal = (itemBasePrice + variantAdj) * (order.quantity || 1);
                    const itemImg = itemObj?.imageUrl || DISH_PLACEHOLDER;
                    const itemName = itemObj?.name || 'Dish Item';

                    return (
                      <div
                        key={order.orderId}
                        className={`admin-kitchen-dish-row status-${status}`}
                      >
                        {/* Quantity + Image + Info */}
                        <div className="admin-kitchen-dish-left">
                          <span className="admin-kitchen-qty-badge">{order.quantity}x</span>

                          <img
                            src={itemImg}
                            alt={itemName}
                            className="admin-kitchen-dish-thumb"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = DISH_PLACEHOLDER;
                            }}
                          />

                          <div className="admin-kitchen-dish-details">
                            <div className="admin-kitchen-dish-title">{itemName}</div>
                            {order.variant && (
                              <span className="admin-kitchen-variant-tag">{order.variant}</span>
                            )}
                            <div className="admin-kitchen-dish-sub">
                              <span className="admin-kitchen-dish-price">
                                {formatPrice(itemTotal, activeCurrency)}
                              </span>
                              <span className="admin-kitchen-dish-time">
                                <Clock3 size={11} />
                                {formatElapsed(order.placedAt)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Status Indicator & Positive Progression Action */}
                        <div className="admin-kitchen-dish-right">
                          {readOnly ? (
                            <span className={`admin-kitchen-status-pill ${status}`}>
                              <span>{READ_ONLY_STATUS_LABEL[status] ?? status}</span>
                            </span>
                          ) : (
                          <>
                          {status === 'not_started' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <button
                                type="button"
                                className="admin-kitchen-action-btn start"
                                onClick={() => handleStatusChange(order.orderId!, 'preparing')}
                                title="Start preparing dish."
                              >
                                <Flame size={14} />
                                <span>Start Cooking</span>
                              </button>

                              <button
                                type="button"
                                className="admin-kitchen-dish-cancel-btn"
                                onClick={() => setOrderToCancel({ orderId: order.orderId!, dishName: itemName, tableNumber: order.tableNumber || undefined })}
                                title={`Cancel ${itemName} from table order`}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}

                          {status === 'preparing' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <button
                                type="button"
                                className="admin-kitchen-dish-revert-btn"
                                onClick={() => handleStatusChange(order.orderId!, 'not_started')}
                                title="Undo: Revert status back to New / Not Started"
                              >
                                <RotateCcw size={12} />
                                <span>Undo</span>
                              </button>

                              <button
                                type="button"
                                className="admin-kitchen-action-btn ready"
                                onClick={() => handleStatusChange(order.orderId!, 'ready')}
                                title="Mark dish ready for table delivery"
                              >
                                <Check size={14} />
                                <span>Mark Ready</span>
                              </button>

                              <button
                                type="button"
                                className="admin-kitchen-dish-cancel-btn"
                                onClick={() => setOrderToCancel({ orderId: order.orderId!, dishName: itemName, tableNumber: order.tableNumber || undefined })}
                                title={`Cancel ${itemName} from table order`}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}

                          {status === 'ready' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <button
                                type="button"
                                className="admin-kitchen-dish-revert-btn"
                                onClick={() => handleStatusChange(order.orderId!, 'preparing')}
                                title="Undo: Revert status back to Cooking"
                              >
                                <RotateCcw size={12} />
                                <span>Undo</span>
                              </button>

                              <button
                                type="button"
                                className="admin-kitchen-action-btn complete"
                                onClick={() => handleStatusChange(order.orderId!, 'complete')}
                                title="Mark dish as delivered / served"
                              >
                                <CheckCircle2 size={14} />
                                <span>Served</span>
                              </button>
                            </div>
                          )}

                          {status === 'complete' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <button
                                type="button"
                                className="admin-kitchen-dish-revert-btn"
                                onClick={() => handleStatusChange(order.orderId!, 'ready')}
                                title="Undo: Revert status back to Ready"
                              >
                                <RotateCcw size={12} />
                                <span>Undo</span>
                              </button>

                              <span className="admin-kitchen-status-pill complete">
                                <CheckCircle2 size={13} />
                                <span>Served</span>
                              </span>
                            </div>
                          )}

                          {status === 'cancelled' && (
                            <span className="admin-kitchen-status-pill cancelled">
                              <span>Cancelled</span>
                            </span>
                          )}
                          </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Table Card Footer Summary */}
                <div className="admin-kitchen-card-footer">
                  <span className="admin-kitchen-footer-label">Table Total:</span>
                  <span className="admin-kitchen-footer-total">
                    {formatPrice(totalTableSum, activeCurrency)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal for Clearing All Kitchen Orders */}
      <AdminConfirmModal
        isOpen={isClearAllModalOpen}
        title="Clear Kitchen Queue"
        message="Are you sure you want to clear all orders from the kitchen? This will wipe the active live queue completely."
        confirmLabel="Clear Kitchen"
        isDestructive={true}
        onConfirm={confirmClearAllQueue}
        onClose={() => setIsClearAllModalOpen(false)}
      />

      {/* Confirmation Modal for Deleting a Single Table Ticket */}
      <AdminConfirmModal
        isOpen={Boolean(tableToDelete)}
        title="Remove Table Orders"
        message={`Are you sure you want to remove all orders for ${groupLabel(tableToDelete || '')}? This will dismiss this table ticket.`}
        itemName={tableToDelete || undefined}
        confirmLabel="Remove Table"
        isDestructive={true}
        onConfirm={confirmDeleteTable}
        onClose={() => setTableToDelete(null)}
      />

      {/* Confirmation Modal for Cancelling a Single Dish Order */}
      <AdminConfirmModal
        isOpen={Boolean(orderToCancel)}
        title="Cancel Dish Order"
        message={`Are you sure you want to cancel "${orderToCancel?.dishName}"? Only this single dish will be removed from ${orderToCancel?.tableNumber ? tableLabel(orderToCancel.tableNumber) : 'Direct'}.`}
        itemName={orderToCancel?.dishName}
        confirmLabel="Cancel Dish"
        isDestructive={true}
        onConfirm={confirmCancelSingleOrder}
        onClose={() => setOrderToCancel(null)}
      />

      {/* Confirmation Modal for Clearing History */}
      <AdminConfirmModal
        isOpen={isClearHistoryModalOpen}
        title="Clear Order History"
        message="Are you sure you want to clear all completed and served orders from history?"
        confirmLabel="Clear History"
        isDestructive={true}
        onConfirm={confirmClearHistory}
        onClose={() => setIsClearHistoryModalOpen(false)}
      />
    </div>
  );
}
