import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { pickOption } from './selectTestUtils';
import type { StaffMember } from '../types';

const fetchStaff = vi.fn();
const createStaff = vi.fn();
const updateStaff = vi.fn();
vi.mock('../services/staffService', () => ({
  fetchStaff: (...a: unknown[]) => fetchStaff(...a),
  createStaff: (...a: unknown[]) => createStaff(...a),
  updateStaff: (...a: unknown[]) => updateStaff(...a),
}));

import AdminStaffModal from './AdminStaffModal';

const member = (id: string, full_name: string, role: StaffMember['role'], is_active = true): StaffMember => ({
  id,
  tenant_id: 't1',
  full_name,
  phone: `+2519110000${id}`,
  email: '',
  role,
  is_active,
  created_at: '2026-11-04T00:00:00Z',
});

const hana = member('01', 'Hana Alemu', 'manager');
const abebe = member('02', 'Abebe Kebede', 'waiter');

beforeEach(() => {
  fetchStaff.mockReset().mockResolvedValue([hana, abebe]);
  createStaff.mockReset();
  updateStaff.mockReset();
});
afterEach(cleanup);

function renderModal(plan: 'basic' | 'plus' | 'pro' = 'pro', onToast = vi.fn()) {
  render(<AdminStaffModal isOpen onClose={vi.fn()} plan={plan} currentUserId="01" onToast={onToast} />);
  return onToast;
}

function openAddForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Add staff' }));
  return screen.getByRole('form', { name: 'Add staff member' });
}

describe('AdminStaffModal', () => {
  it('explains that staff accounts need Pro and loads nothing', () => {
    renderModal('plus');

    expect(screen.getByText(/Staff accounts are part of the Pro plan/)).toBeTruthy();
    expect(fetchStaff).not.toHaveBeenCalled();
  });

  it('lists the staff with their phone and role', async () => {
    renderModal();

    const row = await screen.findByTestId('staff-row-02');
    expect(within(row).getByText('Abebe Kebede')).toBeTruthy();
    expect(within(row).getByText('+251911000002')).toBeTruthy();
    expect(within(row).getByLabelText('Role: Abebe Kebede').getAttribute('data-value')).toBe('waiter');
  });

  it('does not let the manager change their own role or turn themselves off', async () => {
    renderModal();

    const own = await screen.findByTestId('staff-row-01');
    expect(within(own).getByText('(You)')).toBeTruthy();
    expect((within(own).getByLabelText('Role: Hana Alemu') as HTMLButtonElement).disabled).toBe(true);
    expect((within(own).getByText('Turn off') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps the add form out of sight until Add staff is pressed', async () => {
    renderModal();
    await screen.findByTestId('staff-row-02');

    expect(screen.queryByRole('form', { name: 'Add staff member' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add staff' }));
    expect(screen.getByRole('dialog', { name: 'Add staff member' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Full name'));
  });

  it('adds a staff member and closes the dialog', async () => {
    const tigist = member('04', 'Tigist Worku', 'chef');
    createStaff.mockResolvedValueOnce(tigist);
    const onToast = renderModal();
    await screen.findByTestId('staff-row-02');

    const form = openAddForm();
    fireEvent.change(within(form).getByLabelText('Full name'), { target: { value: ' Tigist Worku ' } });
    fireEvent.change(within(form).getByLabelText('Phone number'), { target: { value: '0911 000 004' } });
    fireEvent.change(within(form).getByLabelText('Password'), { target: { value: 'pass123' } });
    pickOption(within(form).getByLabelText('Role'), 'Chef');
    fireEvent.submit(form);

    expect(await screen.findByTestId('staff-row-04')).toBeTruthy();
    expect(createStaff).toHaveBeenCalledWith({
      full_name: 'Tigist Worku',
      phone: '0911 000 004',
      email: undefined,
      password: 'pass123',
      role: 'chef',
    });
    expect(onToast).toHaveBeenCalledWith('Tigist Worku was added');
    expect(screen.queryByRole('dialog', { name: 'Add staff member' })).toBeNull();
  });

  it('shows the reason when adding fails and keeps what was typed', async () => {
    createStaff.mockRejectedValueOnce(new Error('another staff member already uses this phone number'));
    renderModal();
    await screen.findByTestId('staff-row-02');

    const form = openAddForm();
    fireEvent.change(within(form).getByLabelText('Full name'), { target: { value: 'Copy' } });
    fireEvent.change(within(form).getByLabelText('Phone number'), { target: { value: '0911000002' } });
    fireEvent.change(within(form).getByLabelText('Password'), { target: { value: 'pass123' } });
    fireEvent.submit(form);

    expect(await within(form).findByText('another staff member already uses this phone number')).toBeTruthy();
    expect((within(form).getByLabelText('Full name') as HTMLInputElement).value).toBe('Copy');
    expect(screen.getByRole('dialog', { name: 'Add staff member' })).toBeTruthy();
  });

  it('closes the add dialog with Cancel or Escape and starts empty next time', async () => {
    renderModal();
    await screen.findByTestId('staff-row-02');

    let form = openAddForm();
    fireEvent.change(within(form).getByLabelText('Full name'), { target: { value: 'Draft' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Add staff member' })).toBeNull();

    form = openAddForm();
    expect((within(form).getByLabelText('Full name') as HTMLInputElement).value).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Add staff member' })).toBeNull();
    expect(createStaff).not.toHaveBeenCalled();
  });

  it('changes a role and turns a staff member off', async () => {
    updateStaff
      .mockResolvedValueOnce({ ...abebe, role: 'cashier' })
      .mockResolvedValueOnce({ ...abebe, role: 'cashier', is_active: false });
    renderModal();
    const row = await screen.findByTestId('staff-row-02');

    pickOption(within(row).getByLabelText('Role: Abebe Kebede'), 'Cashier');
    await waitFor(() => expect(updateStaff).toHaveBeenCalledWith('02', { role: 'cashier' }));

    fireEvent.click(within(row).getByText('Turn off'));
    await waitFor(() => expect(updateStaff).toHaveBeenCalledWith('02', { is_active: false }));
    expect(await within(row).findByText('Turned off')).toBeTruthy();
    expect(within(row).getByText('Turn on')).toBeTruthy();
  });

  it('shows the reason when a change is refused', async () => {
    updateStaff.mockRejectedValueOnce(new Error('the restaurant needs at least one active manager'));
    renderModal();
    const row = await screen.findByTestId('staff-row-02');

    fireEvent.click(within(row).getByText('Turn off'));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('the restaurant needs at least one active manager')).toBeTruthy();
  });

  it('sets a new password', async () => {
    updateStaff.mockResolvedValueOnce(abebe);
    const onToast = renderModal();
    const row = await screen.findByTestId('staff-row-02');

    fireEvent.click(within(row).getByText('New password'));
    fireEvent.change(within(row).getByLabelText('New password for Abebe Kebede (at least 6 characters)'), {
      target: { value: 'newpass1' },
    });
    fireEvent.click(within(row).getByText('Save'));

    await waitFor(() => expect(updateStaff).toHaveBeenCalledWith('02', { password: 'newpass1' }));
    expect(onToast).toHaveBeenCalledWith('Password changed for Abebe Kebede');
  });

  it('lets the manager edit their own name and phone', async () => {
    const renamed = { ...hana, full_name: 'Hana A. Alemu', phone: '+251911000099' };
    updateStaff.mockResolvedValueOnce(renamed);
    const onToast = renderModal();
    const own = await screen.findByTestId('staff-row-01');

    fireEvent.click(within(own).getByText('Edit'));
    fireEvent.change(within(own).getByLabelText('Full name of Hana Alemu'), { target: { value: '  Hana A. Alemu ' } });
    fireEvent.change(within(own).getByLabelText('Phone number of Hana Alemu'), { target: { value: '0911 000 099' } });
    fireEvent.click(within(own).getByText('Save'));

    await waitFor(() =>
      expect(updateStaff).toHaveBeenCalledWith('01', { full_name: 'Hana A. Alemu', phone: '0911 000 099' }),
    );
    expect(onToast).toHaveBeenCalledWith('Saved Hana A. Alemu');
    expect(await within(own).findByText('Hana A. Alemu')).toBeTruthy();
  });

  it('says so when the server keeps the old phone number', async () => {
    // A backend without phone changes saves the name and returns the old number
    updateStaff.mockResolvedValueOnce({ ...abebe, full_name: 'Abebe K.' });
    const onToast = renderModal();
    const row = await screen.findByTestId('staff-row-02');

    fireEvent.click(within(row).getByText('Edit'));
    fireEvent.change(within(row).getByLabelText('Full name of Abebe Kebede'), { target: { value: 'Abebe K.' } });
    fireEvent.change(within(row).getByLabelText('Phone number of Abebe Kebede'), { target: { value: '0911 000 055' } });
    fireEvent.click(within(row).getByText('Save'));

    expect(await screen.findByText(/the phone number could not be changed yet/)).toBeTruthy();
    expect(onToast).not.toHaveBeenCalled();
  });

  it('does not save an empty name', async () => {
    renderModal();
    const row = await screen.findByTestId('staff-row-02');

    fireEvent.click(within(row).getByText('Edit'));
    fireEvent.change(within(row).getByLabelText('Full name of Abebe Kebede'), { target: { value: '   ' } });
    fireEvent.click(within(row).getByText('Save'));

    expect(await screen.findByText('Enter a full name.')).toBeTruthy();
    expect(updateStaff).not.toHaveBeenCalled();
  });
});

describe('Staff page', () => {
  it('filters staff with the left tabs and omits the Team heading and summary', async () => {
    fetchStaff.mockResolvedValue([
      member('01', 'Hana Alemu', 'manager'),
      member('02', 'Abebe Kebede', 'waiter'),
      member('03', 'Bereket Assefa', 'waiter'),
      member('04', 'Tigist Worku', 'chef'),
      member('05', 'Selam Girma', 'waiter', false),
    ]);
    render(<AdminStaffModal asPage isOpen onClose={vi.fn()} plan="pro" currentUserId="01" />);

    expect((await screen.findByTestId('staff-row-02')).textContent).toContain('AK');
    expect(screen.queryByText('Team')).toBeNull();
    expect(screen.queryByText(/5 staff/)).toBeNull();
    expect(screen.getByRole('region', { name: 'Team' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add staff' })).toBeTruthy();

    const showGroup = within(screen.getByRole('group', { name: 'Show' }));
    fireEvent.click(showGroup.getByRole('button', { name: /Turned off/ }));
    expect(screen.queryByTestId('staff-row-02')).toBeNull();
    expect(screen.getByTestId('staff-row-05')).toBeTruthy();
  });
});
