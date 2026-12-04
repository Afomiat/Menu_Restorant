import type { ReactNode } from 'react';
import { Calendar } from 'lucide-react';
import { useNow } from '../hooks/useNow';
import { formatBoardMonthDayYear, formatBoardWeekday } from '../utils/table';

interface AdminPageShellProps {
  title: string;
  subtitle?: string;
  /** Hide the page h1 when the parent dashboard top bar already shows it. */
  hideTitle?: boolean;
  /** How wide the content may grow; forms read better narrower than lists. */
  maxWidth?: number;
  /** The page lays out its own panels instead of sitting in one white panel. */
  bare?: boolean;
  children: ReactNode;
}

/** Shared today pill used on the Kitchen, Bills and Alerts boards. */
export function BoardDatePill({ now }: { now?: number }) {
  const liveNow = useNow(60_000);
  const ts = now ?? liveNow;
  return (
    <div className="kb-date-pill" aria-label="Current date">
      <span className="kb-date-icon" aria-hidden="true">
        <Calendar size={15} />
      </span>
      <div className="kb-date-copy">
        <span className="kb-date-day">{formatBoardWeekday(ts)}</span>
        <span className="kb-date-label">{formatBoardMonthDayYear(ts)}</span>
      </div>
    </div>
  );
}

/** A full page in the dashboard (like Bills or Reports): a heading and one white panel. */
export default function AdminPageShell({ title, subtitle, hideTitle = false, maxWidth = 960, bare = false, children }: AdminPageShellProps) {
  return (
    <section className="admin-kitchen-page-view" aria-label={title}>
      {(!hideTitle || subtitle) && (
        <div>
          {!hideTitle && <h1 className="admin-top-title" style={{ margin: 0 }}>{title}</h1>}
          {subtitle && (
            <p style={{ margin: hideTitle ? 0 : '4px 0 0', fontSize: '13px', color: '#637381' }}>{subtitle}</p>
          )}
        </div>
      )}
      {bare ? (
        <div style={{ maxWidth: `${maxWidth}px`, width: '100%', display: 'grid', gap: '16px' }}>{children}</div>
      ) : (
        <div className="admin-page-panel" style={{ maxWidth: `${maxWidth}px` }}>
          {children}
        </div>
      )}
    </section>
  );
}
