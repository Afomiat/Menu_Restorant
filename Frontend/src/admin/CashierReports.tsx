import { useEffect, useState } from 'react';
import type { FinanceSummary, PaymentMethod, TrendPoint, WaiterTotals } from '../types';
import { fetchFinanceSummary, fetchFinanceTrend, fetchPaymentMethods, fetchStaffPerformance, type TrendGroupBy } from '../services/financeService';
import { todayInEthiopia } from '../utils/kitchenTimer';
import { SkeletonBlocks } from './Loading';
import FinanceDateRangePicker, { type DateRange } from './FinanceDateRangePicker';
import FinanceSummaryCards from './FinanceSummaryCards';
import FinanceTrendChart from './FinanceTrendChart';
import FinancePaymentPie from './FinancePaymentPie';
import FinanceStaffTable from './FinanceStaffTable';
import { t } from '../i18n/en';

type MethodTotal = { method: PaymentMethod; payments: number; amount: number };

interface Loaded {
  key: string;
  summary: FinanceSummary | null;
  methods: MethodTotal[] | null;
  waiters: WaiterTotals[] | null;
}

const valueOrNull = <T,>(result: PromiseSettledResult<T>): T | null => (result.status === 'fulfilled' ? result.value : null);

/**
 * The cashier's Reports page: money received over time, by payment method and by waiter.
 * It reuses the finance charts; dish sales and the CSV export stay with finance and managers.
 */
export default function CashierReports({ currency = 'ETB', hideTitle = false }: { currency?: string; /** The dashboard top bar already shows the title */ hideTitle?: boolean }) {
  const today = todayInEthiopia();
  // The cashier mostly checks this week: start seven days back
  const weekAgo = todayInEthiopia(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
  const [range, setRange] = useState<DateRange>({ from: weekAgo, to: today });
  const [groupBy, setGroupBy] = useState<TrendGroupBy>('day');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [trend, setTrend] = useState<{ key: string; points: TrendPoint[] | null } | null>(null);

  const rangeKey = `${range.from}|${range.to}`;
  const trendKey = `${rangeKey}|${groupBy}`;

  // Each part loads on its own, so one failing request leaves the rest of the page working
  useEffect(() => {
    let current = true;
    Promise.allSettled([
      fetchFinanceSummary(range.from, range.to),
      fetchPaymentMethods(range.from, range.to),
      fetchStaffPerformance(range.from, range.to),
    ]).then(([summary, methods, waiters]) => {
      if (!current) return;
      setLoaded({ key: `${range.from}|${range.to}`, summary: valueOrNull(summary), methods: valueOrNull(methods), waiters: valueOrNull(waiters) });
    });
    return () => {
      current = false;
    };
  }, [range]);

  useEffect(() => {
    let current = true;
    const key = `${range.from}|${range.to}|${groupBy}`;
    fetchFinanceTrend(range.from, range.to, groupBy)
      .then((points) => current && setTrend({ key, points }))
      .catch(() => current && setTrend({ key, points: null }));
    return () => {
      current = false;
    };
  }, [range, groupBy]);

  const loading = !loaded || loaded.key !== rangeKey;
  const trendLoading = !trend || trend.key !== trendKey;

  return (
    <section className="admin-kitchen-page-view" aria-label={t.cashierReports.title}>
      <div className="rpt-header">
        <div>
          {!hideTitle && <h2 className="admin-top-title" style={{ margin: 0 }}>{t.cashierReports.title}</h2>}
          <p className="rpt-subtitle">{t.cashierReports.subtitle}</p>
        </div>
        <div className="fin-controls">
          <FinanceDateRangePicker range={range} onChange={setRange} initialPreset="last7" />
        </div>
      </div>

      {loading ? (
        <SkeletonBlocks kpis={4} sections={[{ kind: 'panel', lines: 6 }, { kind: 'panel', lines: 4 }]} label={t.cashierReports.title} />
      ) : !loaded.summary && !loaded.methods && !loaded.waiters ? (
        <p role="alert" className="fin-error">
          {t.cashierReports.failed}
        </p>
      ) : (
        <>
          <FinanceSummaryCards summary={loaded.summary} currency={currency} />
          <FinanceTrendChart
            data={trend?.points ?? []}
            loading={trendLoading}
            failed={!trendLoading && trend?.points === null}
            groupBy={groupBy}
            onGroupByChange={setGroupBy}
            currency={currency}
          />
          <FinancePaymentPie
            methods={loaded.methods}
            walkoutLoss={loaded.summary?.walkout_loss || 0}
            removedLoss={loaded.summary?.removed_loss || 0}
            currency={currency}
          />
          <FinanceStaffTable waiters={loaded.waiters} currency={currency} />
        </>
      )}
    </section>
  );
}
