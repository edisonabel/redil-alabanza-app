import {
  AlertTriangle,
  CheckCircle2,
  Guitar,
  Mic,
  MicOff,
} from 'lucide-react';
import {
  CHROMATIC_NOTE_NAMES,
  detectPitchYin,
  frequencyToPitchReading,
  getScalePitchClasses,
  getSmartTunerScale,
  isPitchClassInScale,
  NOTE_NAMES_ES,
  SMART_TUNER_SCALES,
  type PitchReading,
  type SmartTunerScaleId,
} from '../../utils/smartTuner';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type TunerStatus = 'idle' | 'requesting' | 'listening' | 'error';
type TunerMode = 'voice' | 'instrument';
type WindowWithWebkitAudio = Window & typeof globalThis & {
  webkitAudioContext?: typeof AudioContext;
};

const STORAGE_KEY = 'redil-smart-tuner-settings-v1';
const TUNER_MODE_SETTINGS = {
  voice: {
    analysisIntervalMs: 82,
    centeredCents: 12,
    frequencyHistorySize: 7,
    minClarity: 0.52,
    noteSwitchFrames: 3,
    signalHoldMs: 680,
    detection: {
      minFrequency: 75,
      maxFrequency: 1200,
      minRms: 0.006,
      threshold: 0.18,
    },
  },
  instrument: {
    analysisIntervalMs: 55,
    centeredCents: 5,
    frequencyHistorySize: 4,
    minClarity: 0.62,
    noteSwitchFrames: 1,
    signalHoldMs: 420,
    detection: {
      minFrequency: 65,
      maxFrequency: 1200,
      minRms: 0.01,
      threshold: 0.14,
    },
  },
} as const;

const median = (values: number[]) => {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

const microphoneErrorMessage = (error: unknown) => {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'El micrófono está bloqueado. Permítelo en la configuración del navegador y vuelve a intentar.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No encontramos un micrófono disponible en este dispositivo.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Otro proceso está usando el micrófono. Ciérralo y vuelve a intentar.';
  }
  return 'No pudimos iniciar el afinador. Revisa el permiso del micrófono e inténtalo otra vez.';
};

// Afinaciones de guitarra, de la 6ª a la 1ª cuerda (MIDI: Mi2 = 40).
const GUITAR_TUNINGS = [
  { id: 'standard', label: 'Estándar', short: 'Estándar', strings: [['E', 40], ['A', 45], ['D', 50], ['G', 55], ['B', 59], ['E', 64]] },
  { id: 'half-down', label: 'Medio tono abajo', short: '½ tono', strings: [['E♭', 39], ['A♭', 44], ['D♭', 49], ['G♭', 54], ['B♭', 58], ['E♭', 63]] },
  { id: 'drop-d', label: 'Drop D', short: 'Drop D', strings: [['D', 38], ['A', 45], ['D', 50], ['G', 55], ['B', 59], ['E', 64]] },
  { id: 'drop-c', label: 'Drop C', short: 'Drop C', strings: [['C', 36], ['G', 43], ['C', 48], ['F', 53], ['A', 57], ['D', 62]] },
] as const;
type GuitarTuningId = (typeof GUITAR_TUNINGS)[number]['id'];
const TUNING_STORAGE_KEY = 'redil:afinador-afinacion';

let referenceCtx: AudioContext | null = null;
// Nota de referencia con sonido de cuerda pulsada. Lleva armónicos para que las cuerdas graves
// se oigan también por el parlante del celular, que casi no reproduce la fundamental.
const playReferenceTone = (midi: number, { micActive = false } = {}) => {
  try {
    // En iPhone el audio de la página se calla con el modo silencio; así suena como música.
    // Con el micrófono abierto no se toca, para no cortar la escucha.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && !micActive && session.type !== 'playback') session.type = 'playback';
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    referenceCtx = referenceCtx || new Ctx();
    if (referenceCtx.state === 'suspended') void referenceCtx.resume();
    const ctx = referenceCtx;
    const now = ctx.currentTime;
    const freq = 440 * 2 ** ((midi - 69) / 12);
    const duration = 3.2;

    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(0.5, now + 0.006);
    out.gain.exponentialRampToValueAtTime(0.18, now + 0.35);
    out.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    // El brillo baja con el tiempo, como una cuerda real.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(Math.min(9000, freq * 14), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(700, freq * 4), now + 1.6);

    filter.connect(out).connect(ctx.destination);
    ([[1, 'sawtooth', 0.55], [2, 'triangle', 0.45], [3, 'sine', 0.3], [4, 'sine', 0.18], [5, 'sine', 0.1]] as const).forEach(([mult, type, level]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq * mult;
      gain.gain.value = level;
      osc.connect(gain).connect(filter);
      osc.start(now);
      osc.stop(now + duration + 0.1);
    });
  } catch {
    // Sin audio del navegador.
  }
};

export default function SmartTuner() {
  const [status, setStatus] = useState<TunerStatus>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [rootPitchClass, setRootPitchClass] = useState(0);
  const [scaleId, setScaleId] = useState<SmartTunerScaleId>('major');
  const [tunerMode, setTunerMode] = useState<TunerMode>('instrument');
  const [tuningId, setTuningId] = useState<GuitarTuningId>('standard');
  const [ringingString, setRingingString] = useState<number | null>(null);
  const ringTimerRef = useRef<number | null>(null);
  const [reading, setReading] = useState<PitchReading | null>(null);
  const [clarity, setClarity] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const sessionRef = useRef(0);
  const lastAnalysisAtRef = useRef(0);
  const lastSignalAtRef = useRef(0);
  const frequencyHistoryRef = useRef<number[]>([]);
  const tunerModeRef = useRef<TunerMode>('instrument');
  const displayedReadingRef = useRef<PitchReading | null>(null);
  const pendingNoteSwitchRef = useRef<{ pitchClass: number; frames: number } | null>(null);

  const selectedScale = useMemo(() => getSmartTunerScale(scaleId), [scaleId]);
  const activeModeSettings = TUNER_MODE_SETTINGS[tunerMode];
  const scalePitchClasses = useMemo(
    () => getScalePitchClasses(rootPitchClass, scaleId),
    [rootPitchClass, scaleId],
  );
  const isInScale = reading
    ? isPitchClassInScale(reading.pitchClass, rootPitchClass, scaleId)
    : null;
  const isCentered = reading
    ? Math.abs(reading.cents) <= activeModeSettings.centeredCents
    : false;
  const centsPosition = reading
    ? Math.max(0, Math.min(100, reading.cents + 50))
    : 50;

  const releaseAudio = useCallback(() => {
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    sourceRef.current?.disconnect();
    analyserRef.current?.disconnect();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    void audioContextRef.current?.close().catch(() => undefined);

    sourceRef.current = null;
    analyserRef.current = null;
    streamRef.current = null;
    audioContextRef.current = null;
    frequencyHistoryRef.current = [];
    displayedReadingRef.current = null;
    pendingNoteSwitchRef.current = null;
    lastAnalysisAtRef.current = 0;
    lastSignalAtRef.current = 0;
  }, []);

  const stopListening = useCallback(() => {
    sessionRef.current += 1;
    releaseAudio();
    setStatus('idle');
    setReading(null);
    setClarity(0);
    setErrorMessage('');
  }, [releaseAudio]);

  const startListening = useCallback(async () => {
    releaseAudio();
    const session = sessionRef.current + 1;
    sessionRef.current = session;
    setStatus('requesting');
    setReading(null);
    setClarity(0);
    setErrorMessage('');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new DOMException('Microphone unavailable', 'NotFoundError');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          autoGainControl: false,
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
        },
        video: false,
      });

      if (sessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const browserWindow = window as WindowWithWebkitAudio;
      const AudioContextConstructor = browserWindow.AudioContext || browserWindow.webkitAudioContext;
      if (!AudioContextConstructor) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error('AudioContext unavailable');
      }

      let audioContext: AudioContext;
      try {
        audioContext = new AudioContextConstructor({ latencyHint: 'interactive' });
      } catch {
        audioContext = new AudioContextConstructor();
      }
      if (audioContext.state === 'suspended') await audioContext.resume();

      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;

      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);

      streamRef.current = stream;
      audioContextRef.current = audioContext;
      sourceRef.current = source;
      analyserRef.current = analyser;
      lastSignalAtRef.current = performance.now();
      setStatus('listening');

      const samples = new Float32Array(analyser.fftSize);
      const analyze = (timestamp: number) => {
        if (sessionRef.current !== session) return;
        animationFrameRef.current = window.requestAnimationFrame(analyze);
        const modeSettings = TUNER_MODE_SETTINGS[tunerModeRef.current];
        if (timestamp - lastAnalysisAtRef.current < modeSettings.analysisIntervalMs) return;
        lastAnalysisAtRef.current = timestamp;

        analyser.getFloatTimeDomainData(samples);
        const detected = detectPitchYin(
          samples,
          audioContext.sampleRate,
          modeSettings.detection,
        );

        if (detected && detected.clarity >= modeSettings.minClarity) {
          const rawReading = frequencyToPitchReading(detected.frequency);
          if (rawReading) {
            const history = frequencyHistoryRef.current;
            const lastFrequency = history[history.length - 1];
            const lastPitch = lastFrequency ? frequencyToPitchReading(lastFrequency) : null;
            if (lastPitch && Math.abs(lastPitch.midiFloat - rawReading.midiFloat) > 0.8) {
              history.length = 0;
            }
            history.push(detected.frequency);
            if (history.length > modeSettings.frequencyHistorySize) history.shift();

            const stableReading = frequencyToPitchReading(median(history));
            if (stableReading) {
              lastSignalAtRef.current = timestamp;
              const displayedReading = displayedReadingRef.current;
              const changesNote = displayedReading
                && displayedReading.pitchClass !== stableReading.pitchClass;

              if (changesNote) {
                const pendingSwitch = pendingNoteSwitchRef.current;
                const nextFrames = pendingSwitch?.pitchClass === stableReading.pitchClass
                  ? pendingSwitch.frames + 1
                  : 1;
                pendingNoteSwitchRef.current = {
                  pitchClass: stableReading.pitchClass,
                  frames: nextFrames,
                };
                if (nextFrames < modeSettings.noteSwitchFrames) return;
              }

              pendingNoteSwitchRef.current = null;
              displayedReadingRef.current = stableReading;
              setReading(stableReading);
              setClarity(detected.clarity);
            }
          }
          return;
        }

        if (timestamp - lastSignalAtRef.current >= modeSettings.signalHoldMs) {
          frequencyHistoryRef.current = [];
          displayedReadingRef.current = null;
          pendingNoteSwitchRef.current = null;
          setReading(null);
          setClarity(0);
        }
      };

      animationFrameRef.current = window.requestAnimationFrame(analyze);
    } catch (error) {
      if (sessionRef.current !== session) return;
      releaseAudio();
      setStatus('error');
      setErrorMessage(microphoneErrorMessage(error));
    }
  }, [releaseAudio]);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
      const savedRoot = Number(saved?.rootPitchClass);
      const savedScale = String(saved?.scaleId || '');
      const savedMode = String(saved?.tunerMode || '');
      if (Number.isInteger(savedRoot) && savedRoot >= 0 && savedRoot <= 11) {
        setRootPitchClass(savedRoot);
      }
      if (SMART_TUNER_SCALES.some((scale) => scale.id === savedScale)) {
        setScaleId(savedScale as SmartTunerScaleId);
      }
      // El afinador abre siempre en Instrumento; la afinación elegida sí se recuerda.
      void savedMode;
      const savedTuning = window.localStorage.getItem(TUNING_STORAGE_KEY);
      if (GUITAR_TUNINGS.some((tuning) => tuning.id === savedTuning)) setTuningId(savedTuning as GuitarTuningId);
    } catch {
      // Los valores predeterminados son una recuperación segura.
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ rootPitchClass, scaleId, tunerMode }),
      );
    } catch {
      // El afinador sigue funcionando aunque el navegador bloquee el almacenamiento.
    }
  }, [rootPitchClass, scaleId, tunerMode]);

  useEffect(() => {
    tunerModeRef.current = tunerMode;
    frequencyHistoryRef.current = [];
    displayedReadingRef.current = null;
    pendingNoteSwitchRef.current = null;
    setReading(null);
    setClarity(0);
  }, [tunerMode]);

  useEffect(() => {
    const releaseOnPageExit = () => {
      sessionRef.current += 1;
      releaseAudio();
    };
    window.addEventListener('pagehide', releaseOnPageExit);
    document.addEventListener('astro:before-swap', releaseOnPageExit);
    return () => {
      window.removeEventListener('pagehide', releaseOnPageExit);
      document.removeEventListener('astro:before-swap', releaseOnPageExit);
      releaseOnPageExit();
    };
  }, [releaseAudio]);

  const noteClasses = reading
    ? isInScale ? 'text-emerald-500' : 'text-rose-500'
    : 'text-[#C7CCD6] dark:text-white/25';

  const guidance = !reading
    ? 'Toca o canta una nota sostenida'
    : !isInScale
      ? tunerMode === 'voice'
        ? `Nota estable fuera de ${CHROMATIC_NOTE_NAMES[rootPitchClass]} ${selectedScale.label}`
        : `Fuera de ${CHROMATIC_NOTE_NAMES[rootPitchClass]} ${selectedScale.label}`
      : isCentered
        ? tunerMode === 'voice' ? 'Voz centrada' : 'Afinado'
        : reading.cents < 0
          ? `${tunerMode === 'voice' ? 'Sube suavemente' : 'Sube'} ${Math.abs(Math.round(reading.cents))} cents`
          : `${tunerMode === 'voice' ? 'Baja suavemente' : 'Baja'} ${Math.abs(Math.round(reading.cents))} cents`;

  const statusLabel = reading
    ? isInScale ? (isCentered ? 'Afinado' : 'En la escala') : 'Fuera de escala'
    : status === 'listening' ? 'Escuchando…' : 'Listo';
  const statusClasses = reading
    ? isInScale
      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
      : 'bg-rose-500/10 text-rose-500'
    : 'bg-[#EEF1F6] text-content-muted dark:bg-white/[0.08]';

  const groupClass = 'overflow-hidden rounded-2xl bg-white dark:bg-[#1C1C1E]';
  const groupLabelClass = 'mb-2 mt-6 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted';
  const rowClass = 'flex min-h-[52px] items-center gap-3 px-4';
  const selectClass = 'min-w-0 appearance-none bg-transparent pr-1 text-right text-[17px] text-content-muted outline-none focus-visible:text-action';

  const modes: Array<{ id: 'voice' | 'instrument'; label: string; Icon: typeof Mic }> = [
    { id: 'instrument', label: 'Instrumento', Icon: Guitar },
    { id: 'voice', label: 'Voz', Icon: Mic },
  ];

  const tuning = GUITAR_TUNINGS.find((item) => item.id === tuningId) || GUITAR_TUNINGS[0];
  const pickTuning = (id: GuitarTuningId) => {
    setTuningId(id);
    try { window.localStorage.setItem(TUNING_STORAGE_KEY, id); } catch { /* sin almacenamiento */ }
  };
  const ringString = (num: number, midi: number) => {
    playReferenceTone(midi, { micActive: status === 'listening' });
    setRingingString(num);
    if (ringTimerRef.current) window.clearTimeout(ringTimerRef.current);
    ringTimerRef.current = window.setTimeout(() => setRingingString(null), 1200);
  };

  return (
    <div className="app-page-width mx-auto w-full max-w-5xl px-4 pb-32 md:px-8 md:pb-16">
      <div className="grid gap-x-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(20rem,0.7fr)]">
        <div>
          <div role="tablist" aria-label="Respuesta del afinador" className="grid h-9 grid-cols-2 gap-0.5 rounded-[10px] bg-[#E3E7EE] p-0.5 dark:bg-white/[0.08]">
            {modes.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tunerMode === id}
                onClick={() => setTunerMode(id)}
                className={`ui-no-press flex items-center justify-center gap-1.5 rounded-lg text-[13px] transition-colors ${
                  tunerMode === id
                    ? '!font-bold bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/[0.16]'
                    : '!font-semibold text-content-muted hover:text-content'
                }`}
              >
                <Icon size={15} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <section className="mt-3.5 rounded-3xl bg-white px-4 pb-6 pt-5 text-center dark:bg-[#1C1C1E]">
            <span className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold ${statusClasses}`}>
              {reading && (isInScale ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />)}
              {statusLabel}
            </span>

            <div className={`mt-1.5 flex items-baseline justify-center transition-colors duration-200 ${noteClasses}`}>
              <span className="text-[112px] font-bold leading-none tracking-[-0.06em]">
                {reading?.noteName || '—'}
              </span>
              {reading && (
                <span className="ml-1 text-[30px] font-semibold tracking-normal text-[#8A94A6]">{reading.octave}</span>
              )}
            </div>
            <p className="mt-1 text-[15px] tabular-nums text-content-muted">
              {reading
                ? `${reading.frequency.toFixed(1)} Hz · ${reading.cents > 0 ? '+' : ''}${Math.round(reading.cents)} cents · ${reading.noteNameEs}`
                : status === 'listening' ? 'Esperando señal' : '\u00A0'}
            </p>
            <p
              className={`mt-1 min-h-6 text-[15px] font-semibold ${
                reading && !isInScale
                  ? 'text-rose-500'
                  : reading && isCentered
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-content'
              }`}
              aria-live="polite"
            >
              {guidance}
            </p>

            <div className="relative mx-auto mt-5 h-14 max-w-md" aria-label={reading ? `${Math.round(reading.cents)} cents` : 'Sin nota detectada'}>
              <div className="absolute left-0 right-0 top-6 h-1 rounded-full bg-[#EEF1F6] dark:bg-white/10">
                <div className="absolute left-1/2 top-[-8px] h-5 w-0.5 -translate-x-1/2 rounded-full bg-content" />
                {[-50, -25, 25, 50].map((mark) => (
                  <span
                    key={mark}
                    className="absolute top-[-3px] h-2.5 w-px bg-content-muted/40"
                    style={{ left: `${mark + 50}%` }}
                  />
                ))}
                {reading && (
                  <span
                    className={`absolute top-1/2 h-9 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left] duration-150 ${
                      isCentered ? 'bg-emerald-500' : isInScale ? 'bg-amber-500' : 'bg-rose-500'
                    }`}
                    style={{ left: `${centsPosition}%` }}
                  />
                )}
              </div>
              <div className="absolute inset-x-0 top-10 flex justify-between text-[12px] tabular-nums text-[#8A94A6]">
                <span>−50</span>
                <span>0</span>
                <span>+50</span>
              </div>
            </div>
          </section>

          <button
            type="button"
            onClick={status === 'listening' ? stopListening : startListening}
            disabled={status === 'requesting'}
            aria-pressed={status === 'listening'}
            className={`mt-4 flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl px-5 text-[17px] !font-semibold text-white transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70 ${
              status === 'listening'
                ? 'bg-[#1C1C1E] hover:bg-black dark:bg-white/[0.16] dark:hover:bg-white/20 focus-visible:ring-content'
                : 'bg-action hover:bg-action/90 focus-visible:ring-action'
            }`}
          >
            {status === 'listening' ? <MicOff size={21} /> : <Mic size={21} />}
            {status === 'requesting'
              ? 'Abriendo micrófono…'
              : status === 'listening'
                ? 'Detener afinador'
                : 'Iniciar afinador'}
          </button>

          {status === 'error' && (
            <div className="mt-3 flex gap-3 rounded-2xl bg-rose-500/10 p-4 text-[15px] leading-5 text-rose-600 dark:text-rose-400" role="alert">
              <AlertTriangle className="mt-0.5 shrink-0" size={18} />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <aside aria-label="Configuración de escala" className="lg:pt-0">
          {tunerMode === 'instrument' && (
            <>
              <p className={`${groupLabelClass} lg:mt-0`}>Afinación</p>
              <div role="radiogroup" aria-label="Afinación" className="grid h-9 grid-cols-4 gap-0.5 rounded-[10px] bg-[#E3E7EE] p-0.5 dark:bg-white/[0.08]">
                {GUITAR_TUNINGS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={item.id === tuning.id}
                    aria-label={item.label}
                    onClick={() => pickTuning(item.id)}
                    className={`ui-no-press truncate whitespace-nowrap rounded-lg px-1 text-[13px] transition-colors ${
                      item.id === tuning.id
                        ? '!font-bold bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/[0.16]'
                        : '!font-semibold text-content-muted'
                    }`}
                  >
                    {item.short}
                  </button>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-6 gap-1.5">
                {tuning.strings.map(([label, midi], index) => {
                  const num = 6 - index;
                  const near = reading ? Math.round(reading.midiFloat) === midi : false;
                  const centered = near && reading ? Math.abs(reading.cents) <= 5 : false;
                  const ringing = ringingString === num;
                  return (
                    <button
                      key={`${tuning.id}-${num}`}
                      type="button"
                      onClick={() => ringString(num, midi)}
                      aria-label={`Escuchar cuerda ${num}: ${label}`}
                      className={`ui-no-press flex h-[64px] flex-col items-center justify-center rounded-2xl transition-colors ${
                        centered
                          ? 'bg-emerald-500 text-white'
                          : near || ringing
                            ? 'bg-action text-white'
                            : 'bg-white text-content hover:bg-[#EEF1F6] dark:bg-[#1C1C1E] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="text-[20px] !font-extrabold leading-none">{label}</span>
                      <span className={`mt-1 text-[11px] !font-semibold ${near || ringing || centered ? 'text-white/80' : 'text-content-muted'}`}>{num}ª</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 px-4 text-[13px] leading-5 text-content-muted">Toca una cuerda para oír su nota. Se ilumina la que estás tocando; en verde cuando está afinada.</p>
            </>
          )}
          <p className={`${groupLabelClass} ${tunerMode === 'instrument' ? '' : 'lg:mt-0'}`}>Escala objetivo</p>
          <div className={`${groupClass} divide-y divide-[#E5E8EE] dark:divide-white/10`}>
            <label className={rowClass}>
              <span className="flex-1 text-[17px] text-content">Tónica</span>
              <select
                value={rootPitchClass}
                onChange={(event) => setRootPitchClass(Number(event.target.value))}
                className={selectClass}
              >
                {CHROMATIC_NOTE_NAMES.map((noteName, index) => (
                  <option key={noteName} value={index}>
                    {NOTE_NAMES_ES[index]} ({noteName})
                  </option>
                ))}
              </select>
            </label>
            <label className={rowClass}>
              <span className="flex-1 text-[17px] text-content">Tipo</span>
              <select
                value={scaleId}
                onChange={(event) => setScaleId(event.target.value as SmartTunerScaleId)}
                className={selectClass}
              >
                {SMART_TUNER_SCALES.map((scale) => (
                  <option key={scale.id} value={scale.id}>{scale.label}</option>
                ))}
              </select>
            </label>
            <div className="px-4 py-3">
              <div className="flex flex-wrap gap-1.5" aria-label={`Notas de ${CHROMATIC_NOTE_NAMES[rootPitchClass]} ${selectedScale.label}`}>
                {scalePitchClasses.map((pitchClass) => {
                  const isActive = reading?.pitchClass === pitchClass;
                  return (
                    <span
                      key={pitchClass}
                      className={`flex h-9 min-w-9 items-center justify-center rounded-full px-2.5 text-[15px] font-semibold transition-colors ${
                        isActive
                          ? 'bg-emerald-500 text-white'
                          : 'bg-[#EEF1F6] text-content dark:bg-white/[0.08]'
                      }`}
                    >
                      {CHROMATIC_NOTE_NAMES[pitchClass]}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
          <p className="mt-2 px-4 text-[13px] leading-5 text-content-muted">
            Verde si la nota está en la escala; rojo solo si una nota fuera de ella se mantiene.
            {' '}
            {tunerMode === 'voice'
              ? 'En modo voz se suaviza el vibrato.'
              : 'En modo instrumento responde más rápido.'}
            {' '}El audio se analiza en este dispositivo: no se graba ni se envía.
          </p>
        </aside>
      </div>
    </div>
  );
}
