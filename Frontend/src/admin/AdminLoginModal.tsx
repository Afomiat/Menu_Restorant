import { useState } from 'react';
import { Lock, User, ChefHat, AlertCircle, Loader2 } from 'lucide-react';
import { loginStaff, type StaffUser } from '../services/apiClient';
import { t } from '../i18n/en';

interface AdminLoginModalProps {
  isOpen: boolean;
  /** The restaurant whose admin page is open; staff who sign in with a phone belong to it. */
  restaurantSlug?: string;
  onSuccess: (token: string, user?: StaffUser) => void;
  onClose?: () => void;
  /** Explains why the staff member has to sign in again (e.g. signed in to another restaurant). */
  notice?: string | null;
}

export default function AdminLoginModal({ isOpen, restaurantSlug, onSuccess, onClose, notice }: AdminLoginModalProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password.trim()) {
      setError(t.login.missingFields);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const res = await loginStaff(identifier.trim(), password, restaurantSlug);
      if (res && res.token) {
        onSuccess(res.token, res.user);
      } else {
        setError('Authentication failed. No token received.');
      }
    } catch (err: any) {
      setError(err?.message || 'Wrong phone, email or password. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="admin-modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(8px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        className="admin-modal-dialog"
        style={{
          width: '100%',
          maxWidth: '400px',
          backgroundColor: '#ffffff',
          borderRadius: '20px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          animation: 'fadeIn 0.2s ease-out',
        }}
        role="dialog"
        aria-modal="true"
      >
        {/* Header Branding */}
        <div
          style={{
            padding: '28px 24px 20px',
            textAlign: 'center',
            backgroundColor: '#F9FAFB',
            borderBottom: '1px solid #E9ECEE',
          }}
        >
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '16px',
              backgroundColor: 'var(--admin-secondary)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 12px',
              boxShadow: '0 8px 16px color-mix(in srgb, var(--admin-secondary) 25%, transparent)',
            }}
          >
            <ChefHat size={28} />
          </div>
          <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#1C252E', margin: '0 0 4px' }}>
            Staff Dispatch Login
          </h2>
          <p style={{ fontSize: '13px', color: '#637381', margin: 0 }}>
            Sign in to access the Live Kitchen Queue & Admin Portal
          </p>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: '24px' }}>
          {error && (
            <div
              style={{
                backgroundColor: '#fee2e2',
                border: '1px solid #fecaca',
                borderRadius: '10px',
                padding: '10px 12px',
                color: '#dc2626',
                fontSize: '12px',
                fontWeight: 600,
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {notice && !error && (
            <div
              style={{
                backgroundColor: '#fef3c7',
                border: '1px solid #fde68a',
                borderRadius: '10px',
                padding: '10px 12px',
                color: '#92400e',
                fontSize: '12px',
                fontWeight: 600,
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{notice}</span>
            </div>
          )}

          <div style={{ marginBottom: '16px' }}>
            <label
              htmlFor="staff-login-identifier"
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 700,
                color: '#454F5B',
                marginBottom: '6px',
              }}
            >
              {t.login.identifierLabel}
            </label>
            <div style={{ position: 'relative' }}>
              <User
                size={16}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#919EAB',
                }}
              />
              <input
                id="staff-login-identifier"
                type="text"
                autoComplete="username"
                required
                autoFocus
                placeholder={t.login.identifierPlaceholder}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px 10px 36px',
                  fontSize: '14px',
                  borderRadius: '10px',
                  border: '1.5px solid #C4CDD5',
                  outline: 'none',
                  boxSizing: 'border-box',
                  color: '#1C252E',
                  transition: 'border-color 0.15s ease',
                }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '22px' }}>
            <label
              htmlFor="staff-login-password"
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 700,
                color: '#454F5B',
                marginBottom: '6px',
              }}
            >
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <Lock
                size={16}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#919EAB',
                }}
              />
              <input
                id="staff-login-password"
                type="password"
                required
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px 10px 36px',
                  fontSize: '14px',
                  borderRadius: '10px',
                  border: '1.5px solid #C4CDD5',
                  outline: 'none',
                  boxSizing: 'border-box',
                  color: '#1C252E',
                  transition: 'border-color 0.15s ease',
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            style={{
              width: '100%',
              padding: '12px',
              backgroundColor: 'var(--admin-primary)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 700,
              cursor: isLoading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px color-mix(in srgb, var(--admin-primary) 30%, transparent)',
              transition: 'all 0.15s ease',
            }}
          >
            {isLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Signing In...</span>
              </>
            ) : (
              <span>Sign In to Staff Console</span>
            )}
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '100%',
                padding: '10px',
                marginTop: '8px',
                background: 'none',
                border: 'none',
                fontSize: '12px',
                fontWeight: 600,
                color: '#637381',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
