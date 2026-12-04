import { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Check, ChefHat, CheckCircle2, Clock, Play, RotateCcw, Search, Sparkles, Timer, User, X } from 'lucide-react';
import type { CartItem, OrderStatus, StaffRole } from '../types';
import { useNow } from '../hooks/useNow';
import { formatWaited, timerState, type TimerColor } from '../utils/kitchenTimer';
import { groupTickets, type KitchenTicket } from '../utils/orderBoards';
import {
  formatBoardShortDate,
  formatBoardTimeOfDay,
  tableShortCode,
} from '../utils/table';
import { BoardDatePill } from './AdminPageShell';
import { SkeletonBlocks } from './Loading';
import { t } from '../i18n/en';

interface ProKitchenBoardProps {
  orders: CartItem[];
  /** True until the first orders arrive: the board's outline instead of "No open orders". */
  loading?: boolean;
  role: StaffRole | null;
  onOrderStatusChange: (orderId: string, status: OrderStatus) => void;
  onCancelOrder?: (orderId: string) => void;
  /** The screen's bell; rings when new orders arrive or a dish passes its prep time. */
  bell: { enabled?: boolean; enable?: () => Promise<boolean> | boolean; ring: (kind?: 'bell' | 'alert') => void };
  /** Default prep time, for orders placed before targets were recorded. */
  defaultPrepMinutes?: number;
  /** Optional map of table number -> assigned waiter name as a fallback. */
  tableWaiters?: Record<string, string>;
  /** Table/order to scroll to and highlight when jumping from Alerts. */
  focusTarget?: { tableNumber: string; orderId?: string; seq: number } | null;
  /** Fixed time for tests; the board ticks every second otherwise. */
  now?: number;
  /** Omit the inner header when the dashboard top bar already shows the title and date. */
  hideHeader?: boolean;
}

type TicketState = 'new' | 'cooking' | 'late' | 'ready' | 'served';
type KitchenFilter = 'all' | TicketState;

const TIMER_COLORS: Record<TimerColor, string> = { green: '#135D54', yellow: '#B45309', red: '#E11D48' };

function isTicketServed(status: OrderStatus): boolean {
  return status === 'complete' || status === 'delivered';
}

function getTicketState(ticket: KitchenTicket, now: number): TicketState {
  if (isTicketServed(ticket.status)) return 'served';
  if (ticket.status === 'ready') return 'ready';
  if (ticket.status === 'preparing' && ticket.startedAt && timerState(ticket.startedAt, ticket.targetMinutes, now).color === 'red') {
    return 'late';
  }
  if (ticket.status === 'preparing') return 'cooking';
  return 'new';
}

function getTableSummaryState(tickets: KitchenTicket[], now: number): TicketState {
  const states = tickets.map((tk) => getTicketState(tk, now));
  if (states.includes('late')) return 'late';
  if (states.includes('cooking')) return 'cooking';
  if (states.includes('new')) return 'new';
  if (states.includes('ready')) return 'ready';
  return 'served';
}

export default function ProKitchenBoard({
  orders,
  loading = false,
  role,
  onOrderStatusChange,
  onCancelOrder,
  bell,
  defaultPrepMinutes = 15,
  tableWaiters,
  focusTarget,
  now: fixedNow,
  hideHeader = false,
}: ProKitchenBoardProps) {
  const tickingNow = useNow(1000);
  const now = fixedNow ?? tickingNow;
  const [filter, setFilter] = useState<KitchenFilter>('all');
  const [search, setSearch] = useState('');
  const [highlightedTable, setHighlightedTable] = useState<string | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const tickets = useMemo(
    () => groupTickets(orders, defaultPrepMinutes, { includeServed: true }),
    [orders, defaultPrepMinutes]
  );

  // Orders already on screen when it opened do not ring; new ones and late ones ring once
  const seenRef = useRef<Set<string> | null>(null);
  const lateRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (loading) return;
    if (seenRef.current === null) {
      seenRef.current = new Set(tickets.map((tk) => tk.orderId));
      return;
    }
    const seen = seenRef.current;
    if (tickets.some((tk) => !seen.has(tk.orderId) && tk.status === 'not_started')) bell.ring('bell');
    tickets.forEach((tk) => seen.add(tk.orderId));
  }, [tickets, bell, loading]);

  useEffect(() => {
    for (const tk of tickets) {
      if (tk.status !== 'preparing' || !tk.startedAt || lateRef.current.has(tk.orderId)) continue;
      if (timerState(tk.startedAt, tk.targetMinutes, now).color === 'red') {
        lateRef.current.add(tk.orderId);
        bell.ring('alert');
      }
    }
  }, [tickets, now, bell]);

  // The board at a glance: what waits for Start, what is cooking, what is late, what waits for the waiter, and what is served
  const counts = useMemo(() => {
    let fresh = 0, cooking = 0, late = 0, ready = 0, served = 0;
    for (const tk of tickets) {
      if (isTicketServed(tk.status)) served++;
      else if (tk.status === 'ready') ready++;
      else if (tk.status === 'preparing') {
        cooking++;
        if (tk.startedAt && timerState(tk.startedAt, tk.targetMinutes, now).color === 'red') late++;
      } else fresh++;
    }
    return { fresh, cooking, late, ready, served };
  }, [tickets, now]);

  const tables = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filteredTickets = tickets.filter((tk) => {
      const st = getTicketState(tk, now);
      const matchesFilter =
        filter === 'all' ||
        (filter === 'cooking' ? st === 'cooking' || st === 'late' : st === filter);
      if (!matchesFilter) return false;
      if (!q) return true;
      return (
        tk.tableNumber.toLowerCase().includes(q) ||
        t.kitchen.table(tk.tableNumber).toLowerCase().includes(q) ||
        tk.items.some((it) => it.item.name.toLowerCase().includes(q))
      );
    });

    const grouped = new Map<string, KitchenTicket[]>();
    for (const tk of filteredTickets) grouped.set(tk.tableNumber, [...(grouped.get(tk.tableNumber) || []), tk]);
    return [...grouped.entries()];
  }, [tickets, filter, search, now]);

  useEffect(() => {
    if (!focusTarget || loading) return;
    setFilter('all');
    setSearch('');
    setHighlightedTable(focusTarget.tableNumber);
    const raf = requestAnimationFrame(() => {
      const el = cardRefs.current.get(focusTarget.tableNumber);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    const timer = setTimeout(() => setHighlightedTable(null), 2600);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [focusTarget, loading]);

  return (
    <section className="admin-kitchen-page-view kb-page" aria-label={t.kitchen.title}>
      {!hideHeader && (
        <div className="kb-header">
          <div>
            <h1 className="admin-top-title" style={{ margin: 0 }}>
              {t.kitchen.title}
            </h1>
          </div>
          <div className="kb-header-right">
            <BoardDatePill now={now} />
          </div>
        </div>
      )}

      {loading ? (
        <SkeletonBlocks kpis={4} sections={[{ kind: 'cards', count: 3 }]} label={t.kitchen.title} />
      ) : (
        <>
          <div className="kb-toolbar">
            <div className="kb-tabs" role="region" aria-label={t.kitchen.summary}>
              <button
                type="button"
                className={`kb-tab ${filter === 'all' ? 'is-active' : ''}`}
                onClick={() => setFilter('all')}
              >
                <span>All</span>
                <span className="kb-tab-count">{tickets.length}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'new' ? 'is-active' : ''}`}
                onClick={() => setFilter('new')}
              >
                <span>{t.kitchen.countNew}</span>
                <span className="kb-tab-count">{counts.fresh}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'cooking' ? 'is-active' : ''}`}
                onClick={() => setFilter('cooking')}
              >
                <span>{t.kitchen.countCooking}</span>
                <span className="kb-tab-count">{counts.cooking}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'late' ? 'is-active' : ''}`}
                onClick={() => setFilter('late')}
              >
                <span>{t.kitchen.countLate}</span>
                <span className="kb-tab-count">{counts.late}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'ready' ? 'is-active' : ''}`}
                onClick={() => setFilter('ready')}
              >
                <span>{t.kitchen.countReady}</span>
                <span className="kb-tab-count">{counts.ready}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'served' ? 'is-active' : ''}`}
                onClick={() => setFilter('served')}
              >
                <span>{t.kitchen.countServed}</span>
                <span className="kb-tab-count">{counts.served}</span>
              </button>
            </div>

            <div className="kb-search-wrap">
              <Search size={16} className="kb-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="kb-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search table or dish..."
                aria-label="Search kitchen orders"
              />
            </div>
          </div>

          {tickets.length === 0 ? (
            <div className="rpt-panel alr-clear">
              <ChefHat size={26} />
              <strong>{t.kitchen.empty}</strong>
            </div>
          ) : tables.length === 0 ? (
            <div className="rpt-panel alr-clear">
              <ChefHat size={26} />
              <strong>No matching orders</strong>
              <button
                type="button"
                className="admin-sec-pill-btn"
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
              >
                Show all orders
              </button>
            </div>
          ) : (
            <div className="kb-grid">
              {tables.map(([tableNumber, tableTickets]) => {
                const tableTone = getTableSummaryState(tableTickets, now);
                const isSingleNewRemake = tableTickets.length === 1 && Boolean(tableTickets[0].remakeOf) && tableTone === 'new';
                const waiterName = tableTickets.find((tk) => tk.waiterName)?.waiterName || tableWaiters?.[tableNumber];
                const latestPlaced = Math.max(...tableTickets.map((tk) => tk.placedAt));
                const toneMeta = {
                  new: { pill: t.kitchen.countNew, Icon: Sparkles },
                  cooking: { pill: 'In Progress', Icon: Clock },
                  late: { pill: t.kitchen.countLate, Icon: Timer },
                  ready: { pill: t.kitchen.stateReady, Icon: Check },
                  served: { pill: t.kitchen.stateServed, Icon: CheckCircle2 },
                }[tableTone];
                const ToneIcon = toneMeta.Icon;

                return (
                  <div
                    key={tableNumber}
                    ref={(el) => {
                      if (el) cardRefs.current.set(tableNumber, el);
                      else cardRefs.current.delete(tableNumber);
                    }}
                    className={`kb-card ${highlightedTable === tableNumber ? 'is-focused' : ''}`}
                    data-testid={`kitchen-table-${tableNumber}`}
                  >
                    {/* Card Header: Squircle Table Badge + Table Title + Status Pill */}
                    <div className="kb-card-head">
                      <div className="kb-card-identity">
                        <span className="kb-avatar" aria-hidden="true">
                          {tableShortCode(tableNumber)}
                        </span>
                        <strong className="kb-card-title">{t.kitchen.table(tableNumber)}</strong>
                      </div>

                      <div className="kb-card-status-col">
                        <div className="kb-card-status-pills">
                          {tableTickets.length === 1 && tableTickets[0].remakeOf && (
                            <span className="kb-status-pill kb-status-pill-remake">
                              <RotateCcw size={13} aria-hidden="true" />
                              {t.kitchen.remake}
                            </span>
                          )}
                          {!isSingleNewRemake && (
                            <span className={`kb-status-pill kb-status-pill-${tableTone}`}>
                              <ToneIcon size={13} aria-hidden="true" />
                              {toneMeta.pill}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Date & Time Row */}
                    <div className="kb-card-meta">
                      <span>{formatBoardShortDate(latestPlaced)}</span>
                      <span>{formatBoardTimeOfDay(latestPlaced)}</span>
                    </div>

                    {/* Assigned Waiter / Waitress (shown for every table) */}
                    <div className="kb-card-waiter-row">
                      <span className="kb-time-label">Waiter</span>
                      <span className="kb-card-waiter-name">
                        <User size={13} aria-hidden="true" />
                        <span>{waiterName || 'Unassigned'}</span>
                      </span>
                    </div>

                    {/* One slide per table, listing the orders one by one */}
                    <div className="kb-orders-list">
                      {tableTickets.map((tk, idx) => (
                        <OrderRow
                          key={tk.orderId}
                          index={idx + 1}
                          totalInTable={tableTickets.length}
                          ticket={tk}
                          now={now}
                          canCook={role === 'chef'}
                          canServe={role === 'waiter'}
                          onStatus={(status) => onOrderStatusChange(tk.orderId, status)}
                          onCancel={onCancelOrder ? () => onCancelOrder(tk.orderId) : undefined}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function OrderRow({
  index,
  totalInTable,
  ticket,
  now,
  canCook,
  canServe,
  onStatus,
  onCancel,
}: {
  index: number;
  totalInTable: number;
  ticket: KitchenTicket;
  now: number;
  canCook: boolean;
  canServe: boolean;
  onStatus: (status: OrderStatus) => void;
  onCancel?: () => void;
}) {
  const timer = ticket.status === 'preparing' && ticket.startedAt ? timerState(ticket.startedAt, ticket.targetMinutes, now) : null;
  const isReady = ticket.status === 'ready';
  const isServedOrder = isTicketServed(ticket.status);
  const state = getTicketState(ticket, now);
  const stateLabel = {
    new: t.kitchen.countNew,
    cooking: t.kitchen.countCooking,
    late: t.kitchen.countLate,
    ready: t.kitchen.stateReady,
    served: t.kitchen.stateServed,
  }[state];
  const hasActions = (canCook && (ticket.status === 'not_started' || ticket.status === 'preparing')) || (canServe && isReady);

  return (
    <article
      data-testid={`ticket-${ticket.orderId}`}
      data-timer={timer?.color}
      data-ready={isReady || undefined}
      className={`kb-order kb-order-${state}`}
      style={{
        opacity: isReady ? 0.65 : isServedOrder ? 0.78 : 1,
      }}
    >
      {totalInTable > 1 && (
        <div className="kb-order-head">
          <span className="kb-order-num">Order #{index}</span>
          <div className="kb-order-badges">
            {!ticket.remakeOf && (
              <span className={`kb-mini-state kb-mini-state-${state}`}>{stateLabel}</span>
            )}
            {ticket.remakeOf && (
              <span className="kb-mini-state kb-mini-state-remake">
                <RotateCcw size={11} aria-hidden="true" />
                {t.kitchen.remake}
              </span>
            )}
          </div>
        </div>
      )}

      <ul className="kb-item-rows">
        {ticket.items.map((row, i) => (
          <li key={`${row.item.id}-${i}`} className="kb-item-row">
            <span className="kb-item-main">
              <span className="kb-item-name">{row.item.name}</span>
              {row.notes && <span className="kb-item-note"> · {row.notes}</span>}
            </span>
            <span className="kb-item-qty">{row.quantity}×</span>
          </li>
        ))}
      </ul>

      <div className="kb-order-foot">
        <div className="kb-time-lines">
          {!isReady && !isServedOrder && (
            <div className="kb-time-row">
              <span className="kb-time-label">Ordered time</span>
              <span
                className={`kb-order-time ${timer ? `kb-order-time-${timer.color}` : ''}`}
                style={{ color: timer ? TIMER_COLORS[timer.color] : undefined }}
                data-testid="ticket-time"
              >
                {formatWaited(ticket.placedAt, now)}
              </span>
            </div>
          )}
          {ticket.status === 'not_started' && (
            <div className="kb-time-row">
              <span className="kb-time-label">Prep time</span>
              <span className="kb-order-target">{ticket.targetMinutes} min</span>
            </div>
          )}
          {((!canServe && isReady) || isServedOrder) && (
            <div className="kb-time-row">
              <span className="kb-time-label">Serving</span>
              <span className={`kb-serve-tag ${isReady ? 'kb-serve-tag-unserved' : 'kb-serve-tag-served'}`}>
                {isReady ? 'Not served' : t.kitchen.stateServed}
              </span>
            </div>
          )}
        </div>

        {hasActions && (
        <div className="kb-order-actions">
          {canCook && ticket.status === 'not_started' && (
            <>
              {onCancel && (
                <button type="button" className="kb-btn kb-btn-secondary" onClick={onCancel} aria-label={t.kitchen.cancel}>
                  <X size={15} />
                  <span>Cancel</span>
                </button>
              )}
              <button type="button" className="kb-btn kb-btn-amber" onClick={() => onStatus('preparing')}>
                <Play size={15} />
                <span>{t.kitchen.start}</span>
              </button>
            </>
          )}
          {canCook && ticket.status === 'preparing' && (
            <button type="button" className="kb-btn kb-btn-teal kb-btn-full" onClick={() => onStatus('ready')}>
              <BellRing size={15} />
              <span>{t.kitchen.ready}</span>
            </button>
          )}
          {canServe && ticket.status === 'ready' && (
            <button type="button" className="kb-btn kb-btn-secondary kb-btn-full" onClick={() => onStatus('complete')}>
              <CheckCircle2 size={15} />
              <span>{t.kitchen.served}</span>
            </button>
          )}
        </div>
        )}
      </div>
    </article>
  );
}
