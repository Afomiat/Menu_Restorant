import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Receipt, Search } from 'lucide-react';
import type { Bill, BillStatus, StaffRole } from '../types';
import { fetchBills } from '../services/billService';
import BillCard from './BillCard';
import ShiftBar from './ShiftBar';
import { billsSignature } from '../utils/orderBoards';
import { BoardDatePill } from './AdminPageShell';
import PushButton from './PushButton';
import { SkeletonBlocks } from './Loading';
import { t } from '../i18n/en';

interface BillsScreenProps {
  role: StaffRole | null;
  currency?: string;
  /** Changes when a bill or order changes, so the screen reloads. */
  refreshSignal: number;
  /** Cashiers work in shifts; managers do not need the shift bar. */
  showShift?: boolean;
  /** The cashier's name and Sign out, shown in the header like the waiter's screen. */
  fullName?: string;
  onLogout?: () => void;
  /** Gets every freshly loaded list, so old bill banners can clear themselves. */
  onBillsLoaded?: (bills: Bill[]) => void;
  /** Bill to scroll to and highlight when jumped from Alerts. */
  focusBillTarget?: { billId: string; seq: number } | null;
  /** Omit the inner header when the dashboard top bar already shows the title and date. */
  hideHeader?: boolean;
}

type BillFilter = 'all' | BillStatus;

const BILL_ORDER: Record<BillStatus, number> = {
  collected: 0,
  bill_requested: 1,
  open: 2,
  confirmed: 3,
  walkout: 4,
};

/** Cashiers and managers (Pro): Kitchen-style board showing bills to confirm, open bills, and closed bills. */
export default function BillsScreen({ role, currency, refreshSignal, showShift = false, fullName, onLogout, onBillsLoaded, focusBillTarget, hideHeader = false }: BillsScreenProps) {
  const [bills, setBills] = useState<Bill[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<BillFilter>('all');
  const [search, setSearch] = useState('');
  const [focusedBillId, setFocusedBillId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    fetchBills()
      .then((data) => {
        setBills(data);
        setError(null);
        onBillsLoaded?.(data);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load bills'));
  }, [onBillsLoaded]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  useEffect(() => {
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load]);

  const all = useMemo(() => {
    const list = bills ? [...bills] : [];
    return list.sort((a, b) => (BILL_ORDER[a.status] ?? 9) - (BILL_ORDER[b.status] ?? 9));
  }, [bills]);

  const counts = useMemo(() => {
    const c: Record<BillStatus, number> = { open: 0, bill_requested: 0, collected: 0, confirmed: 0, walkout: 0 };
    for (const b of all) c[b.status] = (c[b.status] || 0) + 1;
    return c;
  }, [all]);

  const visibleBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((b) => {
      if (filter !== 'all' && b.status !== filter) return false;
      if (!q) return true;
      return (
        b.table_number.toLowerCase().includes(q) ||
        t.kitchen.table(b.table_number).toLowerCase().includes(q) ||
        (b.waiter_name || '').toLowerCase().includes(q) ||
        (b.cashier_name || '').toLowerCase().includes(q) ||
        b.payments.some((p) => (p.reference || '').toLowerCase().includes(q) || (p.collected_by_name || '').toLowerCase().includes(q))
      );
    });
  }, [all, filter, search]);

  const now = Date.now();

  useEffect(() => {
    if (!focusBillTarget || bills === null) return;
    setFilter('all');
    setSearch('');
    setFocusedBillId(focusBillTarget.billId);
    const raf = requestAnimationFrame(() => {
      const el = gridRef.current?.querySelector(`[data-testid="bill-${focusBillTarget.billId}"]`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    const timer = setTimeout(() => setFocusedBillId(null), 2600);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [focusBillTarget, bills]);

  return (
    <section className="admin-kitchen-page-view kb-page" aria-label={t.bills.title}>
      {!hideHeader && (
        <div className="kb-header">
          <div>
            <h1 className="admin-top-title" style={{ margin: 0 }}>{t.bills.title}</h1>
            {fullName && (
              <p className="rpt-subtitle role-line" style={{ marginTop: 4 }}>
                <span>{fullName}</span>
                {role && <span className="role-tag">{t.roles[role]}</span>}
              </p>
            )}
          </div>
          <div className="kb-header-right">
            <BoardDatePill now={now} />
            {onLogout && (
              <button type="button" className="admin-sec-pill-btn" onClick={onLogout}>
                <LogOut size={14} /> {t.roleHome.signOut}
              </button>
            )}
          </div>
        </div>
      )}

      {showShift && <ShiftBar role={role} currency={currency} refreshSignal={billsSignature(all)} />}
      <PushButton />
      {error && <p role="status" style={{ color: '#dc2626', fontSize: '14px', margin: 0 }}>{error}</p>}

      {!bills && !error ? (
        <SkeletonBlocks kpis={0} sections={[{ kind: 'cards', count: 3 }]} label={t.bills.title} />
      ) : (
        <>
          <div className="kb-toolbar">
            <div className="kb-tabs" role="region" aria-label={t.bills.summary}>
              <button
                type="button"
                className={`kb-tab ${filter === 'all' ? 'is-active' : ''}`}
                onClick={() => setFilter('all')}
              >
                <span>{t.bills.filterAll}</span>
                <span className="kb-tab-count">{all.length}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'collected' ? 'is-active' : ''}`}
                onClick={() => setFilter('collected')}
              >
                <span>{t.bills.filterToConfirm}</span>
                <span className="kb-tab-count">{counts.collected}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'bill_requested' ? 'is-active' : ''}`}
                onClick={() => setFilter('bill_requested')}
              >
                <span>{t.bills.status.bill_requested}</span>
                <span className="kb-tab-count">{counts.bill_requested}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'open' ? 'is-active' : ''}`}
                onClick={() => setFilter('open')}
              >
                <span>{t.bills.status.open}</span>
                <span className="kb-tab-count">{counts.open}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'confirmed' ? 'is-active' : ''}`}
                onClick={() => setFilter('confirmed')}
              >
                <span>{t.bills.status.confirmed}</span>
                <span className="kb-tab-count">{counts.confirmed}</span>
              </button>
              <button
                type="button"
                className={`kb-tab ${filter === 'walkout' ? 'is-active' : ''}`}
                onClick={() => setFilter('walkout')}
              >
                <span>{t.bills.status.walkout}</span>
                <span className="kb-tab-count">{counts.walkout}</span>
              </button>
            </div>

            <div className="kb-search-wrap">
              <Search size={16} className="kb-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="kb-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.bills.searchPlaceholder}
                aria-label="Search bills"
              />
            </div>
          </div>

          {all.length === 0 ? (
            <div className="rpt-panel alr-clear">
              <Receipt size={26} />
              <strong>{t.bills.none}</strong>
            </div>
          ) : visibleBills.length === 0 ? (
            <div className="rpt-panel alr-clear">
              <Receipt size={26} />
              <strong>{t.bills.emptyFiltered}</strong>
              <button
                type="button"
                className="admin-sec-pill-btn"
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
              >
                {t.bills.showAll}
              </button>
            </div>
          ) : (
            <div className="kb-grid" ref={gridRef}>
              {visibleBills.map((bill) => (
                <BillCard key={bill.id} bill={bill} role={role} currency={currency} onChanged={load} focused={focusedBillId === bill.id} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
