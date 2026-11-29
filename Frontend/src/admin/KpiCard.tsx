import type { ReactNode } from 'react';

export type KpiTone = 'good' | 'warn' | 'bad';
export type KpiAccent = 'primary' | 'info' | 'success' | 'warning' | 'error' | 'grey';

interface KpiCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  /** Colours the number when it needs attention */
  tone?: KpiTone;
  icon?: ReactNode;
  /** Colour of the icon tile */
  accent?: KpiAccent;
}

/** A headline number: label, big value, optional hint, and a tinted icon tile. Same on every page. */
export default function KpiCard({ label, value, hint, tone, icon, accent = 'grey' }: KpiCardProps) {
  return (
    <div className={`rpt-kpi kpi-card ${tone ? `rpt-kpi-${tone}` : ''}`}>
      <div className="kpi-text">
        <span className="rpt-kpi-label">{label}</span>
        <strong className="rpt-kpi-value">{value}</strong>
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
