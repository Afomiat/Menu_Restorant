import { useEffect, useRef, useState } from 'react';
import { Filter, X } from 'lucide-react';
import { HISTORY_PRESETS, customRangeProblem, type DayRange, type HistoryPreset } from '../utils/historyRange';
import { t } from '../i18n/en';

export type HistoryStatus = 'all' | 'confirmed' | 'walkout';
const STATUSES: HistoryStatus[] = ['all', 'confirmed', 'walkout'];

interface HistoryFilterProps {
  preset: HistoryPreset | 'custom';
  range: DayRange;
  status: HistoryStatus;
  today: string;
  onPreset: (preset: HistoryPreset) => void;
  onCustomRange: (range: DayRange) => void;
  onStatus: (status: HistoryStatus) => void;
}

/** The History "Filter" button and its panel: quick date ranges, a custom range, and the bill status. */
export default function HistoryFilter({ preset, range, status, today, onPreset, onCustomRange, onStatus }: HistoryFilterProps) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [tried, setTried] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Opening shows the dates in use
  const toggle = () => {
    if (!open) {
      setFrom(range.from);
      setTo(range.to);
      setTried(false);
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const problem = customRangeProblem({ from, to }, today);
  // Counts the filters changed from the defaults (yesterday, all statuses), shown on the button
  const active = (preset !== 'yesterday' ? 1 : 0) + (status !== 'all' ? 1 : 0);

  return (
    <div className="hf-wrap" ref={wrapRef}>
      <button type="button" className="hf-button" aria-expanded={open} aria-haspopup="dialog" onClick={toggle}>
        <Filter size={16} aria-hidden="true" />
        <span>{t.cashierHistory.filter}</span>
        {active > 0 && (
          <span className="hf-count" data-testid="filter-count">
            {active}
          </span>
        )}
      </button>

      {open && (
        <div className="hf-panel" role="dialog" aria-label={t.cashierHistory.filterTitle}>
          <div className="hf-head">
            <strong>{t.cashierHistory.filterTitle}</strong>
            <button type="button" className="hf-close" aria-label={t.cashierHistory.closeFilter} onClick={() => setOpen(false)}>
              <X size={18} />
            </button>
          </div>

          <div className="hf-body">
            <section className="hf-section" aria-label={t.cashierHistory.dateRange}>
              <h3>{t.cashierHistory.dateRange}</h3>
              <div className="hf-chips">
                {HISTORY_PRESETS.map((p) => (
                  <button key={p} type="button" className={`hf-chip ${preset === p ? 'is-on' : ''}`} aria-pressed={preset === p} onClick={() => onPreset(p)}>
                    {t.cashierHistory.presets[p]}
                  </button>
                ))}
              </div>
            </section>

            <section className="hf-section" aria-label={t.cashierHistory.customRange}>
              <h3>{t.cashierHistory.customRange}</h3>
              <form
                className="hf-dates"
                onSubmit={(e) => {
                  e.preventDefault();
                  setTried(true);
                  if (!problem) onCustomRange({ from, to });
                }}
              >
                <label className={`hf-date ${preset === 'custom' ? 'is-on' : ''}`}>
                  <span>{t.cashierHistory.startDate}</span>
                  <input type="date" max={today} value={from} onChange={(e) => setFrom(e.target.value)} />
                </label>
                <label className={`hf-date ${preset === 'custom' ? 'is-on' : ''}`}>
                  <span>{t.cashierHistory.endDate}</span>
                  <input type="date" max={today} value={to} onChange={(e) => setTo(e.target.value)} />
                </label>
                <button type="submit" className="hf-chip hf-apply">
                  {t.cashierHistory.apply}
                </button>
              </form>
              {tried && problem && (
                <p className="hf-problem" role="alert">
                  {t.cashierHistory.rangeProblem[problem]}
                </p>
              )}
            </section>

            <section className="hf-section" aria-label={t.cashierHistory.byStatus}>
              <h3>{t.cashierHistory.byStatus}</h3>
              <div className="hf-chips">
                {STATUSES.map((s) => (
                  <button key={s} type="button" className={`hf-chip ${status === s ? 'is-on' : ''}`} aria-pressed={status === s} onClick={() => onStatus(s)}>
                    {s === 'all' ? t.cashierHistory.all : t.bills.status[s]}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
