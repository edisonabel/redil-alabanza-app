import { useEffect, useMemo, useRef, useState } from 'react';
import ChordProPreview from './ChordProPreview';
import type {
  SongSheetDensity,
  SongSheetLayoutOptions,
  SongSheetMetadata,
  SongSheetPrintProfile,
  SongSheetRenderMode,
} from './SongSheet';
import { parseChordProSemantic } from '../../utils/parseChordProSemantic';
import { resolveSongSheetSemanticBlocks } from '../../utils/resolveSongSheetSemanticBlocks';
import { inferChordProTone } from '../../utils/inferChordProTone';
import { buildProPresenterText, type ProPresenterLinesPerSlide } from '../../utils/buildProPresenterText';
import { buildChordProPdfFileName } from '../../lib/chordproPdfPayload';
import { createChordProPdfBrowserToken } from '../../lib/chordproPdfBrowserStore';
import { fetchEventArrangement } from '../../utils/liveDirectorEventArrangement';
import { applyChordProEventArrangement, applyChordProSongMap } from '../../utils/applyChordProEventArrangement';
import { fetchRehearsalSongMaps } from '../../hooks/useRehearsalSongMaps.js';
import { supabase } from '../../lib/supabase.js';
import {
  buildChordProPersonalPreferencesRow,
  CHORD_PRO_PERSONAL_PREFERENCES_TABLE,
  sanitizeChordProPersonalPreferences,
} from '../../utils/chordProPersonalPreferences.js';
import { transposeChordToken } from '../../utils/chordTranspose.js';
import { deliverPhonePdf, fetchPdf, isPhonePrintDevice, preparePhonePdf, releasePhonePdf, type PhonePdf } from '../../utils/phonePdf';
import { showPdfLoadingPage } from '../../utils/pdfLoadingPage';
import PdfProgressDialog, { type PdfProgressStatus } from './PdfProgressDialog';

type PdfEngine = 'v1' | 'v2';

const isMobilePrintDevice = () => {
  if (typeof window === 'undefined') return false;
  const navigatorWithUserAgentData = window.navigator as Navigator & {
    userAgentData?: { mobile?: boolean };
  };

  return (
    Boolean(navigatorWithUserAgentData.userAgentData?.mobile) ||
    /Android|iPad|iPhone|iPod/i.test(window.navigator.userAgent) ||
    (/Macintosh/i.test(window.navigator.userAgent) && window.navigator.maxTouchPoints > 1)
  );
};

const readRequestedPdfEngine = (): PdfEngine => {
  if (typeof window === 'undefined') return 'v2';
  const requestedEngine = new URLSearchParams(window.location.search)
    .get('pdfEngine')
    ?.trim()
    .toLowerCase();
  return requestedEngine === 'v1' ? 'v1' : 'v2';
};

const buildBrowserPrintUrl = (
  payload: Parameters<typeof createChordProPdfBrowserToken>[0],
  options: { autoPrint?: boolean; engine?: PdfEngine } = {},
) => {
  const clientToken = createChordProPdfBrowserToken(payload);
  const engine = options.engine ?? 'v2';
  const renderPath =
    engine === 'v2' ? '/render/chordpro-print-pdf-v2' : '/render/chordpro-print-pdf';
  const renderUrl = new URL(renderPath, window.location.origin);
  renderUrl.searchParams.set('clientToken', clientToken);
  renderUrl.searchParams.set('fallback', '1');
  if (options.autoPrint !== false) {
    renderUrl.searchParams.set('autoprint', '1');
  }
  return renderUrl.toString();
};

const navigateToBrowserPrintFallback = (
  payload: Parameters<typeof createChordProPdfBrowserToken>[0],
  engine: PdfEngine
) => {
  window.location.href = buildBrowserPrintUrl(payload, { autoPrint: false, engine });
};

type ChordProPrintWorkspaceProps = {
  initialChordProText: string;
  initialTitle: string;
  initialArtist?: string;
  initialMetadata?: SongSheetMetadata;
  initialTargetTone?: string;
  initialCapo?: string | number | null;
  initialSectionMarkers?: Array<Record<string, unknown>>;
  eventId?: string;
  playlistId?: string;
  songId?: string;
  userId?: string;
  initialPersonalPreferences?: Record<string, unknown>;
  personalPreferencesRemoteAvailable?: boolean;
  personalPreferencesLoadedFromRemote?: boolean;
};

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const CAPO_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7];
const OPEN_SHAPE_ROOTS = new Set(['C', 'D', 'E', 'G', 'A']);
const OPEN_MINOR_ROOTS = new Set(['A', 'D', 'E']);
const FLAT_TO_SHARP: Record<string, string> = {
  Db: 'C#',
  Eb: 'D#',
  Gb: 'F#',
  Ab: 'G#',
  Bb: 'A#',
};
const NOTE_BUTTON_ROWS = [
  ['C', 'C#', 'D', 'D#', 'E', 'F'],
  ['F#', 'G', 'G#', 'A', 'A#', 'B'],
];
const CHORD_TOKEN_RE =
  /^[A-G](?:#|b)?(?:[a-z0-9+#/()\-]*)?(?:\/[A-G](?:#|b)?(?:[a-z0-9+#/()\-]*)?)?$/i;

const readIsDarkTheme = () => {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
};

// Chips (tonos y capo): azul cuando está elegido, gris suave cuando no.
const getOptionButtonClass = (active: boolean, _isDarkTheme?: boolean) =>
  [
    'ui-no-press inline-flex h-10 w-full items-center justify-center rounded-[10px] text-[15px] !font-semibold transition-colors',
    active
      ? 'bg-action text-white'
      : 'bg-[#EEF0F4] text-content hover:bg-[#E4E7EC] dark:bg-white/10 dark:hover:bg-white/15',
  ].join(' ');

// Control segmentado al estilo iOS.
const getSegmentClass = (active: boolean) =>
  [
    'ui-no-press h-8 rounded-[8px] px-2 text-[13px] !font-semibold transition-colors',
    active
      ? 'bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-[#636366]'
      : 'text-content-muted hover:text-content',
  ].join(' ');

// Interruptor iOS.
const getToggleClass = (active: boolean, _isDarkTheme?: boolean) =>
  [
    'inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full p-0.5 transition-colors',
    active ? 'justify-end bg-action' : 'justify-start bg-[#E3E5EA] dark:bg-white/15',
  ].join(' ');

const getNoteIndex = (value: string) => NOTES.indexOf(value);

const normalizeNote = (value: string | number | null | undefined) => {
  const safeValue = String(value ?? '').trim();
  if (!safeValue) return '';
  if (FLAT_TO_SHARP[safeValue]) return FLAT_TO_SHARP[safeValue];
  return NOTES.includes(safeValue) ? safeValue : safeValue;
};

const normalizeCapo = (value: string | number | null | undefined) => {
  const match = String(value ?? '').match(/\d+/);
  const numeric = Number(match?.[0] ?? value ?? 0);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(7, Math.round(numeric)));
};

// Igual que en Ensayar: también el bajo de los acordes con barra (D/F# → C/E).
const transposeChord = (chord: string, steps: number) => transposeChordToken(chord, steps);

const isTransposableChordToken = (value: string) => {
  const safeValue = String(value || '').trim();
  if (!safeValue || safeValue.includes(' ')) return false;
  return CHORD_TOKEN_RE.test(safeValue);
};

const transposeChordProText = (text: string, steps: number) => {
  if (!steps) return text;

  return String(text || '').replace(/\[(.*?)\]/g, (_, chord) => {
    const safeChord = String(chord || '').trim();
    if (!isTransposableChordToken(safeChord)) {
      return `[${safeChord}]`;
    }

    return `[${transposeChord(safeChord, steps)}]`;
  });
};

const getSignedSemitoneDelta = (from: string, to: string) => {
  const fromIndex = getNoteIndex(normalizeNote(from));
  const toIndex = getNoteIndex(normalizeNote(to));
  if (fromIndex === -1 || toIndex === -1) return 0;

  let diff = toIndex - fromIndex;
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  return diff;
};

const getShiftedTone = (tone: string, steps: number) => {
  const normalizedTone = normalizeNote(tone);
  const toneIndex = getNoteIndex(normalizedTone);
  if (toneIndex === -1) return '';

  let shiftedIndex = (toneIndex + steps) % 12;
  if (shiftedIndex < 0) shiftedIndex += 12;
  return NOTES[shiftedIndex];
};

const scoreCapoChord = (chord: string) => {
  const rootMatch = chord.match(/^([A-G][#b]?)/);
  if (!rootMatch) return 0;
  let root = rootMatch[1];
  if (FLAT_TO_SHARP[root]) root = FLAT_TO_SHARP[root];
  const afterRoot = chord.slice(rootMatch[0].length);
  const bassIdx = afterRoot.indexOf('/');
  const suffix = (bassIdx >= 0 ? afterRoot.slice(0, bassIdx) : afterRoot).toLowerCase();
  const bassRaw = bassIdx >= 0 ? afterRoot.slice(bassIdx + 1) : '';
  let score = 0;
  if (OPEN_SHAPE_ROOTS.has(root)) score += 3.2;
  else if (root === 'F' || root === 'B') score -= 2.2;
  else score -= 0.8;
  if (root.includes('#')) score -= 3.4;
  if (suffix.startsWith('m') && OPEN_MINOR_ROOTS.has(root)) score += 0.9;
  if (bassRaw) {
    let bassRoot = (bassRaw.match(/^([A-G][#b]?)/) || [])[1] || '';
    if (FLAT_TO_SHARP[bassRoot]) bassRoot = FLAT_TO_SHARP[bassRoot];
    if (OPEN_SHAPE_ROOTS.has(bassRoot)) score += 0.8;
    else score -= 0.4;
    if (bassRoot.includes('#')) score -= 1.4;
  }
  return score;
};

const scoreCapoKey = (key: string) => {
  let norm = String(key || '').trim();
  if (!norm || norm === '-') return 0;
  if (FLAT_TO_SHARP[norm]) norm = FLAT_TO_SHARP[norm];
  if (OPEN_SHAPE_ROOTS.has(norm)) return 4.5;
  if (norm === 'F' || norm === 'B') return -2.2;
  if (norm.includes('#')) return -4.2;
  return -0.6;
};

const formatTransposeSummary = (steps: number) => {
  if (steps === 0) return 'Tono original';
  const absSteps = Math.abs(steps);
  const suffix = absSteps === 1 ? 'tono' : 'tonos';
  return `${steps > 0 ? '+' : '-'}${absSteps} ${suffix}`;
};

export default function ChordProPrintWorkspace({
  initialChordProText,
  initialTitle,
  initialArtist = '',
  initialMetadata,
  initialTargetTone = '',
  initialCapo = null,
  initialSectionMarkers = [],
  eventId = '',
  playlistId = '',
  songId = '',
  userId = '',
  initialPersonalPreferences,
  personalPreferencesRemoteAvailable = false,
  personalPreferencesLoadedFromRemote = false,
}: ChordProPrintWorkspaceProps) {
  const [eventArrangement, setEventArrangement] = useState<import('../../utils/liveDirectorArrangement').ArrangementEntry[] | null>(null);
  const [eventArrangementState, setEventArrangementState] = useState<'idle' | 'loading' | 'ready' | 'error'>(eventId || playlistId ? 'loading' : 'idle');
  const [eventArrangementError, setEventArrangementError] = useState('');
  // The setlist's own map wins over the Live Director arrangement.
  const [songMapEntries, setSongMapEntries] = useState<unknown[] | null>(null);
  useEffect(() => {
    if (!eventId && !playlistId) return;
    let cancelled = false;
    setEventArrangementState('loading');
    void Promise.all([
      eventId ? fetchEventArrangement(eventId, songId) : null,
      playlistId ? fetchRehearsalSongMaps(playlistId) : null,
    ])
      .then(([result, maps]) => {
        if (cancelled) return;
        setSongMapEntries(maps?.maps?.[songId.toLowerCase()]?.entries || null);
        if (!result) { setEventArrangement(null); setEventArrangementState('ready'); return; }
        // An outdated arrangement (the song's sections changed since) prints in the original order.
        const current = result.arrangement?.entries && result.arrangement.sourceSignature === result.sourceSignature;
        setEventArrangement(current ? result.arrangement!.entries : null);
        setEventArrangementState('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        setEventArrangementError(error instanceof Error ? error.message : 'No se pudo cargar el arreglo del evento.');
        setEventArrangementState('error');
      });
    return () => { cancelled = true; };
  }, [eventId, playlistId, songId]);
  const eventChordProText = useMemo(() => (
    eventArrangementState !== 'ready'
      ? initialChordProText
      : songMapEntries
        ? applyChordProSongMap(initialChordProText, songMapEntries, String(initialMetadata?.tone || ''))
        : applyChordProEventArrangement(initialChordProText, initialSectionMarkers, eventArrangement)
  ), [eventArrangement, eventArrangementState, initialChordProText, initialMetadata?.tone, initialSectionMarkers, songMapEntries]);
  const pdfEngine = useMemo(() => readRequestedPdfEngine(), []);
  const printProfile: SongSheetPrintProfile = pdfEngine === 'v2' ? 'v2-optimized' : 'classic';
  const explicitOriginalTone = normalizeNote(initialMetadata?.tone);
  const inferredOriginalTone = useMemo(() => {
    if (explicitOriginalTone) return '';
    const semanticNodes = parseChordProSemantic(eventChordProText);
    const semanticBlocks = resolveSongSheetSemanticBlocks(semanticNodes, {
      mode: 'complete',
    });
    return inferChordProTone(semanticBlocks);
  }, [eventChordProText, explicitOriginalTone]);
  const originalTone = explicitOriginalTone || inferredOriginalTone;
  const [isDarkTheme, setIsDarkTheme] = useState(() => readIsDarkTheme());
  const [title, setTitle] = useState(initialTitle || '');
  const [artist, setArtist] = useState(initialArtist || '');
  const [targetTone, setTargetTone] = useState(() => normalizeNote(String(initialPersonalPreferences?.targetTone || initialTargetTone)) || originalTone || '');
  const [selectedCapo, setSelectedCapo] = useState(() => normalizeCapo(String(initialPersonalPreferences?.capoFret ?? initialCapo ?? initialMetadata?.capo ?? 0)));
  const [personalNotes, setPersonalNotes] = useState(() => String(initialPersonalPreferences?.personalNotes || ''));
  const [personalPreferencesStatus, setPersonalPreferencesStatus] = useState<'ready' | 'saving' | 'saved-cloud' | 'saved-device' | 'error'>(
    personalPreferencesLoadedFromRemote ? 'saved-cloud' : 'ready'
  );
  const [personalPreferencesHydrated, setPersonalPreferencesHydrated] = useState(personalPreferencesLoadedFromRemote);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewPageCount, setPreviewPageCount] = useState(1);
  const [previewFontSize, setPreviewFontSize] = useState(16);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  // Teléfono: el PDF generado espera aquí un toque para abrir el menú Compartir (Guardar en Archivos, Imprimir…).
  const [phonePdf, setPhonePdf] = useState<PhonePdf | null>(null);
  const [pdfDialog, setPdfDialog] = useState<PdfProgressStatus | null>(null);
  const [pdfDialogError, setPdfDialogError] = useState('');
  useEffect(() => () => releasePhonePdf(phonePdf), [phonePdf]);
  const [proPresenterLinesPerSlide, setProPresenterLinesPerSlide] = useState<ProPresenterLinesPerSlide>(4);
  const pdfFeedbackTimeoutRef = useRef<number | null>(null);
  const pdfObjectUrlsRef = useRef<string[]>([]);
  const [sheetOptions, setSheetOptions] = useState<Required<SongSheetLayoutOptions>>({
    renderMode: initialPersonalPreferences?.renderMode === 'lyrics-only' || initialPersonalPreferences?.renderMode === 'chords-only'
      ? initialPersonalPreferences.renderMode as SongSheetRenderMode
      : 'chords-lyrics',
    columnCount: Number(initialPersonalPreferences?.columnCount) === 1 ? 1 : 2,
    density: initialPersonalPreferences?.density === 'condensed' ? 'condensed' : 'complete',
    showSongMap: initialPersonalPreferences?.showSongMap !== false,
    showSectionDividers: initialPersonalPreferences?.showSectionDividers !== false,
    styleMode: initialPersonalPreferences?.density === 'condensed' ? 'condensado' : 'completo',
    pageMode: initialPersonalPreferences?.pageMode === 'two' ? 'two' : 'one',
  });
  const personalPreferencesStorageKey = `redil:chordpro-personal:v1:${encodeURIComponent(userId || 'anon')}:${encodeURIComponent(songId || initialTitle || 'song')}`;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (personalPreferencesLoadedFromRemote) {
      setPersonalPreferencesHydrated(true);
      return;
    }
    try {
      const localValue = window.localStorage.getItem(personalPreferencesStorageKey);
      if (localValue) {
        const restored = sanitizeChordProPersonalPreferences(JSON.parse(localValue));
        setPersonalNotes(restored.personalNotes);
        // Desde un evento, el tono y el capo son los del evento (como en Ensayar), no los recordados en este equipo.
        if (!eventId) {
          if (restored.targetTone) setTargetTone(restored.targetTone);
          setSelectedCapo(restored.capoFret);
        }
        setSheetOptions((current) => ({
          ...current,
          renderMode: restored.renderMode,
          columnCount: restored.columnCount as 1 | 2,
          density: restored.density,
          styleMode: restored.density === 'condensed' ? 'condensado' : 'completo',
          showSongMap: restored.showSongMap,
          showSectionDividers: restored.showSectionDividers,
          pageMode: restored.pageMode,
        }));
        setPersonalPreferencesStatus('saved-device');
      }
    } catch {
      // Ignore invalid or unavailable browser storage.
    } finally {
      setPersonalPreferencesHydrated(true);
    }
  }, [eventId, personalPreferencesLoadedFromRemote, personalPreferencesStorageKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || !userId || !songId || !personalPreferencesHydrated) return;
    const safePreferences = sanitizeChordProPersonalPreferences({
      personalNotes,
      targetTone,
      capoFret: selectedCapo,
      ...sheetOptions,
    });
    const timer = window.setTimeout(async () => {
      setPersonalPreferencesStatus('saving');
      let savedOnDevice = false;
      try {
        window.localStorage.setItem(personalPreferencesStorageKey, JSON.stringify(safePreferences));
        savedOnDevice = true;
      } catch {
        // The authenticated database record remains the durable copy.
      }

      if (personalPreferencesRemoteAvailable) {
        try {
          const { data: { user }, error: authError } = await supabase.auth.getUser();
          if (!authError && user?.id === userId) {
            const row = buildChordProPersonalPreferencesRow({ userId, songId, preferences: safePreferences });
            const { error } = await supabase
              .from(CHORD_PRO_PERSONAL_PREFERENCES_TABLE)
              .upsert(row, { onConflict: 'perfil_id,cancion_id' });
            if (!error) {
              setPersonalPreferencesStatus('saved-cloud');
              return;
            }
          }
        } catch {
          // Keep the user's private browser copy if the remote save is unavailable.
        }
      }
      setPersonalPreferencesStatus(savedOnDevice ? 'saved-device' : 'error');
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    personalPreferencesHydrated,
    personalPreferencesLoadedFromRemote,
    personalPreferencesRemoteAvailable,
    personalPreferencesStorageKey,
    personalNotes,
    selectedCapo,
    sheetOptions,
    songId,
    targetTone,
    userId,
  ]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const safeTitle = title.trim() || 'SIN TITULO';
    const safeArtist = artist.trim();
    document.title = safeArtist ? `${safeTitle} - ${safeArtist}` : safeTitle;
  }, [artist, title]);

  useEffect(() => {
    return () => {
      if (pdfFeedbackTimeoutRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(pdfFeedbackTimeoutRef.current);
      }

      for (const objectUrl of pdfObjectUrlsRef.current) {
        window.URL.revokeObjectURL(objectUrl);
      }
      pdfObjectUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncTheme = () => {
      setIsDarkTheme(readIsDarkTheme());
    };

    syncTheme();

    window.addEventListener('redil:theme-changed', syncTheme as EventListener);
    document.addEventListener('astro:after-swap', syncTheme);

    return () => {
      window.removeEventListener('redil:theme-changed', syncTheme as EventListener);
      document.removeEventListener('astro:after-swap', syncTheme);
    };
  }, []);

  const semitoneDelta = useMemo(
    () => getSignedSemitoneDelta(originalTone, targetTone),
    [originalTone, targetTone]
  );

  const songChordTokens = useMemo(() => {
    const tokens: string[] = [];
    const seen = new Set<string>();
    String(eventChordProText || '').replace(/\[([^\]]+)\]/g, (_, chord) => {
      const safe = String(chord || '').trim();
      if (isTransposableChordToken(safe) && !seen.has(safe)) {
        seen.add(safe);
        tokens.push(safe);
      }
      return '';
    });
    return tokens;
  }, [eventChordProText]);

  const capoScores = useMemo(() => {
    const base = targetTone || originalTone;
    return CAPO_OPTIONS.map((fret) => {
      const shapeKey = fret > 0 ? getShiftedTone(base, -fret) : base;
      const steps = semitoneDelta - fret;
      const score = songChordTokens.reduce(
        (total, token) => total + scoreCapoChord(transposeChord(token, steps)),
        0
      ) + scoreCapoKey(shapeKey);
      return { fret, shapeKey, score };
    });
  }, [targetTone, originalTone, songChordTokens, semitoneDelta]);

  const recommendedCapo = useMemo(() => {
    const candidates = capoScores.filter((o) => o.fret > 0 && songChordTokens.length > 0);
    if (candidates.length === 0) return null;
    return candidates.reduce((best, option) => {
      if (!best) return option;
      if (option.score > best.score + 0.01) return option;
      if (Math.abs(option.score - best.score) <= 0.01 && option.fret < best.fret) return option;
      return best;
    }, null as (typeof candidates)[0] | null);
  }, [capoScores, songChordTokens]);

  const displayedTone = useMemo(
    () => getShiftedTone(targetTone, -selectedCapo),
    [selectedCapo, targetTone]
  );

  const playbackSemitoneDelta = useMemo(
    () => semitoneDelta - selectedCapo,
    [selectedCapo, semitoneDelta]
  );

  const transposedChordProText = useMemo(
    () => transposeChordProText(eventChordProText, playbackSemitoneDelta),
    [eventChordProText, playbackSemitoneDelta]
  );

  const previewMetadata = useMemo(
    () => ({
      tone: targetTone || originalTone || '',
      capo: selectedCapo > 0
        ? `${selectedCapo}${displayedTone ? ` (${displayedTone})` : ''}`
        : '0',
      tempo: initialMetadata?.tempo ?? '',
      time: initialMetadata?.time || eventChordProText.match(/\{(?:time|time_signature|compas):\s*([^}]+)\}/i)?.[1]?.trim() || '',
      personalNote: personalNotes,
    }),
    [displayedTone, eventChordProText, initialMetadata?.tempo, initialMetadata?.time, originalTone, personalNotes, selectedCapo, targetTone]
  );

  const setRenderMode = (renderMode: SongSheetRenderMode) => {
    setSheetOptions((current) => ({ ...current, renderMode }));
  };

  const setDensityMode = (density: SongSheetDensity) => {
    setSheetOptions((current) => ({
      ...current,
      density,
      styleMode: density === 'condensed' ? 'condensado' : 'completo',
    }));
  };

  const setColumnCountMode = (columnCount: 1 | 2) => {
    setSheetOptions((current) => ({ ...current, columnCount }));
  };

  const handlePrint = async () => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (eventArrangementState === 'loading') return;

    const payload = {
      chordProText: transposedChordProText,
      title: title.trim(),
      artist: artist.trim(),
      metadata: {
        tone: String(previewMetadata.tone ?? ''),
        capo: String(previewMetadata.capo ?? ''),
        tempo: String(previewMetadata.tempo ?? ''),
        time: String(previewMetadata.time ?? ''),
        personalNote: String(previewMetadata.personalNote ?? ''),
      },
      sheetOptions,
      fileName: `${buildChordProPdfFileName(title, artist)}.pdf`,
    };

    if (isPhonePrintDevice()) {
      setIsGeneratingPdf(true);
      setPdfDialog('generating');
      setPdfDialogError('');
      setPhonePdf(null);
      try {
        const blob = await fetchPdf(pdfEngine === 'v2' ? '/api/chordpro-print-pdf-v2' : '/api/chordpro-print-pdf', payload);
        const pdf = preparePhonePdf(blob, payload.fileName);
        setPhonePdf(pdf);
        setPdfDialog('ready');
        // Si el teléfono todavía acepta este toque, el menú Compartir sale de una vez; si no, la ventana
        // ya muestra el botón para abrirlo y explica las opciones.
        const result = await deliverPhonePdf(pdf, { fromTap: false });
        if (result === 'downloaded') setPdfDialog('downloaded');
      } catch (error) {
        console.error('ChordPro phone PDF failed:', error);
        setPdfDialogError(error instanceof Error ? error.message : 'No se pudo generar el PDF. Intenta otra vez.');
        setPdfDialog('error');
      } finally {
        setIsGeneratingPdf(false);
      }
      return;
    }

    const targetName = 'chordpro-pdf-preview';
    const previewWindow = window.open('', targetName);

    showPdfLoadingPage(previewWindow, title.trim());

    setIsGeneratingPdf(true);
    if (pdfFeedbackTimeoutRef.current !== null) {
      window.clearTimeout(pdfFeedbackTimeoutRef.current);
    }
    try {
      const pdfApiPath =
        pdfEngine === 'v2' ? '/api/chordpro-print-pdf-v2' : '/api/chordpro-print-pdf';
      const response = await window.fetch(pdfApiPath, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({ payload }),
      });

      if (!response.ok) {
        throw new Error('No se pudo generar el PDF final.');
      }

      const pdfBlob = await response.blob();
      const pdfUrl = window.URL.createObjectURL(
        pdfBlob.type === 'application/pdf'
          ? pdfBlob
          : new Blob([pdfBlob], { type: 'application/pdf' })
      );
      pdfObjectUrlsRef.current.push(pdfUrl);

      if (previewWindow && !previewWindow.closed) {
        previewWindow.location.href = pdfUrl;
      } else {
        const openedWindow = window.open(pdfUrl, targetName);
        if (!openedWindow && isMobilePrintDevice()) {
          window.location.href = pdfUrl;
        }
      }
    } catch (error) {
      console.error('ChordPro print route preparation failed:', error);

      try {
        const renderUrl = buildBrowserPrintUrl(payload as any, {
          engine: pdfEngine,
          autoPrint: !isMobilePrintDevice(),
        });

        if (previewWindow && !previewWindow.closed) {
          previewWindow.location.href = renderUrl;
        } else if (isMobilePrintDevice()) {
          navigateToBrowserPrintFallback(payload as any, pdfEngine);
        } else {
          window.open(renderUrl, targetName);
        }
      } catch (fallbackError) {
        console.error('ChordPro print fallback failed:', fallbackError);

        const errorMessage =
          fallbackError instanceof Error
            ? fallbackError.message
            : 'No se pudo preparar la hoja para imprimir.';

        if (previewWindow && !previewWindow.closed) {
          previewWindow.document.title = 'Error al preparar impresion';
          previewWindow.document.body.innerHTML = `
            <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:Segoe UI,Arial,sans-serif;background:#0f172a;color:#f8fafc;">
              <div style="max-width:34rem;padding:2rem;">
                 <p style="margin:0 0 0.75rem;font-size:0.8rem;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;color:#93c5fd;">ChordPro</p>
                 <h1 style="margin:0 0 0.75rem;font-size:1.6rem;font-weight:900;">No se pudo abrir la hoja</h1>
                 <p style="margin:0;font-size:0.95rem;line-height:1.65;color:#cbd5e1;">${errorMessage}</p>
              </div>
            </div>
          `;
        }
      }
    } finally {
      setIsGeneratingPdf(false);
      pdfFeedbackTimeoutRef.current = null;
    }
  };

  const handleExportProPresenterText = () => {
    if (typeof window === 'undefined') return;
    if (eventArrangementState === 'loading') return;
    const text = buildProPresenterText(
      parseChordProSemantic(transposedChordProText),
      proPresenterLinesPerSlide,
    );
    if (!text) return;

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${buildChordProPdfFileName(title, artist)}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  };

  const zoomLabel = `${Math.round(previewZoom * 100)}%`;


  const groupLabel = 'px-4 pb-1.5 text-[13px] uppercase tracking-[0.02em] text-content-muted';
  const group = 'overflow-hidden rounded-2xl bg-white divide-y divide-[#E5E8EE] dark:bg-[#1C1C1E] dark:divide-white/10';
  const rowText = 'text-[16px] text-content';
  const valueText = 'text-[16px] text-content-muted';
  const footnote = 'px-4 pt-1.5 text-[13px] leading-[1.35] text-content-muted';
  const summaryRow = 'flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 outline-none focus-visible:bg-black/5 [&::-webkit-details-marker]:hidden';
  const chevron = (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#C4C7CE] transition-transform group-open:rotate-90 dark:text-white/30" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
  );
  const inputClass = 'h-12 w-full bg-transparent px-4 text-[16px] text-content outline-none placeholder:text-content-muted';
  const segmented = (columns: number) => `grid gap-0.5 rounded-[10px] bg-[#EEF0F4] p-0.5 dark:bg-white/10 ${columns === 3 ? 'grid-cols-3' : 'grid-cols-2'}`;
  const notesStatus = personalPreferencesStatus === 'saving'
    ? 'Guardando…'
    : personalPreferencesStatus === 'saved-cloud'
      ? 'Guardado'
      : personalPreferencesStatus === 'saved-device'
        ? 'Guardado aquí'
        : personalPreferencesStatus === 'error'
          ? 'No se pudo guardar'
          : personalNotes.trim() ? 'Con nota' : 'Añadir';
  const pagesHint = sheetOptions.pageMode === 'one' && previewPageCount === 1 && previewFontSize < 10
    ? 'Cabe en una página con letra muy pequeña. Elige 2 páginas para leerla mejor.'
    : previewPageCount > (sheetOptions.pageMode === 'two' ? 2 : 1)
      ? `Esta canción necesita ${previewPageCount} páginas para que la letra se lea bien.`
      : sheetOptions.pageMode === 'one'
        ? 'Intenta que quepa en una página; si no cabe, añade hojas.'
        : 'Reparte la canción en dos páginas; si no cabe, añade hojas.';

  return (
    <div className="mx-auto flex w-full max-w-[1880px] flex-col gap-6 px-4 pb-[calc(env(safe-area-inset-bottom)+7rem)] pt-4 lg:flex-row lg:items-start lg:gap-8 lg:px-8 lg:pb-8 print:block print:max-w-none print:px-0 print:py-0">
      <aside className="w-full shrink-0 space-y-6 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:w-[380px] lg:overflow-y-auto lg:pb-4 print:hidden [scrollbar-width:none]">
        <section>
          <h2 className={groupLabel}>Canción</h2>
          <div className={group}>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Nombre de la canción"
              aria-label="Nombre de la canción"
              className={inputClass}
            />
            <input
              value={artist}
              onChange={(event) => setArtist(event.target.value)}
              placeholder="Artista"
              aria-label="Artista"
              className={inputClass}
            />
            <div className="flex min-h-[48px] items-center justify-between px-4">
              <span className={rowText}>Tono original</span>
              <span className={valueText}>{originalTone || '—'}</span>
            </div>
            <div className="flex min-h-[48px] items-center justify-between px-4">
              <span className={rowText}>BPM</span>
              <span className={valueText}>{String(initialMetadata?.tempo ?? '—') || '—'}</span>
            </div>
          </div>
        </section>

        <section>
          <h2 className={groupLabel}>Tono</h2>
          <div className={group}>
            <details className="group">
              <summary className={summaryRow}>
                <span className={rowText}>Transponer</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={valueText}>{targetTone || originalTone || '—'} · {formatTransposeSummary(semitoneDelta)}</span>
                  {chevron}
                </span>
              </summary>
              <div className="grid grid-cols-6 gap-2 px-4 pb-4 pt-1">
                {NOTE_BUTTON_ROWS.flat().map((note) => (
                  <button
                    key={note}
                    type="button"
                    aria-pressed={targetTone === note}
                    className={getOptionButtonClass(targetTone === note)}
                    onClick={() => setTargetTone(note)}
                  >
                    {note}
                  </button>
                ))}
              </div>
            </details>
            <details className="group">
              <summary className={summaryRow}>
                <span className={rowText}>Capo</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={valueText}>{selectedCapo > 0 ? `Traste ${selectedCapo} · ${displayedTone || '—'}` : 'Sin capo'}</span>
                  {chevron}
                </span>
              </summary>
              <div className="px-4 pb-4 pt-1">
                <div className="grid grid-cols-8 gap-1.5">
                  {CAPO_OPTIONS.map((fret) => (
                    <button
                      key={fret}
                      type="button"
                      aria-pressed={selectedCapo === fret}
                      aria-label={fret === 0 ? 'Sin capo' : `Capo en traste ${fret}`}
                      className={`${getOptionButtonClass(selectedCapo === fret)} relative`}
                      onClick={() => setSelectedCapo(fret)}
                    >
                      {fret === 0 ? 'Ø' : fret}
                      {recommendedCapo?.fret === fret && (
                        <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#34C759] ring-2 ring-white dark:ring-[#1C1C1E]" />
                      )}
                    </button>
                  ))}
                </div>
                {recommendedCapo && (
                  <p className="pt-2 text-[13px] text-content-muted">
                    <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#34C759]" />
                    Recomendado: traste {recommendedCapo.fret}
                  </p>
                )}
              </div>
            </details>
          </div>
        </section>

        <section>
          <h2 className={groupLabel}>Contenido</h2>
          <div className={group} role="radiogroup" aria-label="Contenido de la hoja">
            {([
              ['chords-lyrics', 'Acordes y letra'],
              ['lyrics-only', 'Solo letra'],
              ['chords-only', 'Solo acordes'],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={sheetOptions.renderMode === mode}
                className="ui-no-press flex min-h-[48px] w-full items-center justify-between px-4 text-left text-[16px] !font-normal text-content"
                onClick={() => setRenderMode(mode)}
              >
                {label}
                {sheetOptions.renderMode === mode && (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 text-action" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                )}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h2 className={groupLabel}>Hoja</h2>
          <div className={group}>
            <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
              <p className={rowText}>Columnas</p>
              <div className={`${segmented(2)} w-[200px]`} role="group" aria-label="Columnas">
                <button type="button" aria-pressed={sheetOptions.columnCount === 1} className={getSegmentClass(sheetOptions.columnCount === 1)} onClick={() => setColumnCountMode(1)}>1</button>
                <button type="button" aria-pressed={sheetOptions.columnCount === 2} className={getSegmentClass(sheetOptions.columnCount === 2)} onClick={() => setColumnCountMode(2)}>2</button>
              </div>
            </div>
            <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
              <p className={rowText}>Espacio</p>
              <div className={`${segmented(2)} w-[200px]`} role="group" aria-label="Espacio entre secciones">
                <button type="button" aria-pressed={sheetOptions.density === 'complete'} className={getSegmentClass(sheetOptions.density === 'complete')} onClick={() => setDensityMode('complete')}>Completo</button>
                <button type="button" aria-pressed={sheetOptions.density === 'condensed'} className={getSegmentClass(sheetOptions.density === 'condensed')} onClick={() => setDensityMode('condensed')}>Condensado</button>
              </div>
            </div>
            {pdfEngine === 'v2' && (
              <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
                <p className={rowText}>Páginas</p>
                <div className={`${segmented(2)} w-[200px]`} role="group" aria-label="Páginas">
                  <button type="button" aria-pressed={sheetOptions.pageMode === 'one'} className={getSegmentClass(sheetOptions.pageMode === 'one')} onClick={() => setSheetOptions((current) => ({ ...current, pageMode: 'one' }))}>1</button>
                  <button type="button" aria-pressed={sheetOptions.pageMode === 'two'} className={getSegmentClass(sheetOptions.pageMode === 'two')} onClick={() => setSheetOptions((current) => ({ ...current, pageMode: 'two' }))}>2</button>
                </div>
              </div>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={sheetOptions.showSongMap}
              className="ui-no-press flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-2 text-left !font-normal"
              onClick={() => setSheetOptions((current) => ({ ...current, showSongMap: !current.showSongMap }))}
            >
              <span className="min-w-0">
                <span className={`block ${rowText}`}>Mapa de la canción</span>
                <span className="block text-[13px] text-content-muted">El orden de las secciones, arriba de la hoja.</span>
              </span>
              <span className={getToggleClass(sheetOptions.showSongMap)}>
                <span className="h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.18)]" />
              </span>
            </button>
          </div>
          {pdfEngine === 'v2' && <p className={footnote} aria-live="polite">{pagesHint}</p>}
        </section>

        <section>
          <h2 className={groupLabel}>Mis notas</h2>
          <div className={group}>
            <details className="group">
              <summary className={summaryRow}>
                <span className={rowText}>Notas personales</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`${valueText} truncate`} aria-live="polite">{notesStatus}</span>
                  {chevron}
                </span>
              </summary>
              <textarea
                value={personalNotes}
                onChange={(event) => setPersonalNotes(event.target.value.slice(0, 1000))}
                maxLength={1000}
                rows={3}
                placeholder="Ej.: guitarra entra en el segundo coro; bajo en silencio en la intro…"
                aria-label="Notas personales privadas para esta canción"
                className="block w-full resize-y border-t border-[#E5E8EE] bg-transparent px-4 py-3 text-[16px] leading-6 text-content outline-none placeholder:text-content-muted dark:border-white/10"
              />
            </details>
          </div>
          <p className={footnote}>Solo las ves tú. Salen en tu PDF y no cambian la canción.</p>
        </section>

        <section className="space-y-2">
          {eventArrangementState === 'loading' && (
            <p className="px-4 text-center text-[13px] text-content-muted" aria-live="polite">
              Cargando el orden de las secciones…
            </p>
          )}
          {eventArrangementState === 'error' && (
            <p className="px-4 text-[13px] leading-5 text-[#B45309] dark:text-amber-300" role="alert">
              {eventArrangementError} Se imprime en el orden original de la canción.
            </p>
          )}
          <button
            type="button"
            onClick={handlePrint}
            disabled={isGeneratingPdf || eventArrangementState === 'loading'}
            className={[
              'ui-no-press inline-flex h-12 w-full items-center justify-center rounded-xl bg-action text-[17px] !font-semibold text-white transition-opacity disabled:opacity-60',
              isGeneratingPdf ? 'cursor-wait' : '',
            ].join(' ')}
          >
            {isGeneratingPdf ? 'Generando PDF…' : 'Generar PDF'}
          </button>
          <PdfProgressDialog
            status={pdfDialog}
            subject={title.trim()}
            errorMessage={pdfDialogError}
            onShare={phonePdf ? () => { void deliverPhonePdf(phonePdf).then((result) => { if (result === 'downloaded') setPdfDialog('downloaded'); }); } : undefined}
            onRetry={() => { void handlePrint(); }}
            onClose={() => setPdfDialog(null)}
          />
        </section>

        <section>
          <h2 className={groupLabel}>ProPresenter</h2>
          <div className={group}>
            <button
              type="button"
              onClick={handleExportProPresenterText}
              disabled={eventArrangementState === 'loading'}
              className="ui-no-press flex min-h-[48px] w-full items-center px-4 text-left text-[16px] !font-normal text-action disabled:opacity-50"
            >
              Descargar letra (.txt)
            </button>
            <label className="flex min-h-[48px] items-center justify-between gap-3 px-4">
              <span className={`${rowText} whitespace-nowrap`}>Líneas por diapositiva</span>
              <select
                value={proPresenterLinesPerSlide}
                onChange={(event) => setProPresenterLinesPerSlide(Number(event.target.value) as ProPresenterLinesPerSlide)}
                className="h-10 w-12 shrink-0 appearance-none bg-transparent pr-1 text-right text-[16px] text-content-muted outline-none"
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={4}>4</option>
              </select>
            </label>
          </div>
          <p className={footnote}>La letra sin acordes. Cada grupo va separado por una línea vacía, que el importador usa como cambio de diapositiva.</p>
        </section>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between pb-1.5 print:hidden">
          <h2 className="px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted">
            Vista previa · {previewPageCount} {previewPageCount === 1 ? 'página' : 'páginas'}
          </h2>
          <div className="inline-flex items-center rounded-full bg-white dark:bg-[#1C1C1E]">
            <button
              type="button"
              aria-label="Reducir vista previa"
              className="ui-no-press flex h-8 w-9 items-center justify-center rounded-full text-content-muted hover:text-content"
              onClick={() => setPreviewZoom((current) => Math.max(0.7, Number((current - 0.08).toFixed(2))))}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
            </button>
            <span className="min-w-[3rem] text-center text-[13px] font-semibold tabular-nums text-content">{zoomLabel}</span>
            <button
              type="button"
              aria-label="Ampliar vista previa"
              className="ui-no-press flex h-8 w-9 items-center justify-center rounded-full text-content-muted hover:text-content"
              onClick={() => setPreviewZoom((current) => Math.min(1.35, Number((current + 0.08).toFixed(2))))}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </button>
          </div>
        </div>

        <section id="vista-previa-impresion" className="w-full min-w-0 print:mx-0 print:max-w-none">
          <ChordProPreview
            chordProText={transposedChordProText}
            title={title}
            artist={artist}
            metadata={previewMetadata}
            sheetOptions={sheetOptions}
            zoomMultiplier={previewZoom}
            printProfile={printProfile}
            onPageCountChange={(count, fontSize) => { setPreviewPageCount(count); setPreviewFontSize(fontSize); }}
            className="w-full min-h-[26rem] sm:min-h-[32rem] lg:h-[calc(100dvh-5.9rem)] xl:h-[calc(100dvh-5.5rem)]"
          />
        </section>
      </div>
    </div>
  );
}
