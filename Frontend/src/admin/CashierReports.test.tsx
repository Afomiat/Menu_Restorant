import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const fin = {
  fetchFinanceSummary: vi.fn(),
  fetchFinanceTrend: vi.fn(),
  fetchPaymentMethods: vi.fn(),
  fetchStaffPerformance: vi.fn(),
  fetchTopDishes: vi.fn(),
  downloadFinanceCSV: vi.fn(),
};
vi.mock('../services/financeService', () => ({
  fetchFinanceSummary: (...a: unknown[]) => fin.fetchFinanceSummary(...a),
  fetchFinanceTrend: (...a: unknown[]) => fin.fetchFinanceTrend(...a),
  fetchPaymentMethods: (...a: unknown[]) => fin.fetchPaymentMethods(...a),
  fetchStaffPerformance: (...a: unknown[]) => fin.fetchStaffPerformance(...a),
  fetchTopDishes: (...a: unknown[]) => fin.fetchTopDishes(...a),
  downloadFinanceCSV: (...a: unknown[]) => fin.downloadFinanceCSV(...a),
}));

import CashierReports from './CashierReports';

beforeEach(() => {
  Object.values(fin).forEach((f) => f.mockReset());
  fin.fetchFinanceSummary.mockResolvedValue({ from: '', to: '', sales_total: 1000, collected: 900, confirmed: 870, collected_not_confirmed: 30, walkout_loss: 0, removed_loss: 0 });
  fin.fetchFinanceTrend.mockResolvedValue([{ period: '2026-12-01', revenue: 500, collected: 480, walkout_loss: 0 }]);
  fin.fetchPaymentMethods.mockResolvedValue([{ method: 'cash', payments: 3, amount: 600 }]);
  fin.fetchStaffPerformance.mockResolvedValue([
    { waiter_id: 'w1', waiter_name: 'Abebe', bills: 2, sales: 670, collected: 670, confirmed: 670, collected_not_confirmed: 0, walkouts: 0 },
  ]);
});
afterEach(cleanup);

describe('CashierReports', () => {
  it('loads the money charts for the last seven days, without dish sales or the CSV', async () => {
    render(<CashierReports currency="ETB" />);

    await waitFor(() => expect(fin.fetchFinanceSummary).toHaveBeenCalled());
    const [from, to] = fin.fetchFinanceSummary.mock.calls[0] as [string, string];
    expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBe(6);
    expect(fin.fetchPaymentMethods).toHaveBeenCalledWith(from, to);
    expect(fin.fetchStaffPerformance).toHaveBeenCalledWith(from, to);
    expect(fin.fetchFinanceTrend).toHaveBeenCalledWith(from, to, 'day');
    expect(fin.fetchTopDishes).not.toHaveBeenCalled();

    expect(await screen.findByText('Abebe')).toBeTruthy();
    expect(screen.queryByText('Export CSV')).toBeNull();
    // The dropdown names the dates shown
    expect((document.querySelector('.fin-preset-select') as HTMLSelectElement).value).toBe('last7');
  });

  it('says so when nothing could be loaded', async () => {
    fin.fetchFinanceSummary.mockRejectedValue(new Error('down'));
    fin.fetchPaymentMethods.mockRejectedValue(new Error('down'));
    fin.fetchStaffPerformance.mockRejectedValue(new Error('down'));
    render(<CashierReports />);
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load the reports");
  });


  it('leaves the title to the dashboard top bar when asked, keeping the dates', async () => {
    render(<CashierReports hideTitle />);
    expect(screen.queryByRole('heading', { name: 'Reports' })).toBeNull();
    expect(document.querySelector('.fin-preset-select')).toBeTruthy();
    await waitFor(() => expect(fin.fetchFinanceSummary).toHaveBeenCalled());
  });
});
