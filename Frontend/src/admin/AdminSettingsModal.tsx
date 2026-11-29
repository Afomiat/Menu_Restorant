import { type ReactNode, useState, useEffect, useRef } from 'react';
import AdminPageShell from './AdminPageShell';
import { BusyButton } from './Loading';
import { t } from '../i18n/en';
import Select from './Select';
import { X, Settings, RefreshCw, Image as ImageIcon, UploadCloud, Loader2, Trash2 } from 'lucide-react';
import type { RestaurantMeta, TenantSettings } from '../types';
import AdminConfirmModal from './AdminConfirmModal';
import ProTimingsSection, { type ProTimingsHandle } from './ProTimingsSection';
import { uploadImageToCloudinary } from '../services/uploadService';

interface AdminSettingsModalProps {
  isOpen: boolean;
  meta: RestaurantMeta | null;
  onClose: () => void;
  onSave: (updatedMeta: RestaurantMeta) => void;
  onResetToDefault: () => void;
  /** Pro restaurants also set prep and reminder times here. */
  showProTimings?: boolean;
  onTimingsSaved?: (settings: TenantSettings) => void;
  /** Shown as its own dashboard page instead of a dialog: no Cancel, and it stays open after saving. */
  asPage?: boolean;
}

const COMMON_CURRENCIES = [
  { code: 'ETB', label: 'ETB — Ethiopian Birr' },
  { code: 'SAR', label: 'SAR — Saudi Riyal' },
  { code: 'USD', label: 'USD ($) — US Dollar' },
  { code: 'EUR', label: 'EUR (€) — Euro' },
  { code: 'AED', label: 'AED — UAE Dirham' },
  { code: 'GBP', label: 'GBP (£) — British Pound' },
  { code: 'CAD', label: 'CAD ($) — Canadian Dollar' },
];

export default function AdminSettingsModal({
  isOpen,
  meta,
  onClose,
  onSave,
  showProTimings = false,
  onTimingsSaved,
  onResetToDefault,
  asPage = false,
}: AdminSettingsModalProps) {
  const timingsRef = useRef<ProTimingsHandle>(null);
  const [isSavingTimings, setIsSavingTimings] = useState(false);
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [currency, setCurrency] = useState('ETB');
  const [customCurrency, setCustomCurrency] = useState('');
  const [isCustomCurrency, setIsCustomCurrency] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [heroImageUrl, setHeroImageUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#FF5A36');
  const [logoUrl, setLogoUrl] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isUploadingHero, setIsUploadingHero] = useState(false);
  const [heroUploadError, setHeroUploadError] = useState<string | null>(null);
  const heroFileInputRef = useRef<HTMLInputElement>(null);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    const isOpening = isOpen && !prevOpenRef.current;
    if (isOpen && meta && isOpening) {
      setName(meta.name || '');
      setTagline(meta.tagline || '');
      const cur = meta.currency || 'ETB';
      const isKnown = COMMON_CURRENCIES.some((c) => c.code === cur);
      if (isKnown) {
        setCurrency(cur);
        setIsCustomCurrency(false);
        setCustomCurrency('');
      } else {
        setCurrency('CUSTOM');
        setIsCustomCurrency(true);
        setCustomCurrency(cur);
      }
      setDeliveryAddress(meta.deliveryAddress || '');
      setHeroImageUrl(meta.heroImageUrl || '');
      setPrimaryColor(meta.colors?.primary || meta.theme?.primary || '#FF5A36');
      setLogoUrl(meta.logoUrl || '');
      setOpeningHours(meta.openingHours || '');
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, meta]);

  if (!isOpen || !meta) return null;

  // Name and currency live on the tenant record, which the backend does not let owners edit.
  const isLiveMenu = Boolean(meta.slug);
  const isUploading = isUploadingHero || isUploadingLogo;

  const handleLogoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setLogoUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoUploadError('Please select a valid image file (PNG, JPG, SVG, WEBP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setLogoUploadError('Logo is too large (max 2MB).');
      return;
    }
    setIsUploadingLogo(true);
    try {
      setLogoUrl(await uploadImageToCloudinary(file, 'branding'));
    } catch (err: unknown) {
      setLogoUploadError(err instanceof Error ? err.message : 'Failed to upload logo.');
    } finally {
      setIsUploadingLogo(false);
      if (logoFileInputRef.current) {
        logoFileInputRef.current.value = '';
      }
    }
  };

  const handleHeroFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setHeroUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setHeroUploadError('Please select a valid image file (PNG, JPG, WEBP).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setHeroUploadError('Image size is too large (max 5MB).');
      return;
    }

    setIsUploadingHero(true);
    try {
      const secureUrl = await uploadImageToCloudinary(file, 'branding');
      setHeroImageUrl(secureUrl);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to upload hero image.';
      setHeroUploadError(msg);
    } finally {
      setIsUploadingHero(false);
      if (heroFileInputRef.current) {
        heroFileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Pro timings save with the same button; a wrong value keeps the window open with the reason shown
    if (timingsRef.current) {
      setIsSavingTimings(true);
      const ok = await timingsRef.current.save();
      setIsSavingTimings(false);
      if (!ok) return;
    }
    const finalCurrency = isCustomCurrency
      ? customCurrency.trim().toUpperCase() || 'ETB'
      : currency;

    const updatedMeta: RestaurantMeta = {
      ...meta,
      name: name.trim() || meta.name,
      tagline: tagline.trim(),
      currency: finalCurrency,
      deliveryAddress: deliveryAddress.trim() || undefined,
      heroImageUrl: heroImageUrl.trim() || undefined,
      logoUrl: logoUrl.trim() || undefined,
      openingHours: openingHours.trim() || undefined,
      colors: {
        ...meta.colors,
        primary: primaryColor,
      },
      theme: {
        ...meta.theme,
        primary: primaryColor,
      },
    };

    onSave(updatedMeta);
    if (!asPage) onClose();
  };

  const frame = (content: ReactNode) =>
    asPage ? (
      <AdminPageShell title={t.settings.pageTitle} subtitle={t.settings.pageSubtitle} maxWidth={1120} bare>
        {content}
      </AdminPageShell>
    ) : (
      <div className="admin-modal-overlay" onClick={onClose}>
        <div
          className="admin-modal-dialog"
          style={{ maxWidth: '520px' }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          <div className="admin-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Settings size={20} color="var(--admin-primary)" />
              <h3 className="admin-modal-title">Restaurant & Currency Settings</h3>
            </div>
            <button
              type="button"
              className="admin-modal-close-btn"
              onClick={onClose}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>
          {content}
        </div>
      </div>
    );

  return frame(
    <>
        <form onSubmit={handleSubmit}>
          <div className={asPage ? 'set-body' : 'admin-modal-body'} style={asPage ? undefined : { display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <SettingsGroup page={asPage} title={t.settings.groupRestaurant} hint={t.settings.hintRestaurant}>
            <div className="set-row">
            {/* Restaurant Name */}
            <div>
              <label className="admin-input-label">
                Restaurant Name *
              </label>
              <input
                type="text"
                required
                className="admin-input-control"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Breath, Aura, Luna"
                disabled={isLiveMenu}
              />
            </div>

            {/* Tagline */}
            <div>
              <label className="admin-input-label">Tagline / Cuisine Subtitle</label>
              <input
                type="text"
                className="admin-input-control"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g. Modern Dining & Lounge"
              />
            </div>
            </div>

            {/* Currency Setting */}
            <div>
              <label className="admin-input-label">
                Menu Currency *
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <Select
                  aria-label="Currency"
                  style={{ flex: 1 }}
                  disabled={isLiveMenu}
                  value={isCustomCurrency ? 'CUSTOM' : currency}
                  options={[...COMMON_CURRENCIES.map((c) => ({ value: c.code, label: c.label })), { value: 'CUSTOM', label: 'Custom currency code...' }]}
                  onChange={(val) => {
                    if (val === 'CUSTOM') {
                      setIsCustomCurrency(true);
                    } else {
                      setIsCustomCurrency(false);
                      setCurrency(val);
                    }
                  }}
                />

                {isCustomCurrency && (
                  <input
                    type="text"
                    required
                    maxLength={6}
                    className="admin-input-control"
                    style={{ width: '110px' }}
                    value={customCurrency}
                    onChange={(e) => setCustomCurrency(e.target.value.toUpperCase())}
                    placeholder="e.g. KES"
                  />
                )}
              </div>
              <p style={{ fontSize: '13px', color: 'var(--admin-text-muted)', margin: '5px 0 0 2px' }}>
                {isLiveMenu
                  ? 'Restaurant name and currency are managed by the platform administrator.'
                  : 'Selected currency will apply everywhere across dishes, cart drawer, and live customer menus.'}
              </p>
            </div>

            </SettingsGroup>
            <SettingsGroup page={asPage} title={t.settings.groupPlace} hint={t.settings.hintPlace}>
            <div className="set-row">
            {/* Delivery Address / Location */}
            <div>
              <label className="admin-input-label">
                Delivery Address / Location
              </label>
              <input
                type="text"
                className="admin-input-control"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="e.g. Bole Road, near Edna Mall, Addis Ababa"
              />
            </div>

            {/* Opening Hours */}
            <div>
              <label className="admin-input-label">
                Opening Hours
              </label>
              <input
                type="text"
                className="admin-input-control"
                value={openingHours}
                onChange={(e) => setOpeningHours(e.target.value)}
                placeholder="e.g. Daily 11:00 AM – 10:00 PM"
              />
            </div>
            </div>

            </SettingsGroup>
            <SettingsGroup page={asPage} title={t.settings.groupBrand} hint={t.settings.hintBrand}>
            {/* Restaurant Logo */}
            <div>
              <label className="admin-input-label">
                Restaurant Logo
              </label>
              <div className="set-media">
              <ImageThumb url={logoUrl} alt="Logo preview" wide={false} onRemove={() => setLogoUrl('')} removeLabel="Remove logo" />
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  type="text"
                  className="admin-input-control"
                  style={{ flex: 1 }}
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="Logo image URL (PNG or SVG)"
                />
                <input
                  ref={logoFileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleLogoFileUpload}
                />
                <button
                  type="button"
                  className="admin-sec-pill-btn"
                  disabled={isUploadingLogo}
                  onClick={() => logoFileInputRef.current?.click()}
                  style={{ height: '38px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px', flex: '0 0 auto' }}
                >
                  {isUploadingLogo ? (
                    <>
                      <Loader2 size={14} className="admin-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <UploadCloud size={14} />
                      Upload
                    </>
                  )}
                </button>
              </div>
              </div>
              {logoUploadError && (
                <p style={{ fontSize: '13px', color: 'var(--admin-danger)', margin: '4px 0 0 2px' }}>
                  {logoUploadError}
                </p>
              )}
            </div>

            {/* Hero Banner Showcase Image (Diagonal Card) */}
            <div>
              <label className="admin-input-label">
                Hero Banner Showcase Image (Diagonal Cut)
              </label>

              <div className="set-media">
              <ImageThumb url={heroImageUrl} alt="Hero banner preview" wide onRemove={() => setHeroImageUrl('')} removeLabel="Remove image" />
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  type="text"
                  className="admin-input-control"
                  style={{ flex: 1 }}
                  value={heroImageUrl}
                  onChange={(e) => setHeroImageUrl(e.target.value)}
                  placeholder="Image link, or use Upload"
                />
                <input
                  ref={heroFileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleHeroFileUpload}
                />
                <button
                  type="button"
                  className="admin-sec-pill-btn"
                  disabled={isUploadingHero}
                  onClick={() => heroFileInputRef.current?.click()}
                  style={{ height: '38px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px', flex: '0 0 auto' }}
                >
                  {isUploadingHero ? (
                    <>
                      <Loader2 size={14} className="admin-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <UploadCloud size={14} />
                      Upload
                    </>
                  )}
                </button>
              </div>
              </div>


              {heroUploadError && (
                <p style={{ fontSize: '13px', color: 'var(--admin-danger)', margin: '4px 0 0 2px' }}>
                  {heroUploadError}
                </p>
              )}

              <p style={{ fontSize: '13px', color: 'var(--admin-text-muted)', margin: '5px 0 0 2px' }}>
                Shown at the top of the customer menu, with a diagonal cut.
              </p>
            </div>

            {/* Primary Brand Color */}
            <div>
              <label className="admin-input-label">
                Brand Primary Color
              </label>
              <div className="set-color">
                <input
                  type="color"
                  aria-label="Pick a colour"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                />
                <input
                  type="text"
                  className="admin-input-control"
                  aria-label="Colour code"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                />
              </div>
            </div>

            </SettingsGroup>
            {/* Reset Data Section (local demo menus only) */}
            {!isLiveMenu && (
            <div
              style={{
                marginTop: '10px',
                padding: '14px',
                borderRadius: '12px',
                backgroundColor: '#fff1f2',
                border: '1px solid #fecdd3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#9f1239' }}>
                  Reset Menu to JSON File
                </div>
                <div style={{ fontSize: '13px', color: '#be123c', marginTop: '2px' }}>
                  Discards local changes and reloads original data from disk.
                </div>
              </div>
              <button
                type="button"
                className="admin-sec-pill-btn"
                style={{ borderColor: '#f43f5e', color: '#e11d48', backgroundColor: '#ffffff' }}
                onClick={() => setIsResetConfirmOpen(true)}
              >
                <RefreshCw size={14} />
                <span>Reset</span>
              </button>
            </div>
            )}
            {showProTimings && (
              <SettingsGroup page={asPage} title={t.settings.proTitle} hint={t.settings.hintTimings}>
                <ProTimingsSection ref={timingsRef} onSaved={onTimingsSaved} plain={asPage} />
              </SettingsGroup>
            )}
          </div>

          <div className={asPage ? 'set-footer' : 'admin-modal-footer'}>
            {!asPage && (
              <button
                type="button"
                className="admin-sec-pill-btn"
                onClick={onClose}
              >
                Cancel
              </button>
            )}
            <BusyButton type="submit" className="admin-save-pill-btn" busy={isUploading || isSavingTimings}>
              {isUploading ? 'Uploading...' : isSavingTimings ? 'Saving...' : 'Save Settings'}
            </BusyButton>
          </div>
        </form>

      {/* Factory Reset Confirmation Modal */}
      <AdminConfirmModal
        isOpen={isResetConfirmOpen}
        title="Reset Menu to Factory Defaults"
        message="Are you sure you want to reset this restaurant menu to factory defaults? All unsaved browser edits will be discarded and replaced with the original JSON file."
        confirmLabel="Reset to Defaults"
        isDestructive={true}
        onConfirm={() => {
          onResetToDefault();
          onClose();
        }}
        onClose={() => setIsResetConfirmOpen(false)}
      />
    </>
  );
}

/** On the page, each group of settings is its own card with a heading; in the dialog, a plain run of fields. */
function SettingsGroup({ page, title, hint, children }: { page: boolean; title?: string; hint?: string; children: ReactNode }) {
  if (!page) return <>{children}</>;
  return (
    <section className="set-group" aria-label={title}>
      <div className="set-group-intro">
        {title && <h2 className="rpt-panel-title">{title}</h2>}
        {hint && <p className="rpt-panel-hint">{hint}</p>}
      </div>
      <div className="rpt-panel set-group-card">{children}</div>
    </section>
  );
}

/** The picked image as a small tile (empty tile when there is none), with a remove button. */
function ImageThumb({ url, alt, wide, onRemove, removeLabel }: { url: string; alt: string; wide: boolean; onRemove: () => void; removeLabel: string }) {
  // Remember which link failed to load, so a new link gets a fresh try
  const [brokenUrl, setBrokenUrl] = useState('');
  const broken = brokenUrl === url;
  return (
    <div className={`set-thumb ${wide ? 'set-thumb-wide' : ''}`}>
      {url && !broken ? <img src={url} alt={alt} onError={() => setBrokenUrl(url)} /> : <ImageIcon size={22} aria-hidden="true" />}
      {url && (
        <button type="button" className="set-thumb-remove" onClick={onRemove} title={removeLabel} aria-label={removeLabel}>
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );
}
