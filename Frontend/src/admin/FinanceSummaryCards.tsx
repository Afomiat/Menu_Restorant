import type { ReactNode } from 'react';
import { Banknote, Clock, TrendingDown, Wallet } from 'lucide-react';
import type { FinanceSummary } from '../types';
import KpiCard, { type KpiTone } from './KpiCard';
import { formatPrice } from '../utils/currency';
import FinancePartFailed from './FinancePartFailed';

interface FinanceSummaryCardsProps {
  /** null when the summary could not be loaded */
  summary: FinanceSummary | null;
  currency?: string;
}

/** The four headline numbers, in the same cards as Reports. */
export default function FinanceSummaryCards({ summary, currency = 'ETB' }: FinanceSummaryCardsProps) {
  if (!summary) {
    return (
      <div className="rpt-panel" role="region" aria-label="Totals">
        <FinancePartFailed />
      </div>
    );
  }

  const money = (val: number) => formatPrice(val, currency);
  const totalLoss = summary.walkout_loss + summary.removed_loss;
  const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
  const confirmedRevPct = pct(summary.confirmed, summary.sales_total);
  const confirmedColPct = pct(summary.confirmed, summary.collected);
  const pendingPct = pct(summary.collected_not_confirmed, summary.collected);
  const lossPct = pct(totalLoss, summary.sales_total + totalLoss);

  const cards: { title: string; value: string; hint: string; badge?: { text: string; tone?: KpiTone }; icon: ReactNode }[] = [
    {
      title: 'Total Revenue',
      value: money(summary.sales_total),
      badge: summary.sales_total > 0 ? { text: `${confirmedRevPct}%`, tone: 'good' } : undefined,
      hint: `${money(summary.confirmed)} confirmed`,
      icon: <Banknote size={16} />,
    },
    {
      title: 'Total Collected',
      value: money(summary.collected),
      badge: summary.collected > 0 ? { text: `${confirmedColPct}%`, tone: 'good' } : undefined,
      hint: 'Received by staff',
      icon: <Wallet size={16} />,
    },
    {
      title: 'Pending Confirmation',
      value: money(summary.collected_not_confirmed),
      badge: {
        text: `${pendingPct}%`,
        tone: summary.collected_not_confirmed > 0 ? 'bad' : 'good',
      },
      hint: 'Collected, not yet confirmed',
      icon: <Clock size={16} />,
    },
    {
      title: 'Total Losses',
      value: money(totalLoss),
      badge: {
        text: totalLoss > 0 ? `-${lossPct}%` : '0%',
        tone: totalLoss > 0 ? 'bad' : 'good',
      },
      hint: `Walkouts ${money(summary.walkout_loss)} · Dishes ${money(summary.removed_loss)}`,
      icon: <TrendingDown size={16} />,
    },
  ];

  return (
    <div className="rpt-kpis fin-kpis">
      {cards.map((c) => (
        <KpiCard key={c.title} className="fin-kpi-card" label={c.title} value={c.value} badge={c.badge} hint={c.hint} icon={c.icon} accent="grey" />
      ))}
    </div>
  );
}
