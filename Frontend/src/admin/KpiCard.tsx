import type { ReactNode } from 'react';

export type KpiTone = 'good' | 'warn' | 'bad';
export type KpiAccent = 'primary' | 'info' | 'success' | 'warning' | 'error' | 'grey';

interface KpiCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  /** Optional pill badge shown beside the value (e.g. "+8%"). */
  badge?: { text: string; tone?: KpiTone };
  /** Colours the number when it needs attention */
  tone?: KpiTone;
  icon?: ReactNode;
  /** Colour of the icon tile */
  accent?: KpiAccent;
  className?: string;
}

/** A headline number: label, big value, optional hint, and a tinted icon tile. Same on every page. */
export default function KpiCard({ label, value, hint, badge, tone, icon, accent = 'grey', className = '' }: KpiCardProps) {
  return (
    <div className={`rpt-kpi kpi-card ${tone ? `rpt-kpi-${tone}` : ''} ${className}`.trim()}>
      <div className="kpi-text">
        <span className="rpt-kpi-label">{label}</span>
        <div className="kpi-value-row">
          <strong className="rpt-kpi-value">{value}</strong>
          {badge && (
            <span className={`kpi-badge ${badge.tone ? `is-${badge.tone}` : 'is-neutral'}`}>
              {badge.text}
            </span>
          )}
        </div>
        {hint !== undefined && <span className="rpt-kpi-hint">{hint}</span>}
      </div>
      {icon && (
        <span className={`kpi-icon kpi-icon-${accent}`} aria-hidden="true">
          {icon}
        </span>
      )}
    </div>
  );
}
