import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Bill, CartItem, Decisions, Fault, Problem, ProblemDecision, Walkout, WalkoutDecision } from '../types';
import { decideProblem, decideWalkout, fetchDecisions } from '../services/problemService';
import { fetchBills } from '../services/billService';
import { formatPrice } from '../utils/currency';
import { groupTickets } from '../utils/orderBoards';
import { tableShortCode } from '../utils/table';
import { timerState } from '../utils/kitchenTimer';
import { useNow } from '../hooks/useNow';
import {
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  ChefHat,
  DoorOpen,
  MessageSquareWarning,
  MinusCircle,
  MoreHorizontal,
  Receipt,
  RotateCcw,
  Search,
  Timer,
  User,
  Wallet,
} from 'lucide-react';
import { BoardDatePill } from './AdminPageShell';
import PushButton from './PushButton';
import { BusyButton, SkeletonBlocks } from './Loading';
import { t } from '../i18n/en';

interface DecisionsScreenProps {
  currency?: string;
  refreshSignal: number;
  /** The kitchen's open dishes, for the late-dishes list. */
  kitchenOrders?: CartItem[];
  defaultPrepMinutes?: number;
  /** Settings: when an asked-for bill becomes the manager's problem, and when collected money should be confirmed. */
  billEscalationMinutes?: number;
  confirmReminderMinutes?: number;
  /** Gets every loaded list, so the sidebar can show how many decisions wait. */
  onLoaded?: (decisions: Decisions) => void;
  /** Opens the Kitchen page scrolled to the exact table/order card for a late dish. */
  onOpenLateDish?: (tableNumber: string, orderId: string) => void;
  /** Opens the Bills page scrolled to the exact bill card for an unpaid bill. */
  onOpenUnpaidBill?: (billId: string, tableNumber: string) => void;
  /** Fixed time for tests. */
  now?: number;
  /** Omit the inner header when the dashboard top bar already shows the title and date. */
  hideHeader?: boolean;
}

type AlertFilter = 'all' | 'problems' | 'walkouts' | 'late' | 'unpaid';

const MIN = 60_000;

const minutesSince = (iso: string | null | undefined, now: number) => (iso ? Math.floor((now - new Date(iso).getTime()) / MIN) : 0);

/**
 * The manager's Alerts (Pro): two-column workspace matching the incident dashboard UX:
 * top unified metrics strip + filter toolbar, left decision columns (Dish Problems & Walkouts),
 * and right live monitoring rail (Late Dishes & Unpaid Bills).
 */
export default function DecisionsScreen({
  currency = 'ETB',
  refreshSignal,
  kitchenOrders = [],
  defaultPrepMinutes = 15,
  billEscalationMinutes = 20,
  confirmReminderMinutes = 15,
  onLoaded,
  onOpenLateDish,
  onOpenUnpaidBill,
  now: fixedNow,
  hideHeader = false,
}: DecisionsScreenProps) {
  const [data, setData] = useState<Decisions | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<AlertFilter>('all');
  const [search, setSearch] = useState('');
  const tickingNow = useNow(30_000);
  const now = fixedNow ?? tickingNow;

  const load = useCallback(() => {
    fetchDecisions()
      .then((d) => {
        setData(d);
        setError(null);
        onLoaded?.(d);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load'));
    fetchBills()
      .then(setBills)
      .catch(() => setBills([]));
  }, [onLoaded]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  // Dishes past their prep time (the kitchen screen shows them red)
  const late = useMemo(
    () =>
      groupTickets(kitchenOrders, defaultPrepMinutes).filter(
        (tk) => tk.status === 'preparing' && tk.startedAt && timerState(tk.startedAt, tk.targetMinutes, now).color === 'red'
      ),
    [kitchenOrders, defaultPrepMinutes, now]
  );

  // Bills the manager is alerted about: asked for and still unpaid, or collected and not confirmed
  const unpaid = useMemo(
    () =>
      bills.filter(
        (b) =>
          (b.status === 'bill_requested' && minutesSince(b.requested_at, now) >= billEscalationMinutes) ||
          (b.status === 'collected' && minutesSince(b.collected_at, now) >= confirmReminderMinutes)
      ),
    [bills, now, billEscalationMinutes, confirmReminderMinutes]
  );

  const q = search.trim().toLowerCase();

  const filteredProblems = useMemo(() => {
    if (!data) return [];
    if (filter !== 'all' && filter !== 'problems') return [];
    if (!q) return data.problems;
    return data.problems.filter(
      (p) =>
        p.item_name.toLowerCase().includes(q) ||
        t.kitchen.table(p.table_number).toLowerCase().includes(q) ||
        p.reported_by_name.toLowerCase().includes(q) ||
        p.served_by_name.toLowerCase().includes(q) ||
        p.ready_by_name.toLowerCase().includes(q)
    );
  }, [data, filter, q]);

  const filteredWalkouts = useMemo(() => {
    if (!data) return [];
    if (filter !== 'all' && filter !== 'walkouts') return [];
    if (!q) return data.walkouts;
    return data.walkouts.filter(
      (w) =>
        t.kitchen.table(w.table_number).toLowerCase().includes(q) ||
        w.waiter_name.toLowerCase().includes(q) ||
        w.marked_by_name.toLowerCase().includes(q)
    );
  }, [data, filter, q]);

  const filteredLate = useMemo(() => {
    if (filter !== 'all' && filter !== 'late') return [];
    if (!q) return late;
    return late.filter(
      (tk) =>
        t.kitchen.table(tk.tableNumber).toLowerCase().includes(q) ||
        tk.items.some((row) => row.item.name.toLowerCase().includes(q))
    );
  }, [late, filter, q]);

  const filteredUnpaid = useMemo(() => {
    if (filter !== 'all' && filter !== 'unpaid') return [];
    if (!q) return unpaid;
    return unpaid.filter(
      (b) =>
        t.kitchen.table(b.table_number).toLowerCase().includes(q) ||
        (b.waiter_name || '').toLowerCase().includes(q)
    );
  }, [unpaid, filter, q]);

  // Collected bills a cashier reported as not received: shown with the unpaid bills
  const notReceived = useMemo(() => {
    const list = data?.not_received ?? [];
    if (filter !== 'all' && filter !== 'unpaid') return [];
    if (!q) return list;
    return list.filter(
      (b) =>
        t.kitchen.table(b.table_number).toLowerCase().includes(q) ||
        (b.waiter_name || '').toLowerCase().includes(q) ||
        (b.not_received_note || '').toLowerCase().includes(q)
    );
  }, [data, filter, q]);
  const notReceivedCount = data?.not_received?.length ?? 0;

  const nothing =
    data && data.problems.length === 0 && data.walkouts.length === 0 && late.length === 0 && unpaid.length === 0 && notReceivedCount === 0;
  const showLeftColumns = filter === 'all' || filter === 'problems' || filter === 'walkouts';
  const showRightRail = filter === 'all' || filter === 'late' || filter === 'unpaid';

  return (
    <section className="admin-kitchen-page-view kb-page" aria-label={t.decisionsScreen.title}>
      {!hideHeader && (
        <div className="kb-header">
          <div>
            <h1 className="admin-top-title" style={{ margin: 0 }}>{t.decisionsScreen.title}</h1>
          </div>
          <div className="kb-header-right">
            <BoardDatePill now={now} />
          </div>
        </div>
      )}

      <PushButton />
      {error && <p role="status" className="fin-error">{error}</p>}

      {!data && !error && <SkeletonBlocks kpis={4} sections={[{ kind: 'cards', count: 2 }, { kind: 'rows', count: 3 }]} label={t.decisionsScreen.title} />}

      {data && (
        <>
          {/* Filter & Search Toolbar */}
          <div className="kb-toolbar">
            <div className="kb-tabs" role="region" aria-label={t.decisionsScreen.summary}>
              <button type="button" className={`kb-tab ${filter === 'all' ? 'is-active' : ''}`} onClick={() => setFilter('all')}>
                <span>All</span>
                <span className="kb-tab-count">{data.problems.length + data.walkouts.length + late.length + unpaid.length + notReceivedCount}</span>
              </button>
              <button type="button" className={`kb-tab ${filter === 'problems' ? 'is-active' : ''}`} onClick={() => setFilter('problems')}>
                <span>{t.decisionsScreen.problems}</span>
                <span className="kb-tab-count">{data.problems.length}</span>
              </button>
              <button type="button" className={`kb-tab ${filter === 'walkouts' ? 'is-active' : ''}`} onClick={() => setFilter('walkouts')}>
                <span>{t.decisionsScreen.walkouts}</span>
                <span className="kb-tab-count">{data.walkouts.length}</span>
              </button>
              <button type="button" className={`kb-tab ${filter === 'late' ? 'is-active' : ''}`} onClick={() => setFilter('late')}>
                <span>{t.decisionsScreen.late}</span>
                <span className="kb-tab-count">{late.length}</span>
              </button>
              <button type="button" className={`kb-tab ${filter === 'unpaid' ? 'is-active' : ''}`} onClick={() => setFilter('unpaid')}>
                <span>{t.decisionsScreen.unpaid}</span>
                <span className="kb-tab-count">{unpaid.length}</span>
              </button>
            </div>

            <div className="kb-search-wrap">
              <Search size={16} className="kb-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="kb-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search table, dish, or waiter..."
                aria-label="Search alerts"
              />
            </div>
          </div>

          {nothing ? (
            <div className="rpt-panel alr-clear">
              <span className="kpi-icon kpi-icon-success" aria-hidden="true">
                <CheckCircle2 size={26} />
              </span>
              <strong>{t.decisionsScreen.none}</strong>
              <p className="rpt-muted">{t.decisionsScreen.noneHint}</p>
            </div>
          ) : (
            <div className={`alr-workspace ${!showLeftColumns || !showRightRail ? 'alr-workspace-single' : ''}`}>
              {/* Left Workspace: 2 Actionable Incident Columns */}
              {showLeftColumns && (
                <div className={`alr-columns ${filter !== 'all' ? 'alr-columns-single' : ''}`}>
                  {(filter === 'all' || filter === 'problems') && (
                    <section aria-label={t.decisionsScreen.problems} className="alr-column">
                      <div className="alr-col-head">
                        <div className="alr-col-title">
                          <span className="alr-col-dot alr-dot-warn" aria-hidden="true" />
                          <MessageSquareWarning size={15} className="alr-col-icon" aria-hidden="true" />
                          <h2 className="alr-col-heading">{t.decisionsScreen.problems}</h2>
                          <span className="alr-col-count">{filteredProblems.length}</span>
                        </div>
                      </div>
                      {filteredProblems.length === 0 ? (
                        <div className="alr-col-empty">No open dish problems</div>
                      ) : (
                        <div className="alr-cards">
                          {filteredProblems.map((p, idx) => (
                            <ProblemCard key={p.id} problem={p} highlight={idx === 0} onDecided={load} />
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {(filter === 'all' || filter === 'walkouts') && (
                    <section aria-label={t.decisionsScreen.walkouts} className="alr-column">
                      <div className="alr-col-head">
                        <div className="alr-col-title">
                          <span className="alr-col-dot alr-dot-bad" aria-hidden="true" />
                          <DoorOpen size={15} className="alr-col-icon" aria-hidden="true" />
                          <h2 className="alr-col-heading">{t.decisionsScreen.walkouts}</h2>
                          <span className="alr-col-count">{filteredWalkouts.length}</span>
                        </div>
                      </div>
                      {filteredWalkouts.length === 0 ? (
                        <div className="alr-col-empty">No walkouts waiting review</div>
                      ) : (
                        <div className="alr-cards">
                          {filteredWalkouts.map((w, idx) => (
                            <WalkoutCard key={w.bill_id} walkout={w} highlight={idx === 0} currency={currency} onDecided={load} />
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </div>
              )}

              {/* Right Monitoring Rail: Late Dishes + Unpaid Bills + Callout */}
              {showRightRail && (
                <div className="alr-rail">
                  {(filter === 'all' || filter === 'late') && (
                    <section aria-label={t.decisionsScreen.late} className="alr-rail-panel">
                      <div className="alr-rail-head">
                        <div className="alr-col-title">
                          <Timer size={15} className="alr-col-icon" aria-hidden="true" />
                          <h2 className="alr-col-heading">{t.decisionsScreen.late}</h2>
                          <span className="alr-col-count">{filteredLate.length}</span>
                        </div>
                        <span className={`alr-rail-status ${filteredLate.length > 0 ? 'is-bad' : 'is-ok'}`}>
                          {filteredLate.length > 0 ? 'Over target' : 'On schedule'}
                        </span>
                      </div>
                      {filteredLate.length === 0 ? (
                        <p className="alr-rail-empty">No dishes cooking past their prep time.</p>
                      ) : (
                        <ul className="alr-rail-list">
                          {filteredLate.map((tk) => {
                            const cooking = Math.floor((now - (tk.startedAt || now)) / MIN);
                            return (
                              <li key={tk.orderId} data-testid={`late-${tk.orderId}`} className="alr-rail-row alr-rail-row-link">
                                <button
                                  type="button"
                                  className="alr-rail-btn"
                                  onClick={() => onOpenLateDish?.(tk.tableNumber, tk.orderId)}
                                >
                                  <span className="kb-avatar alr-mini-avatar" aria-hidden="true">
                                    {tableShortCode(tk.tableNumber)}
                                  </span>
                                  <span className="alr-rail-text">
                                    <strong>{tk.items.map((row) => `${row.quantity}× ${row.item.name}`).join(', ')}</strong>
                                  </span>
                                  <span className="kb-status-pill kb-status-pill-late alr-rail-end">
                                    {t.decisionsScreen.over(Math.max(0, cooking - tk.targetMinutes))}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  )}

                  {notReceived.length > 0 && (
                    <section aria-label={t.decisionsScreen.notReceived} className="alr-rail-panel">
                      <div className="alr-rail-head">
                        <div className="alr-col-title">
                          <Wallet size={15} className="alr-col-icon" aria-hidden="true" />
                          <h2 className="alr-col-heading">{t.decisionsScreen.notReceived}</h2>
                          <span className="alr-col-count">{notReceived.length}</span>
                        </div>
                        <span className="alr-rail-status is-bad">Check</span>
                      </div>
                      <ul className="alr-rail-list">
                        {notReceived.map((b) => (
                          <li key={b.id} data-testid={`not-received-${b.id}`} className="alr-rail-row alr-rail-row-link">
                            <button type="button" className="alr-rail-btn" onClick={() => onOpenUnpaidBill?.(b.id, b.table_number)}>
                              <span className="kb-avatar alr-mini-avatar" aria-hidden="true">
                                {tableShortCode(b.table_number)}
                              </span>
                              <span className="alr-rail-text">
                                <strong>{t.decisionsScreen.notReceivedLine(b.not_received_by_name || '', b.not_received_note || '')}</strong>
                                <span className="rpt-muted">{b.waiter_name || t.reports.noWaiter}</span>
                              </span>
                              <strong className="alr-rail-end alr-amount">{formatPrice(b.amount_paid, currency)}</strong>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {(filter === 'all' || filter === 'unpaid') && (
                    <section aria-label={t.decisionsScreen.unpaid} className="alr-rail-panel">
                      <div className="alr-rail-head">
                        <div className="alr-col-title">
                          <Wallet size={15} className="alr-col-icon" aria-hidden="true" />
                          <h2 className="alr-col-heading">{t.decisionsScreen.unpaid}</h2>
                          <span className="alr-col-count">{filteredUnpaid.length}</span>
                        </div>
                        <span className={`alr-rail-status ${filteredUnpaid.length > 0 ? 'is-warn' : 'is-ok'}`}>
                          {filteredUnpaid.length > 0 ? 'Attention' : 'Settled'}
                        </span>
                      </div>
                      {filteredUnpaid.length === 0 ? (
                        <p className="alr-rail-empty">No bills waiting past threshold.</p>
                      ) : (
                        <ul className="alr-rail-list">
                          {filteredUnpaid.map((b) => (
                            <li key={b.id} data-testid={`unpaid-${b.id}`} className="alr-rail-row alr-rail-row-link">
                              <button
                                type="button"
                                className="alr-rail-btn"
                                onClick={() => onOpenUnpaidBill?.(b.id, b.table_number)}
                              >
                                <span className="kb-avatar alr-mini-avatar" aria-hidden="true">
                                  {tableShortCode(b.table_number)}
                                </span>
                                <span className="alr-rail-text">
                                  <strong>
                                    {b.status === 'collected'
                                      ? `Collected ${minutesSince(b.collected_at, now)}m ago · Not confirmed`
                                      : `Asked ${minutesSince(b.requested_at, now)}m ago`}
                                  </strong>
                                  <span className="rpt-muted">{b.waiter_name || t.reports.noWaiter}</span>
                                </span>
                                <strong className="alr-rail-end alr-amount">
                                  {formatPrice(b.status === 'collected' ? b.amount_paid : b.amount_owed, currency)}
                                </strong>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** "18:03", or "—" when that step has not happened. */
function clock(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface DropdownOption<T extends string> {
  value: T;
  label: string;
  icon: ReactNode;
}

/** A section of radio choices inside the 3-dots actions dropdown, keeping keyboard/screen-reader semantics. */
function DropdownChoices<T extends string>({
  name,
  heading,
  label,
  options,
  value,
  onChange,
}: {
  name: string;
  heading: string;
  label: string;
  options: DropdownOption<T>[];
  value: T | null | '';
  onChange: (v: T) => void;
}) {
  return (
    <div className="alr-dots-section">
      <div className="alr-dots-label">{heading}</div>
      <div role="radiogroup" aria-label={label} className="alr-dots-list">
        {options.map((o) => {
          const selected = value === o.value;
          return (
            <label key={o.value} className={`admin-dropdown-item alr-dropdown-item ${selected ? 'is-selected' : ''}`}>
              <input type="radio" name={name} className="alr-menu-radio" checked={selected} onChange={() => onChange(o.value)} />
              <span className="alr-dropdown-item-icon" aria-hidden="true">
                {o.icon}
              </span>
              <span className="alr-dropdown-item-text">{o.label}</span>
              {selected && <Check size={14} className="alr-dropdown-item-check" aria-hidden="true" />}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function ProblemCard({ problem, highlight = false, onDecided }: { problem: Problem; highlight?: boolean; onDecided: () => void }) {
  // Nothing is chosen for the manager: the app never decides blame
  const [decision, setDecision] = useState<ProblemDecision | null>(null);
  const [fault, setFault] = useState<Fault | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const ready = decision !== null && fault !== '';

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const decisionOptions: DropdownOption<ProblemDecision>[] = [
    { value: 'remake', label: t.problems.decisions.remake, icon: <RotateCcw size={14} /> },
    { value: 'remove_from_bill', label: t.problems.decisions.remove_from_bill, icon: <Receipt size={14} /> },
  ];

  const faultOptions: DropdownOption<Fault>[] = [
    { value: 'kitchen', label: t.problems.faults.kitchen, icon: <ChefHat size={14} /> },
    { value: 'waiter', label: t.problems.faults.waiter, icon: <User size={14} /> },
    { value: 'none', label: t.problems.faults.none, icon: <MinusCircle size={14} /> },
  ];

  return (
    <form
      data-testid={`problem-${problem.id}`}
      aria-label={`${problem.item_name}, ${t.kitchen.table(problem.table_number)}`}
      className={`alr-incident-card ${highlight ? 'is-urgent' : ''}`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!decision || !fault) {
          setError(t.decisionsScreen.chooseBoth);
          return;
        }
        setBusy(true);
        setError(null);
        try {
          await decideProblem(problem.id, decision, fault);
          setMenuOpen(false);
          onDecided();
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Failed';
          // A paid or closed bill cannot lose a dish; say so plainly
          setError(decision === 'remove_from_bill' && /current state/i.test(message) ? t.decisionsScreen.billClosed : message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="alr-card-top">
        <span className="kb-avatar">{tableShortCode(problem.table_number)}</span>
        <div className="alr-card-top-right">
          <span className="alr-card-age">{clock(problem.reported_at)}</span>
          <div className="alr-dots-wrap" ref={menuRef}>
            <button
              type="button"
              className="alr-dots-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Problem actions"
              aria-expanded={menuOpen}
            >
              <MoreHorizontal size={16} />
            </button>

            {menuOpen && (
              <div className="admin-dish-dropdown alr-dots-dropdown">
                <DropdownChoices
                  name={`decision-${problem.id}`}
                  heading={t.decisionsScreen.whatToDo}
                  label={t.decisionsScreen.decide}
                  options={decisionOptions}
                  value={decision}
                  onChange={setDecision}
                />
                <div className="alr-dots-divider" />
                <DropdownChoices
                  name={`fault-${problem.id}`}
                  heading={t.problems.fault}
                  label={t.problems.fault}
                  options={faultOptions}
                  value={fault}
                  onChange={setFault}
                />
                <div className="alr-dots-divider" />
                <div className="alr-dots-footer">
                  <BusyButton
                    type="submit"
                    className="admin-save-pill-btn alr-dots-submit"
                    busy={busy}
                    disabled={!ready}
                    title={!ready ? t.decisionsScreen.chooseBoth : undefined}
                    style={{ opacity: ready ? 1 : 0.45 }}
                  >
                    {t.decisionsScreen.decide}
                  </BusyButton>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="alr-card-head">
        <strong className="alr-card-title">
          {problem.quantity}× {problem.item_name}
        </strong>
        <span className="kb-status-pill kb-status-pill-bill_requested alr-severity-pill">
          {t.problems.reasons[problem.reason]}
        </span>
      </div>
      {problem.note && <p className="alr-note">“{problem.note}”</p>}
      <div className="alr-kv-list">
        <div className="kb-card-waiter-row">
          <span className="kb-time-label">Chef</span>
          <span className="kb-card-waiter-name">
            <User size={13} aria-hidden="true" />
            <span>{problem.ready_by_name || '—'}</span>
          </span>
        </div>
        <div className="kb-card-waiter-row">
          <span className="kb-time-label">Waiter</span>
          <span className="kb-card-waiter-name">
            <User size={13} aria-hidden="true" />
            <span>{problem.served_by_name || '—'}</span>
          </span>
        </div>
        <div className="kb-card-waiter-row">
          <span className="kb-time-label">Reported by</span>
          <span className="kb-card-waiter-name">
            <User size={13} aria-hidden="true" />
            <span>{problem.reported_by_name || '—'}</span>
          </span>
        </div>
      </div>
      <div className="alr-times-list" data-testid="problem-times">
        <div className="kb-time-row">
          <span className="kb-time-label">Started</span>
          <span className="kb-order-time">{clock(problem.started_at)}</span>
        </div>
        <div className="kb-time-row">
          <span className="kb-time-label">Ready</span>
          <span className="kb-order-time">{clock(problem.ready_at)}</span>
        </div>
        <div className="kb-time-row">
          <span className="kb-time-label">Served</span>
          <span className="kb-order-time">{clock(problem.served_at)}</span>
        </div>
        <div className="kb-time-row">
          <span className="kb-time-label">Reported</span>
          <span className="kb-order-time">{clock(problem.reported_at)}</span>
        </div>
      </div>
      {error && (
        <span role="alert" className="alr-error">
          {error}
        </span>
      )}
    </form>
  );
}

function WalkoutCard({ walkout, highlight = false, currency, onDecided }: { walkout: Walkout; highlight?: boolean; currency: string; onDecided: () => void }) {
  const [busy, setBusy] = useState<WalkoutDecision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const decide = async (decision: WalkoutDecision) => {
    setBusy(decision);
    setError(null);
    try {
      await decideWalkout(walkout.bill_id, decision, '');
      setMenuOpen(false);
      onDecided();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(null);
    }
  };

  const walkoutOptions: { value: WalkoutDecision; label: string; icon: ReactNode }[] = [
    { value: 'waiter_pays', label: t.walkouts.decisions.waiter_pays, icon: <Banknote size={14} /> },
    { value: 'restaurant_loss', label: t.walkouts.decisions.restaurant_loss, icon: <Building2 size={14} /> },
  ];

  return (
    <div data-testid={`walkout-${walkout.bill_id}`} className={`alr-incident-card ${highlight ? 'is-urgent' : ''}`}>
      <div className="alr-card-top">
        <span className="kb-avatar">{tableShortCode(walkout.table_number)}</span>
        <div className="alr-card-top-right">
          {walkout.walkout_at && <span className="alr-card-age">{clock(walkout.walkout_at)}</span>}
          <div className="alr-dots-wrap" ref={menuRef}>
            <button
              type="button"
              className="alr-dots-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Walkout actions"
              aria-expanded={menuOpen}
            >
              <MoreHorizontal size={16} />
            </button>

            {menuOpen && (
              <div className="admin-dish-dropdown alr-dots-dropdown">
                <div className="alr-dots-section">
                  <div className="alr-dots-label">Who pays</div>
                  <div className="alr-dots-list">
                    {walkoutOptions.map((o) => (
                      <BusyButton
                        key={o.value}
                        className={`admin-dropdown-item alr-dropdown-item ${busy === o.value ? 'is-selected' : ''}`}
                        busy={busy === o.value}
                        disabled={busy !== null}
                        onClick={() => decide(o.value)}
                      >
                        <span className="alr-dropdown-item-icon" aria-hidden="true">{o.icon}</span>
                        <span className="alr-dropdown-item-text">{o.label}</span>
                      </BusyButton>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {(walkout.items?.length ?? 0) > 0 && (
        <ul className="alr-walkout-items" aria-label="Dishes">
          {walkout.items!.map((item, idx) => (
            <li key={`${item.item_name}-${idx}`} className="alr-walkout-item">
              <span className="alr-walkout-item-name">
                {item.quantity}× {item.item_name}
              </span>
              <span className="alr-walkout-item-price">
                {item.unit_price === 0 ? 'Remake' : formatPrice(item.unit_price * item.quantity, currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="alr-kv-list">
        <div className="kb-card-waiter-row">
          <span className="kb-time-label">Unpaid</span>
          <span className="alr-unpaid-amount">{formatPrice(walkout.amount, currency)}</span>
        </div>
        <div className="kb-card-waiter-row">
          <span className="kb-time-label">Waiter</span>
          <span className="kb-card-waiter-name">
            <User size={13} aria-hidden="true" />
            <span>{walkout.waiter_name || '—'}</span>
          </span>
        </div>
        {walkout.marked_by_name && (
          <div className="kb-card-waiter-row">
            <span className="kb-time-label">Marked by</span>
            <span className="kb-card-waiter-name">
              <User size={13} aria-hidden="true" />
              <span>{walkout.marked_by_name}</span>
            </span>
          </div>
        )}
        {walkout.walkout_at && (
          <div className="kb-time-row" style={{ paddingTop: '8px' }}>
            <span className="kb-time-label">Marked at</span>
            <span className="kb-order-time">{clock(walkout.walkout_at)}</span>
          </div>
        )}
      </div>
      {error && (
        <span role="alert" className="alr-error">
          {error}
        </span>
      )}
    </div>
  );
}
