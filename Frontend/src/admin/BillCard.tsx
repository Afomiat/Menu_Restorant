import { useState } from 'react';
import type { Bill, Colleague, PaymentMethod, StaffRole } from '../types';
import { collectBill, confirmBill, fetchColleagues, handoverBill, markBillNotReceived, moveBill } from '../services/billService';
import { markWalkout } from '../services/problemService';
import { formatPrice } from '../utils/currency';
import { formatBoardShortDate, formatBoardTimeOfDay, tableShortCode } from '../utils/table';
import { minutesSince } from '../utils/cash';
import { t } from '../i18n/en';
import { BusyButton } from './Loading';
import Select from './Select';
import { AlertTriangle, BellRing, CheckCircle2, Clock, Copy, MoreHorizontal, User, UtensilsCrossed } from 'lucide-react';

interface BillCardProps {
  bill: Bill;
  role: StaffRole | null;
  currency?: string;
  /** Called after any change so the screen reloads its bills. */
  onChanged: (bill?: Bill) => void;
  /** False inside a table's card, where the table name is already the heading. */
  showTable?: boolean;
  /** Tables offered when moving or joining the bill; any other name can still be typed. */
  tableSuggestions?: string[];
  /**
   * Inside a waiter's table card: a lighter look, and the less common actions (move, hand over,
   * walkout) behind "More" so the phone shows one short row of buttons.
   */
  inset?: boolean;
  /** Highlights the card when jumped to from Alerts. */
  focused?: boolean;
  /** An earlier day's bill: shown for reference, with no actions. */
  readOnly?: boolean;
  /** Minutes after which collected money waiting for the cashier is shown as late. */
  confirmWarnMinutes?: number;
}

type Panel = 'none' | 'collect' | 'move' | 'handover' | 'walkout' | 'notReceived';

const METHODS: PaymentMethod[] = ['cash', 'telebirr', 'cbe_birr_bank'];

/** One bill with what was paid and what is owed, and the actions the signed-in role may take. */
export default function BillCard({
  bill,
  role,
  currency = 'ETB',
  onChanged,
  showTable = true,
  tableSuggestions = [],
  inset = false,
  focused = false,
  readOnly = false,
  confirmWarnMinutes = 15,
}: BillCardProps) {
  const [showMore, setShowMore] = useState(false);
  const [panel, setPanel] = useState<Panel>('none');
  const [amount, setAmount] = useState(String(bill.amount_owed));
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [table, setTable] = useState('');
  const [colleagues, setColleagues] = useState<Colleague[]>([]);
  const [handoverTo, setHandoverTo] = useState('');
  // Which action is running ('ask', 'confirm', 'save', 'walkout'), so only its button spins
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const busy = busyAction !== null;
  const [error, setError] = useState<string | null>(null);
  const [notReceivedNote, setNotReceivedNote] = useState('');
  const [showDishes, setShowDishes] = useState(false);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const serves = !readOnly && role === 'waiter';
  // The manager confirms when no cashier is on shift, and can flag a walkout the waiter missed
  const confirms = !readOnly && (role === 'cashier' || role === 'manager');
  const marksWalkout = !readOnly && (serves || role === 'manager');
  const dishes = bill.items ?? [];
  // Collected money waiting for the cashier: how long it has waited
  const waitedMinutes = bill.status === 'collected' ? minutesSince(bill.collected_at, Date.now()) : null;

  const copyReference = (reference: string) => {
    navigator.clipboard
      ?.writeText(reference)
      .then(() => setCopiedRef(reference))
      .catch(() => setCopiedRef(null));
  };
  const takesOrders = bill.status === 'open' || bill.status === 'bill_requested';
  const money = (v: number) => formatPrice(v, currency);
  const moveOptions = tableSuggestions.filter((name) => name !== bill.table_number);

  const run = async (action: () => Promise<Bill>, key = 'save') => {
    setBusyAction(key);
    setError(null);
    try {
      const updated = await action();
      setPanel('none');
      onChanged(updated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusyAction(null);
    }
  };

  const openPanel = (next: Panel) => {
    setError(null);
    setPanel(panel === next ? 'none' : next);
    if (next === 'collect') setAmount(String(bill.amount_owed));
    if (next === 'handover' && colleagues.length === 0) {
      fetchColleagues()
        .then((list) => setColleagues(list.filter((c) => c.id !== bill.waiter_id)))
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed'));
    }
  };

  // The less common actions: always shown on a full bill card, behind "More" inside a table card
  const hasMore = (serves && (takesOrders || bill.status === 'collected')) || (marksWalkout && takesOrders && bill.amount_owed > 0);
  const moreOpen = !inset || showMore || panel === 'move' || panel === 'handover' || panel === 'walkout';

  const statusIcons = {
    open: UtensilsCrossed,
    bill_requested: BellRing,
    collected: Clock,
    confirmed: CheckCircle2,
    walkout: AlertTriangle,
  };
  const StatusIcon = statusIcons[bill.status] || Clock;
  const rawTimestamp = bill.closed_at || bill.confirmed_at || bill.collected_at || bill.requested_at || bill.created_at;
  const parsedMs = rawTimestamp ? Date.parse(rawTimestamp) : NaN;
  const hasDate = Number.isFinite(parsedMs);

  const formsAndError = (
    <>
      {panel === 'collect' && (
        <form
          aria-label={t.bills.collectTitle(bill.table_number)}
          style={{ display: 'grid', gap: '8px' }}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => collectBill(bill.id, { amount: Number(amount), method, reference: method === 'cash' ? '' : reference }));
          }}
        >
          <label className="admin-input-label">
            {t.bills.amount}
            <input className="admin-input-control" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="admin-input-label">
            {t.bills.method}
            <Select value={method} onChange={setMethod} options={METHODS.map((m) => ({ value: m, label: t.bills.methods[m] }))} />
          </label>
          {method !== 'cash' && (
            <div>
              <label className="admin-input-label">
                {t.bills.reference}
                <input className="admin-input-control" maxLength={64} value={reference} onChange={(e) => setReference(e.target.value)} />
              </label>
              <span style={{ fontSize: '13px', color: '#637381' }}>{t.bills.referenceHint}</span>
            </div>
          )}
          <BusyButton type="submit" className={inset ? 'admin-save-pill-btn' : 'kb-btn kb-btn-teal kb-btn-full'} busy={busyAction === 'save'} disabled={busy}>
            {t.bills.save}
          </BusyButton>
        </form>
      )}

      {panel === 'notReceived' && (
        <form
          aria-label={t.bills.notReceived}
          style={{ display: 'grid', gap: '8px' }}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => markBillNotReceived(bill.id, notReceivedNote.trim()), 'notReceived');
          }}
        >
          <label className="admin-input-label">
            {t.bills.notReceivedHint}
            <textarea
              className="admin-input-control"
              rows={2}
              maxLength={300}
              placeholder={t.bills.notReceivedPlaceholder}
              value={notReceivedNote}
              onChange={(e) => setNotReceivedNote(e.target.value)}
            />
          </label>
          <div style={{ display: 'flex', gap: '6px' }}>
            <BusyButton type="submit" className="kb-btn kb-btn-secondary kb-btn-danger" busy={busyAction === 'notReceived'} disabled={busy || !notReceivedNote.trim()}>
              {t.bills.notReceivedSend}
            </BusyButton>
            <button type="button" className="kb-btn kb-btn-secondary" onClick={() => setPanel('none')}>
              {t.bills.cancel}
            </button>
          </div>
        </form>
      )}

      {panel === 'walkout' && (
        <div role="group" aria-label={t.walkouts.mark} style={{ display: 'grid', gap: '6px' }}>
          <span style={{ fontSize: '14px' }}>{t.walkouts.confirmMark(bill.table_number, money(bill.amount_owed))}</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <BusyButton
              className="admin-save-pill-btn"
              style={{ backgroundColor: '#b91c1c' }}
              busy={busyAction === 'walkout'}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await markWalkout(bill.id);
                  return { ...bill, status: 'walkout' };
                }, 'walkout')
              }
            >
              {t.walkouts.mark}
            </BusyButton>
            <button type="button" className={inset ? 'admin-sec-pill-btn' : 'kb-btn kb-btn-secondary'} onClick={() => setPanel('none')}>
              {t.bills.cancel}
            </button>
          </div>
        </div>
      )}

      {panel === 'move' && (
        <form
          aria-label={t.bills.move}
          style={{ display: 'flex', gap: '8px' }}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => moveBill(bill.id, table.trim()));
          }}
        >
          <input
            className="admin-input-control"
            aria-label={t.bills.moveTo}
            placeholder={t.bills.moveTo}
            value={table}
            onChange={(e) => setTable(e.target.value)}
            list={moveOptions.length > 0 ? `move-tables-${bill.id}` : undefined}
          />
          {moveOptions.length > 0 && (
            <datalist id={`move-tables-${bill.id}`}>
              {moveOptions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          )}
          <BusyButton type="submit" className={inset ? 'admin-save-pill-btn' : 'kb-btn kb-btn-teal'} busy={busyAction === 'save'} disabled={busy || !table.trim()}>
            {t.bills.save}
          </BusyButton>
        </form>
      )}

      {panel === 'handover' && (
        <form
          aria-label={t.bills.handover}
          style={{ display: 'flex', gap: '8px' }}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => handoverBill(bill.id, handoverTo));
          }}
        >
          <Select
            aria-label={t.bills.handoverTo}
            value={handoverTo}
            onChange={setHandoverTo}
            options={[{ value: '', label: t.bills.handoverTo }, ...colleagues.map((c) => ({ value: c.id, label: `${c.full_name} (${t.roles[c.role]})` }))]}
          />
          <BusyButton type="submit" className={inset ? 'admin-save-pill-btn' : 'kb-btn kb-btn-teal'} busy={busyAction === 'save'} disabled={busy || !handoverTo}>
            {t.bills.save}
          </BusyButton>
        </form>
      )}

      {error && (
        <p role="alert" style={{ color: '#dc2626', fontSize: '13px', margin: 0 }}>
          {error}
        </p>
      )}
    </>
  );

  if (!inset) {
    const primaryActions = (
      <>
        {serves && takesOrders && bill.amount_owed > 0 && (
          <button type="button" className="kb-btn kb-btn-amber" disabled={busy} onClick={() => openPanel('collect')}>
            {t.bills.collect}
          </button>
        )}
        {confirms && bill.status === 'collected' && (
          <BusyButton className="kb-btn kb-btn-teal kb-btn-full" busy={busyAction === 'confirm'} disabled={busy} onClick={() => run(() => confirmBill(bill.id), 'confirm')}>
            {t.bills.confirm}
          </BusyButton>
        )}
        {confirms && bill.status === 'collected' && !bill.not_received_at && (
          <button type="button" className="kb-btn kb-btn-secondary kb-btn-danger" disabled={busy} onClick={() => openPanel('notReceived')}>
            {t.bills.notReceived}
          </button>
        )}
        {serves && takesOrders && (
          <button type="button" className="kb-btn kb-btn-secondary" disabled={busy} onClick={() => openPanel('move')}>
            {t.bills.move}
          </button>
        )}
        {serves && (takesOrders || bill.status === 'collected') && (
          <button type="button" className="kb-btn kb-btn-secondary" disabled={busy} onClick={() => openPanel('handover')}>
            {t.bills.handover}
          </button>
        )}
        {marksWalkout && takesOrders && bill.amount_owed > 0 && (
          <button type="button" className="kb-btn kb-btn-secondary kb-btn-danger" disabled={busy} onClick={() => openPanel('walkout')}>
            {t.walkouts.mark}
          </button>
        )}
      </>
    );

    const hasAnyAction =
      (serves && (takesOrders || bill.status === 'collected')) ||
      (marksWalkout && takesOrders && bill.amount_owed > 0) ||
      (confirms && bill.status === 'collected');

    return (
      <div data-testid={`bill-${bill.id}`} className={`kb-card ${focused ? 'is-focused' : ''}`}>
        <div className="kb-card-head">
          <div className="kb-card-identity">
            {showTable && (
              <span className="kb-avatar" aria-hidden="true">
                {tableShortCode(bill.table_number)}
              </span>
            )}
            <strong className="kb-card-title">{showTable ? t.kitchen.table(bill.table_number) : t.bills.heading}</strong>
          </div>
          <div className="kb-card-status-col">
            <span className={`kb-status-pill kb-status-pill-bill-${bill.status}`}>
              <StatusIcon size={13} aria-hidden="true" />
              {t.bills.status[bill.status]}
            </span>
          </div>
        </div>

        <div className="kb-card-meta">
          <span>{hasDate ? formatBoardShortDate(parsedMs) : 'Today'}</span>
          <span>{hasDate ? formatBoardTimeOfDay(parsedMs) : '—'}</span>
          {waitedMinutes !== null && (
            <span className={`bill-waiting ${waitedMinutes >= confirmWarnMinutes ? 'is-late' : ''}`} data-testid="bill-waiting">
              {t.bills.waitingFor(waitedMinutes)}
            </span>
          )}
        </div>

        {bill.not_received_at && (
          <p className="bill-flag" role="note">
            {t.bills.notReceivedFlag(bill.not_received_by_name || '', bill.not_received_note || '')}
          </p>
        )}

        <div className="kb-card-waiter-row">
          <span className="kb-time-label">Waiter</span>
          <span className="kb-card-waiter-name">
            <User size={13} aria-hidden="true" />
            <span>{bill.waiter_name || t.reports.noWaiter}</span>
          </span>
        </div>

        {bill.status === 'confirmed' && (
          <div className="kb-card-waiter-row">
            <span className="kb-time-label">Cashier</span>
            <span className="kb-card-waiter-name">
              <User size={13} aria-hidden="true" />
              <span>{bill.cashier_name || '—'}</span>
            </span>
          </div>
        )}

        <div className="kb-orders-list">
          <div className="kb-order">
            <div className="kb-time-lines">
              <div className="kb-time-row">
                <span className="kb-time-label">{t.bills.total}</span>
                <span className="kb-order-time">{money(bill.total_amount)}</span>
              </div>
              <div className="kb-time-row">
                <span className="kb-time-label">{t.bills.paid}</span>
                <span className="kb-order-time">{money(bill.amount_paid)}</span>
              </div>
              {bill.amount_owed > 0 && (
                <div className="kb-time-row">
                  <span className="kb-time-label kb-bill-owed-label">{t.bills.owed}</span>
                  <span className="kb-order-time kb-bill-owed-value">{money(bill.amount_owed)}</span>
                </div>
              )}
            </div>

            {bill.payments.length > 0 && (
              <ul className="bill-payments">
                {bill.payments.map((p) => (
                  <li key={p.id}>
                    <span className={`bill-method bill-method-${p.method}`}>{t.bills.methods[p.method]}</span>
                    <strong>{money(p.amount)}</strong>
                    {p.reference && (
                      <span className="bill-ref">
                        {t.bills.referenceLabel(p.reference)}
                        <button type="button" className="bill-link-btn" aria-label={`${t.bills.copyReference} ${p.reference}`} onClick={() => copyReference(p.reference)}>
                          <Copy size={12} /> {copiedRef === p.reference ? t.bills.copied : t.bills.copyReference}
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {dishes.length > 0 && (
              <>
                <button type="button" className="bill-link-btn" aria-expanded={showDishes} onClick={() => setShowDishes((v) => !v)}>
                  {showDishes ? t.bills.hideDishes : t.bills.dishes(dishes.length)}
                </button>
                {showDishes && (
                  <ul className="bill-dishes" aria-label={t.bills.dishes(dishes.length)}>
                    {dishes.map((d, i) => (
                      <li key={`${d.name}-${i}`} className={d.removed ? 'is-removed' : ''}>
                        <span>
                          {d.quantity} × {d.name}
                          {d.removed && ` (${t.bills.removed})`}
                        </span>
                        <span>{money(d.quantity * d.unit_price)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            {(hasAnyAction || panel !== 'none' || error) && (
              <div className="kb-order-foot">
                {hasAnyAction && <div className="kb-bill-actions">{primaryActions}</div>}
                {formsAndError}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid={`bill-${bill.id}`} className="bill-card bill-card-inset">
      <div className="bill-card-head">
        <strong className="bill-card-title">{showTable ? t.kitchen.table(bill.table_number) : t.bills.heading}</strong>
        <span className={`bill-status bill-status-${bill.status}`}>{t.bills.status[bill.status]}</span>
      </div>
      <div className="bill-card-waiter">
        <span className="bill-waiter-av" aria-hidden="true">
          {(bill.waiter_name || '?')
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase())
            .join('')}
        </span>
        {t.bills.waiter(bill.waiter_name)}
      </div>
      <div className="bill-amounts">
        <span>
          <span className="bill-amount-label">{t.bills.total}</span>
          <strong>{money(bill.total_amount)}</strong>
        </span>
        <span>
          <span className="bill-amount-label">{t.bills.paid}</span>
          <strong>{money(bill.amount_paid)}</strong>
        </span>
        {bill.amount_owed > 0 && (
          <span className="bill-amount-owed">
            <span className="bill-amount-label">{t.bills.owed}</span>
            <strong>{money(bill.amount_owed)}</strong>
          </span>
        )}
      </div>
      {bill.payments.length > 0 && (
        <ul className="bill-payments">
          {bill.payments.map((p) => (
            <li key={p.id}>
              <span className={`bill-method bill-method-${p.method}`}>{t.bills.methods[p.method]}</span>
              <strong>{money(p.amount)}</strong>
            </li>
          ))}
        </ul>
      )}

      <div className="admin-bill-actions" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {serves && takesOrders && bill.amount_owed > 0 && (
          <button type="button" className="admin-save-pill-btn" disabled={busy} onClick={() => openPanel('collect')}>
            {t.bills.collect}
          </button>
        )}
        {hasMore && !moreOpen && (
          <button type="button" className="admin-sec-pill-btn" aria-expanded={false} onClick={() => setShowMore(true)}>
            <MoreHorizontal size={14} /> {t.bills.more}
          </button>
        )}
        {moreOpen && serves && takesOrders && (
          <button type="button" className="admin-sec-pill-btn" disabled={busy} onClick={() => openPanel('move')}>
            {t.bills.move}
          </button>
        )}
        {moreOpen && serves && (takesOrders || bill.status === 'collected') && (
          <button type="button" className="admin-sec-pill-btn" disabled={busy} onClick={() => openPanel('handover')}>
            {t.bills.handover}
          </button>
        )}
        {moreOpen && marksWalkout && takesOrders && bill.amount_owed > 0 && (
          <button type="button" className="admin-sec-pill-btn" style={{ color: '#b91c1c' }} disabled={busy} onClick={() => openPanel('walkout')}>
            {t.walkouts.mark}
          </button>
        )}
        {confirms && bill.status === 'collected' && (
          <BusyButton className="admin-save-pill-btn" busy={busyAction === 'confirm'} disabled={busy} onClick={() => run(() => confirmBill(bill.id), 'confirm')}>
            {t.bills.confirm}
          </BusyButton>
        )}
      </div>

      {formsAndError}
    </div>
  );
}
