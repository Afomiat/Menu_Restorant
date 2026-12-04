import FinanceDashboard from './FinanceDashboard';
import ReportsScreen from './ReportsScreen';
import { t } from '../i18n/en';

export type FinanceTab = 'overview' | 'daily';

interface FinancePageProps {
  tab: FinanceTab;
  onTabChange?: (tab: FinanceTab) => void;
  currency?: string;
  /** Omit the inner page title when the dashboard top bar already shows it. */
  hideTitle?: boolean;
}

/** Finance page: money over a period (or the daily report when opened via ?view=reports). */
export default function FinancePage({ tab, currency = 'ETB', hideTitle = false }: FinancePageProps) {
  return (
    <section className="admin-kitchen-page-view fin-page" aria-label={t.financePage.title}>
      {!hideTitle && (
        <div className="rpt-header">
          <div>
            <h1 className="admin-top-title" style={{ margin: 0 }}>{t.financePage.title}</h1>
          </div>
        </div>
      )}

      {tab === 'daily' ? <ReportsScreen currency={currency} embedded /> : <FinanceDashboard currency={currency} embedded />}
    </section>
  );
}
