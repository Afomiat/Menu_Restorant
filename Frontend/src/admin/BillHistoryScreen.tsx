import { useEffect, useMemo, useState } from 'react';
import { Receipt, Search } from 'lucide-react';
import type { Bill } from '../types';
import { fetchBills } from '../services/billService';
import BillHistoryTable from './BillHistoryTable';
import HistoryFilter, { type HistoryStatus } from './HistoryFilter';
import { SkeletonBlocks } from './Loading';
import { todayInEthiopia } from '../utils/kitchenTimer';
import { formatRange, presetRange, type DayRange, type HistoryPreset } from '../utils/historyRange';
import { t } from '../i18n/en';

interface BillHistoryScreenProps {
  currency?: string;
}

/** Bills closed on earlier days (and today), read only, chosen by date range and status like a report. */
export default function BillHistoryScreen({ currency }: BillHistoryScreenProps) {
  const today = todayInEthiopia();
  const [preset, setPreset] = useState<HistoryPreset | 'custom'>('yesterday');
  const [range, setRange] = useState<DayRange>(() => presetRange('yesterday', today));
  const [status, setStatus] = useState<HistoryStatus>('all');
  const [search, setSearch] = useState('');
  const [loaded, setLoaded] = useState<{ key: string; bills: Bill[] } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);

  const key = `${range.from}|${range.to}`;
  useEffect(() => {
    let current = true;
    fetchBills(range)
      .then((bills) => current && setLoaded({ key: `${range.from}|${range.to}`, bills }))
      .catch((err: unknown) => current && setError({ key: `${range.from}|${range.to}`, message: err instanceof Error ? err.message : 'Failed to load bills' }));
    return () => {
      current = false;
    };
  }, [range]);

  const bills = loaded?.key === key ? loaded.bills : null;
  const failed = error?.key === key && !bills ? error.message : null;

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (bills ?? [])
      .filter((b) => status === 'all' || b.status === status)
      .filter(
        (b) =>
          !q ||
          b.table_number.toLowerCase().includes(q) ||
          t.kitchen.table(b.table_number).toLowerCase().includes(q) ||
          (b.waiter_name || '').toLowerCase().includes(q) ||
          (b.cashier_name || '').toLowerCase().includes(q) ||
          b.payments.some((p) => (p.reference || '').toLowerCase().includes(q))
      )
      .sort((a, b) => Date.parse(b.closed_at || b.created_at) - Date.parse(a.closed_at || a.created_at));
  }, [bills, status, search]);

  const label = preset === 'custom' ? formatRange(range) : `${t.cashierHistory.presets[preset]} (${formatRange(range)})`;

  return (
    <section className="admin-kitchen-page-view" aria-label={t.cashierNav.history}>
      <div className="bh-toolbar">
        <p className="rpt-subtitle" data-testid="history-showing">
          {t.cashierHistory.showing(label, visible.length)}
        </p>
        <div className="bh-tools">
          <label className="bh-search">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.bills.searchPlaceholder} aria-label="Search bills" />
            <Search size={16} aria-hidden="true" />
          </label>
          <HistoryFilter
            preset={preset}
            range={range}
            status={status}
            today={today}
            onPreset={(p) => {
              setPreset(p);
              setRange(presetRange(p, today));
            }}
            onCustomRange={(r) => {
              setPreset('custom');
              setRange(r);
            }}
            onStatus={setStatus}
          />
        </div>
      </div>

      {failed ? (
        <p role="status" style={{ color: '#dc2626', fontSize: '14px', margin: 0 }}>
          {failed}
        </p>
      ) : !bills ? (
        <SkeletonBlocks kpis={0} sections={[{ kind: 'panel', lines: 6 }]} label={t.cashierNav.history} />
      ) : visible.length === 0 ? (
        <div className="rpt-panel alr-clear">
          <Receipt size={26} />
          <strong>{bills.length === 0 ? t.cashierHistory.none : t.cashierHistory.noneFiltered}</strong>
        </div>
      ) : (
        <BillHistoryTable bills={visible} currency={currency} showDate={range.from !== range.to} />
      )}
    </section>
  );
}
