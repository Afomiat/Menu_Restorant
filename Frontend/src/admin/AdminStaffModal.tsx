import { type ReactNode, useEffect, useState } from 'react';
import { X, Users, Plus, KeyRound, Pencil, Power } from 'lucide-react';
import type { PlanTier, StaffMember } from '../types';
import { fetchStaff, updateStaff, type StaffChanges } from '../services/staffService';
import { hasPlan } from '../utils/plan';
import { BusyButton, SkeletonBlocks } from './Loading';
import AdminPageShell from './AdminPageShell';
import { STAFF_ROLES, roleLabel } from '../utils/roles';
import { t } from '../i18n/en';
import Select from './Select';
import AdminAddStaffModal from './AdminAddStaffModal';

const ROLE_OPTIONS = STAFF_ROLES.map((role) => ({ value: role, label: roleLabel(role) }));

interface AdminStaffModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Shown as its own dashboard page instead of a dialog. */
  asPage?: boolean;
  /** Omit the inner page title when the dashboard top bar already shows it. */
  hideTitle?: boolean;
  plan: PlanTier;
  /** The signed-in manager; they cannot change their own role or turn themselves off. */
  currentUserId?: string;
  onToast?: (message: string) => void;
}

export default function AdminStaffModal({ isOpen, onClose, plan, currentUserId, onToast, asPage = false, hideTitle = false }: AdminStaffModalProps) {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  // Which accounts the list shows: everyone, only those who can sign in, or only those turned off
  const [show, setShow] = useState<'all' | 'active' | 'off'>('all');
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // What the busy row is saving ('active', 'password', 'edit'), so only that button spins
  const [busyKind, setBusyKind] = useState<string | null>(null);
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  // Name and phone editing, one row at a time
  const [editFor, setEditFor] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');

  const isPro = hasPlan(plan, 'pro');

  useEffect(() => {
    if (!isOpen || !isPro) return;
    setLoading(true);
    setListError(null);
    fetchStaff()
      .then(setStaff)
      .catch((err: unknown) => setListError(err instanceof Error ? err.message : 'Failed to load staff'))
      .finally(() => setLoading(false));
  }, [isOpen, isPro]);

  useEffect(() => {
    if (!isOpen) {
      setIsAddOpen(false);
      setPasswordFor(null);
      setNewPassword('');
      setEditFor(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const replace = (updated: StaffMember) => setStaff((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));

  const handleAdded = (created: StaffMember) => {
    setStaff((prev) => [...prev, created]);
    setIsAddOpen(false);
    onToast?.(t.staff.added(created.full_name));
  };

  const handleChange = async (member: StaffMember, changes: StaffChanges, toast: string) => {
    setBusyId(member.id);
    setListError(null);
    try {
      replace(await updateStaff(member.id, changes));
      onToast?.(toast);
      return true;
    } catch (err: unknown) {
      setListError(err instanceof Error ? err.message : 'Failed to save');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handlePasswordSave = async (member: StaffMember) => {
    if (await handleChange(member, { password: newPassword }, t.staff.passwordReset(member.full_name))) {
      setPasswordFor(null);
      setNewPassword('');
    }
  };

  const openEdit = (member: StaffMember) => {
    const opening = editFor !== member.id;
    setEditFor(opening ? member.id : null);
    setEditName(member.full_name);
    setEditPhone(member.phone || '');
    setPasswordFor(null);
  };

  const handleEditSave = async (member: StaffMember) => {
    const name = editName.trim();
    if (!name) {
      setListError(t.staff.nameRequired);
      return;
    }
    const phone = editPhone.trim();
    const changes: StaffChanges = {};
    if (name !== member.full_name) changes.full_name = name;
    const phoneRequested = phone !== '' && phone !== (member.phone || '');
    if (phoneRequested) changes.phone = phone;
    if (Object.keys(changes).length === 0) {
      setEditFor(null);
      return;
    }
    setBusyId(member.id);
    setListError(null);
    try {
      const updated = await updateStaff(member.id, changes);
      replace(updated);
      setEditFor(null);
      // A server that does not support phone changes ignores the field and returns the old number
      if (phoneRequested && (updated.phone || '') === (member.phone || '')) {
        setListError(t.staff.phoneNotSaved);
      } else {
        onToast?.(t.staff.detailsSaved(updated.full_name || name));
      }
    } catch (err: unknown) {
      setListError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setBusyId(null);
    }
  };

  const frame = (content: ReactNode) =>
    asPage ? (
      <AdminPageShell title={t.staff.title} subtitle={t.staff.pageSubtitle} hideTitle={hideTitle} maxWidth={1200} bare>
        {content}
      </AdminPageShell>
    ) : (
      <div className="admin-modal-overlay" onClick={onClose}>
        <div
          className="admin-modal-dialog"
          style={{ maxWidth: '760px', width: '94%' }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label={t.staff.title}
        >
          <div className="admin-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={20} color="var(--admin-secondary)" />
              <h3 className="admin-modal-title">{t.staff.title}</h3>
            </div>
            <button type="button" className="admin-modal-close-btn" onClick={onClose} aria-label="Close modal">
              <X size={18} />
            </button>
          </div>
          {content}
        </div>
      </div>
    );

  const visible = asPage ? staff.filter((m) => show === 'all' || (show === 'active') === m.is_active) : staff;

  return frame(
        <div className={asPage ? 'stf' : 'admin-modal-body'} style={asPage ? undefined : { maxHeight: '72vh', overflowY: 'auto' }}>
          {!isPro ? (
            <p className={asPage ? 'rpt-panel' : undefined} style={{ margin: 0, fontSize: '15px', color: '#454F5B', lineHeight: 1.5 }}>{t.staff.proOnly}</p>
          ) : (
            <>
              {listError && (
                <p role="alert" style={{ color: '#dc2626', fontSize: '14px', margin: 0 }}>
                  {listError}
                </p>
              )}

              <div className="stf-toolbar">
                {asPage && !loading && staff.length > 0 && (
                  <div className="kb-tabs" role="group" aria-label="Show">
                    {(
                      [
                        { id: 'all', label: 'All', count: staff.length },
                        { id: 'active', label: t.staff.active, count: staff.filter((m) => m.is_active).length },
                        { id: 'off', label: t.staff.inactive, count: staff.filter((m) => !m.is_active).length },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        className={`kb-tab ${show === tab.id ? 'is-active' : ''}`}
                        aria-pressed={show === tab.id}
                        onClick={() => setShow(tab.id)}
                      >
                        <span>{tab.label}</span>
                        <span className="kb-tab-count">{tab.count}</span>
                      </button>
                    ))}
                  </div>
                )}
                <button type="button" className="admin-add-menu-btn menu-categories-add-btn stf-add-btn" onClick={() => setIsAddOpen(true)}>
                  <Plus size={16} />
                  <span>{t.staff.addButton}</span>
                </button>
              </div>

              <section className={asPage ? 'rpt-panel' : undefined} aria-label={t.staff.team}>
              {!asPage && !loading && staff.length > 0 && <p className="stf-summary">{teamSummary(staff)}</p>}
              {loading ? (
                <SkeletonBlocks sections={[{ kind: 'rows', count: 5 }]} label={t.staff.loading} />
              ) : staff.length === 0 ? (
                <p className="rpt-empty">{t.staff.empty}</p>
              ) : (
                <ul className="stf-list">
                  {asPage && (
                    <li className="stf-cols" aria-hidden="true">
                      <span>{t.staff.name}</span>
                      <span>{t.staff.role}</span>
                      <span>{t.staff.status}</span>
                      <span />
                    </li>
                  )}
                  {visible.length === 0 && <li className="rpt-empty stf-none">{t.staff.noneHere}</li>}
                  {visible.map((member) => {
                    const isSelf = member.id === currentUserId;
                    const busy = busyId === member.id;
                    return (
                      <li key={member.id} data-testid={`staff-row-${member.id}`} className={`stf-row ${member.is_active ? '' : 'stf-row-off'}`}>
                        <div className="stf-who">
                          <span className={`stf-avatar stf-avatar-${member.role}`} aria-hidden="true">
                            {initials(member.full_name || member.email || '?')}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="stf-name">
                              {member.full_name || member.email}
                              {isSelf && <span className="stf-you">({t.staff.you})</span>}
                            </div>
                            {/* The phone is what staff sign in with; an email shows only when there is no phone */}
                            <div className="stf-contact">{member.phone || member.email}</div>
                          </div>
                        </div>

                        <Select
                          aria-label={`${t.staff.role}: ${member.full_name}`}
                          className="stf-role"
                          value={member.role}
                          disabled={isSelf || busy}
                          options={ROLE_OPTIONS}
                          onChange={(role) => {
                            setBusyKind('role');
                            handleChange(member, { role }, t.staff.saved);
                          }}
                        />

                        <span className={`stf-status bill-status ${member.is_active ? 'bill-status-confirmed' : ''}`}>
                          {member.is_active ? t.staff.active : t.staff.inactive}
                        </span>

                        <div className="stf-actions">
                          <BusyButton
                            className="stf-act"
                            icon={<Power size={15} />}
                            busy={busy && busyKind === 'active'}
                            disabled={isSelf || busy}
                            onClick={() => {
                              setBusyKind('active');
                              handleChange(member, { is_active: !member.is_active }, t.staff.saved);
                            }}
                          >
                            {member.is_active ? t.staff.turnOff : t.staff.turnOn}
                          </BusyButton>

                          <button
                            type="button"
                            className="stf-act"
                            disabled={busy}
                            onClick={() => openEdit(member)}
                            aria-expanded={editFor === member.id}
                          >
                            <Pencil size={14} /> {t.staff.edit}
                          </button>

                          <button
                            type="button"
                            className="stf-act"
                            disabled={busy}
                            onClick={() => {
                              setPasswordFor(passwordFor === member.id ? null : member.id);
                              setNewPassword('');
                              setEditFor(null);
                            }}
                          >
                            <KeyRound size={14} /> {t.staff.resetPassword}
                          </button>
                        </div>

                        {passwordFor === member.id && (
                          <div className="stf-more">
                            <input
                              type="text"
                              className="admin-input-control"
                              aria-label={t.staff.resetPasswordPrompt(member.full_name)}
                              placeholder={t.staff.resetPasswordPrompt(member.full_name)}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                            />
                            <BusyButton
                              className="admin-save-pill-btn"
                              busy={busy && busyKind === 'password'}
                              disabled={busy || newPassword.length === 0}
                              onClick={() => {
                                setBusyKind('password');
                                handlePasswordSave(member);
                              }}
                            >
                              {t.staff.save}
                            </BusyButton>
                          </div>
                        )}

                        {editFor === member.id && (
                          <div className="stf-more">
                            <input
                              type="text"
                              className="admin-input-control"
                              style={{ flex: '1 1 160px' }}
                              aria-label={t.staff.editName(member.full_name || member.email)}
                              placeholder={t.staff.fullName}
                              value={editName}
                              maxLength={100}
                              onChange={(e) => setEditName(e.target.value)}
                            />
                            <input
                              type="tel"
                              className="admin-input-control"
                              style={{ flex: '1 1 140px' }}
                              aria-label={t.staff.editPhone(member.full_name || member.email)}
                              placeholder={t.staff.phonePlaceholder}
                              value={editPhone}
                              onChange={(e) => setEditPhone(e.target.value)}
                            />
                            <BusyButton
                              className="admin-save-pill-btn"
                              busy={busy && busyKind === 'edit'}
                              disabled={busy}
                              onClick={() => {
                                setBusyKind('edit');
                                handleEditSave(member);
                              }}
                            >
                              {t.staff.save}
                            </BusyButton>
                            <button type="button" className="admin-sec-pill-btn" disabled={busy} onClick={() => setEditFor(null)}>
                              {t.staff.cancel}
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              </section>

              {isAddOpen && <AdminAddStaffModal onClose={() => setIsAddOpen(false)} onAdded={handleAdded} />}
            </>
          )}
        </div>
  );
}

/** "Abebe Kebede" → "AK"; one word → its first two letters. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** "7 staff · 2 waiters · 1 chef · 1 turned off": who is on the team, by role. */
function teamSummary(staff: StaffMember[]): string {
  const active = staff.filter((s) => s.is_active);
  const byRole = STAFF_ROLES.map((role) => [role, active.filter((s) => s.role === role).length] as const).filter(([, n]) => n > 0);
  const off = staff.length - active.length;
  return [
    t.staff.teamCount(staff.length),
    ...byRole.map(([role, n]) => t.staff.roleCount(n, roleLabel(role))),
    ...(off > 0 ? [t.staff.offCount(off)] : []),
  ].join(' · ');
}
