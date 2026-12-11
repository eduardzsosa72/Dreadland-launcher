import { useState, useRef, useEffect } from 'react';
import { useI18n } from '../../context/I18nContext';
import { ICONS } from '../../constants/icons';
import { Icon } from '../common/CommonComponents';
import { MINECRAFT_INSTANCE_ICONS, getInstanceIconSrc } from '../../constants/instanceIcons';
import { api } from '../../api';

export function InstanceModal({
  mode = 'create', // 'create' | 'edit'
  instance = null,
  availableVersions = [],
  installTargets = null,
  onCatalogLoaded,
  systemTotalRam = 8,
  onClose,
  onSave,
}) {
  const { t } = useI18n();
  const fileInputRef = useRef(null);

  const detectLoader = (verId) => {
    if (!verId) return 'vanilla';
    const lower = verId.toLowerCase();
    if (lower.includes('fabric')) return 'fabric';
    if (lower.includes('neoforge')) return 'neoforge';
    if (lower.includes('forge')) return 'forge';
    if (lower.includes('quilt')) return 'quilt';
    return 'vanilla';
  };

  // Version choice: "i:<id>" = already installed, "d:<game version>" = download when saving
  const initialVersion = instance?.version || availableVersions[0]?.id || '';
  const [name, setName] = useState(instance?.name || '');
  const [selection, setSelection] = useState(initialVersion ? `i:${initialVersion}` : '');
  const [loader, setLoader] = useState(instance?.loader || detectLoader(initialVersion));
  const [loaderVersion, setLoaderVersion] = useState('');
  const [icon, setIcon] = useState(instance?.icon || 'grass_block');
  const [customIconData, setCustomIconData] = useState(
    instance?.icon && (instance.icon === 'custom' || instance.icon.startsWith('data:image/'))
      ? instance.icon
      : null
  );
  const [ram, setRam] = useState(instance?.ram || 4);
  const [jvmArguments, setJvmArguments] = useState(instance?.jvmArguments || '');
  const [javaPath, setJavaPath] = useState(instance?.javaPath || '');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Versions for the chosen loader: the installed ones first, then everything downloadable
  const catalogTarget = installTargets?.[loader === 'vanilla' ? 'minecraft' : loader] || {};
  const downloadable = (loader === 'vanilla' ? catalogTarget.versions : catalogTarget.gameVersions) || [];
  const installedForLoader = availableVersions.filter(v => detectLoader(v.id) === loader);
  const options = [
    ...installedForLoader.map(v => `i:${v.id}`),
    ...downloadable.map(v => `d:${v}`),
  ];
  // Keep the current choice while it is valid for this loader, otherwise take the first one
  const effectiveSelection = options.includes(selection) ? selection : (options[0] || selection);
  const isDownload = effectiveSelection.startsWith('d:');
  const gameVersion = effectiveSelection.slice(2);
  const loaderOptions = isDownload && loader !== 'vanilla' ? (catalogTarget.loadersByGameVersion?.[gameVersion] || []) : [];
  const effectiveLoaderVersion = loaderOptions.includes(loaderVersion) ? loaderVersion : (loaderOptions[0] || '');
  const catalogMissing = downloadable.length === 0;

  // The version catalog may not be loaded yet (it is fetched on start); ask for it once
  const [catalogLoading, setCatalogLoading] = useState(catalogMissing);
  useEffect(() => {
    if (!catalogMissing) return undefined;
    let active = true;
    api.game.getCatalog({})
      .then(catalog => { if (active && catalog) onCatalogLoaded?.(catalog); })
      .catch(() => { })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
    // Only on open: a catalog that is still empty afterwards will not appear by retrying
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePickCustomImage = async () => {
    // Desktop app: native file picker. Browser dev mode: hidden <input type="file">
    if (api.isDesktop) {
      try {
        const res = await api.instances.pickImage();
        if (!res?.canceled && res?.dataUri) {
          setCustomIconData(res.dataUri);
          setIcon('custom');
        }
        return;
      } catch (err) {
        console.warn('Native dialog error, falling back to file input:', err);
      }
    }
    // Fallback only if native picker is not available or throws
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUri = event.target?.result;
      if (dataUri && typeof dataUri === 'string') {
        setCustomIconData(dataUri);
        setIcon('custom');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveCustomIcon = () => {
    setCustomIconData(null);
    setIcon('grass_block');
  };

  const canSubmit = Boolean(name.trim()) && Boolean(gameVersion) && (!isDownload || loader === 'vanilla' || Boolean(effectiveLoaderVersion));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    onSave({
      id: instance?.id,
      name: name.trim(),
      // A downloaded version gets its real id once installed (see App.handleSaveInstance)
      version: isDownload ? '' : gameVersion,
      install: isDownload
        ? (loader === 'vanilla'
          ? { type: 'minecraft', version: gameVersion }
          : { type: loader, gameVersion, loaderVersion: effectiveLoaderVersion })
        : null,
      loader,
      icon,
      customIconData: icon === 'custom' ? customIconData : null,
      ram: Number(ram) || 4,
      jvmArguments: jvmArguments.trim(),
      javaPath: javaPath.trim(),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 540 }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          style={{ display: 'none' }}
          onChange={handleFileInputChange}
        />
        <div className="modal-title">
          {mode === 'edit'
            ? t('instances.editTitle')
            : t('instances.createTitle')}
        </div>
        <div className="modal-subtitle">
          {mode === 'edit'
            ? t('instances.editSubtitle')
            : t('instances.createSubtitle')}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Nombre */}
          <div className="modal-field" style={{ margin: 0 }}>
            <label className="modal-label">
              <span>{t('instances.nameLabel')}</span>
              <span style={{ color: 'var(--accent)', fontSize: 10 }}>{t('common.required')}</span>
            </label>
            <input
              className="modal-input"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={t('instances.namePlaceholder')}
              autoFocus
            />
          </div>

          {/* Selector de Icono de Bloques / Items de Minecraft */}
          <div className="modal-field" style={{ margin: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <label className="modal-label" style={{ margin: 0 }}>
                <span>{t('instances.iconLabel')}</span>
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePickCustomImage}
                style={{ padding: '4px 10px', fontSize: 11, gap: 5 }}
              >
                <Icon d={ICONS.download} size={12} />
                <span>{t('instances.chooseCustomIcon')}</span>
              </button>
            </div>

            {/* Custom Icon Preview if active */}
            {customIconData && icon === 'custom' && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 12px',
                background: 'rgba(74, 158, 255, 0.1)',
                border: '1px solid var(--accent)',
                borderRadius: 8,
                marginBottom: 10
              }}>
                <img
                  src={customIconData}
                  alt="Custom icon"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 6,
                    objectFit: 'cover',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.2)'
                  }}
                />
                <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--text-main)', fontWeight: 600 }}>
                  {t('instances.chooseCustomIcon')}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleRemoveCustomIcon}
                  style={{ padding: '5px 8px', fontSize: 11, color: 'var(--danger)' }}
                  title={t('instances.removeCustomIcon')}
                >
                  <Icon d={ICONS.trash} size={12} />
                </button>
              </div>
            )}

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(44px, 1fr))',
              gap: 8,
              maxHeight: 140,
              overflowY: 'auto',
              padding: '6px',
              background: 'rgba(0, 0, 0, 0.25)',
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.08)'
            }}>
              {/* If custom icon exists, render it as selectable first item */}
              {customIconData && (
                <button
                  type="button"
                  onClick={() => setIcon('custom')}
                  title="Custom Icon"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 8,
                    border: icon === 'custom' ? '2px solid var(--accent)' : '1px solid rgba(255,255,255,0.06)',
                    background: icon === 'custom' ? 'rgba(74, 158, 255, 0.2)' : 'rgba(255,255,255,0.03)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 4,
                    transition: 'all 0.1s ease',
                    boxShadow: icon === 'custom' ? '0 0 10px rgba(74, 158, 255, 0.35)' : 'none'
                  }}
                >
                  <img
                    src={customIconData}
                    alt="Custom"
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 4,
                      objectFit: 'cover'
                    }}
                  />
                </button>
              )}
              {MINECRAFT_INSTANCE_ICONS.map(item => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => {
                    setIcon(item.id);
                  }}
                  title={item.name}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 8,
                    border: icon === item.id ? '2px solid var(--accent)' : '1px solid rgba(255,255,255,0.06)',
                    background: icon === item.id ? 'rgba(74, 158, 255, 0.2)' : 'rgba(255,255,255,0.03)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 6,
                    transition: 'all 0.1s ease',
                    boxShadow: icon === item.id ? '0 0 10px rgba(74, 158, 255, 0.35)' : 'none'
                  }}
                >
                  <img
                    src={item.src}
                    alt={item.name}
                    style={{
                      width: 28,
                      height: 28,
                      imageRendering: 'pixelated',
                      objectFit: 'contain'
                    }}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Modloader, versión y versión del loader */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="modal-field" style={{ margin: 0 }}>
              <label className="modal-label">
                <span>{t('instances.loaderLabel')}</span>
              </label>
              <select className="modal-select" value={loader} onChange={e => setLoader(e.target.value)}>
                <option value="vanilla">Vanilla</option>
                <option value="fabric">Fabric</option>
                <option value="forge">Forge</option>
                <option value="neoforge">NeoForge</option>
                <option value="quilt">Quilt</option>
              </select>
            </div>

            <div className="modal-field" style={{ margin: 0 }}>
              <label className="modal-label">
                <span>{t('instances.versionLabel')}</span>
              </label>
              {options.length > 0 ? (
                <select className="modal-select" value={effectiveSelection} onChange={e => setSelection(e.target.value)}>
                  {installedForLoader.length > 0 && (
                    <optgroup label={t('instances.installedGroup')}>
                      {installedForLoader.map(v => (
                        <option key={`i:${v.id}`} value={`i:${v.id}`}>{v.label || v.id}</option>
                      ))}
                    </optgroup>
                  )}
                  {downloadable.length > 0 && (
                    <optgroup label={t('instances.downloadGroup')}>
                      {downloadable.map(v => (
                        <option key={`d:${v}`} value={`d:${v}`}>{v}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              ) : (
                <div className="modal-input" style={{ display: 'flex', alignItems: 'center', minHeight: 34, color: 'var(--text-muted)' }}>
                  {catalogLoading ? t('install.loadingVersions') : t('install.noVersionsAvailable')}
                </div>
              )}
            </div>
          </div>

          {isDownload && loader !== 'vanilla' && (
            <div className="modal-field" style={{ margin: 0 }}>
              <label className="modal-label">
                <span>{loader === 'forge' ? t('install.forgeRelease') : t('install.loader')}</span>
              </label>
              {loaderOptions.length > 0 ? (
                <select className="modal-select" value={effectiveLoaderVersion} onChange={e => setLoaderVersion(e.target.value)}>
                  {loaderOptions.map(v => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <div className="modal-input" style={{ display: 'flex', alignItems: 'center', minHeight: 34, color: 'var(--text-muted)' }}>
                  {t('install.noLoadersAvailable')}
                </div>
              )}
            </div>
          )}

          {isDownload && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: -4 }}>
              {t('instances.downloadNote')}
            </div>
          )}

          {/* RAM Asignada */}
          <div className="modal-field" style={{ margin: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-main)' }}>
                {t('instances.allocatedRam', { ram })}
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {systemTotalRam ? t('instances.systemRam', { total: systemTotalRam }) : ''}
              </span>
            </div>
            <input
              type="range"
              min="2"
              max={systemTotalRam ? Math.max(8, systemTotalRam) : 16}
              step="1"
              value={ram}
              onChange={e => setRam(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--accent)' }}
            />
          </div>

          {/* Toggle de opciones avanzadas */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--accent)',
                fontSize: 12,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: 0
              }}
            >
              <Icon d={showAdvanced ? ICONS.chevronUp : ICONS.chevronDown} size={14} />
              <span>{showAdvanced ? t('instances.hideAdvanced') : t('instances.showAdvanced')}</span>
            </button>

            {showAdvanced && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="modal-field" style={{ margin: 0 }}>
                  <label className="modal-label">
                    <span>{t('instances.jvmArgs')}</span>
                  </label>
                  <input
                    className="modal-input"
                    value={jvmArguments}
                    onChange={e => setJvmArguments(e.target.value)}
                    placeholder={t('instances.jvmArgsPlaceholder')}
                  />
                </div>

                <div className="modal-field" style={{ margin: 0 }}>
                  <label className="modal-label">
                    <span>{t('instances.javaPath')}</span>
                  </label>
                  <input
                    className="modal-input"
                    value={javaPath}
                    onChange={e => setJavaPath(e.target.value)}
                    placeholder={t('instances.javaPathPlaceholder')}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Botones de acción */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              {t('common.cancel') || t('accountModal.close')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
              {mode === 'edit'
                ? t('common.save')
                : t('instances.createSubmit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
