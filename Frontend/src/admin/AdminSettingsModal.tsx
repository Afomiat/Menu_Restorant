import { type ReactNode, useState, useEffect, useRef } from 'react';
import { BusyButton } from './Loading';
import { t } from '../i18n/en';
import Select from './Select';
import { X, Settings, RefreshCw, Image as ImageIcon, UploadCloud, Loader2, Trash2, Store, Palette, Bell, Clock } from 'lucide-react';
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
  /** Live preview callback so changing colors in Settings updates the page immediately. */
  onPreviewColors?: (colors: { primary: string; secondary: string } | null) => void;
  /** Pro restaurants also set prep and reminder times here. */
  showProTimings?: boolean;
  onTimingsSaved?: (settings: TenantSettings) => void;
  /** Browser sound alert enabler placed in Settings. */
  bell?: { enabled: boolean; enable: () => Promise<boolean> | boolean; disable?: () => void };
  /** Shown as its own dashboard page instead of a dialog: no Cancel, and it stays open after saving. */
  asPage?: boolean;
  /** Omit the inner page title when the dashboard top bar already shows it. */
  hideTitle?: boolean;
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

const DEFAULT_PRIMARY_COLOR = '#FF5C60';
const DEFAULT_SECONDARY_COLOR = '#FF7B3D';

function isHexColor(value: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim());
}

export default function AdminSettingsModal({
  isOpen,
  meta,
  onClose,
  onSave,
  onPreviewColors,
  showProTimings = false,
  onTimingsSaved,
  onResetToDefault,
  bell,
  asPage = false,
  hideTitle = false,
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
  const [primaryColor, setPrimaryColor] = useState(DEFAULT_PRIMARY_COLOR);
  const [secondaryColor, setSecondaryColor] = useState(DEFAULT_SECONDARY_COLOR);
  const [logoUrl, setLogoUrl] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isUploadingHero, setIsUploadingHero] = useState(false);
  const [heroUploadError, setHeroUploadError] = useState<string | null>(null);
  const heroFileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<'restaurant' | 'appearance' | 'notifications' | 'timings'>('restaurant');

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
      setPrimaryColor(meta.colors?.primary || meta.theme?.primary || DEFAULT_PRIMARY_COLOR);
      setSecondaryColor(meta.colors?.secondary || meta.theme?.secondary || DEFAULT_SECONDARY_COLOR);
      setLogoUrl(meta.logoUrl || '');
      setOpeningHours(meta.openingHours || '');
      onPreviewColors?.(null);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, meta, onPreviewColors]);

  useEffect(() => {
    if (!isOpen || !meta) return;
    setPrimaryColor(meta.colors?.primary || meta.theme?.primary || DEFAULT_PRIMARY_COLOR);
    setSecondaryColor(meta.colors?.secondary || meta.theme?.secondary || DEFAULT_SECONDARY_COLOR);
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
        secondary: secondaryColor,
      },
      theme: {
        ...meta.theme,
        primary: primaryColor,
        secondary: secondaryColor,
      },
    };

    onPreviewColors?.(null);
    onSave(updatedMeta);
    if (!asPage) onClose();
  };

  const handlePrimaryColorChange = (next: string) => {
    setPrimaryColor(next);
    if (isHexColor(next) && isHexColor(secondaryColor)) {
      onPreviewColors?.({ primary: next.trim(), secondary: secondaryColor.trim() });
    }
  };

  const handleSecondaryColorChange = (next: string) => {
    setSecondaryColor(next);
    if (isHexColor(primaryColor) && isHexColor(next)) {
      onPreviewColors?.({ primary: primaryColor.trim(), secondary: next.trim() });
    }
  };

  const handleResetColors = () => {
    setPrimaryColor(DEFAULT_PRIMARY_COLOR);
    setSecondaryColor(DEFAULT_SECONDARY_COLOR);
    onPreviewColors?.({ primary: DEFAULT_PRIMARY_COLOR, secondary: DEFAULT_SECONDARY_COLOR });
  };

  const renderColorInput = (
    value: string,
    fallback: string,
    onChange: (next: string) => void,
    pickerLabel: string,
    codeLabel: string,
  ) => (
    <div className="set-color">
      <input
        type="color"
        aria-label={pickerLabel}
        value={isHexColor(value) && value.trim().length === 7 ? value.trim() : fallback}
        onChange={(e) => onChange(e.target.value)}
      />
      <input
        type="text"
        className="admin-input-control"
        aria-label={codeLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );

  const pageTabs: { id: 'restaurant' | 'appearance' | 'notifications' | 'timings'; label: string; Icon: typeof Store }[] = [
    { id: 'restaurant', label: 'Restaurant', Icon: Store },
    { id: 'appearance', label: 'Appearance', Icon: Palette },
    ...(bell ? [{ id: 'notifications' as const, label: 'Notifications', Icon: Bell }] : []),
    ...(showProTimings ? [{ id: 'timings' as const, label: 'Timings', Icon: Clock }] : []),
  ];

  const renderSoundSwitch = () => (
    <button
      type="button"
      role="switch"
      aria-checked={bell!.enabled}
      aria-label={bell!.enabled ? t.settings.soundReady : t.kitchen.enableSound}
      className={`set-toggle ${bell!.enabled ? 'is-on' : ''}`}
      onClick={() => (bell!.enabled ? bell!.disable?.() : bell!.enable())}
    >
      <span className="set-toggle-thumb" aria-hidden="true" />
    </button>
  );

  const frame = (content: ReactNode) =>
    asPage ? (
      <section className="admin-kitchen-page-view set-page-shell" aria-label={t.settings.pageTitle}>
        {content}
      </section>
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
              <Settings size={20} color="var(--admin-secondary)" />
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

  if (asPage) {
    const tabsEl = (
      <div className="set-tabs" role="tablist" aria-label={t.settings.pageTitle}>
        {pageTabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`set-tab ${activeTab === id ? 'is-active' : ''}`}
            onClick={() => setActiveTab(id)}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    );
    const saveBtnEl = (
      <BusyButton type="submit" className="admin-save-pill-btn set-top-save" busy={isUploading || isSavingTimings}>
        {isUploading ? 'Uploading...' : isSavingTimings ? 'Saving...' : 'Save Settings'}
      </BusyButton>
    );
    return frame(
      <form onSubmit={handleSubmit} className="set-page-form">
        {hideTitle ? (
          <div className="set-tabs-bar">
            {tabsEl}
            {saveBtnEl}
          </div>
        ) : (
          <>
            <div className="set-page-top">
              <h1 className="admin-top-title" style={{ margin: 0 }}>{t.settings.pageTitle}</h1>
              {saveBtnEl}
            </div>
            {tabsEl}
          </>
        )}

        <div className="set-tab-panels">
          <div role="tabpanel" hidden={activeTab !== 'restaurant'} className="set-panel-stack">
            <section className="set-section" aria-label={t.settings.groupRestaurant}>
              <div className="set-section-head">
                <h2 className="set-section-title">{t.settings.groupRestaurant}</h2>
                <p className="set-section-hint">{t.settings.hintRestaurant}</p>
              </div>
              <div className="set-hrows">
                <div className="set-hrow">
                  <label className="set-hlabel" htmlFor="set-name">Restaurant Name *</label>
                  <div className="set-hcontrol">
                    <input
                      id="set-name"
                      type="text"
                      required
                      className="admin-input-control"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Breath, Aura, Luna"
                      disabled={isLiveMenu}
                    />
                  </div>
                </div>
                <div className="set-hrow">
                  <label className="set-hlabel" htmlFor="set-tagline">Tagline / Cuisine Subtitle</label>
                  <div className="set-hcontrol">
                    <input
                      id="set-tagline"
                      type="text"
                      className="admin-input-control"
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                      placeholder="e.g. Modern Dining & Lounge"
                    />
                  </div>
                </div>
                <div className="set-hrow">
                  <span className="set-hlabel">Menu Currency *</span>
                  <div className="set-hcontrol">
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
                    <p className="set-hhelp">
                      {isLiveMenu
                        ? 'Restaurant name and currency are managed by the platform administrator.'
                        : 'Selected currency will apply everywhere across dishes, cart drawer, and live customer menus.'}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section className="set-section" aria-label={t.settings.groupPlace}>
              <div className="set-section-head">
                <h2 className="set-section-title">{t.settings.groupPlace}</h2>
                <p className="set-section-hint">{t.settings.hintPlace}</p>
              </div>
              <div className="set-hrows">
                <div className="set-hrow">
                  <label className="set-hlabel" htmlFor="set-address">Delivery Address / Location</label>
                  <div className="set-hcontrol">
                    <input
                      id="set-address"
                      type="text"
                      className="admin-input-control"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="e.g. Bole Road, near Edna Mall, Addis Ababa"
                    />
                  </div>
                </div>
                <div className="set-hrow">
                  <label className="set-hlabel" htmlFor="set-hours">Opening Hours</label>
                  <div className="set-hcontrol">
                    <input
                      id="set-hours"
                      type="text"
                      className="admin-input-control"
                      value={openingHours}
                      onChange={(e) => setOpeningHours(e.target.value)}
                      placeholder="e.g. Daily 11:00 AM – 10:00 PM"
                    />
                  </div>
                </div>
              </div>
            </section>

            {!isLiveMenu && (
              <section className="set-section" aria-label="Reset Menu">
                <div className="set-hrows">
                  <div className="set-hrow">
                    <div>
                      <div className="set-hlabel" style={{ color: '#9f1239' }}>Reset Menu to JSON File</div>
                      <p className="set-hhelp" style={{ color: '#be123c' }}>Discards local changes and reloads original data from disk.</p>
                    </div>
                    <div className="set-hcontrol">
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
                  </div>
                </div>
              </section>
            )}
          </div>

          <div role="tabpanel" hidden={activeTab !== 'appearance'} className="set-panel-stack">
            <section className="set-section" aria-label={t.settings.groupBrand}>
              <div className="set-section-head">
                <h2 className="set-section-title">{t.settings.groupBrand}</h2>
                <p className="set-section-hint">{t.settings.hintBrand}</p>
              </div>
              <div className="set-hrows">
                <div className="set-hrow">
                  <span className="set-hlabel">Restaurant Logo</span>
                  <div className="set-hcontrol">
                    <div className="set-inline-media">
                      <ImageThumb url={logoUrl} alt="Logo preview" wide={false} onRemove={() => setLogoUrl('')} removeLabel="Remove logo" />
                      {logoUrl && (
                        <button type="button" className="set-text-btn" onClick={() => setLogoUrl('')}>
                          Delete
                        </button>
                      )}
                      <button
                        type="button"
                        className="set-text-btn is-accent"
                        disabled={isUploadingLogo}
                        onClick={() => logoFileInputRef.current?.click()}
                      >
                        {isUploadingLogo ? 'Uploading...' : 'Update'}
                      </button>
                      <input
                        ref={logoFileInputRef}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={handleLogoFileUpload}
                      />
                    </div>
                    <input
                      type="text"
                      className="admin-input-control"
                      style={{ marginTop: '10px' }}
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder="Logo image URL (PNG or SVG)"
                    />
                    {logoUploadError && <p className="set-herror">{logoUploadError}</p>}
                  </div>
                </div>

                <div className="set-hrow">
                  <span className="set-hlabel">Hero Banner Image</span>
                  <div className="set-hcontrol">
                    <div className="set-inline-media">
                      <ImageThumb url={heroImageUrl} alt="Hero banner preview" wide onRemove={() => setHeroImageUrl('')} removeLabel="Remove image" />
                      {heroImageUrl && (
                        <button type="button" className="set-text-btn" onClick={() => setHeroImageUrl('')}>
                          Delete
                        </button>
                      )}
                      <button
                        type="button"
                        className="set-text-btn is-accent"
                        disabled={isUploadingHero}
                        onClick={() => heroFileInputRef.current?.click()}
                      >
                        {isUploadingHero ? 'Uploading...' : 'Update'}
                      </button>
                      <input
                        ref={heroFileInputRef}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={handleHeroFileUpload}
                      />
                    </div>
                    <input
                      type="text"
                      className="admin-input-control"
                      style={{ marginTop: '10px' }}
                      value={heroImageUrl}
                      onChange={(e) => setHeroImageUrl(e.target.value)}
                      placeholder="Image link, or use Update"
                    />
                    <p className="set-hhelp">Shown at the top of the customer menu, with a diagonal cut.</p>
                    {heroUploadError && <p className="set-herror">{heroUploadError}</p>}
                  </div>
                </div>

                <div className="set-hrow">
                  <span className="set-hlabel">Brand Primary Color</span>
                  <div className="set-hcontrol">
                    {renderColorInput(primaryColor, DEFAULT_PRIMARY_COLOR, handlePrimaryColorChange, 'Pick a colour', 'Colour code')}
                  </div>
                </div>

                <div className="set-hrow">
                  <span className="set-hlabel">Brand Secondary Color</span>
                  <div className="set-hcontrol">
                    {renderColorInput(secondaryColor, DEFAULT_SECONDARY_COLOR, handleSecondaryColorChange, 'Pick a secondary colour', 'Secondary colour code')}
                    {(primaryColor !== DEFAULT_PRIMARY_COLOR || secondaryColor !== DEFAULT_SECONDARY_COLOR) && (
                      <button
                        type="button"
                        className="set-text-btn is-accent"
                        style={{ marginTop: '8px' }}
                        onClick={handleResetColors}
                      >
                        Reset to default colors
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {bell && (
            <div role="tabpanel" hidden={activeTab !== 'notifications'} className="set-panel-stack">
              <section className="set-section" aria-label={t.settings.groupSound}>
                <div className="set-section-head">
                  <h2 className="set-section-title">{t.settings.groupSound}</h2>
                  <p className="set-section-hint">{t.settings.hintSound}</p>
                </div>
                <div className="set-hrows">
                  <div className="set-hrow">
                    <span className="set-hlabel">{bell.enabled ? t.settings.soundReady : t.kitchen.enableSound}</span>
                    <div className="set-hcontrol">
                      {renderSoundSwitch()}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {showProTimings && (
            <div role="tabpanel" hidden={activeTab !== 'timings'} className="set-panel-stack">
              <section className="set-section" aria-label={t.settings.proTitle}>
                <div className="set-section-head">
                  <h2 className="set-section-title">{t.settings.proTitle}</h2>
                  <p className="set-section-hint">{t.settings.hintTimings}</p>
                </div>
                <div className="set-hrows">
                  <ProTimingsSection ref={timingsRef} onSaved={onTimingsSaved} plain />
                </div>
              </section>
            </div>
          )}
        </div>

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
      </form>
    );
  }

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

            {/* Primary & Secondary Brand Colors */}
            <div>
              <label className="admin-input-label">
                Brand Primary Color
              </label>
              {renderColorInput(primaryColor, DEFAULT_PRIMARY_COLOR, handlePrimaryColorChange, 'Pick a colour', 'Colour code')}
            </div>

            <div>
              <label className="admin-input-label">
                Brand Secondary Color
              </label>
              {renderColorInput(secondaryColor, DEFAULT_SECONDARY_COLOR, handleSecondaryColorChange, 'Pick a secondary colour', 'Secondary colour code')}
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
            {bell && (
              <SettingsGroup page={asPage} title={t.settings.groupSound} hint={t.settings.hintSound}>
                <div className="set-sound-row">
                  <div className="set-sound-info">
                    <span className="set-sound-title">
                      {bell.enabled ? t.settings.soundReady : t.kitchen.enableSound}
                    </span>
                  </div>
                  {renderSoundSwitch()}
                </div>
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
