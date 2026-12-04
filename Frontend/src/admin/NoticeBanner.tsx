import { useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { t } from '../i18n/en';

export type NoticeTone = 'info' | 'success' | 'warning' | 'error';

const NOTICE_EXIT_MS = 260;

const NOTICE_META: Record<NoticeTone, { title: string; Icon: typeof Info }> = {
  info: { title: 'Information', Icon: Info },
  success: { title: 'Success', Icon: CheckCircle2 },
  warning: { title: 'Warning', Icon: AlertTriangle },
  error: { title: 'Error', Icon: AlertCircle },
};

interface NoticeBannerProps {
  tone: NoticeTone;
  title?: string;
  message: string;
  onDismiss?: () => void;
  dismissLabel?: string;
  role?: 'alert' | 'status';
  /** Auto-hide delay in milliseconds (0 disables auto-hide). Defaults to 6000ms. */
  autoHideMs?: number;
}

/** Short, clear notification card with soft left tint, square icon badge, and 6s animated auto-dismiss. */
export default function NoticeBanner({
  tone,
  title,
  message,
  onDismiss,
  dismissLabel = t.kitchen.dismiss,
  role = 'alert',
  autoHideMs = 6000,
}: NoticeBannerProps) {
  const [isLeaving, setIsLeaving] = useState(false);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!onDismissRef.current || autoHideMs <= 0) return;
    setIsLeaving(false);
    const exitDelay = Math.max(0, autoHideMs - NOTICE_EXIT_MS);
    const exitTimer = setTimeout(() => setIsLeaving(true), exitDelay);
    const hideTimer = setTimeout(() => onDismissRef.current?.(), autoHideMs);
    return () => {
      clearTimeout(exitTimer);
      clearTimeout(hideTimer);
    };
  }, [autoHideMs]);

  const { title: defaultTitle, Icon } = NOTICE_META[tone];
  return (
    <div className={`admin-notice admin-notice-${tone}${isLeaving ? ' is-leaving' : ''}`} role={role}>
      <span className="admin-notice-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <div className="admin-notice-body">
        <p className="admin-notice-title">{title || defaultTitle}</p>
        <p className="admin-notice-msg">{message}</p>
      </div>
      {onDismiss && (
        <button type="button" className="admin-notice-close" onClick={onDismiss} aria-label={dismissLabel}>
          <X size={16} />
        </button>
      )}
    </div>
  );
}
