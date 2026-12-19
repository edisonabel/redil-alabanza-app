import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  Mail,
  RotateCcw,
  Send,
  Smartphone,
} from 'lucide-react';

const initialForm = {
  title: '',
  body: '',
  url: '',
  mode: 'multicanal',
};

const WIZARD_STEPS = [
  { label: 'Contenido', description: 'Escribe la alerta' },
  { label: 'Canales', description: 'Elige cómo enviarla' },
  { label: 'Revisar', description: 'Confirma el envío' },
];

const DELIVERY_MODES = [
  {
    value: 'multicanal',
    label: 'Multicanal',
    description: 'Campanita, correo y push',
    badge: '3 canales',
    icon: Bell,
  },
  {
    value: 'in_app',
    label: 'Campanita',
    description: 'Solo dentro de la aplicación',
    badge: '1 canal',
    icon: Bell,
  },
  {
    value: 'email',
    label: 'Correo',
    description: 'Solo correo electrónico',
    badge: '1 canal',
    icon: Mail,
  },
  {
    value: 'push',
    label: 'Push',
    description: 'Solo dispositivos suscritos',
    badge: '1 canal',
    icon: Smartphone,
  },
];

const isValidDestination = (value) => {
  const normalized = String(value || '').trim();
  if (!normalized) return true;
  if (normalized.startsWith('/') && !normalized.startsWith('//')) return true;

  try {
    const parsed = new URL(normalized);
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
};

const channelMetric = (label, value) => (
  <div className="relative flex min-h-[48px] items-center justify-between gap-3 px-4 py-2.5 [&:not(:first-child)]:before:absolute [&:not(:first-child)]:before:left-4 [&:not(:first-child)]:before:right-0 [&:not(:first-child)]:before:top-0 [&:not(:first-child)]:before:h-px [&:not(:first-child)]:before:bg-[#E5E8EE] dark:[&:not(:first-child)]:before:bg-white/10">
    <span className="text-[16px] text-content">{label}</span>
    <span className="text-[16px] tabular-nums text-content-muted">{value}</span>
  </div>
);

export default function PanelAdminPush({ isAdmin = false }) {
  const [form, setForm] = useState(initialForm);
  const [currentStep, setCurrentStep] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [completed, setCompleted] = useState(false);
  const sectionRef = useRef(null);
  const panelHeadingRef = useRef(null);

  const selectedMode = useMemo(
    () => DELIVERY_MODES.find((option) => option.value === form.mode) || DELIVERY_MODES[0],
    [form.mode],
  );
  const destinationIsValid = useMemo(() => isValidDestination(form.url), [form.url]);
  const contentIsReady = Boolean(
    form.title.trim() && form.body.trim() && destinationIsValid,
  );
  const canSubmit = contentIsReady && !isSending && !completed;

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const section = sectionRef.current;
    const settingsPanel = section?.closest('.settings-wizard-step');

    if (window.matchMedia('(max-width: 639px)').matches) {
      section?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    } else {
      settingsPanel?.scrollTo({
        top: 0,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    }

    panelHeadingRef.current?.focus({ preventScroll: true });
  }, [currentStep]);

  if (!isAdmin) return null;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    if (feedback) setFeedback(null);
  };

  const goToStep = (nextStep) => {
    if (nextStep > 0 && !contentIsReady) return;
    setCurrentStep(Math.max(0, Math.min(WIZARD_STEPS.length - 1, nextStep)));
  };

  const resetWizard = () => {
    setForm(initialForm);
    setFeedback(null);
    setCompleted(false);
    setCurrentStep(0);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (currentStep !== 2 || !canSubmit) return;

    setIsSending(true);
    setFeedback(null);

    try {
      const response = await fetch('/api/send-push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          title: form.title.trim(),
          body: form.body.trim(),
          url: form.url.trim() || undefined,
          mode: form.mode,
        }),
      });

      const result = await response.json().catch(() => null);
      const hasChannelReport = Boolean(result?.inApp || result?.email || result?.push);

      if (!response.ok) {
        setFeedback({
          type: 'error',
          title: 'No se pudo completar',
          message: result?.error || 'El motor de alertas respondió con un error.',
          meta: hasChannelReport ? result : null,
        });
        return;
      }

      const isPartial = Boolean(result?.partial || result?.ok === false);
      setFeedback({
        type: isPartial ? 'warning' : 'success',
        title: isPartial ? 'Envío parcial' : 'Alerta procesada',
        message: isPartial
          ? 'Algunos canales no terminaron. Revisa el reporte antes de crear otra alerta.'
          : `Se procesaron ${result?.recipients ?? 0} destinatarios en modo ${selectedMode.label.toLowerCase()}.`,
        meta: result,
      });
      setCompleted(true);
    } catch (error) {
      console.error('Admin push panel: error enviando alerta', error);
      setFeedback({
        type: 'error',
        title: 'Error de red',
        message: 'No fue posible contactar el motor de notificaciones.',
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section ref={sectionRef} className="scroll-mt-20" aria-labelledby="admin-alerts-title">
      <h2 id="admin-alerts-title" className="sr-only">Enviar una alerta al equipo</h2>


      <form onSubmit={handleSubmit} className="mt-1" noValidate>
        <div role="region" aria-labelledby={`admin-alert-step-heading-${currentStep}`}>
          <h3 id={`admin-alert-step-heading-${currentStep}`} ref={panelHeadingRef} tabIndex={-1} className="sr-only">
            {WIZARD_STEPS[currentStep].label}
          </h3>

          {currentStep === 0 && (
            <div>
              <p className="mx-4 mb-1.5 text-[13px] uppercase tracking-[0.02em] text-content-muted">Paso 1 de 3 · Mensaje</p>
              <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#1C1C1E]">
                <label className="flex min-h-[48px] items-center gap-3 px-4">
                  <span className="w-[70px] shrink-0 text-[16px] text-content">Título</span>
                  <input type="text" name="title" value={form.title} onChange={handleChange} maxLength={120} placeholder="Ensayo este jueves" className="w-full bg-transparent text-[16px] text-content outline-none placeholder:text-content-muted/70 h-12" />
                </label>
                <label className="relative flex min-h-[48px] items-center gap-3 px-4">
                  <span aria-hidden="true" className="absolute left-4 right-0 top-0 h-px bg-[#E5E8EE] dark:bg-white/10" />
                  <span className="w-[70px] shrink-0 text-[16px] text-content">Enlace</span>
                  <input
                    type="text"
                    inputMode="url"
                    name="url"
                    value={form.url}
                    onChange={handleChange}
                    maxLength={2048}
                    placeholder="Opcional, ej. /programacion"
                    aria-invalid={!destinationIsValid}
                    aria-describedby={!destinationIsValid ? 'admin-alert-url-error' : undefined}
                    className="w-full bg-transparent text-[16px] text-content outline-none placeholder:text-content-muted/70 h-12"
                  />
                  <Link2 className="h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
                </label>
                <label className="relative block px-4 py-3">
                  <span aria-hidden="true" className="absolute left-4 right-0 top-0 h-px bg-[#E5E8EE] dark:bg-white/10" />
                  <span className="sr-only">Mensaje</span>
                  <textarea
                    name="body"
                    value={form.body}
                    onChange={handleChange}
                    maxLength={1200}
                    placeholder="Músicos, recuerden traer sus partituras y llegar con tiempo."
                    rows={6}
                    className="w-full bg-transparent text-[16px] text-content outline-none placeholder:text-content-muted/70 min-h-36 resize-none leading-relaxed"
                  />
                </label>
              </div>
              {!destinationIsValid
                ? <p id="admin-alert-url-error" className="mx-4 mt-2 text-[13px] font-semibold text-danger">El enlace debe ser una ruta de la app (/programacion) o empezar con http.</p>
                : <p className="mx-4 mt-2 text-[13px] leading-snug text-content-muted">{form.body.length}/1200 caracteres.</p>}
            </div>
          )}

          {currentStep === 1 && (
            <fieldset>
              <legend className="mx-4 mb-1.5 text-[13px] uppercase tracking-[0.02em] text-content-muted">Paso 2 de 3 · Cómo llega</legend>
              <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#1C1C1E]">
                {DELIVERY_MODES.map((option, index) => {
                  const Icon = option.icon;
                  const isSelected = form.mode === option.value;
                  return (
                    <label key={option.value} className="relative flex min-h-[60px] cursor-pointer items-center gap-3 px-4 py-2.5">
                      {index > 0 && <span aria-hidden="true" className="absolute left-[58px] right-0 top-0 h-px bg-[#E5E8EE] dark:bg-white/10" />}
                      <input type="radio" name="mode" value={option.value} checked={isSelected} onChange={handleChange} className="sr-only" />
                      <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px] bg-action text-white">
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] text-content">{option.label}</span>
                        <span className="block text-[13px] leading-snug text-content-muted">{option.description}</span>
                      </span>
                      <Check className={`h-5 w-5 shrink-0 text-action ${isSelected ? '' : 'invisible'}`} aria-hidden="true" />
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          {currentStep === 2 && !completed && (
            <div>
              <p className="mx-4 mb-1.5 text-[13px] uppercase tracking-[0.02em] text-content-muted">Paso 3 de 3 · Así se verá</p>
              <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#1C1C1E]">
                <div className="flex items-start gap-3 px-4 py-3.5">
                  <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px] bg-action text-white">
                    <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[16px] font-semibold leading-snug text-content">{form.title.trim()}</span>
                    <span className="mt-1 block whitespace-pre-line text-[15px] leading-relaxed text-content-muted">{form.body.trim()}</span>
                    {form.url.trim() && <span className="mt-2 block truncate text-[13px] text-action">{form.url.trim()}</span>}
                  </span>
                </div>
                <div className="relative flex min-h-[48px] items-center justify-between gap-3 px-4 py-2.5">
                  <span aria-hidden="true" className="absolute left-4 right-0 top-0 h-px bg-[#E5E8EE] dark:bg-white/10" />
                  <span className="text-[16px] text-content">Llega por</span>
                  <span className="text-[16px] text-content-muted">{selectedMode.label}</span>
                </div>
              </div>
              <p className="mx-4 mt-2 text-[13px] leading-snug text-content-muted">{selectedMode.description}</p>
              <button
                type="submit"
                disabled={!canSubmit}
                className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-5 text-[17px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSending ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" />
                    Enviando…
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Enviar alerta
                  </>
                )}
              </button>
            </div>
          )}

          {currentStep === 2 && completed && feedback?.meta && (
            <div role="status" aria-live="polite">
              <div className="px-4 pb-4 text-center">
                <span className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full text-white ${feedback.type === 'warning' ? 'bg-[#FF9500]' : 'bg-[#34C759]'}`}>
                  <Check className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-3 text-[20px] font-bold text-content">{feedback.title}</p>
                <p className="mt-1 text-[15px] text-content-muted">{feedback.message}</p>
              </div>
              <p className="mx-4 mb-1.5 text-[13px] uppercase tracking-[0.02em] text-content-muted">Enviadas</p>
              <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#1C1C1E]">
                {channelMetric('Campanita', feedback.meta.inApp?.inserted ?? 0)}
                {channelMetric('Correos', feedback.meta.email?.sent ?? 0)}
                {channelMetric('Push', feedback.meta.push?.sent ?? 0)}
                {channelMetric('Personas', feedback.meta.recipients ?? 0)}
              </div>
              <button
                type="button"
                onClick={resetWizard}
                className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#EEF0F4] px-4 text-[17px] font-semibold text-action transition-opacity hover:opacity-90 dark:bg-white/10"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Nueva alerta
              </button>
            </div>
          )}

          {currentStep === 2 && !completed && feedback && (
            <p className="mx-4 mt-3 text-[13px] leading-snug text-danger" role="alert" aria-live="assertive">
              <span className="font-semibold">{feedback.title}.</span> {feedback.message}
            </p>
          )}
        </div>

        {!completed && (
          <div className="mt-5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => goToStep(currentStep - 1)}
              disabled={currentStep === 0 || isSending}
              className="inline-flex h-11 items-center justify-center gap-0.5 px-1 text-[17px] text-action transition-opacity hover:opacity-80 disabled:pointer-events-none disabled:opacity-0"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              Atrás
            </button>
            {currentStep < 2 && (
              <button
                type="button"
                onClick={() => goToStep(currentStep + 1)}
                disabled={!contentIsReady}
                className="inline-flex h-11 items-center justify-center gap-1 rounded-xl bg-action px-5 text-[16px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {currentStep === 0 ? 'Elegir cómo llega' : 'Revisar'}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </form>
    </section>
  );
}
