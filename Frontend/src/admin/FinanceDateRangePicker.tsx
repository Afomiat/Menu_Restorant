import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown } from 'lucide-react';
import { todayInEthiopia } from '../utils/kitchenTimer';

export interface DateRange {
  from: string;
  to: string;
}

export type Preset = 'today' | 'last7' | 'week' | 'month';

interface FinanceDateRangePickerProps {
  range: DateRange;
  onChange: (range: DateRange) => void;
  /** The preset the starting range matches; defaults to this month. */
  initialPreset?: Preset;
}

const PRESETS: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'last7', label: 'Last 7 days' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortDate(iso: string, includeYear: boolean): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const mon = MONTHS[m - 1] ?? '';
  const day = String(d).padStart(2, '0');
  return includeYear ? `${mon} ${day} ${y}` : `${mon} ${day}`;
}

export default function FinanceDateRangePicker({ range, onChange, initialPreset = 'month' }: FinanceDateRangePickerProps) {
  // The label matching the page's starting dates (Finance starts on this month, the cashier on the last 7 days)
  const [activePreset, setActivePreset] = useState<Preset>(initialPreset);
  const [datesOpen, setDatesOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const today = todayInEthiopia();

  useEffect(() => {
    if (!datesOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setDatesOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [datesOpen]);

  const handlePreset = (preset: Preset) => {
    setActivePreset(preset);
    const [y, m, d] = today.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));

    let fromStr = today;
    if (preset === 'last7') {
      date.setUTCDate(date.getUTCDate() - 6);
      fromStr = date.toISOString().slice(0, 10);
    } else if (preset === 'week') {
      const day = date.getUTCDay();
      date.setUTCDate(date.getUTCDate() - day + (day === 0 ? -6 : 1));
      fromStr = date.toISOString().slice(0, 10);
    } else if (preset === 'month') {
      fromStr = `${today.slice(0, 7)}-01`;
    }

    setDatesOpen(false);
    onChange({ from: fromStr, to: today });
  };

  const handleCustomChange = (field: 'from' | 'to', val: string) => {
    onChange({ ...range, [field]: val });
  };

  const rangeLabel =
    range.from === range.to
      ? formatShortDate(range.to, true)
      : `${formatShortDate(range.from, false)} - ${formatShortDate(range.to, true)}`;

  return (
    <div className="fin-range" ref={wrapRef}>
      <div className="fin-range-pill">
        <div className="fin-preset-wrap">
          <select
            aria-label="Period"
            className="fin-preset-select"
            value={activePreset}
            onChange={(e) => handlePreset(e.target.value as Preset)}
          >
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <ChevronDown size={14} className="fin-preset-chev" aria-hidden="true" />
        </div>

        <span className="fin-range-sep" aria-hidden="true" />

        <button
          type="button"
          className="fin-date-trigger"
          aria-expanded={datesOpen}
          aria-label="Pick custom dates"
          onClick={() => setDatesOpen((o) => !o)}
        >
          <Calendar size={15} className="fin-date-icon" aria-hidden="true" />
          <span>{rangeLabel}</span>
        </button>
      </div>

      {datesOpen && (
        <div className="fin-dates-popover" role="dialog" aria-label="Custom date range">
          <label className="fin-date-field">
            <span>From</span>
            <input
              type="date"
              aria-label="From"
              className="admin-input-control"
              value={range.from}
              max={range.to}
              onChange={(e) => e.target.value && handleCustomChange('from', e.target.value)}
            />
          </label>
          <label className="fin-date-field">
            <span>To</span>
            <input
              type="date"
              aria-label="To"
              className="admin-input-control"
              value={range.to}
              min={range.from}
              max={today}
              onChange={(e) => e.target.value && handleCustomChange('to', e.target.value)}
            />
          </label>
        </div>
      )}
    </div>
  );
}
