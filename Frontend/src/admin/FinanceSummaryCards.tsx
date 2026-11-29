import type { ReactNode } from 'react';
import { Banknote, Clock, TrendingDown, Wallet } from 'lucide-react';
import type { FinanceSummary } from '../types';
import KpiCard, { type KpiAccent } from './KpiCard';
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

  const cards: { title: string; value: string; hint: string; tone?: 'good' | 'warn' | 'bad'; icon: ReactNode; accent: KpiAccent }[] = [
    { title: 'Total Revenue', value: money(summary.sales_total), hint: `${money(summary.confirmed)} confirmed`, icon: <Banknote size={22} />, accent: 'primary' },
    { title: 'Total Collected', value: money(summary.collected), hint: 'Received by staff', tone: summary.collected > 0 ? 'good' : undefined, icon: <Wallet size={22} />, accent: 'info' },
    {
      title: 'Pending Confirmation',
      value: money(summary.collected_not_confirmed),
      hint: 'Collected, not yet confirmed',
      tone: summary.collected_not_confirmed > 0 ? 'warn' : undefined,
      icon: <Clock size={22} />,
      accent: 'warning',
    },
    {
      title: 'Total Losses',
      value: money(totalLoss),
      hint: `Walkouts ${money(summary.walkout_loss)} · Dishes ${money(summary.removed_loss)}`,
      tone: totalLoss > 0 ? 'bad' : undefined,
      icon: <TrendingDown size={22} />,
      accent: 'error',
    },
  ];

  return (
    <div className="rpt-kpis">
      {cards.map((c) => (
        <KpiCard key={c.title} label={c.title} value={c.value} hint={c.hint} tone={c.tone} icon={c.icon} accent={c.accent} />
      ))}
    </div>
  );
}
