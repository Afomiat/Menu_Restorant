import { useState } from 'react';
import type { PaymentMethod } from '../types';
import { formatPrice } from '../utils/currency';
import FinancePartFailed from './FinancePartFailed';

interface MethodTotal {
  method: PaymentMethod;
  payments: number;
  amount: number;
}

interface FinancePaymentPieProps {
  /** null when the payment totals could not be loaded */
  methods: MethodTotal[] | null;
  walkoutLoss: number;
  removedLoss: number;
  currency?: string;
}

const METHOD_COLORS: Record<PaymentMethod, string> = {
  cash: '#22C55E',
  telebirr: '#00B8D9',
  cbe_birr_bank: '#8E33FF',
};

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  telebirr: 'Telebirr',
  cbe_birr_bank: 'CBE Birr',
};

// Checked together with the payment colours for colour-blind separation
const WALKOUT_COLOR = '#FF5630';
const REMOVED_COLOR = '#E0A100';

export default function FinancePaymentPie({ methods, walkoutLoss, removedLoss, currency = 'ETB' }: FinancePaymentPieProps) {
  const money = (val: number) => formatPrice(val, currency);
  const list = methods ?? [];
  const totalPayments = list.reduce((acc, m) => acc + m.amount, 0);
  const totalVolume = totalPayments + walkoutLoss + removedLoss;
  const pct = (amount: number) => (totalVolume > 0 ? Math.round((amount / totalVolume) * 100) : 0);
  const [hover, setHover] = useState<string | null>(null);

  // Every slice of the ring: the payment channels, then the losses
  const slices = [
    ...list.map((m) => ({ id: m.method as string, label: METHOD_LABELS[m.method] || m.method, amount: m.amount, color: METHOD_COLORS[m.method] || '#637381' })),
    { id: 'walkout', label: 'Walkout loss', amount: walkoutLoss, color: WALKOUT_COLOR },
    { id: 'removed', label: 'Removed dishes loss', amount: removedLoss, color: REMOVED_COLOR },
  ].filter((sl) => sl.amount > 0);
  const focus = slices.find((sl) => sl.id === hover) ?? null;

  return (
    <div className="rpt-panel" role="region" aria-label="Payment Breakdown">
      <h2 className="rpt-panel-title">Payment Breakdown</h2>
      <p className="rpt-panel-hint">Collections by payment channel</p>

      {methods === null ? (
        <FinancePartFailed />
      ) : totalVolume === 0 ? (
        <p className="rpt-empty fin-empty">No payment transactions in this period.</p>
      ) : (
        <div className="fin-donut-wrap">
          <Donut slices={slices} total={totalVolume} focus={focus} onHover={setHover} money={money} pct={pct} />

          <ul className="rpt-rows fin-donut-rows" onMouseLeave={() => setHover(null)}>
            {list.map((m) => (
              <li key={m.method} className={`rpt-row ${hover === m.method ? 'fin-row-on' : ''}`} onMouseEnter={() => setHover(m.method)}>
                <span className="rpt-row-main">
                  <span className="rpt-dot" style={{ background: METHOD_COLORS[m.method] || '#637381' }} />
                  <span style={{ fontWeight: 600 }}>{METHOD_LABELS[m.method] || m.method}</span>
                  <span className="rpt-muted">{m.payments} payments</span>
                </span>
                <span className="rpt-row-end">
                  <strong>{money(m.amount)}</strong>
                  <span className="rpt-muted rpt-pct">{pct(m.amount)}%</span>
                </span>
              </li>
            ))}
            {walkoutLoss > 0 && (
              <li className={`rpt-row rpt-bad ${hover === 'walkout' ? 'fin-row-on' : ''}`} onMouseEnter={() => setHover('walkout')}>
                <span className="rpt-row-main">
                  <span className="rpt-dot" style={{ background: WALKOUT_COLOR }} />
                  <span style={{ fontWeight: 600 }}>Walkout loss</span>
                </span>
                <span className="rpt-row-end">
                  <strong>{money(walkoutLoss)}</strong>
                  <span className="rpt-pct">{pct(walkoutLoss)}%</span>
                </span>
              </li>
            )}
            {removedLoss > 0 && (
              <li className={`rpt-row ${hover === 'removed' ? 'fin-row-on' : ''}`} onMouseEnter={() => setHover('removed')}>
                <span className="rpt-row-main">
                  <span className="rpt-dot" style={{ background: REMOVED_COLOR }} />
                  <span style={{ fontWeight: 600 }}>Removed dishes loss</span>
                </span>
                <span className="rpt-row-end">
                  <strong>{money(removedLoss)}</strong>
                  <span className="rpt-pct">{pct(removedLoss)}%</span>
                </span>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export interface Slice {
  id: string;
  label: string;
  amount: number;
  color: string;
}

const SIZE = 184;
const STROKE = 22;
const R = (SIZE - STROKE) / 2;
const CIRC = 2 * Math.PI * R;
const GAP = 3; // a thin white gap between slices

/** The ring: one arc per slice; the middle shows the total, or the slice being pointed at. */
export function Donut({
  slices,
  total,
  focus,
  onHover,
  money,
  pct,
}: {
  slices: Slice[];
  total: number;
  focus: Slice | null;
  onHover: (id: string | null) => void;
  money: (v: number) => string;
  pct: (v: number) => number;
}) {
  let offset = 0;
  const arcs = slices.map((sl) => {
    const len = (sl.amount / total) * CIRC;
    const arc = { ...sl, len: Math.max(len - (slices.length > 1 ? GAP : 0), 1), offset };
    offset += len;
    return arc;
  });

  return (
    <div className="fin-donut" onMouseLeave={() => onHover(null)}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
          {arcs.map((a) => (
            <circle
              key={a.id}
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              fill="none"
              stroke={a.color}
              strokeWidth={focus?.id === a.id ? STROKE + 6 : STROKE}
              strokeDasharray={`${a.len} ${CIRC - a.len}`}
              strokeDashoffset={-a.offset}
              className={`fin-arc ${focus && focus.id !== a.id ? 'fin-arc-dim' : ''}`}
              onMouseEnter={() => onHover(a.id)}
            />
          ))}
        </g>
      </svg>
      <div className="fin-donut-center" aria-live="polite">
        <span>{focus ? focus.label : 'Total'}</span>
        <strong>{money(focus ? focus.amount : total)}</strong>
        {focus && <span>{pct(focus.amount)}%</span>}
      </div>
    </div>
  );
}
