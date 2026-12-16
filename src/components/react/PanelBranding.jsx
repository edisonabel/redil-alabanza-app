import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

const hexToRgbString = (hex) => {
  let r = 0; let g = 0; let b = 0;
  if (hex.length === 4) {
    r = parseInt(hex[1] + hex[1], 16);
    g = parseInt(hex[2] + hex[2], 16);
    b = parseInt(hex[3] + hex[3], 16);
  } else if (hex.length === 7) {
    r = parseInt(hex[1] + hex[2], 16);
    g = parseInt(hex[3] + hex[4], 16);
    b = parseInt(hex[5] + hex[6], 16);
  }
  return `${r} ${g} ${b}`;
};

const isHexColor = (value) => /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value || '');

const DEFAULT_COLORS = {
  brand: '#14b8a6',
  action: '#14b8a6',
  danger: '#ef4444',
  success: '#22c55e',
  warning: '#f59e0b',
  info: '#3b82f6',
  accent: '#ec4899',
  neutral: '#64748b',
  overlay: '#0f172a',
  rolDir: '#8b5cf6',
  rolLet: '#f59e0b',
  rolBan: '#14b8a6',
  rolVoc: '#a855f7',
};

const BRANDING_TABLE_CANDIDATES = ['configuracion_app', 'configuracion', 'branding_config'];
const LOCAL_BRANDING_KEY = 'branding_config_cache_v1';

const COLOR_FIELDS = [
  { key: 'brand', label: 'Brand (Fondo)', cssVar: '--color-brand' },
  { key: 'action', label: 'Acción (Botones)', cssVar: '--color-action' },
  { key: 'danger', label: 'Danger', cssVar: '--color-danger' },
  { key: 'success', label: 'Success', cssVar: '--color-success' },
  { key: 'warning', label: 'Warning', cssVar: '--color-warning' },
  { key: 'info', label: 'Info', cssVar: '--color-info' },
  { key: 'accent', label: 'Accent', cssVar: '--color-accent' },
  { key: 'neutral', label: 'Neutral', cssVar: '--color-neutral' },
  { key: 'overlay', label: 'Overlay', cssVar: '--color-overlay' },
  { key: 'rolDir', label: 'Rol Dirección', cssVar: '--color-rol-dir' },
  { key: 'rolLet', label: 'Rol Letras', cssVar: '--color-rol-let' },
  { key: 'rolBan', label: 'Rol Banda', cssVar: '--color-rol-ban' },
  { key: 'rolVoc', label: 'Rol Voces', cssVar: '--color-rol-voc' },
];

const COLOR_VAR_MAP = COLOR_FIELDS.reduce((acc, field) => {
  acc[field.key] = field.cssVar;
  return acc;
}, {});

const isTableNotFoundError = (error) => {
  if (!error) return false;
  const message = String(error.message || '').toLowerCase();
  return error.code === 'PGRST205' || message.includes('could not find the table');
};

const getTableFallbackOrder = (preferredTable) => {
  if (!preferredTable) return BRANDING_TABLE_CANDIDATES;
  return [preferredTable, ...BRANDING_TABLE_CANDIDATES.filter((table) => table !== preferredTable)];
};

const applyColorToDom = (key, hexValue) => {
  const cssVar = COLOR_VAR_MAP[key];
  if (!cssVar || !isHexColor(hexValue)) return;
  document.documentElement.style.setProperty(cssVar, hexToRgbString(hexValue));
};

const sanitizeColorConfig = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const next = { ...DEFAULT_COLORS };
  let hasAny = false;

  COLOR_FIELDS.forEach(({ key }) => {
    const candidate = raw[key];
    if (typeof candidate === 'string' && isHexColor(candidate.trim())) {
      next[key] = candidate.trim();
      hasAny = true;
    }
  });

  return hasAny ? next : null;
};

export default function PanelBranding() {
  const [colors, setColors] = useState(DEFAULT_COLORS);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);
  const [isDarkPreview, setIsDarkPreview] = useState(false);
  const [feedbackModal, setFeedbackModal] = useState({
    open: false,
    type: 'success',
    title: '',
    message: '',
  });
  const activeTableRef = useRef(BRANDING_TABLE_CANDIDATES[0]);
  const feedbackTimerRef = useRef(null);

  const showFeedback = (type, title, message) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }

    setFeedbackModal({
      open: true,
      type,
      title,
      message,
    });

    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackModal((prev) => ({ ...prev, open: false }));
    }, 4200);
  };

  const closeFeedback = () => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedbackModal((prev) => ({ ...prev, open: false }));
  };

  useEffect(() => {
    let isMounted = true;

    const loadSavedConfig = async () => {
      setIsLoadingConfig(true);

      let savedColors = null;
      let resolvedTable = null;

      for (const table of getTableFallbackOrder(activeTableRef.current)) {
        const { data, error } = await supabase
          .from(table)
          .select('colores')
          .eq('id', 1)
          .limit(1);

        if (error) {
          if (isTableNotFoundError(error)) continue;
          continue;
        }

        const candidateColors = sanitizeColorConfig(data?.[0]?.colores);
        if (candidateColors) {
          resolvedTable = table;
          savedColors = candidateColors;
          break;
        }
      }

      if (!savedColors) {
        try {
          const localRaw = localStorage.getItem(LOCAL_BRANDING_KEY);
          savedColors = sanitizeColorConfig(localRaw ? JSON.parse(localRaw) : null);
        } catch {
          // no-op
        }
      }

      if (!isMounted) return;

      if (resolvedTable) {
        activeTableRef.current = resolvedTable;
      }

      if (savedColors) {
        setColors(savedColors);
        Object.entries(savedColors).forEach(([key, value]) => {
          applyColorToDom(key, value);
        });
      }

      setIsLoadingConfig(false);
    };

    loadSavedConfig();
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    const syncThemeState = () => {
      setIsDarkPreview(document.documentElement.classList.contains('dark'));
    };
    syncThemeState();
    window.addEventListener('redil:theme-changed', syncThemeState);
    document.addEventListener('astro:page-load', syncThemeState);
    return () => {
      window.removeEventListener('redil:theme-changed', syncThemeState);
      document.removeEventListener('astro:page-load', syncThemeState);
    };
  }, []);

  useEffect(() => () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
  }, []);

  const handleDarkModeToggle = () => {
    setIsDarkPreview((prev) => {
      const nextIsDark = !prev;
      if (window.__REDIL_THEME_MANAGER__?.setTheme) {
        window.__REDIL_THEME_MANAGER__.setTheme(nextIsDark ? 'dark' : 'light');
      } else {
        document.documentElement.classList.toggle('dark', nextIsDark);
        localStorage.setItem('theme', nextIsDark ? 'dark' : 'light');
      }
      return nextIsDark;
    });
  };

  const handleColorChange = (key, hexValue) => {
    setColors((prev) => ({ ...prev, [key]: hexValue }));
    applyColorToDom(key, hexValue);
  };

  const handleSave = async () => {
    setIsSaving(true);

    let savedInTable = null;
    let lastError = null;

    for (const table of getTableFallbackOrder(activeTableRef.current)) {
      const { error } = await supabase
        .from(table)
        .upsert([{ id: 1, colores: colors }], { onConflict: 'id' });

      if (!error) {
        savedInTable = table;
        activeTableRef.current = table;
        break;
      }

      lastError = error;
      if (!isTableNotFoundError(error)) {
        continue;
      }
    }

    if (!savedInTable) {
      try {
        localStorage.setItem(LOCAL_BRANDING_KEY, JSON.stringify(colors));
        showFeedback(
          'warning',
          'Guardado local',
          'Configuración guardada en este dispositivo. Falta crear la tabla de branding en Supabase.',
        );
      } catch {
        const rawError = String(lastError?.message || '');
        const friendlyError = rawError.toLowerCase().includes('no rows returned')
          ? 'Supabase respondió sin filas. Revisa políticas RLS y que exista el registro id = 1.'
          : rawError || 'No se pudo persistir la configuración.';
        showFeedback(
          'error',
          'No se pudo guardar',
          `Error: ${friendlyError}`,
        );
      }
      setIsSaving(false);
      return;
    }

    try {
      localStorage.setItem(LOCAL_BRANDING_KEY, JSON.stringify(colors));
      document.cookie = 'branding_cache_bust=1; path=/; max-age=60; SameSite=Lax';
      await fetch(`${window.location.pathname}?branding_bust=1`, {
        method: 'GET',
        headers: {
          'x-branding-bust': '1',
          'cache-control': 'no-store',
        },
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      // no-op
    }

    showFeedback('success', 'Configuración guardada', 'Los colores se guardaron correctamente.');
    setIsSaving(false);
  };

  const groupClass = 'overflow-hidden rounded-2xl bg-white dark:bg-[#1C1C1E]';
  const labelClass = 'mx-4 mb-1.5 text-[13px] uppercase tracking-[0.02em] text-content-muted';
  const footClass = 'mx-4 mt-2 text-[13px] leading-snug text-content-muted';

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start">
      <section aria-labelledby="branding-colors-title">
        <p id="branding-colors-title" className={labelClass}>Colores de la app</p>
        <div className={groupClass}>
          {COLOR_FIELDS.map((field, index) => (
            <label
              key={field.key}
              className="relative flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2.5"
            >
              {index > 0 && <span aria-hidden="true" className="absolute left-4 right-0 top-0 h-px bg-[#E5E8EE] dark:bg-white/10" />}
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] text-content">{field.label}</span>
                <span className="block font-mono text-[12px] uppercase text-content-muted">{colors[field.key]}</span>
              </span>
              <span className="relative h-8 w-8 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)]" style={{ background: colors[field.key] }}>
                <input
                  type="color"
                  value={colors[field.key]}
                  onChange={(event) => handleColorChange(field.key, event.target.value)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  aria-label={`Color ${field.label}`}
                />
              </span>
            </label>
          ))}
        </div>
        <p className={footClass}>{isLoadingConfig ? 'Cargando los colores guardados…' : 'Toca un color para cambiarlo. Mira cómo queda en la vista previa antes de guardar.'}</p>

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="mt-5 h-12 w-full rounded-xl bg-action px-5 text-[17px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSaving ? 'Guardando…' : 'Guardar colores'}
        </button>
      </section>

      <section aria-labelledby="branding-preview-title" className="lg:sticky lg:top-6">
        <p id="branding-preview-title" className={labelClass}>Vista previa</p>
        <div className={groupClass}>
          <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5">
            <span className="text-[16px] text-content">Ver en modo oscuro</span>
            <button
              type="button"
              role="switch"
              aria-checked={isDarkPreview}
              onClick={handleDarkModeToggle}
              className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${isDarkPreview ? 'bg-[#34C759]' : 'bg-[#E9E9EB] dark:bg-white/20'}`}
            >
              <span className={`absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15)] transition-transform ${isDarkPreview ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
              <span className="sr-only">Ver en modo oscuro</span>
            </button>
          </div>

          <div className="relative space-y-3 px-4 py-4">
            <span aria-hidden="true" className="absolute left-4 right-0 top-0 h-px bg-[#E5E8EE] dark:bg-white/10" />
            <div className="flex flex-wrap gap-2">
              <span className="rounded-xl bg-action px-4 py-2 text-[14px] font-semibold text-white">Principal</span>
              <span className="rounded-xl bg-danger px-4 py-2 text-[14px] font-semibold text-white">Peligro</span>
              <span className="rounded-xl bg-neutral/10 px-4 py-2 text-[14px] font-semibold text-neutral">Cancelar</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-danger/10 px-3 py-1 text-xs font-semibold text-danger">YouTube</span>
              <span className="rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">Acordes</span>
              <span className="rounded-full bg-warning/10 px-3 py-1 text-xs font-semibold text-warning">Voces</span>
              <span className="rounded-full bg-rol-dir/10 px-3 py-1 text-xs font-semibold text-rol-dir">Dirección</span>
              <span className="rounded-full bg-rol-let/10 px-3 py-1 text-xs font-semibold text-rol-let">Letras</span>
              <span className="rounded-full bg-rol-ban/10 px-3 py-1 text-xs font-semibold text-rol-ban">Banda</span>
              <span className="rounded-full bg-rol-voc/10 px-3 py-1 text-xs font-semibold text-rol-voc">Voces</span>
            </div>
          </div>

          <div className="relative px-4 py-4">
            <span aria-hidden="true" className="absolute left-4 right-0 top-0 h-px bg-[#E5E8EE] dark:bg-white/10" />
            <div className="relative h-24 overflow-hidden rounded-xl">
              <div className="absolute inset-0 bg-[url('/icon-512.png')] bg-cover bg-center"></div>
              <div className="absolute inset-0 bg-overlay/65"></div>
              <span className="relative z-10 flex h-full items-end p-3 text-sm font-semibold text-white">Texto sobre una foto</span>
            </div>
          </div>

          <div className="relative flex items-center gap-3 px-4 py-3">
            <span aria-hidden="true" className="absolute left-4 right-0 top-0 h-px bg-[#E5E8EE] dark:bg-white/10" />
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-lg font-bold text-brand">G</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-semibold text-content">Grande y Fuerte</span>
              <span className="block text-[13px] text-content-muted">Miel San Marcos · G · 72 BPM</span>
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-info/10 text-lg font-semibold text-info">+</span>
          </div>
        </div>
        <p className={footClass}>Así se ven botones, etiquetas y una canción con los colores elegidos.</p>
      </section>

      {feedbackModal.open && (
        <div
          className="fixed inset-0 z-[140] bg-overlay/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={closeFeedback}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-border shadow-2xl p-5"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center text-white ${
                    feedbackModal.type === 'error'
                      ? 'bg-danger'
                      : feedbackModal.type === 'warning'
                        ? 'bg-warning'
                        : 'bg-success'
                  }`}
                >
                  {feedbackModal.type === 'error' ? '!' : feedbackModal.type === 'warning' ? '?' : 'OK'}
                </div>
                <div>
                  <h3 className="text-base font-black text-content leading-tight">{feedbackModal.title}</h3>
                  <p className="text-sm text-content-muted mt-1 leading-snug">{feedbackModal.message}</p>
                </div>
              </div>
              <button
                type="button"
                className="w-8 h-8 rounded-lg border border-border text-content-muted hover:text-content hover:bg-background transition-colors"
                onClick={closeFeedback}
                aria-label="Cerrar mensaje"
              >
                x
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
