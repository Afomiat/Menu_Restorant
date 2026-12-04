import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import type { TrendPoint } from '../types';
import type { TrendGroupBy } from '../services/financeService';
import { formatPrice } from '../utils/currency';
import FinancePartFailed from './FinancePartFailed';

interface FinanceTrendChartProps {
  data: TrendPoint[];
  /** The chart's own data is on its way (after switching daily / weekly / monthly / yearly) */
  loading?: boolean;
  failed?: boolean;
  groupBy: TrendGroupBy;
  onGroupByChange: (groupBy: TrendGroupBy) => void;
  currency?: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Two series in fixed colours (checked for colour-blind separation)
const SERIES = [
  { key: 'revenue', label: 'Revenue', color: '#8E33FF' },
  { key: 'collected', label: 'Collected', color: '#00B8D9' },
] as const;
const LOSS_COLOR = '#FF5630';

const HEIGHT = 260;
const PAD = { top: 16, right: 16, bottom: 32, left: 48 };

/** 12500 -> "12.5k", for the side of the chart. */
function compact(v: number): string {
  if (v >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `${+(v / 1000).toFixed(1)}k`;
  return String(Math.round(v));
}

/** A round top for the scale and its step: 0, step, 2·step … ≥ max. */
function niceScale(max: number, ticks = 4): { top: number; step: number } {
  const raw = Math.max(max, 1) / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  return { top: step * ticks, step };
}

/** A smooth line through the points that never overshoots them (monotone cubic). */
function smoothPath(pts: [number, number][]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const n = pts.length;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    slope.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1));
  }
  const tan: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) tan.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  tan.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tan[i] = 0;
      tan[i + 1] = 0;
      continue;
    }
    const a = tan[i] / slope[i];
    const b = tan[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const k = 3 / Math.sqrt(h);
      tan[i] = k * a * slope[i];
      tan[i + 1] = k * b * slope[i];
    }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${pts[i][0] + h},${pts[i][1] + tan[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - tan[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

export default function FinanceTrendChart({
  data,
  loading = false,
  failed = false,
  groupBy,
  onGroupByChange,
  currency = 'ETB',
}: FinanceTrendChartProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const money = (val: number) => formatPrice(val, currency);

  const formatPeriod = (period: string) => {
    if (groupBy === 'week' || groupBy === 'year') return period;
    const parts = period.split('-');
    // "YYYY-MM" -> "Nov 2026"
    if (groupBy === 'month' && parts.length === 2) {
      return `${MONTHS[parseInt(parts[1], 10) - 1] || parts[1]} ${parts[0]}`;
    }
    // "YYYY-MM-DD" -> "Nov 21"
    if (parts.length === 3) return `${MONTHS[parseInt(parts[1], 10) - 1] || parts[1]} ${parts[2]}`;
    return period;
  };

  const totals = useMemo(
    () => ({
      revenue: data.reduce((n, d) => n + d.revenue, 0),
      collected: data.reduce((n, d) => n + d.collected, 0),
    }),
    [data]
  );

  return (
    <div className="rpt-panel" role="region" aria-label="Revenue Trend">
      <div className="fin-panel-head">
        <div>
          <h2 className="rpt-panel-title" style={{ marginBottom: 4 }}>Revenue Trend</h2>
          <p className="rpt-muted" style={{ margin: 0 }}>Sales by day, week, month or year</p>
        </div>
        <div className="fin-trend-select-wrap">
          <select
            aria-label="Group by"
            className="fin-preset-select"
            value={groupBy}
            onChange={(e) => {
              setPicked(null);
              onGroupByChange(e.target.value as TrendGroupBy);
            }}
          >
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
            <option value="year">Yearly</option>
          </select>
          <ChevronDown size={14} className="fin-preset-chev" aria-hidden="true" />
        </div>
      </div>

      {loading ? (
        <div role="status" aria-label="Loading the chart" className="sk-wrap">
          <span className="sk" style={{ display: 'block', height: HEIGHT, borderRadius: 12 }} />
        </div>
      ) : failed ? (
        <FinancePartFailed />
      ) : data.length === 0 ? (
        <p className="rpt-empty fin-empty">No revenue data found for this date range.</p>
      ) : (
        <>
          <ul className="fin-legend">
            {SERIES.map((s) => (
              <li key={s.key}>
                <span className="fin-legend-key" style={{ background: s.color }} aria-hidden="true" />
                <span className="fin-legend-name">{s.label}</span>
                <strong>{money(totals[s.key])}</strong>
              </li>
            ))}
          </ul>
          <AreaChart data={data} picked={picked} onPick={setPicked} label={formatPeriod} money={money} />
        </>
      )}
    </div>
  );
}

function AreaChart({
  data,
  picked,
  onPick,
  label,
  money,
}: {
  data: TrendPoint[];
  picked: number | null;
  onPick: (i: number | null) => void;
  label: (period: string) => string;
  money: (v: number) => string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);

  // Drawn at its real width, so lines and text stay crisp at any screen size
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotW = Math.max(width - PAD.left - PAD.right, 10);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const baseY = PAD.top + plotH;
  const { top, step } = niceScale(Math.max(...data.map((d) => Math.max(d.revenue, d.collected))));
  const x = (i: number) => PAD.left + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const y = (v: number) => baseY - (v / top) * plotH;

  const lines = SERIES.map((s) => {
    const pts = data.map((d, i) => [x(i), y(d[s.key])] as [number, number]);
    const line = smoothPath(pts);
    const area = pts.length > 1 ? `${line} L${pts[pts.length - 1][0]},${baseY} L${pts[0][0]},${baseY} Z` : '';
    return { ...s, line, area };
  });

  // Only as many dates along the bottom as fit; the last date always shows
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(plotW / 76))));
  const shown = data.map((_, i) => i).filter((i) => i % every === 0 && (i === data.length - 1 || data.length - 1 - i >= every * 0.8 || i === 0));
  if (data.length > 1 && !shown.includes(data.length - 1)) shown.push(data.length - 1);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const pickAt = (clientX: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = clientX - rect.left - PAD.left;
    const i = data.length === 1 ? 0 : Math.round((px / plotW) * (data.length - 1));
    onPick(Math.min(data.length - 1, Math.max(0, i)));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const from = picked ?? (e.key === 'ArrowLeft' ? data.length : -1);
    onPick(Math.min(data.length - 1, Math.max(0, from + (e.key === 'ArrowRight' ? 1 : -1))));
  };

  const point = picked !== null ? data[picked] : null;
  const tipX = picked !== null ? x(picked) : 0;

  return (
    <div
      ref={boxRef}
      className="fin-area"
      tabIndex={0}
      role="img"
      aria-label={`Revenue and collected money over ${data.length} periods. Use the left and right arrow keys to read each one.`}
      onPointerMove={(e: PointerEvent) => pickAt(e.clientX)}
      onPointerDown={(e: PointerEvent) => pickAt(e.clientX)}
      onPointerLeave={(e: PointerEvent) => {
        if (e.pointerType === 'mouse') onPick(null);
      }}
      onKeyDown={onKey}
      onBlur={() => onPick(null)}
    >
      <svg width={width} height={HEIGHT} aria-hidden="true">
        <defs>
          {lines.map((s) => (
            <linearGradient key={s.key} id={`fin-grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.24" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>

        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + plotW} y1={y(v)} y2={y(v)} className="fin-grid" />
            <text x={PAD.left - 10} y={y(v)} className="fin-axis" textAnchor="end" dominantBaseline="middle">
              {compact(v)}
            </text>
          </g>
        ))}
        {shown.map((i) => (
          <text
            key={data[i].period}
            x={x(i)}
            y={HEIGHT - 8}
            className="fin-axis"
            textAnchor={data.length === 1 ? 'middle' : i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
          >
            {label(data[i].period)}
          </text>
        ))}

        {lines.map((s) => (s.area ? <path key={`a-${s.key}`} d={s.area} fill={`url(#fin-grad-${s.key})`} /> : null))}
        {lines.map((s) => (
          <path key={`l-${s.key}`} d={s.line} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        ))}

        {/* A lone period has no line to draw, so it shows as dots */}
        {data.length === 1 &&
          lines.map((s) => <circle key={`one-${s.key}`} cx={x(0)} cy={y(data[0][s.key])} r={5} fill={s.color} stroke="#fff" strokeWidth={2} />)}

        {point && (
          <g>
            <line x1={tipX} x2={tipX} y1={PAD.top} y2={baseY} className="fin-cross" />
            {lines.map((s) => (
              <circle key={`p-${s.key}`} cx={tipX} cy={y(point[s.key])} r={5} fill={s.color} stroke="#fff" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>

      {point && (
        <div className={`fin-tooltip ${tipX > width / 2 ? 'fin-tooltip-left' : ''}`} style={{ left: tipX }} aria-live="polite">
          <div className="fin-tooltip-title">{label(point.period)}</div>
          {SERIES.map((s) => (
            <div key={s.key} className="fin-tooltip-row">
              <span className="fin-tooltip-key" style={{ background: s.color }} aria-hidden="true" />
              <strong>{money(point[s.key])}</strong>
              <span>{s.label}</span>
            </div>
          ))}
          {point.walkout_loss > 0 && (
            <div className="fin-tooltip-row">
              <span className="fin-tooltip-key" style={{ background: LOSS_COLOR }} aria-hidden="true" />
              <strong>{money(point.walkout_loss)}</strong>
              <span>Walkout loss</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
