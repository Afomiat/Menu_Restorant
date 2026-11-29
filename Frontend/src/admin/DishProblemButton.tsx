import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { ProblemReason } from '../types';
import { reportProblem } from '../services/problemService';
import { t } from '../i18n/en';
import { BusyButton } from './Loading';
import Select from './Select';

const REASONS: ProblemReason[] = ['cold', 'wrong_dish', 'undercooked', 'too_slow', 'foreign_object', 'other'];

interface DishProblemButtonProps {
  orderId: string;
  itemId: string;
  dishName: string;
}

/** The waiter reports a problem with one dish; the manager decides what happens. */
export default function DishProblemButton({ orderId, itemId, dishName }: DishProblemButtonProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ProblemReason>('cold');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <span className="dpb-sent">
        <CheckCircle2 size={14} aria-hidden="true" /> {t.problems.sent}
      </span>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="dpb-btn"
      >
        <AlertTriangle size={14} /> {t.problems.report}
      </button>
    );
  }

  return (
    <form
      aria-label={t.problems.reportTitle(dishName)}
      className="dpb-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await reportProblem(orderId, itemId, reason, note);
          setSent(true);
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : 'Failed');
        } finally {
          setBusy(false);
        }
      }}
    >
      <strong style={{ fontSize: '14px' }}>{t.problems.reportTitle(dishName)}</strong>
      <Select aria-label={t.problems.report} value={reason} onChange={setReason} options={REASONS.map((r) => ({ value: r, label: t.problems.reasons[r] }))} />
      <input className="admin-input-control" aria-label={t.problems.note} placeholder={t.problems.note} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="dpb-actions">
        <BusyButton type="submit" className="admin-save-pill-btn" busy={busy}>
          {t.problems.send}
        </BusyButton>
        <button type="button" className="admin-sec-pill-btn" onClick={() => setOpen(false)}>
          {t.bills.cancel}
        </button>
      </div>
      {error && (
        <span role="alert" className="alr-error">
          {error}
        </span>
      )}
    </form>
  );
}
