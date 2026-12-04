import { Fragment, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Bill } from '../types';
import { formatPrice } from '../utils/currency';
import { t } from '../i18n/en';

interface BillHistoryTableProps {
  bills: Bill[];
  currency?: string;
  /** Show the date with the time, when the bills span more than one day */
  showDate?: boolean;
}

const COLUMNS = 11;

const timeOf = (bill: Bill, withDate: boolean) => {
  const at = new Date(bill.closed_at || bill.confirmed_at || bill.collected_at || bill.requested_at || bill.created_at);
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!withDate) return time;
  // Date above the time, so the column stays narrow
  return (
    <>
      <span className="bh-date">{at.toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
      <br />
      {time}
    </>
  );
};

/**
 * An earlier day's closed bills as one table, in the same style as the Dashboard's Latest bills.
 * Read only: each row has the payments (reference can be copied) and the dishes on request.
 */
export default function BillHistoryTable({ bills, currency = 'ETB', showDate = false }: BillHistoryTableProps) {
  const money = (v: number) => formatPrice(v, currency);
  const [openDishes, setOpenDishes] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const copyReference = (reference: string) => {
    navigator.clipboard
      ?.writeText(reference)
      .then(() => setCopiedRef(reference))
      .catch(() => {
        // Copy is a convenience; the reference stays visible to read
      });
  };

  return (
    <div className="rpt-panel bh-panel" role="region" aria-label={t.cashierHistory.tableTitle}>
      <div className="fin-table-wrap">
        <table className="fin-table bh-table" aria-label={t.cashierHistory.tableTitle}>
          <thead>
            <tr>
              <th>{t.cashierDashboard.table}</th>
              <th>{showDate ? t.cashierHistory.dateTime : t.cashierDashboard.time}</th>
              <th>{t.cashierDashboard.waiter}</th>
              <th>{t.cashierHistory.cashier}</th>
              <th>{t.cashierDashboard.status}</th>
              <th>{t.bills.total}</th>
              <th>{t.bills.paid}</th>
              <th>{t.bills.owed}</th>
              <th>{t.cashierHistory.method}</th>
              <th>{t.cashierHistory.reference}</th>
              <th>{t.cashierHistory.dishes}</th>
            </tr>
          </thead>
          <tbody>
            {bills.map((bill) => {
              const dishes = bill.items ?? [];
              const showDishes = openDishes === bill.id;
              return (
                <Fragment key={bill.id}>
                  <tr data-testid={`history-${bill.id}`}>
                    <td>
                      <span className="cd-table-chip">{t.kitchen.table(bill.table_number)}</span>
                    </td>
                    <td className="fin-dim">{timeOf(bill, showDate)}</td>
                    <td>{bill.waiter_name || '—'}</td>
                    <td>{bill.cashier_name || '—'}</td>
                    <td>
                      <span className={`bill-status bill-status-${bill.status}`}>{t.bills.status[bill.status]}</span>
                      {bill.not_received_at && (
                        <p className="bh-flag" role="note">
                          {t.bills.notReceivedFlag(bill.not_received_by_name || '', bill.not_received_note || '')}
                        </p>
                      )}
                    </td>
                    <td className="fin-strong">{money(bill.total_amount)}</td>
                    <td className={bill.amount_paid > 0 ? 'fin-good' : 'fin-dim'}>{money(bill.amount_paid)}</td>
                    <td className={bill.amount_owed > 0 ? 'fin-bad' : 'fin-dim'}>{money(bill.amount_owed)}</td>
                    {/* One line per payment, in both columns, so a split payment stays readable */}
                    <td>
                      {bill.payments.length === 0 ? (
                        <span className="fin-dim">—</span>
                      ) : (
                        <ul className="bh-stack">
                          {bill.payments.map((p) => (
                            <li key={p.id}>
                              <span className={`bill-method bill-method-${p.method}`}>{t.bills.methods[p.method]}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>
                      {bill.payments.length === 0 ? (
                        <span className="fin-dim">—</span>
                      ) : (
                        <ul className="bh-stack">
                          {bill.payments.map((p) => (
                            <li key={p.id} className="bh-ref">
                              {p.reference ? (
                                <>
                                  <span>{p.reference}</span>
                                  <button
                                    type="button"
                                    className="bh-copy"
                                    aria-label={`${t.bills.copyReference} ${p.reference}`}
                                    title={copiedRef === p.reference ? t.bills.copied : t.bills.copyReference}
                                    onClick={() => copyReference(p.reference)}
                                  >
                                    {copiedRef === p.reference ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                                  </button>
                                </>
                              ) : (
                                <span className="fin-dim">—</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>
                      {dishes.length === 0 ? (
                        <span className="fin-dim">—</span>
                      ) : (
                        <button
                          type="button"
                          className="bill-link-btn"
                          aria-expanded={showDishes}
                          onClick={() => setOpenDishes(showDishes ? null : bill.id)}
                        >
                          {showDishes ? t.bills.hideDishes : t.bills.dishes(dishes.length)}
                        </button>
                      )}
                    </td>
                  </tr>
                  {showDishes && (
                    <tr className="bh-dishes-row">
                      <td colSpan={COLUMNS}>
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
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
