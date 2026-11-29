import { useState, type ReactNode } from 'react';
import { UtensilsCrossed, Sparkles, ChefHat, X, QrCode, LogOut, Settings, LayoutGrid, Rows3, Users, Receipt, AlertTriangle, TrendingUp, ChevronDown } from 'lucide-react';
import type { RestaurantMeta, StaffRole } from '../types';
import { PLAN_INFO, hasPlan } from '../utils/plan';
import { canManage, canUseKitchen, canViewFinance, roleLabel } from '../utils/roles';
import { t } from '../i18n/en';

type MenuDesign = NonNullable<RestaurantMeta['template']>;

export type { AdminView } from '../utils/adminViews';
import type { AdminView } from '../utils/adminViews';

// The two customer menu designs a restaurant can switch between
const MENU_DESIGNS: { id: MenuDesign; label: string; Icon: typeof LayoutGrid }[] = [
  { id: 'modern', label: 'Modern', Icon: LayoutGrid },
  { id: 'classic', label: 'Classic', Icon: Rows3 },
];

interface AdminSidebarProps {
  meta: RestaurantMeta;
  slug: string;
  activeView?: AdminView;
  onSelectView?: (view: AdminView) => void;
  activeOrdersCount?: number;
  /** Problems and walkouts waiting for the manager's decision (Pro). */
  alertsCount?: number;
  onOpenKitchen?: () => void;
  onOpenTables?: () => void;
  onOpenSettings?: () => void;
  onOpenStaff?: () => void;
  onLogout?: () => void;
  onChangeDesign?: (design: MenuDesign) => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  /** The signed-in staff member's role; each role only sees what it may use. Defaults to manager. */
  role?: StaffRole | null;
  /** The signed-in staff member's name, shown with their role so it is clear whose dashboard this is */
  fullName?: string;
}

export default function AdminSidebar({
  meta,
  slug,
  activeView = 'menu',
  onSelectView,
  activeOrdersCount = 0,
  alertsCount = 0,
  onOpenKitchen,
  onOpenTables,
  onOpenSettings,
  onOpenStaff,
  onLogout,
  onChangeDesign,
  isMobileOpen = false,
  onCloseMobile,
  role = 'manager',
  fullName,
}: AdminSidebarProps) {
  const isManager = canManage(role);
  const isFinance = canViewFinance(role);
  const showKitchen = canUseKitchen(role);
  const [closed, setClosed] = useState<string[]>(readClosedGroups);
  const toggleGroup = (id: string) =>
    setClosed((prev) => {
      const next = prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id];
      try {
        localStorage.setItem(CLOSED_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // Private windows may block storage; the sidebar still works, it just forgets
      }
      return next;
    });
  const displayName = meta.name || 'Azai';
  // Same rule the customer menu uses: anything but 'modern' shows the classic design
  const currentDesign: MenuDesign = meta.template === 'modern' ? 'modern' : 'classic';

  const handleMenuClick = () => {
    if (onSelectView) {
      onSelectView('menu');
    }
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const handleKitchenClick = () => {
    if (onSelectView) {
      onSelectView('kitchen');
    } else if (onOpenKitchen) {
      onOpenKitchen();
    }
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {isMobileOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`admin-sidebar ${isMobileOpen ? 'mobile-open' : ''}`}
        aria-label="Sidebar Navigation"
      >
        <div>
          {/* Brand Logo & Mobile Close Button */}
          <div className="admin-sidebar-brand" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="admin-sidebar-logo-text">
                {displayName}
                <span className="admin-sidebar-logo-dot">.</span>
              </span>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.6px',
                  color: PLAN_INFO[meta?.plan ?? 'basic'].color,
                  marginTop: '1px',
                }}
              >
                {PLAN_INFO[meta?.plan ?? 'basic'].icon} {PLAN_INFO[meta?.plan ?? 'basic'].label} Plan
              </span>
            </div>

            {/* Mobile Close Button */}
            <button
              type="button"
              className="admin-sidebar-mobile-close"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
            >
              <X size={20} />
            </button>
          </div>

          {/* Who is signed in: whose dashboard this is */}
          {role && (
            <div className="admin-account" aria-label={`Signed in as ${roleLabel(role)}`}>
              <span className={`stf-avatar stf-avatar-${role}`} aria-hidden="true">
                {(fullName || roleLabel(role))
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase())
                  .join('')}
              </span>
              <span className="admin-account-text">
                <span className="admin-account-name">{fullName || roleLabel(role)}</span>
                <span className="admin-account-role">{roleLabel(role)}</span>
              </span>
            </div>
          )}

          {/* Clean Navigation Items pushed down with 150px gap on desktop */}
          <nav className="admin-sidebar-nav">
            {(isManager || showKitchen) && (
            <NavGroup id="overview" label="Overview" closed={closed} onToggle={toggleGroup} badge={activeOrdersCount + alertsCount}>
            {isManager && (
              <button
                type="button"
                className={`admin-nav-item ${activeView === 'menu' ? 'active' : ''}`}
                onClick={handleMenuClick}
              >
                <UtensilsCrossed size={18} />
                <span>Dashboard</span>
              </button>
            )}

            {showKitchen && (
            <button
              type="button"
              className={`admin-nav-item ${activeView === 'kitchen' ? 'active' : ''}`}
              onClick={handleKitchenClick}
            >
              <ChefHat size={18} />
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span>Kitchen Orders</span>
                {meta?.plan && !hasPlan(meta.plan, 'plus') ? (
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      backgroundColor: 'rgba(245, 158, 11, 0.15)',
                      color: '#d97706',
                    }}
                  >
                    PLUS
                  </span>
                ) : activeOrdersCount > 0 ? (
                  <span
                    style={{
                      backgroundColor: activeView === 'kitchen' ? '#ffffff' : 'var(--admin-primary, #ff5a36)',
                      color: activeView === 'kitchen' ? 'var(--admin-primary, #ff5a36)' : '#ffffff',
                      fontSize: '11px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                    }}
                  >
                    {activeOrdersCount}
                  </span>
                ) : null}
              </span>
            </button>
            )}

            {isManager && onSelectView && meta?.plan && hasPlan(meta.plan, 'pro') && (
              <button
                type="button"
                className={`admin-nav-item ${activeView === 'bills' ? 'active' : ''}`}
                onClick={() => {
                  onSelectView('bills');
                  if (onCloseMobile) onCloseMobile();
                }}
              >
                <Receipt size={18} />
                <span>{t.bills.navLabel}</span>
              </button>
            )}

            {isManager && onSelectView && meta?.plan && hasPlan(meta.plan, 'pro') && (
              <button
                type="button"
                className={`admin-nav-item ${activeView === 'alerts' ? 'active' : ''}`}
                onClick={() => {
                  onSelectView('alerts');
                  if (onCloseMobile) onCloseMobile();
                }}
              >
                <AlertTriangle size={18} />
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {t.decisionsScreen.navLabel}
                  {alertsCount > 0 && (
                    <span
                      data-testid="alerts-count"
                      aria-label={`${alertsCount} waiting`}
                      style={{
                        backgroundColor: activeView === 'alerts' ? '#ffffff' : 'var(--admin-primary, #ff5a36)',
                        color: activeView === 'alerts' ? 'var(--admin-primary, #ff5a36)' : '#ffffff',
                        fontSize: '11px',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                      }}
                    >
                      {alertsCount}
                    </span>
                  )}
                </span>
              </button>
            )}

            </NavGroup>
            )}

            {isFinance && onSelectView && meta?.plan && hasPlan(meta.plan, 'pro') && (
              <NavGroup id="insights" label="Insights" closed={closed} onToggle={toggleGroup}>
                <button
                  type="button"
                  // Finance holds the daily report too, as its second tab
                  className={`admin-nav-item ${activeView === 'finance' || activeView === 'reports' ? 'active' : ''}`}
                  onClick={() => {
                    onSelectView('finance');
                    if (onCloseMobile) onCloseMobile();
                  }}
                >
                  <TrendingUp size={18} />
                  <span>Finance</span>
                </button>
              </NavGroup>
            )}

            {isManager && (
            <NavGroup id="manage" label="Manage" closed={closed} onToggle={toggleGroup}>
            {isManager && onOpenStaff && (
              <button
                type="button"
                className={`admin-nav-item ${activeView === 'staff' ? 'active' : ''}`}
                onClick={() => {
                  onOpenStaff();
                  if (onCloseMobile) onCloseMobile();
                }}
              >
                <Users size={18} />
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span>{t.staff.navLabel}</span>
                  {meta?.plan && !hasPlan(meta.plan, 'pro') && (
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(139, 92, 246, 0.15)',
                        color: '#7c3aed',
                      }}
                    >
                      PRO
                    </span>
                  )}
                </span>
              </button>
            )}

            {isManager && (
            <button
              type="button"
              className={`admin-nav-item ${activeView === 'tables' ? 'active' : ''}`}
              onClick={() => {
                if (onOpenTables) onOpenTables();
                if (onCloseMobile) onCloseMobile();
              }}
            >
              <QrCode size={18} />
              <span>Tables & QR Codes</span>
            </button>
            )}

            {isManager && onOpenSettings && (
              <button
                type="button"
                className={`admin-nav-item ${activeView === 'settings' ? 'active' : ''}`}
                onClick={() => {
                  onOpenSettings();
                  if (onCloseMobile) onCloseMobile();
                }}
              >
                <Settings size={18} />
                <span>{t.settings.pageTitle}</span>
              </button>
            )}
            </NavGroup>
            )}

            {onLogout && <div className="admin-nav-divider" />}
            {onLogout && (
              <button
                type="button"
                className="admin-nav-item"
                onClick={() => {
                  onLogout();
                  if (onCloseMobile) onCloseMobile();
                }}
                style={{ color: '#ef4444' }}
              >
                <LogOut size={18} />
                <span>Sign Out</span>
              </button>
            )}
          </nav>
        </div>

        {/* Bottom Promo/Status Card (GoMeal Style): about managing the menu, so managers only */}
        {isManager && (
        <div className="admin-sidebar-banner">
          <div className="admin-banner-row">
            <div className="admin-sidebar-banner-title" title={`Customers see /${slug}; changes save automatically`}>
              <Sparkles size={14} style={{ display: 'inline', marginRight: '6px' }} />
              Menu Status: Live
            </div>
          </div>
          {isManager && onChangeDesign && (
            <div className="admin-design-switch" role="radiogroup" aria-label="Menu design">
              {MENU_DESIGNS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={currentDesign === id}
                  className={`admin-design-option ${currentDesign === id ? 'active' : ''}`}
                  onClick={() => onChangeDesign(id)}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
          <a href={`/${slug}`} target="_blank" rel="noreferrer" className="admin-sidebar-banner-btn admin-banner-view">
            View Menu
          </a>
        </div>
        )}
      </aside>
    </>
  );
}

// Which sidebar sections are folded, remembered in this browser
const CLOSED_GROUPS_KEY = 'admin-nav-closed';

function readClosedGroups(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(CLOSED_GROUPS_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((g): g is string => typeof g === 'string') : [];
  } catch {
    return [];
  }
}

/** A titled sidebar section that folds away smoothly. While folded, its title shows the items' waiting count. */
function NavGroup({
  id,
  label,
  closed,
  onToggle,
  badge = 0,
  children,
}: {
  id: string;
  label: string;
  closed: string[];
  onToggle: (id: string) => void;
  badge?: number;
  children: ReactNode;
}) {
  const open = !closed.includes(id);
  return (
    <div className={`admin-nav-group ${open ? '' : 'admin-nav-group-closed'}`}>
      <button type="button" className="admin-nav-section admin-nav-toggle" aria-expanded={open} aria-controls={`admin-nav-${id}`} onClick={() => onToggle(id)}>
        <span>{label}</span>
        {!open && badge > 0 && (
          <span className="admin-nav-group-badge" aria-label={`${badge} waiting`}>
            {badge}
          </span>
        )}
        <ChevronDown size={16} className="admin-nav-chev" aria-hidden="true" />
      </button>
      <div className="admin-nav-collapse" id={`admin-nav-${id}`} inert={!open}>
        <div className="admin-nav-collapse-inner">{children}</div>
      </div>
    </div>
  );
}
