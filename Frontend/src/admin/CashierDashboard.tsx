import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Clock, Utensils } from 'lucide-react';
import type { Bill, BillStatus } from '../types';
import PushButton from './PushButton';
import KpiCard from './KpiCard';
import { Donut } from './FinancePaymentPie';
import { SkeletonBlocks } from './Loading';
import { cashierOverview } from '../utils/cashierOverview';
import { formatPrice } from '../utils/currency';
import { t } from '../i18n/en';

interface CashierDashboardProps {
  /** Today's bills; null while they load. */
  bills: Bill[] | null;
  currency?: string;
  onOpenBills: () => void;
}

const STATUS_ORDER: BillStatus[] = ['open', 'bill_requested', 'collected', 'confirmed', 'walkout'];
const STATUS_COLORS: Record<BillStatus, string> = {
  open: '#00B8D9',
  bill_requested: '#F59E0B',
  collected: '#3B82F6',
  confirmed: '#22C55E',
  walkout: '#FF5630',
};

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * The cashier's home page, in the manager's card style: today's headline numbers, the bills by
 * where they stand and the latest bills.
 */
export default function CashierDashboard({ bills, currency = 'ETB', onOpenBills }: CashierDashboardProps) {
  const money = (v: number) => formatPrice(v, currency);
  const overview = useMemo(() => cashierOverview(bills ?? []), [bills]);
  const [hover, setHover] = useState<string | null>(null);

  const slices = STATUS_ORDER.map((s) => ({ id: s, label: t.bills.status[s], amount: overview.byStatus[s], color: STATUS_COLORS[s] })).filter((s) => s.amount > 0);
  const focus = slices.find((s) => s.id === hover) ?? null;
  const pct = (n: number) => (overview.totalBills > 0 ? Math.round((n / overview.totalBills) * 100) : 0);

  return (
    <section className="admin-kitchen-page-view cd-page" aria-label={t.cashierNav.dashboard}>
      <PushButton />

      {bills === null ? (
        <SkeletonBlocks kpis={4} sections={[{ kind: 'panel', lines: 6 }, { kind: 'panel', lines: 4 }]} label={t.cashierNav.dashboard} />
      ) : (
        <>
          <div className="rpt-kpis fin-kpis" role="region" aria-label="Today">
            <KpiCard
              className="fin-kpi-card"
              label={t.cashierDashboard.openTables}
              value={<span data-testid="kpi-open-tables">{overview.openTables}</span>}
              hint={t.cashierDashboard.billAsked(overview.billAsked)}
              icon={<Utensils size={16} />}
              accent="info"
            />
            <KpiCard
              className="fin-kpi-card"
              label={t.cashierDashboard.waiting}
              value={<span data-testid="kpi-waiting">{money(overview.waiting.amount)}</span>}
              hint={t.cashierDashboard.billsCount(overview.waiting.count)}
              tone={overview.waiting.count > 0 ? 'warn' : undefined}
              icon={<Clock size={16} />}
              accent="warning"
            />
            <KpiCard
              className="fin-kpi-card"
              label={t.cashierDashboard.confirmed}
              value={<span data-testid="kpi-confirmed">{money(overview.confirmed.amount)}</span>}
              hint={t.cashierDashboard.billsCount(overview.confirmed.count)}
              icon={<CheckCircle2 size={16} />}
              accent="success"
            />
            <KpiCard
              className="fin-kpi-card"
              label={t.cashierDashboard.walkouts}
              value={<span data-testid="kpi-walkouts">{overview.walkouts.count}</span>}
              hint={t.cashierDashboard.walkoutLoss(money(overview.walkouts.amount))}
              tone={overview.walkouts.count > 0 ? 'bad' : undefined}
              icon={<AlertTriangle size={16} />}
              accent="error"
            />
          </div>

          <div className="cd-grid">
            <div className="rpt-panel" role="region" aria-label={t.cashierDashboard.tablesToday}>
              <h2 className="rpt-panel-title">{t.cashierDashboard.tablesToday}</h2>
              <p className="rpt-panel-hint">{t.cashierDashboard.tablesTodayHint}</p>
              {overview.totalBills === 0 ? (
                <p className="rpt-empty fin-empty">{t.cashierDashboard.noBills}</p>
              ) : (
                <div className="cd-donut">
                  <Donut slices={slices} total={overview.totalBills} focus={focus} onHover={setHover} money={(n) => String(n)} pct={pct} />
                  <ul className="rpt-rows fin-donut-rows" onMouseLeave={() => setHover(null)}>
                    {slices.map((s) => (
                      <li key={s.id} className={`rpt-row ${hover === s.id ? 'fin-row-on' : ''}`} onMouseEnter={() => setHover(s.id)} data-testid={`status-${s.id}`}>
                        <span className="rpt-row-main">
                          <span className="rpt-dot" style={{ background: s.color }} />
                          <span style={{ fontWeight: 600 }}>{s.label}</span>
                        </span>
                        <span className="rpt-row-end">
                          <strong>{s.amount}</strong>
                          <span className="rpt-muted rpt-pct">{pct(s.amount)}%</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="rpt-panel" role="region" aria-label={t.cashierDashboard.latest}>
              <div className="cd-panel-head">
                <h2 className="rpt-panel-title">{t.cashierDashboard.latest}</h2>
                <button type="button" className="cd-more" onClick={onOpenBills}>
                  {t.cashierDashboard.more} <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
              {overview.latest.length === 0 ? (
                <p className="rpt-empty fin-empty">{t.cashierDashboard.noBills}</p>
              ) : (
                <div className="fin-table-wrap">
                  <table className="fin-table" aria-label={t.cashierDashboard.latest}>
                    <thead>
                      <tr>
                        <th>{t.cashierDashboard.table}</th>
                        <th>{t.cashierDashboard.waiter}</th>
                        <th>{t.cashierDashboard.status}</th>
                        <th>{t.cashierDashboard.time}</th>
                        <th>{t.cashierDashboard.amount}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.latest.map((b) => (
                        <tr key={b.id}>
                          <td>
                            <span className="cd-table-chip">{t.kitchen.table(b.table_number)}</span>
                          </td>
                          <td>{b.waiter_name || '-'}</td>
                          <td>
                            <span className={`bill-status bill-status-${b.status}`}>{t.bills.status[b.status]}</span>
                          </td>
                          <td className="fin-dim">{timeOf(b.created_at)}</td>
                          <td className={b.status === 'walkout' ? 'fin-bad' : 'fin-strong'}>{money(b.total_amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

        </>
      )}
    </section>
  );
}
