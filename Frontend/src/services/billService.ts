import type { Bill, Colleague, PaymentMethod, Shift } from '../types';
import { apiClient } from './apiClient';

/**
 * A waiter's own bills, or every bill for cashiers and managers (open ones and today's closed ones).
 * With a date (YYYY-MM-DD) it lists only the bills closed on that earlier day.
 */
/** Today's board, or with a range the bills closed on those days (YYYY-MM-DD, both ends included). */
export async function fetchBills(range?: { from: string; to: string }): Promise<Bill[]> {
  const path = range ? `/admin/bills?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}` : '/admin/bills';
  const res = await apiClient.get<{ data: Bill[] }>(path);
  return res?.data || [];
}

/** The cashier's "the money did not arrive / does not match"; the manager is alerted. */
export async function markBillNotReceived(billId: string, note: string): Promise<Bill> {
  return (await apiClient.post<{ data: Bill }>(`/admin/bills/${billId}/not-received`, { note })).data;
}

export async function collectBill(billId: string, input: { amount: number; method: PaymentMethod; reference?: string }): Promise<Bill> {
  return (await apiClient.post<{ data: Bill }>(`/admin/bills/${billId}/collect`, input)).data;
}

export async function confirmBill(billId: string): Promise<Bill> {
  return (await apiClient.post<{ data: Bill }>(`/admin/bills/${billId}/confirm`)).data;
}

/** Moves the bill to another table, or merges it with that table's bill. */
export async function moveBill(billId: string, tableNumber: string): Promise<Bill> {
  return (await apiClient.post<{ data: Bill }>(`/admin/bills/${billId}/move`, { table_number: tableNumber })).data;
}

export async function handoverBill(billId: string, staffId: string): Promise<Bill> {
  return (await apiClient.post<{ data: Bill }>(`/admin/bills/${billId}/handover`, { staff_id: staffId })).data;
}

export async function fetchColleagues(): Promise<Colleague[]> {
  const res = await apiClient.get<{ data: Colleague[] }>('/admin/colleagues');
  return res?.data || [];
}

/** The customer's "Ask for the bill" button, proven by the table's QR token. */
export async function customerRequestBill(slug: string, tableNumber: string, tableToken: string): Promise<void> {
  await apiClient.post(`/menus/${slug}/bills/request`, { table_number: tableNumber, table_token: tableToken });
}

export async function fetchMyShift(): Promise<Shift | null> {
  const res = await apiClient.get<{ data: Shift | null }>('/admin/shifts/me');
  return res?.data ?? null;
}

export async function startShift(): Promise<Shift> {
  return (await apiClient.post<{ data: Shift }>('/admin/shifts/start')).data;
}

/**
 * Refused (409) while a waiter still holds unpaid bills, or while money waits for the last cashier.
 * A cashier sends the cash counted in the drawer and an optional note.
 */
export async function endShift(close?: { countedCash: number; note?: string }): Promise<Shift> {
  const body = close ? { counted_cash: close.countedCash, note: close.note || '' } : undefined;
  return (await apiClient.post<{ data: Shift }>('/admin/shifts/end', body)).data;
}
