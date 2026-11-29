import FinanceDashboard from './FinanceDashboard';
import ReportsScreen from './ReportsScreen';
import { t } from '../i18n/en';

export type FinanceTab = 'overview' | 'daily';

interface FinancePageProps {
  tab: FinanceTab;
  onTabChange: (tab: FinanceTab) => void;
  currency?: string;
}

/** Finance and Reports in one page: money over a period, or the full report for one day. */
export default function FinancePage({ tab, onTabChange, currency = 'ETB' }: FinancePageProps) {
  const tabs: { id: FinanceTab; label: string }[] = [
    { id: 'overview', label: t.financePage.overview },
    { id: 'daily', label: t.financePage.daily },
  ];
  return (
    <section className="admin-kitchen-page-view fin-page" aria-label={t.financePage.title}>
      <div className="rpt-header">
        <div>
          <h1 className="admin-top-title" style={{ margin: 0 }}>{t.financePage.title}</h1>
          <p className="rpt-subtitle">{t.financePage.subtitle}</p>
        </div>
      </div>

      <div className="menu-tabs fin-page-tabs" role="tablist" aria-label={t.financePage.title}>
        {tabs.map((tb) => (
          <button
            key={tb.id}
            type="button"
            role="tab"
            id={`fin-tab-${tb.id}`}
            aria-selected={tab === tb.id}
            aria-controls="fin-tab-panel"
            className={`menu-tab ${tab === tb.id ? 'menu-tab-on' : ''}`}
            onClick={() => onTabChange(tb.id)}
          >
            {tb.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="fin-tab-panel" aria-labelledby={`fin-tab-${tab}`}>
        {tab === 'overview' ? <FinanceDashboard currency={currency} embedded /> : <ReportsScreen currency={currency} embedded />}
      </div>
    </section>
  );
}
