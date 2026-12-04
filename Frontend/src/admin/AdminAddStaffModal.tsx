import { useEffect, useId, useState } from 'react';
import { X, UserPlus } from 'lucide-react';
import type { StaffMember, StaffRole } from '../types';
import { createStaff } from '../services/staffService';
import { BusyButton } from './Loading';
import { STAFF_ROLES, roleLabel } from '../utils/roles';
import { t } from '../i18n/en';
import Select from './Select';

const ROLE_OPTIONS = STAFF_ROLES.map((role) => ({ value: role, label: roleLabel(role) }));

const emptyForm = { full_name: '', phone: '', email: '', password: '', role: 'waiter' as StaffRole };

interface AdminAddStaffModalProps {
  onClose: () => void;
  /** Called with the new account once the server has created it. */
  onAdded: (member: StaffMember) => void;
}

/** The "Add staff member" dialog. Mount it only while it is open, so every opening starts with an empty form. */
export default function AdminAddStaffModal({ onClose, onAdded }: AdminAddStaffModalProps) {
  const titleId = useId();
  const hintId = useId();
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  // Escape closes, unless a dropdown inside already used it or the account is being saved
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !isAdding) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isAdding, onClose]);

  const close = () => {
    if (!isAdding) onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAdding(true);
    setError(null);
    try {
      const created = await createStaff({ ...form, full_name: form.full_name.trim(), email: form.email.trim() || undefined });
      onAdded(created);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add staff member');
      setIsAdding(false);
    }
  };

  return (
    <div className="admin-modal-overlay" onClick={close}>
      <div
        className="admin-modal-dialog stf-add-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="admin-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={20} color="var(--admin-secondary)" />
            <h3 id={titleId} className="admin-modal-title">
              {t.staff.addTitle}
            </h3>
          </div>
          <button type="button" className="admin-modal-close-btn" onClick={close} disabled={isAdding} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} aria-label={t.staff.addTitle}>
          <div className="admin-modal-body">
            <div className="stf-form-grid">
              <label className="admin-input-label stf-span-2">
                {t.staff.fullName}
                <input
                  className="admin-input-control"
                  required
                  autoFocus
                  maxLength={100}
                  autoComplete="off"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                />
              </label>
              <label className="admin-input-label">
                {t.staff.phone}
                <input
                  className="admin-input-control"
                  type="tel"
                  required
                  autoComplete="off"
                  placeholder={t.staff.phonePlaceholder}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </label>
              <label className="admin-input-label">
                {t.staff.email}
                <input
                  className="admin-input-control"
                  type="email"
                  autoComplete="off"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>
              <label className="admin-input-label">
                {t.staff.password}
                {/* Shown in plain text: the manager reads it out or writes it down for the staff member */}
                <input
                  className="admin-input-control"
                  type="text"
                  required
                  minLength={6}
                  autoComplete="off"
                  aria-describedby={hintId}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </label>
              <label className="admin-input-label">
                {t.staff.role}
                <Select value={form.role} options={ROLE_OPTIONS} onChange={(role) => setForm({ ...form, role })} />
              </label>
              <p id={hintId} className="stf-form-hint stf-span-2">
                {t.staff.passwordHint}
              </p>
            </div>

            {error && (
              <p role="alert" className="stf-form-error">
                {error}
              </p>
            )}
          </div>

          <div className="admin-modal-footer">
            <button type="button" className="admin-sec-pill-btn" onClick={close} disabled={isAdding}>
              {t.staff.cancel}
            </button>
            <BusyButton type="submit" className="admin-save-pill-btn" busy={isAdding} icon={<UserPlus size={16} />}>
              {isAdding ? t.staff.adding : t.staff.addTitle}
            </BusyButton>
          </div>
        </form>
      </div>
    </div>
  );
}
