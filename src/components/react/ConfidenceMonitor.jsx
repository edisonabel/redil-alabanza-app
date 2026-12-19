import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { buildWordGroups } from '../../utils/chordProLineUtils';
import { buildLiveDirectorSyncChannelName } from '../../utils/liveDirectorSync';
import { buildDisplayTrack } from '../../utils/splitSectionIntoCues';
import { useEventKeys } from '../../hooks/useEventKeys';
import { useChordSpelling } from '../../hooks/useChordSpelling';
import { CHORD_SPELLINGS, spellChord, spellChordProLine } from '../../utils/chordSpelling';
import { toRgba } from '../../utils/sectionVisuals';
import { liveAnnouncedSectionIndex } from '../../utils/liveSectionLead.js';
import {
  REHEARSAL_PERSONAL_SETTINGS_TOAST_MS,
  formatRehearsalSongSettingsSummary,
  hasPersonalRehearsalSongSettings,
  loadRehearsalSongSettings,
  sanitizeRehearsalSongSettings,
  saveRehearsalSongSettings,
} from '../../utils/rehearsalUserSongSettings';

const FONT_SIZES = {
  compact: { lyrics: 36, chords: 28, next: 22, countdown: 48 },
  standard: { lyrics: 48, chords: 36, next: 28, countdown: 60 },
  large: { lyrics: 60, chords: 44, next: 32, countdown: 72 },
};


const DEFAULT_SETTINGS = {
  showChords: true,
  showNextCue: true,
  showCountdown: true,
  showSectionMap: true,
  showSongInfo: true,
  fontSize: 'standard',
  transposeSteps: 0,
  capoFret: 0,
};

const SETTINGS_STORAGE_KEY = 'confidence_monitor_settings';
const TRANSPOSE_OPTIONS = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];

const loadSettings = () => {
  try {
    const stored = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!stored) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

const CAPO_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const CAPO_FLAT_MAP = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
const MONITOR_LATIN_TO_AMERICAN = {
  Do: 'C',
  'Do#': 'C#',
  Reb: 'C#',
  Re: 'D',
  'Re#': 'D#',
  Mib: 'D#',
  Mi: 'E',
  Fa: 'F',
  'Fa#': 'F#',
  Solb: 'F#',
  Sol: 'G',
  'Sol#': 'G#',
  Lab: 'G#',
  La: 'A',
  'La#': 'A#',
  Sib: 'A#',
  Si: 'B',
  Dob: 'B',
};

const normalizeMonitorTone = (rawTone = '') => {
  const source = String(rawTone || '').trim();
  if (!source) return '';
  const normalizedSource = source
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b')
    .replace(/\s+/g, '');
  if (MONITOR_LATIN_TO_AMERICAN[normalizedSource]) return MONITOR_LATIN_TO_AMERICAN[normalizedSource];
  const upperRoot = normalizedSource.charAt(0).toUpperCase() + normalizedSource.slice(1);
  const rootMatch = upperRoot.match(/^([A-G][#b]?)/);
  if (!rootMatch) return '';
  return CAPO_FLAT_MAP[rootMatch[1]] || rootMatch[1];
};

const transposeNoteBySteps = (note, steps = 0) => {
  const n = CAPO_FLAT_MAP[note] || note;
  const idx = CAPO_NOTES.indexOf(n);
  if (idx === -1) return note;
  return CAPO_NOTES[((idx + steps) % 12 + 12) % 12];
};

const transposeChordBySteps = (chord, steps = 0) => {
  if (!steps || !chord) return chord;
  const slashIdx = chord.indexOf('/');
  const transposeToken = (token) => {
    const m = token.match(/^([A-G][#b]?)(.*)/);
    if (!m) return token;
    return transposeNoteBySteps(m[1], steps) + m[2];
  };
  if (slashIdx > 0) {
    return transposeToken(chord.slice(0, slashIdx)) + '/' + transposeToken(chord.slice(slashIdx + 1));
  }
  return transposeToken(chord);
};

const transposeLineBySteps = (line, steps = 0) => {
  if (!steps) return line;
  return String(line || '').replace(/\[([^\]]+)\]/g, (_, chord) => `[${transposeChordBySteps(chord, steps)}]`);
};

const SYNC_ANTICIPATION_SEC = 0.85;
const SYNC_DRIFT_SOFT_SEC = 0.18;
const SYNC_DRIFT_HARD_SEC = 0.75;
const SYNC_SECTION_SNAP_DRIFT_SEC = 0.32;
const MAX_SERVER_LOOKAHEAD_SEC = 2.2;
const MAX_FRAME_DELTA_SEC = 0.12;

const stripChordMarkup = (line = '') =>
  String(line || '')
    .replace(/\[([^\]]+)\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const formatBpmLabel = (value) => {
  const bpm = Number(value);
  return Number.isFinite(bpm) && bpm > 0 ? `${Math.round(bpm)} BPM` : null;
};

const resolveTrustedSectionEnd = (section) => {
  const directValue = Number(section?.trustedEndSec);
  if (Number.isFinite(directValue)) return directValue;

  const fallbackValue = Number(section?.endSec);
  return Number.isFinite(fallbackValue) ? fallbackValue : null;
};

const buildCuePreviewLines = (cue, maxLines = 2) => {
  if (!cue) return [];

  if (cue.type === 'lyrics') {
    return (cue.rawLines || [])
      .map(stripChordMarkup)
      .filter(Boolean)
      .slice(0, maxLines);
  }

  if (cue.type === 'instrumental') {
    return (cue.rawLines || [])
      .map((line) => String(line || '').trim())
      .filter(Boolean)
      .slice(0, maxLines);
  }

  if (cue.type === 'empty') {
    return cue.sectionLabel ? [cue.sectionLabel] : [];
  }

  return [];
};

const extractCueChordTokens = (cue, max = 4) => {
  if (!cue || !Array.isArray(cue.rawLines)) return [];

  const seen = new Set();
  const result = [];

  for (const rawLine of cue.rawLines) {
    const matches = String(rawLine || '').matchAll(/\[([^\]]+)\]/g);
    for (const match of matches) {
      const chord = String(match?.[1] || '').trim();
      if (!chord || seen.has(chord)) continue;
      seen.add(chord);
      result.push(chord);
      if (result.length >= max) return result;
    }
  }

  return result;
};

const getLongestCueLineLength = (cue) => {
  if (!cue) return 0;

  const sourceLines =
    cue.type === 'lyrics'
      ? (cue.rawLines || []).map(stripChordMarkup)
      : (cue.rawLines || []).map((line) => String(line || '').trim());

  return sourceLines.reduce((max, line) => Math.max(max, String(line || '').length), 0);
};

const getReadableStageWidthCap = ({
  availableWidth,
  cueLineCount,
  longestLineLength,
  hasSidePreview,
}) => {
  if (!availableWidth) return 0;

  const baseRatio = hasSidePreview ? 0.89 : 0.94;
  const lineBonus = cueLineCount <= 2 ? 0.02 : cueLineCount === 3 ? 0.01 : 0;
  const longLinePenalty = longestLineLength >= 56 ? 0.03 : longestLineLength >= 44 ? 0.015 : 0;
  const safeRatio = Math.max(0.88, Math.min(baseRatio + lineBonus - longLinePenalty, 0.96));

  return availableWidth * safeRatio;
};

const formatChordAccidentals = (value = '') =>
  String(value || '')
    .replace(/#/g, '\u266F')
    .replace(/b/g, '\u266D');

function MonitorChordDisplay({ chord, fontSize, color }) {
  if (!chord) return null;

  return (
    <span
      style={{
        display: 'inline-block',
        fontSize,
        fontWeight: 900,
        lineHeight: 1,
        letterSpacing: 0.4,
        color,
        fontFamily: '"SF Mono","Cascadia Code","Fira Code","Consolas",monospace',
        whiteSpace: 'nowrap',
        backgroundColor: 'rgba(10, 10, 10, 0.7)',
        paddingRight: '0.15em',
        borderRadius: '3px',
      }}
    >
      {formatChordAccidentals(chord)}
    </span>
  );
}

function MonitorChordOverlayLine({
  segments,
  lineKey,
  lyricFontSize,
  chordFontSize,
  chordColor,
  lyricColor,
  lineHeight,
  allowWrap = false,
}) {
  const lyricText = segments.map((segment) => segment.lyric || '').join('');
  const hasChord = segments.some((segment) => Boolean(segment.chord));
  const hasVisibleLyric = lyricText.trim().length > 0;

  if (!hasChord) {
    return (
      <div
        style={{
          fontSize: lyricFontSize,
          fontWeight: 700,
          lineHeight,
          color: lyricColor,
          width: allowWrap ? '100%' : undefined,
          textAlign: allowWrap ? 'center' : undefined,
          whiteSpace: allowWrap ? 'normal' : 'nowrap',
          overflowWrap: allowWrap ? 'anywhere' : 'normal',
          textWrap: allowWrap ? 'balance' : 'nowrap',
        }}
      >
        {lyricText}
      </div>
    );
  }

  if (!hasVisibleLyric) {
    return (
      <div
        style={{
          display: 'flex',
          gap: Math.max(14, Math.round(chordFontSize * 0.34)),
          alignItems: 'center',
          justifyContent: allowWrap ? 'center' : undefined,
          flexWrap: allowWrap ? 'wrap' : 'nowrap',
          width: allowWrap ? '100%' : undefined,
          whiteSpace: allowWrap ? 'normal' : 'nowrap',
        }}
      >
        {segments
          .map((segment) => segment.chord)
          .filter(Boolean)
          .map((chord, index) => (
            <MonitorChordDisplay
              key={`${lineKey}-instrumental-${index}`}
              chord={chord}
              fontSize={chordFontSize}
              color={chordColor}
            />
          ))}
      </div>
    );
  }

  const wordGroups = buildWordGroups(segments);
  const chordLaneHeight = Math.max(chordFontSize + 6, Math.round(lyricFontSize * 0.62));

  return (
    <div
      style={{
        display: 'block',
        fontSize: lyricFontSize,
        fontWeight: 700,
        lineHeight,
        color: lyricColor,
        width: allowWrap ? '100%' : undefined,
        textAlign: allowWrap ? 'center' : undefined,
        whiteSpace: allowWrap ? 'normal' : 'nowrap',
        textWrap: allowWrap ? 'balance' : 'nowrap',
      }}
    >
      {wordGroups.map((token, index) => {
        if (token.type === 'chord-only') {
          return (
            <React.Fragment key={`${lineKey}-co-${index}`}>
              {index > 0 && ' '}
              <span
                style={{
                  display: 'inline-block',
                  position: 'relative',
                  verticalAlign: 'top',
                  paddingTop: chordLaneHeight,
                  minWidth: Math.max(
                    Math.round(formatChordAccidentals(token.name).length * chordFontSize * 0.64),
                    Math.round(chordFontSize * 0.95),
                  ),
                  maxWidth: allowWrap ? '100%' : undefined,
                  overflowWrap: allowWrap ? 'anywhere' : 'normal',
                  lineHeight,
                }}
              >
                <span
                  style={{
                    pointerEvents: 'none',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    height: 0,
                    overflow: 'visible',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <MonitorChordDisplay chord={token.name} fontSize={chordFontSize} color={chordColor} />
                </span>
                {'\u00A0'}
              </span>
            </React.Fragment>
          );
        }

        return (
          <React.Fragment key={`${lineKey}-wg-${index}`}>
            {index > 0 && ' '}
            <span
              style={{
                display: 'inline-block',
                position: 'relative',
                verticalAlign: allowWrap ? 'bottom' : 'top',
                paddingTop: allowWrap && token.chords.length === 0 ? 0 : chordLaneHeight,
                maxWidth: allowWrap ? '100%' : undefined,
                overflowWrap: allowWrap ? 'anywhere' : 'normal',
                lineHeight,
              }}
            >
              {token.chords.length > 0 && (
                <span
                  style={{
                    pointerEvents: 'none',
                    position: 'absolute',
                    top: 0,
                    left: '50%', // Centrar dinámicamente todo el bloque de acordes
                    transform: 'translateX(-50%)',
                    display: 'flex', // Layout flex para evitar solapamiento visual
                    gap: '0.4em',    // Pequeño espacio para que no colapsen
                    width: 'max-content',
                  }}
                >
                  {token.chords.map((descriptor, chordIndex) => (
                    <span
                      key={`${lineKey}-ch-${index}-${chordIndex}`}
                      style={{
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <MonitorChordDisplay
                        chord={descriptor.name}
                        fontSize={chordFontSize}
                        color={chordColor}
                      />
                    </span>
                  ))}
                </span>
              )}
              {token.word}
            </span>
          </React.Fragment>
        );
      })}
    </div>
  );
}

const MONITOR_CAPTION = { margin: '22px 16px 7px', fontSize: 13, opacity: 0.55 };
const monitorChip = (active, extra = {}) => ({
  height: 36,
  borderRadius: 999,
  border: 'none',
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: 14,
  background: active ? '#0A84FF' : 'rgba(118,118,128,0.24)',
  color: '#f5f5f7',
  ...extra,
});
// "[Dm] [C]" → "Dm  C": chords read better without brackets and with room between them.
const stripChordBrackets = (line = '') => String(line).replace(/\]\s*\[/g, '\u2003').replace(/[\[\]]/g, '').replace(/ +/g, ' ').trim();

/** @param {{ songs?: any[]; eventId?: string; eventTitle?: string; userId?: string }} props */
export default function ConfidenceMonitor({ songs = [], eventId = '', eventTitle = '', userId = '' }) {
  const { eventKeys, announceEventKey } = useEventKeys(eventId);
  const [chordSpelling, setChordSpelling] = useChordSpelling();
  const [activeTrackIndex, setActiveTrackIndex] = useState(0);
  const [activeSectionIndex, setActiveSectionIndex] = useState(0);
  const [activeCueIndex, setActiveCueIndex] = useState(0);
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [settings, setSettings] = useState(loadSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [personalSettingsToast, setPersonalSettingsToast] = useState(null);
  const [sectionTimeRemaining, setSectionTimeRemaining] = useState(null);
  const [runtimeTrackDurations, setRuntimeTrackDurations] = useState({});
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 0,
    height: typeof window !== 'undefined' ? window.innerHeight : 0,
  }));
  const [heroScale, setHeroScale] = useState(1);
  const [previewScale, setPreviewScale] = useState(1);

  const timeline = useMemo(() => {
    const tracks = (songs || []).map((song) =>
      buildDisplayTrack({
        ...song,
        actualDurationSec: runtimeTrackDurations[String(song?.id ?? '')] ?? null,
      }),
    );
    return {
      eventId,
      eventTitle,
      tracks,
      totalCues: tracks.reduce((sum, track) => sum + track.cues.length, 0),
    };
  }, [eventId, eventTitle, runtimeTrackDurations, songs]);

  const activeTrackIndexRef = useRef(0);
  const activeSectionIndexRef = useRef(0);
  const activeCueIndexRef = useRef(0);
  const lastServerTimeRef = useRef(0);
  const lastReceiveTimestampRef = useRef(0);
  const lastPayloadSongIdRef = useRef('');
  // Live Director announces the lyric section (kind + order). The monitor's cue times come
  // from the mp3 markers, so they only choose the line inside that section, never the section.
  const announcedSectionRef = useRef({ songId: '', sectionIndex: -1 });
  const remoteIsPlayingRef = useRef(false);
  const lastHeartbeatAtRef = useRef(0);
  const interpolatedTimeRef = useRef(0);
  const smoothedDisplayTimeRef = useRef(0);
  const lastAppliedDisplayTimeRef = useRef(0);
  const lastFrameTimestampRef = useRef(0);
  const rafRef = useRef(null);
  const lastCountdownRef = useRef(null);
  const lastCountdownContextRef = useRef('');
  const mainStageRef = useRef(null);
  const mainContentRef = useRef(null);
  const previewStageRef = useRef(null);
  const previewContentRef = useRef(null);
  const pendingDurationLoadsRef = useRef(new Map());
  const runtimeTrackDurationsRef = useRef({});
  const timelineRef = useRef(timeline);
  const personalSettingsLoadedRef = useRef(false);
  const lastPersistedPersonalSettingsRef = useRef('');
  const personalSettingsToastTimeoutRef = useRef(null);

  const showPersonalSettingsToast = useCallback((title, detail = '') => {
    if (!title) return;
    if (personalSettingsToastTimeoutRef.current) {
      window.clearTimeout(personalSettingsToastTimeoutRef.current);
    }
    setPersonalSettingsToast({ title, detail });
    personalSettingsToastTimeoutRef.current = window.setTimeout(() => {
      setPersonalSettingsToast(null);
      personalSettingsToastTimeoutRef.current = null;
    }, REHEARSAL_PERSONAL_SETTINGS_TOAST_MS);
  }, []);

  useEffect(() => () => {
    if (personalSettingsToastTimeoutRef.current) {
      window.clearTimeout(personalSettingsToastTimeoutRef.current);
      personalSettingsToastTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    activeTrackIndexRef.current = activeTrackIndex;
  }, [activeTrackIndex]);

  useEffect(() => {
    activeSectionIndexRef.current = activeSectionIndex;
  }, [activeSectionIndex]);

  useEffect(() => {
    activeCueIndexRef.current = activeCueIndex;
  }, [activeCueIndex]);

  useEffect(() => {
    runtimeTrackDurationsRef.current = runtimeTrackDurations;
  }, [runtimeTrackDurations]);

  useEffect(() => {
    timelineRef.current = timeline;
  }, [timeline]);

  useEffect(() => {
    const handleResize = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const loadRuntimeTrackDuration = useCallback((track) => {
    const songId = String(track?.songId || '');
    const audioUrl = String(track?.audioUrl || '').trim();

    if (!songId || !audioUrl) return;
    if (runtimeTrackDurationsRef.current[songId] != null) return;
    if (pendingDurationLoadsRef.current.has(songId)) return;

    const probe = new Audio();
    probe.preload = 'metadata';

    const cleanup = () => {
      probe.removeEventListener('loadedmetadata', onLoadedMetadata);
      probe.removeEventListener('error', onLoadError);
      probe.src = '';
      pendingDurationLoadsRef.current.delete(songId);
    };

    const onLoadedMetadata = () => {
      const resolvedDuration = Number(probe.duration);
      if (Number.isFinite(resolvedDuration) && resolvedDuration > 1) {
        setRuntimeTrackDurations((current) => {
          if (current[songId] != null) return current;
          return {
            ...current,
            [songId]: resolvedDuration,
          };
        });
      }
      cleanup();
    };

    const onLoadError = () => {
      cleanup();
    };

    pendingDurationLoadsRef.current.set(songId, cleanup);
    probe.addEventListener('loadedmetadata', onLoadedMetadata);
    probe.addEventListener('error', onLoadError);
    probe.src = audioUrl;
    probe.load();
  }, []);

  useEffect(() => {
    loadRuntimeTrackDuration(timeline.tracks[activeTrackIndex]);
    loadRuntimeTrackDuration(timeline.tracks[activeTrackIndex + 1]);
  }, [activeTrackIndex, loadRuntimeTrackDuration, timeline.tracks]);

  useEffect(() => () => {
    pendingDurationLoadsRef.current.forEach((cleanup) => cleanup?.());
    pendingDurationLoadsRef.current.clear();
  }, []);

  useEffect(() => {
    if (activeTrackIndex >= timeline.tracks.length && timeline.tracks.length > 0) {
      setActiveTrackIndex(0);
      setActiveCueIndex(0);
      setActiveSectionIndex(0);
    }
  }, [activeTrackIndex, timeline.tracks.length]);

  const activeTrack = timeline.tracks[activeTrackIndex] || null;
  const personalSettingsContext = useMemo(() => ({
    userId,
    eventId,
    songId: activeTrack?.songId || '',
  }), [activeTrack?.songId, eventId, userId]);
  // El tono del evento es la base; el ajuste personal se suma encima.
  const eventKeySemitones = eventKeys[String(activeTrack?.songId || '')]?.semitones || 0;
  const personalChordShift = eventKeySemitones + Number(settings.transposeSteps || 0) - Number(settings.capoFret || 0);
  const activeTrackBaseTone = useMemo(
    () => {
      const tone = normalizeMonitorTone(activeTrack?.key || activeTrack?.originalKey || '');
      return tone ? transposeNoteBySteps(tone, eventKeySemitones) : '';
    },
    [activeTrack?.key, activeTrack?.originalKey, eventKeySemitones],
  );
  const buildPersonalSettingsToastDetail = useCallback((settingsValue, options = {}) => {
    const safeSettings = sanitizeRehearsalSongSettings(settingsValue);
    const targetTone = activeTrackBaseTone
      ? transposeNoteBySteps(activeTrackBaseTone, safeSettings.transposeSteps)
      : '';
    return formatRehearsalSongSettingsSummary(safeSettings, {
      includeNeutral: Boolean(options.includeNeutral),
      targetTone,
    });
  }, [activeTrackBaseTone]);
  const activeCue = activeTrack?.cues[activeCueIndex] || null;
  const nextCue = activeTrack?.cues[activeCueIndex + 1] || null;

  useEffect(() => {
    let cancelled = false;

    personalSettingsLoadedRef.current = false;
    lastPersistedPersonalSettingsRef.current = '';
    setSettings((current) => ({
      ...current,
      transposeSteps: 0,
      capoFret: 0,
    }));

    const loadPersonalSettings = async () => {
      const loadedSettings = sanitizeRehearsalSongSettings(
        await loadRehearsalSongSettings(supabase, personalSettingsContext),
      );
      if (cancelled) return;

      setSettings((current) => ({
        ...current,
        transposeSteps: loadedSettings.transposeSteps,
        capoFret: loadedSettings.capoFret,
      }));
      lastPersistedPersonalSettingsRef.current = JSON.stringify(loadedSettings);
      personalSettingsLoadedRef.current = true;

      if (hasPersonalRehearsalSongSettings(loadedSettings)) {
        showPersonalSettingsToast(
          'Tus acordes guardados se cargaron para este domingo.',
          buildPersonalSettingsToastDetail(loadedSettings),
        );
      }
    };

    void loadPersonalSettings();

    return () => {
      cancelled = true;
    };
  }, [buildPersonalSettingsToastDetail, personalSettingsContext, showPersonalSettingsToast]);

  useEffect(() => {
    if (!personalSettingsLoadedRef.current) return undefined;

    const nextSettings = sanitizeRehearsalSongSettings({
      transposeSteps: settings.transposeSteps,
      capoFret: settings.capoFret,
    });
    const nextSignature = JSON.stringify(nextSettings);
    if (lastPersistedPersonalSettingsRef.current === nextSignature) return undefined;

    const saveTimeout = window.setTimeout(() => {
      void saveRehearsalSongSettings(supabase, personalSettingsContext, nextSettings).then((savedSettings) => {
        const safeSettings = sanitizeRehearsalSongSettings(savedSettings);
        lastPersistedPersonalSettingsRef.current = JSON.stringify(safeSettings);
        showPersonalSettingsToast(
          'Ajuste guardado para este domingo.',
          buildPersonalSettingsToastDetail(safeSettings, { includeNeutral: true }),
        );
      });
    }, 450);

    return () => window.clearTimeout(saveTimeout);
  }, [
    buildPersonalSettingsToastDetail,
    personalSettingsContext,
    settings.capoFret,
    settings.transposeSteps,
    showPersonalSettingsToast,
  ]);

  const nextSectionLabel = useMemo(() => {
    if (!activeTrack || !activeCue) return null;
    const nextSection = activeTrack.sections[activeCue.sectionIndex + 1];
    return activeCue.cueIndex === activeCue.totalCuesInSection - 1 && nextSection
      ? nextSection.label
      : null;
  }, [activeCue, activeTrack]);

  const findCueAtTime = useCallback((time, track) => {
    if (!track || !Array.isArray(track.cues) || track.cues.length === 0) return 0;

    for (let index = track.cues.length - 1; index >= 0; index -= 1) {
      const cue = track.cues[index];

      let anticipation = 0;
      if (index > 0 && cue?.estimatedStartSec != null) {
        const previousCue = track.cues[index - 1];
        // 150ms exactos para compensar latencia de red sin que el salto
        // visual se sienta desfasado cuando se configuran los marcadores con alta precisión.
        const defaultAnticipation = SYNC_ANTICIPATION_SEC;

        // Limitar la anticipación a un 40% de la duración del cue anterior
        // para no solapar los saltos en la pantalla si los cues son rapidísimos
        const maxAnticipation = previousCue?.estimatedStartSec != null
          ? Math.max(0, (cue.estimatedStartSec - previousCue.estimatedStartSec) * 0.6)
          : defaultAnticipation;

        anticipation = Math.min(defaultAnticipation, maxAnticipation);
      }

      const switchAt =
        cue?.estimatedStartSec != null
          ? cue.estimatedStartSec - anticipation
          : null;

      if (switchAt != null && time >= switchAt) {
        return index;
      }
    }

    return 0;
  }, []);

  const syncDisplayState = useCallback((trackIndex, cueIndex, fallbackSectionIndex = 0) => {
    const track = timelineRef.current.tracks[trackIndex] || null;
    if (!track) return null;

    let nextCueIndex = Math.max(0, Math.min(cueIndex, Math.max(track.cues.length - 1, 0)));
    const announced = announcedSectionRef.current;
    const announcedIndex = liveAnnouncedSectionIndex(announced, performance.now(), undefined, activeSectionIndexRef.current);
    const announcedFresh = Date.now() - lastHeartbeatAtRef.current < 5000;
    const announcedSection = announcedFresh && announced.songId === String(track.songId) ? track.sections[announcedIndex] : null;
    const timedSection = track.cues[nextCueIndex]?.sectionIndex;
    if (announcedSection && Number.isInteger(announcedSection.startCueIndex) && timedSection !== announcedIndex) {
      const lastCue = Math.max(announcedSection.startCueIndex, announcedSection.startCueIndex + (announcedSection.cueCount ?? track.cues.filter(item => item?.sectionIndex === announcedIndex).length) - 1);
      nextCueIndex = Number(timedSection) > announcedIndex ? lastCue : announcedSection.startCueIndex;
    }
    const cue = track.cues[nextCueIndex] || null;
    const nextSectionIndex = cue?.sectionIndex ?? fallbackSectionIndex;

    activeTrackIndexRef.current = trackIndex;
    activeCueIndexRef.current = nextCueIndex;
    activeSectionIndexRef.current = nextSectionIndex;

    setActiveTrackIndex((current) => (current === trackIndex ? current : trackIndex));
    setActiveCueIndex((current) => (current === nextCueIndex ? current : nextCueIndex));
    setActiveSectionIndex((current) => (current === nextSectionIndex ? current : nextSectionIndex));

    return cue;
  }, []);

  const moveToCue = useCallback((trackIndex, cueIndex) => {
    const track = timelineRef.current.tracks[trackIndex] || null;
    if (!track) return;

    const nextCueIndex = Math.max(0, Math.min(cueIndex, Math.max(track.cues.length - 1, 0)));
    syncDisplayState(trackIndex, nextCueIndex, track.cues[nextCueIndex]?.sectionIndex ?? 0);
  }, [syncDisplayState]);

  const getAuthoritativeRemoteTime = useCallback((now = performance.now()) => {
    if (lastReceiveTimestampRef.current <= 0) {
      return lastServerTimeRef.current;
    }

    if (!remoteIsPlayingRef.current) {
      return lastServerTimeRef.current;
    }

    const elapsed = Math.max(0, (now - lastReceiveTimestampRef.current) / 1000);
    return lastServerTimeRef.current + Math.min(elapsed, MAX_SERVER_LOOKAHEAD_SEC);
  }, []);

  useEffect(() => {
    const loop = () => {
      const now = performance.now();
      const trackIndex = activeTrackIndexRef.current;
      const track = timelineRef.current.tracks[trackIndex] || null;
      const previousFrameTimestamp = lastFrameTimestampRef.current || now;
      const frameDelta = Math.min(
        Math.max(0, (now - previousFrameTimestamp) / 1000),
        MAX_FRAME_DELTA_SEC,
      );
      lastFrameTimestampRef.current = now;

      if (track && lastReceiveTimestampRef.current > 0) {
        const authoritativeTime = getAuthoritativeRemoteTime(now);
        let nextDisplayTime = smoothedDisplayTimeRef.current;

        if (!Number.isFinite(nextDisplayTime) || nextDisplayTime <= 0) {
          nextDisplayTime = authoritativeTime;
        } else if (remoteIsPlayingRef.current) {
          const projectedForward = nextDisplayTime + frameDelta;
          const driftAfterForward = authoritativeTime - projectedForward;

          if (Math.abs(driftAfterForward) >= SYNC_DRIFT_HARD_SEC) {
            nextDisplayTime = authoritativeTime;
          } else if (driftAfterForward > SYNC_DRIFT_SOFT_SEC) {
            nextDisplayTime = projectedForward + Math.min(driftAfterForward * 0.35, 0.08);
          } else if (driftAfterForward < -SYNC_DRIFT_SOFT_SEC) {
            nextDisplayTime = nextDisplayTime;
          } else {
            nextDisplayTime = projectedForward;
          }

          nextDisplayTime = Math.max(nextDisplayTime, lastAppliedDisplayTimeRef.current);
        } else {
          nextDisplayTime = authoritativeTime;
        }

        smoothedDisplayTimeRef.current = nextDisplayTime;
        lastAppliedDisplayTimeRef.current = nextDisplayTime;
        interpolatedTimeRef.current = nextDisplayTime;

        const timedCueIndex = findCueAtTime(nextDisplayTime, track);
        const timedSection = track.cues[timedCueIndex]?.sectionIndex;
        const announced = announcedSectionRef.current;
        // The director's lyric section wins over the local cue timing; it moves to the next
        // section a little early (LIVE_SECTION_LEAD_SEC) by counting down on this clock.
        const announcedIndex = liveAnnouncedSectionIndex(announced, performance.now(), undefined, activeSectionIndexRef.current);
        const sectionOverridden = Date.now() - lastHeartbeatAtRef.current < 5000 && announced.songId === String(track.songId) && announcedIndex >= 0 && timedSection !== announcedIndex;
        if (sectionOverridden
          ? activeSectionIndexRef.current !== announcedIndex
          : timedCueIndex !== activeCueIndexRef.current) {
          syncDisplayState(trackIndex, timedCueIndex, timedSection ?? 0);
        }
        const nextCueIndex = activeCueIndexRef.current;

        const cue = track.cues[nextCueIndex] || null;
        const section = cue ? track.sections[cue.sectionIndex] : null;
        const trustedSectionEnd = resolveTrustedSectionEnd(section);

        if (trustedSectionEnd != null) {
          const countdownContext = `${track.songId}:${cue?.sectionIndex ?? -1}`;
          if (lastCountdownContextRef.current !== countdownContext) {
            lastCountdownContextRef.current = countdownContext;
            lastCountdownRef.current = null;
          }

          const remainingSeconds = Math.max(0, trustedSectionEnd - nextDisplayTime);
          const visibleCountdown = Math.ceil(remainingSeconds);
          const stableCountdown = remoteIsPlayingRef.current && lastCountdownRef.current != null
            ? Math.min(lastCountdownRef.current, visibleCountdown)
            : visibleCountdown;

          if (lastCountdownRef.current !== stableCountdown) {
            lastCountdownRef.current = stableCountdown;
            setSectionTimeRemaining(stableCountdown);
          }
        } else if (lastCountdownRef.current !== null) {
          lastCountdownContextRef.current = '';
          lastCountdownRef.current = null;
          setSectionTimeRemaining(null);
        }
      } else if (lastCountdownRef.current !== null) {
        lastCountdownContextRef.current = '';
        lastCountdownRef.current = null;
        setSectionTimeRemaining(null);
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [findCueAtTime, getAuthoritativeRemoteTime, syncDisplayState]);

  useEffect(() => {
    const channel = supabase.channel(buildLiveDirectorSyncChannelName({ eventId }), {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'SECTION_CHANGE' }, ({ payload }) => {
        if (!payload?.songId) return;

        lastHeartbeatAtRef.current = Date.now();
        setConnectionStatus('connected');

        const nextSongId = String(payload.songId);
        announceEventKey(nextSongId, payload.eventKeyTarget);
        announcedSectionRef.current = payload.sheetAligned === true && Number.isInteger(payload.sectionIndex)
          ? { ...payload, songId: nextSongId, receivedAt: performance.now() }
          : { songId: '', sectionIndex: -1 };
        const songChanged = nextSongId !== String(lastPayloadSongIdRef.current);
        const receiveTimestamp = performance.now();

        const offsetSeconds = Number.isFinite(Number(payload.sectionOffsetSeconds))
          ? Number(payload.sectionOffsetSeconds)
          : 0;
        const resolvedCurrentTime =
          typeof payload.currentTime === 'number'
            ? payload.currentTime
            : typeof payload.currentTimeRaw === 'number'
              ? Math.max(0, payload.currentTimeRaw - offsetSeconds)
              : null;
        const previousServerTime = lastServerTimeRef.current;
        const advancedWhileMarkedPaused =
          typeof resolvedCurrentTime === 'number' &&
          resolvedCurrentTime > previousServerTime + 0.35;
        const incomingIsPlaying =
          typeof payload.isPlaying === 'boolean'
            ? (payload.isPlaying || advancedWhileMarkedPaused)
            : remoteIsPlayingRef.current || advancedWhileMarkedPaused;

        if (typeof resolvedCurrentTime === 'number') {
          const currentDisplayTime =
            smoothedDisplayTimeRef.current || interpolatedTimeRef.current || resolvedCurrentTime;
          const drift = resolvedCurrentTime - currentDisplayTime;
          const sectionJump =
            typeof payload.sectionIndex === 'number' &&
            payload.sectionIndex !== activeSectionIndexRef.current;
          const shouldSnapImmediately =
            songChanged ||
            lastReceiveTimestampRef.current <= 0 ||
            !incomingIsPlaying ||
            Math.abs(drift) >= SYNC_DRIFT_HARD_SEC ||
            (sectionJump && Math.abs(drift) >= SYNC_SECTION_SNAP_DRIFT_SEC);

          remoteIsPlayingRef.current = incomingIsPlaying;
          lastPayloadSongIdRef.current = nextSongId;
          lastServerTimeRef.current = resolvedCurrentTime;
          lastReceiveTimestampRef.current = receiveTimestamp;
          if (shouldSnapImmediately) {
            smoothedDisplayTimeRef.current = resolvedCurrentTime;
            lastAppliedDisplayTimeRef.current = resolvedCurrentTime;
            interpolatedTimeRef.current = resolvedCurrentTime;
            lastFrameTimestampRef.current = receiveTimestamp;
          }
        } else {
          remoteIsPlayingRef.current = incomingIsPlaying;
          lastPayloadSongIdRef.current = nextSongId;
        }

        const matchedTrackIndex = timelineRef.current.tracks.findIndex(
          (track) => String(track.songId) === nextSongId,
        );

        let resolvedTrackIndex = activeTrackIndexRef.current;
        if (matchedTrackIndex >= 0) {
          resolvedTrackIndex = matchedTrackIndex;
          if (matchedTrackIndex !== activeTrackIndexRef.current) {
            activeTrackIndexRef.current = matchedTrackIndex;
            setActiveTrackIndex(matchedTrackIndex);
          }
        }

        if (typeof payload.sectionIndex === 'number') {
          const track = timelineRef.current.tracks[resolvedTrackIndex] || null;
          const section = track?.sections[payload.sectionIndex] || null;
          const hasCueTiming = Boolean(
            track?.cues?.some(
              (cue) => cue?.estimatedStartSec != null && cue?.estimatedEndSec != null,
            ),
          );

          if (track && typeof resolvedCurrentTime === 'number' && hasCueTiming) {
            const cueIndex = findCueAtTime(resolvedCurrentTime, track);
            const derivedSectionIndex =
              cueIndex >= 0
                ? Number.isFinite(Number(track.cues[cueIndex]?.sectionIndex))
                  ? Number(track.cues[cueIndex]?.sectionIndex)
                  : payload.sectionIndex
                : payload.sectionIndex;
            syncDisplayState(resolvedTrackIndex, cueIndex, derivedSectionIndex);
          } else if (section && (typeof resolvedCurrentTime !== 'number' || !hasCueTiming)) {
            syncDisplayState(resolvedTrackIndex, section.startCueIndex, payload.sectionIndex);
          } else if (typeof resolvedCurrentTime !== 'number') {
            activeSectionIndexRef.current = payload.sectionIndex;
            setActiveSectionIndex((current) => (current === payload.sectionIndex ? current : payload.sectionIndex));
          }
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('connected');
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [announceEventKey, eventId, findCueAtTime, syncDisplayState]);

  useEffect(() => {
    const check = setInterval(() => {
      if (lastHeartbeatAtRef.current === 0) return;
      const sinceHeartbeat = Date.now() - lastHeartbeatAtRef.current;
      if (sinceHeartbeat > 15000) {
        setConnectionStatus('disconnected');
        return;
      }
      if (sinceHeartbeat > 5000) {
        setConnectionStatus('stale');
        return;
      }
      setConnectionStatus('connected');
    }, 2000);

    return () => clearInterval(check);
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (showSettings) {
        if (event.key === 'Escape') setShowSettings(false);
        return;
      }

      if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault();
        moveToCue(activeTrackIndexRef.current, activeCueIndexRef.current + 1);
        return;
      }

      if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        moveToCue(activeTrackIndexRef.current, activeCueIndexRef.current - 1);
        return;
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        moveToCue(Math.min(activeTrackIndexRef.current + 1, Math.max(timeline.tracks.length - 1, 0)), 0);
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        moveToCue(Math.max(activeTrackIndexRef.current - 1, 0), 0);
        return;
      }

      if (event.key === ' ') {
        event.preventDefault();
        document.documentElement.requestFullscreen?.().catch(() => { });
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        setShowSettings(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moveToCue, showSettings, timeline.tracks.length]);

  useEffect(() => {
    try { localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings)); } catch {}
  }, [settings]);

  useEffect(() => {
    let wakeLock = null;

    const requestWakeLock = async () => {
      try {
        wakeLock = await navigator.wakeLock?.request('screen');
      } catch {
        wakeLock = null;
      }
    };

    requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      wakeLock?.release?.();
    };
  }, []);

  const isMobile = Math.min(viewport.width, viewport.height) < 500;
  const isMobilePortrait = isMobile && viewport.height >= viewport.width;
  const shouldWrapMobileLyrics = isMobilePortrait;
  const fontScale = FONT_SIZES[settings.fontSize] || FONT_SIZES.standard;
  const bpmLabel = formatBpmLabel(activeTrack?.bpm);
  const cueLineCount = activeCue?.lines?.length || activeCue?.rawLines?.length || 0;
  const longestCueLineLength = getLongestCueLineLength(activeCue);
  const cueDensityScale = cueLineCount <= 2 ? 1.24 : cueLineCount === 3 ? 1.12 : 1;
  const mobileFontCaps = settings.fontSize === 'large'
    ? { lyrics: 46, chords: 32 }
    : settings.fontSize === 'compact'
      ? { lyrics: 34, chords: 24 }
      : { lyrics: 40, chords: 28 };
  const displayFontScale = {
    lyrics: Math.min(
      Math.round(fontScale.lyrics * cueDensityScale),
      isMobile ? mobileFontCaps.lyrics : 82,
    ),
    chords: Math.min(
      Math.round(fontScale.chords * Math.min(cueDensityScale * 1.12, 1.3)),
      isMobile ? mobileFontCaps.chords : 60,
    ),
    next: fontScale.next,
    countdown: fontScale.countdown,
  };
  const showBottomPreview = settings.showNextCue && Boolean(nextCue || nextSectionLabel);
  const showLegacyBottomPreview = false;
  const nextCuePreviewLines = buildCuePreviewLines(
    nextCue,
    viewport.width >= 980 ? 2 : 1,
  );
  const nextCueChordTokens = useMemo(() => extractCueChordTokens(nextCue, 4), [nextCue]);
  const nextCuePrimaryChord = nextCueChordTokens[0] || null;
  const nextCueTitle = nextSectionLabel || nextCue?.sectionLabel || 'Sigue';
  const mainTransformOrigin = 'center center';
  const bottomPreviewHeight = showBottomPreview
    ? Math.min(Math.max(Math.round(viewport.height * 0.17), 132), Math.round(viewport.height * 0.24))
    : 0;

  useLayoutEffect(() => {
    const stage = mainStageRef.current;
    const content = mainContentRef.current;
    if (!stage || !content) {
      setHeroScale(1);
      return undefined;
    }

    let frameId = 0;

    const computeScale = () => {
      const availableWidth = stage.clientWidth;
      const availableHeight = stage.clientHeight;
      const naturalWidth = content.scrollWidth;
      const naturalHeight = content.scrollHeight;
      const readableWidth = getReadableStageWidthCap({
        availableWidth,
        cueLineCount,
        longestLineLength: longestCueLineLength,
        hasSidePreview: false,
      });

      if (!availableWidth || !availableHeight || !naturalWidth || !naturalHeight) {
        setHeroScale(1);
        return;
      }

      const widthScale = shouldWrapMobileLyrics
        ? 1
        : (readableWidth || availableWidth) / naturalWidth;
      const heightScale = availableHeight / naturalHeight;
      const landscapeTwoLineMinimumScale = Math.min(
        1,
        18 / Math.max(displayFontScale.lyrics, 1),
      );
      const minimumScale = isMobilePortrait
        ? 0.78
        : isMobile
          ? landscapeTwoLineMinimumScale
          : 0.72;
      const nextScale = Math.max(minimumScale, Math.min(widthScale, heightScale, 2.4));

      setHeroScale((current) => (Math.abs(current - nextScale) > 0.02 ? nextScale : current));
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(computeScale);
    };

    computeScale();

    const resizeObserver = new ResizeObserver(scheduleMeasure);
    resizeObserver.observe(stage);
    resizeObserver.observe(content);

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
    };
  }, [
    activeCue?.id,
    activeCue?.type,
    activeCue?.lines?.length,
    activeCue?.rawLines?.length,
    cueLineCount,
    longestCueLineLength,
    personalChordShift,
    settings.showChords,
    showBottomPreview,
    displayFontScale.lyrics,
    displayFontScale.chords,
    isMobile,
    isMobilePortrait,
    shouldWrapMobileLyrics,
    viewport.width,
    viewport.height,
  ]);

  useLayoutEffect(() => {
    const stage = previewStageRef.current;
    const content = previewContentRef.current;

    if (!showBottomPreview || !stage || !content) {
      setPreviewScale(1);
      return undefined;
    }

    let frameId = 0;

    const computeScale = () => {
      const availableWidth = stage.clientWidth;
      const availableHeight = stage.clientHeight;
      const naturalWidth = content.scrollWidth;
      const naturalHeight = content.scrollHeight;

      if (!availableWidth || !availableHeight || !naturalWidth || !naturalHeight) {
        setPreviewScale(1);
        return;
      }

      const widthScale = (availableWidth * 0.99) / naturalWidth;
      const heightScale = (availableHeight * 0.97) / naturalHeight;
      const nextScale = Math.max(0.92, Math.min(widthScale, heightScale, 1.7));

      setPreviewScale((current) => (Math.abs(current - nextScale) > 0.02 ? nextScale : current));
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(computeScale);
    };

    computeScale();

    const resizeObserver = new ResizeObserver(scheduleMeasure);
    resizeObserver.observe(stage);
    resizeObserver.observe(content);

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
    };
  }, [
    nextCue?.id,
    nextCueTitle,
    nextCuePreviewLines,
    personalChordShift,
    showBottomPreview,
    viewport.width,
    viewport.height,
  ]);

  return (
    <div
      lang="es"
      style={{
        width: '100vw',
        height: '100dvh',
        background: '#0a0a0a',
        color: '#f0f0f0',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      <style>{`
        @keyframes confidence-pulse {
          0% { opacity: 1; }
          50% { opacity: 0.55; }
          100% { opacity: 1; }
        }
        .monitor-switch { appearance: none; -webkit-appearance: none; position: relative; width: 51px; height: 31px; flex-shrink: 0; border-radius: 999px; background: rgba(120,120,128,0.32); cursor: pointer; transition: background-color 0.2s; margin: 0; }
        .monitor-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: #fff; box-shadow: 0 3px 8px rgba(0,0,0,0.15); transition: transform 0.2s; }
        .monitor-switch:checked { background: #34C759; }
        .monitor-switch:checked::after { transform: translateX(20px); }
        .monitor-switch:focus-visible { outline: 2px solid #0A84FF; outline-offset: 2px; }
      `}</style>

      {settings.showSongInfo && (
        <div
          style={{
            height: isMobile ? 32 : 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: isMobile ? '0 12px' : '0 20px',
            fontSize: isMobile ? 13 : 16,
            fontWeight: 600,
            opacity: 0.76,
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            gap: 20,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              minWidth: 0,
            }}
          >
            <span
              style={{
                opacity: 0.55,
                fontSize: isMobile ? 12 : 14,
                fontWeight: 500,
                whiteSpace: 'nowrap',
              }}
            >
              {eventTitle || 'Monitor'}
            </span>
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {activeTrack?.title || 'Esperando sync'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexShrink: 0 }}>
            {activeTrack?.key && activeTrack.key !== '-' && (
              <span
                style={{
                  padding: isMobile ? '2px 8px' : '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.1)',
                  fontSize: isMobile ? 11 : 14,
                }}
              >
                {spellChord(eventKeys[String(activeTrack?.songId || '')]?.targetKey || activeTrack.key, chordSpelling)}
              </span>
            )}
            {bpmLabel && (
              <span
                style={{
                  padding: isMobile ? '2px 8px' : '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.1)',
                  fontSize: isMobile ? 11 : 14,
                }}
              >
                {bpmLabel}
              </span>
            )}
            <span style={{ fontSize: isMobile ? 11 : 14, opacity: 0.55, fontVariantNumeric: 'tabular-nums' }}>
              {timeline.tracks.length > 0 ? `${activeTrackIndex + 1}/${timeline.tracks.length}` : '0/0'}
            </span>
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                flexShrink: 0,
                background: connectionStatus === 'connected' ? '#34C759' : connectionStatus === 'stale' ? '#FF9F0A' : '#FF3B30',
                transition: 'background 300ms',
              }}
            />
            {(
              <button
                type="button"
                aria-label="Ajustes del monitor"
                title="Ajustes del monitor (Esc)"
                onClick={() => setShowSettings(true)}
                style={{
                  minWidth: isMobile ? 24 : 28,
                  height: isMobile ? 24 : 28,
                  padding: '0 6px',
                  borderRadius: 999,
                  border: 'none',
                  background: settings.capoFret > 0 || settings.transposeSteps !== 0 ? 'rgba(99,102,241,0.35)' : 'rgba(255,255,255,0.08)',
                  color: settings.capoFret > 0 || settings.transposeSteps !== 0 ? '#a5b4fc' : 'rgba(255,255,255,0.5)',
                  fontSize: isMobile ? 11 : 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  lineHeight: 1,
                }}
              >
                {settings.capoFret > 0 ? `C${settings.capoFret}` : settings.transposeSteps !== 0 ? '±' : (
                  <svg width={isMobile ? 13 : 15} height={isMobile ? 13 : 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {activeCue && (
        <div
          style={{
            height: isMobile ? 28 : 52,
            display: 'flex',
            alignItems: 'center',
            gap: isMobile ? 8 : 12,
            padding: isMobile ? '0 10px' : '0 20px',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              padding: isMobile ? '2px 10px' : '4px 14px',
              borderRadius: 999,
              fontWeight: 700,
              fontSize: isMobile ? 13 : 17,
              background: toRgba(activeCue.sectionColor, 1),
              color: '#fff',
            }}
          >
            {activeCue.sectionShortLabel}
          </span>
          {!isMobile && (
            <span style={{ fontSize: 16, opacity: 0.6, fontWeight: 500 }}>
              {activeCue.sectionLabel}
            </span>
          )}
          {activeCue.totalCuesInSection > 1 && (
            <div style={{ display: 'flex', gap: 6, marginLeft: 8 }}>
              {Array.from({ length: activeCue.totalCuesInSection }, (_, index) => (
                <span
                  key={`${activeCue.id}-dot-${index}`}
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background:
                      index === activeCue.cueIndex
                        ? toRgba(activeCue.sectionColor, 1)
                        : 'rgba(255,255,255,0.2)',
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          padding: isMobile ? '0 10px 6px' : '0 24px 10px',
          transition: 'opacity 300ms ease',
          minHeight: 0,
        }}
      >
        <div
          ref={mainStageRef}
          style={{
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            paddingBottom: showBottomPreview ? 6 : 0,
            overflow: 'hidden',
            flex: 1,
          }}
        >
          {!activeCue && (
            <div style={{ textAlign: 'center', opacity: 0.5 }}>
              <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>
                Esperando sincronización
              </div>
              <div style={{ fontSize: 16 }}>
                Abre el modo director en <strong>/ensayo/[id]</strong> para enviar el estado en vivo.
              </div>
            </div>
          )}

          {activeCue && (
            <div
              style={{
                transform: `translateZ(0) scale(${heroScale})`,
                transformOrigin: mainTransformOrigin,
                willChange: 'transform',
                backfaceVisibility: 'hidden',
                width: shouldWrapMobileLyrics ? '100%' : isMobile ? 'max-content' : 'fit-content',
                maxWidth: shouldWrapMobileLyrics || !isMobile ? '100%' : 'none',
              }}
            >
              <div
                ref={mainContentRef}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: shouldWrapMobileLyrics ? '100%' : isMobile ? 'max-content' : 'fit-content',
                  maxWidth: shouldWrapMobileLyrics || !isMobile ? 'min(1580px, 100%)' : 'none',
                }}
              >
                {activeCue.type === 'lyrics' &&
                  activeCue.lines.map((segments, lineIndex) => (
                    <div
                      key={`${activeCue.id}-line-${lineIndex}`}
                      style={{
                        marginBottom: isMobile ? 7 : 10,
                        width: shouldWrapMobileLyrics ? '100%' : isMobile ? 'max-content' : undefined,
                        minWidth: 0,
                      }}
                    >
                      <MonitorChordOverlayLine
                        segments={
                          settings.showChords
                            ? segments.map((segment) => ({
                                ...segment,
                                chord: spellChord(transposeChordBySteps(segment.chord, personalChordShift), chordSpelling),
                              }))
                            : segments.map((segment) => ({ ...segment, chord: '' }))
                        }
                        lineKey={`${activeCue.id}-line-${lineIndex}`}
                        lyricFontSize={displayFontScale.lyrics}
                        chordFontSize={displayFontScale.chords}
                        chordColor={toRgba(activeCue.sectionColor, 0.86)}
                        lyricColor="#f0f0f0"
                        lineHeight={cueLineCount <= 2 ? 1.12 : 1.18}
                        allowWrap={shouldWrapMobileLyrics}
                      />
                    </div>
                  ))}

                {activeCue.type === 'instrumental' && (
                  <div style={{ textAlign: 'center', opacity: 0.9 }}>
                    <div
                      style={{
                        fontSize: isMobile ? 18 : 24,
                        fontWeight: 500,
                        marginBottom: 16,
                      }}
                    >
                      Instrumental
                    </div>
                    <div
                      style={{
                        fontSize: displayFontScale.chords,
                        fontWeight: 800,
                        color: toRgba(activeCue.sectionColor, 0.92),
                        lineHeight: 1.2,
                        maxWidth: '100%',
                        display: 'grid',
                        gap: isMobile ? 6 : 10,
                        overflowWrap: shouldWrapMobileLyrics ? 'anywhere' : 'normal',
                      }}
                    >
                      {activeCue.rawLines.map((line, lineIndex) => (
                        <div
                          key={`${activeCue.id}-instrumental-line-${lineIndex}`}
                          style={{
                            whiteSpace: shouldWrapMobileLyrics ? 'normal' : 'nowrap',
                            textWrap: shouldWrapMobileLyrics ? 'balance' : 'nowrap',
                          }}
                        >
                          {stripChordBrackets(spellChordProLine(transposeLineBySteps(line, personalChordShift), chordSpelling))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeCue.type === 'empty' && (
                  <div style={{ textAlign: 'center', fontSize: 20, opacity: 0.4 }}>
                    {activeCue.sectionLabel}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {showBottomPreview && isMobile && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 8px',
              height: 32,
              flexShrink: 0,
              borderTop: '1px solid rgba(255,255,255,0.07)',
              overflow: 'hidden',
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 500, opacity: 0.45, flexShrink: 0 }}>
              Sigue
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: nextCue ? toRgba(nextCue.sectionColor, 0.9) : '#f0f0f0',
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              {nextCueTitle}
            </span>
            {nextCuePreviewLines[0] && (
              <>
                <span style={{ opacity: 0.2, flexShrink: 0, fontSize: 10 }}>›</span>
                <span
                  style={{
                    fontSize: 17,
                    fontWeight: 500,
                    opacity: 0.72,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  {stripChordBrackets(nextCuePreviewLines[0])}
                </span>
              </>
            )}
          </div>
        )}

        {showBottomPreview && !isMobile && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              paddingTop: 4,
              width: '100%',
            }}
          >
            <div
              style={{
                background: 'rgba(255,255,255,0.06)',
                borderRadius: 18,
                padding: viewport.width >= 1180 ? '12px 20px 14px' : '12px 16px 14px',
                width: '100%',
                minHeight: bottomPreviewHeight,
                maxHeight: Math.max(bottomPreviewHeight, 132),
                display: 'flex',
                flexDirection: viewport.width >= 900 ? 'row' : 'column',
                alignItems: viewport.width >= 900 ? 'stretch' : 'flex-start',
                gap: viewport.width >= 900 ? 22 : 10,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: viewport.width >= 1180 ? 248 : viewport.width >= 900 ? 224 : '100%',
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 500,
                    opacity: 0.5,
                    marginBottom: 6,
                  }}
                >
                  Sigue
                </div>

                <div
                  style={{
                    fontSize: viewport.width >= 1400 ? 34 : viewport.width >= 1180 ? 31 : 27,
                    fontWeight: 800,
                    color: nextCue ? toRgba(nextCue.sectionColor, 0.96) : '#f0f0f0',
                    marginBottom: nextCue?.totalCuesInSection > 1 ? 12 : 0,
                    lineHeight: 1.04,
                  }}
                >
                  {nextCueTitle}
                </div>

                {settings.showChords && nextCuePrimaryChord && (
                  <div
                    style={{
                      marginTop: 10,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minWidth: viewport.width >= 1180 ? 168 : 148,
                        padding: viewport.width >= 1180 ? '10px 20px' : '9px 18px',
                        borderRadius: 16,
                        background: toRgba(nextCue?.sectionColor || activeCue?.sectionColor || [249, 115, 22], 0.16),
                      }}
                    >
                      <MonitorChordDisplay
                        chord={spellChord(transposeChordBySteps(nextCuePrimaryChord, personalChordShift), chordSpelling)}
                        fontSize={viewport.width >= 1180 ? 44 : 40}
                        color={toRgba(nextCue?.sectionColor || activeCue?.sectionColor || [249, 115, 22], 0.98)}
                      />
                    </span>
                  </div>
                )}

                {nextCue?.totalCuesInSection > 1 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                    {Array.from({ length: nextCue.totalCuesInSection }, (_, index) => (
                      <span
                        key={`${nextCue.id}-preview-dot-${index}`}
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background:
                            index === nextCue.cueIndex
                              ? toRgba(nextCue.sectionColor, 0.92)
                              : 'rgba(255,255,255,0.16)',
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div
                ref={previewStageRef}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 8,
                  minWidth: 0,
                  flex: 1,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    transform: `translateZ(0) scale(${previewScale})`,
                    transformOrigin: 'left center',
                    willChange: 'transform',
                    width: 'fit-content',
                    maxWidth: '100%',
                  }}
                >
                  <div
                    ref={previewContentRef}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      minWidth: 0,
                      width: 'fit-content',
                      maxWidth: '100%',
                    }}
                  >
                    {nextCuePreviewLines.length > 0 ? (
                      nextCuePreviewLines.map((line, index) => (
                        <div
                          key={`${nextCue?.id || nextCueTitle}-preview-line-${index}`}
                          style={{
                            fontSize:
                              index === 0
                                ? (viewport.width >= 1400 ? 34 : viewport.width >= 1180 ? 31 : 28)
                                : (viewport.width >= 1400 ? 24 : viewport.width >= 1180 ? 22 : 19),
                            lineHeight: index === 0 ? 1.05 : 1.1,
                            fontWeight: index === 0 ? 760 : 620,
                            opacity: index === 0 ? 0.98 : 0.76,
                            wordBreak: 'break-word',
                            overflow: 'hidden',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                          }}
                        >
                          {stripChordBrackets(line)}
                        </div>
                      ))
                    ) : (
                      <div style={{ fontSize: 24, opacity: 0.58 }}>
                        Esperando el siguiente cue…
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {showLegacyBottomPreview && (
        <div
          style={{
            height: 60,
            display: 'flex',
            alignItems: 'center',
            padding: '0 40px',
            opacity: 0.36,
            fontSize: displayFontScale.next,
            fontWeight: 400,
            borderTop: '1px solid rgba(255,255,255,0.06)',
            gap: 12,
            overflow: 'hidden',
          }}
        >
          {nextSectionLabel && (
            <span
              style={{
                fontWeight: 600,
                fontSize: 14,
                opacity: 0.85,
                flexShrink: 0,
              }}
            >
              {nextSectionLabel}:
            </span>
          )}
          {nextCuePreviewLines[0] && (
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {nextCuePreviewLines[0]}
            </span>
          )}
        </div>
      )}

      <div
        style={{
          height: isMobile ? 44 : 64,
          display: 'flex',
          alignItems: 'center',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          padding: '0 8px',
          gap: 10,
        }}
      >
        {settings.showSectionMap && activeTrack && (
          <div style={{ flex: 1, display: 'flex', height: isMobile ? 28 : 42, padding: '0 6px', gap: isMobile ? 3 : 4 }}>
            {activeTrack.sections.map((section, index) => (
              <div
                key={`${activeTrack.songId}-section-${section.index}`}
                style={{
                  flex: 1,
                  minWidth: 0,
                  borderRadius: isMobile ? 7 : 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: isMobile ? 10 : 13,
                  fontWeight: 700,
                  background:
                    index === activeSectionIndex
                      ? toRgba(section.color, 1)
                      : 'rgba(255,255,255,0.07)',
                  color:
                    index === activeSectionIndex
                      ? '#fff'
                      : 'rgba(255,255,255,0.4)',
                  transition: 'background 300ms, color 300ms',
                }}
              >
                {section.shortLabel}
              </div>
            ))}
          </div>
        )}

        {settings.showCountdown && sectionTimeRemaining != null && (
          <div
            style={{
              width: isMobile ? 76 : 120,
              textAlign: 'center',
              fontSize: isMobile ? Math.min(fontScale.countdown, 24) : Math.min(fontScale.countdown, 38),
              fontWeight: 900,
              fontVariantNumeric: 'tabular-nums',
              color: sectionTimeRemaining < 5 ? '#FF3B30' : '#f0f0f0',
              animation: sectionTimeRemaining < 5 ? 'confidence-pulse 1s infinite' : 'none',
            }}
          >
            {sectionTimeRemaining}s
          </div>
        )}
      </div>

      <div
        aria-label={`Estado de conexión: ${connectionStatus}`}
        title={`Estado de conexión: ${connectionStatus}`}
        style={{
          display: settings.showSongInfo ? 'none' : 'block',
          position: 'absolute',
          top: 8,
          right: 8,
          width: 10,
          height: 10,
          borderRadius: '50%',
          background:
            connectionStatus === 'connected'
              ? '#34C759'
              : connectionStatus === 'stale'
                ? '#FF9F0A'
                : '#FF3B30',
          transition: 'background 300ms',
        }}
      />

      {personalSettingsToast && (
        <div
          aria-live="polite"
          style={{
            position: 'absolute',
            top: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 12,
            maxWidth: 'min(92vw, 440px)',
            padding: '12px 16px',
            borderRadius: 14,
            border: '1px solid rgba(255,255,255,0.14)',
            background: 'rgba(15,15,18,0.88)',
            color: '#f4f4f5',
            fontSize: 16,
            fontWeight: 800,
            lineHeight: 1.25,
            textAlign: 'center',
            boxShadow: '0 18px 50px rgba(0,0,0,0.34)',
            pointerEvents: 'none',
            backdropFilter: 'blur(14px)',
          }}
        >
          <div>{personalSettingsToast.title}</div>
          {personalSettingsToast.detail && (
            <div
              style={{
                marginTop: 4,
                color: '#a5b4fc',
                fontSize: 14,
                fontWeight: 900,
                lineHeight: 1.2,
              }}
            >
              {personalSettingsToast.detail}
            </div>
          )}
        </div>
      )}

      {showSettings && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ajustes del monitor"
          onClick={(event) => { if (event.target === event.currentTarget) setShowSettings(false); }}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: isMobile ? 'flex-end' : 'center',
            justifyContent: 'center',
            zIndex: 10,
            padding: isMobile ? 0 : 24,
          }}
        >
          <div
            style={{
              width: isMobile ? '100%' : 'min(92vw, 520px)',
              maxHeight: isMobile ? '88dvh' : 'min(90dvh, 760px)',
              overflowY: 'auto',
              background: '#1C1C1E',
              borderRadius: isMobile ? '14px 14px 0 0' : 16,
              padding: isMobile ? '0 16px calc(env(safe-area-inset-bottom) + 16px)' : '0 20px 20px',
              boxShadow: '0 24px 70px rgba(0,0,0,0.5)',
            }}
          >
            <div style={{ position: 'sticky', top: 0, zIndex: 1, background: '#1C1C1E', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 56 }}>
              <span style={{ width: 52 }} />
              <h2 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>Ajustes del monitor</h2>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                style={{ width: 52, textAlign: 'right', border: 'none', background: 'none', color: '#0A84FF', fontSize: 17, fontWeight: 600, cursor: 'pointer', padding: 0 }}
              >
                Listo
              </button>
            </div>

            <div style={MONITOR_CAPTION}>Tamaño de la letra</div>
            <div style={{ display: 'flex', background: 'rgba(118,118,128,0.24)', borderRadius: 9, padding: 2 }}>
              {['compact', 'standard', 'large'].map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={settings.fontSize === size}
                  onClick={() => setSettings((current) => ({ ...current, fontSize: size }))}
                  style={{
                    flex: 1,
                    height: 32,
                    borderRadius: 7,
                    border: 'none',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: 14,
                    background: settings.fontSize === size ? '#636366' : 'transparent',
                    color: '#f5f5f7',
                  }}
                >
                  {size === 'compact' ? 'Compacto' : size === 'standard' ? 'Normal' : 'Grande'}
                </button>
              ))}
            </div>

            <div style={MONITOR_CAPTION}>Qué se ve</div>
            <div style={{ background: '#2C2C2E', borderRadius: 12, overflow: 'hidden' }}>
              {[
                ['showChords', 'Acordes'],
                ['showNextCue', 'Lo que sigue'],
                ['showCountdown', 'Cuenta regresiva'],
                ['showSectionMap', 'Mapa de secciones'],
                ['showSongInfo', 'Datos de la canción'],
              ].map(([key, label], index) => (
                <label
                  key={key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    minHeight: 48,
                    padding: '0 16px',
                    cursor: 'pointer',
                    boxShadow: index > 0 ? 'inset 0 1px 0 rgba(255,255,255,0.08)' : 'none',
                    fontSize: 16,
                  }}
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="monitor-switch"
                    checked={Boolean(settings[key])}
                    onChange={() =>
                      setSettings((current) => ({
                        ...current,
                        [key]: !current[key],
                      }))
                    }
                  />
                </label>
              ))}
            </div>

            <div style={MONITOR_CAPTION}>Ver acordes en</div>
            <div role="radiogroup" aria-label="Ver acordes en" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {CHORD_SPELLINGS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={chordSpelling === option.id}
                  data-chord-spelling={option.id}
                  onClick={() => setChordSpelling(option.id)}
                  style={monitorChip(chordSpelling === option.id, { minWidth: 52, padding: '0 12px', fontSize: option.id === 'written' ? 13 : 17 })}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div style={MONITOR_CAPTION}>Tono personal</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {TRANSPOSE_OPTIONS.map((step) => (
                <button
                  key={step}
                  type="button"
                  aria-pressed={settings.transposeSteps === step}
                  onClick={() => setSettings((c) => ({ ...c, transposeSteps: step }))}
                  style={monitorChip(settings.transposeSteps === step, { width: 40 })}
                >
                  {step === 0 ? '0' : step > 0 ? `+${step}` : step}
                </button>
              ))}
            </div>

            <div style={MONITOR_CAPTION}>Capo personal</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((fret) => (
                <button
                  key={fret}
                  type="button"
                  aria-pressed={settings.capoFret === fret}
                  onClick={() => setSettings((c) => ({ ...c, capoFret: fret }))}
                  style={monitorChip(settings.capoFret === fret, { flex: '1 1 0', minWidth: 0, maxWidth: 48 })}
                >
                  {fret === 0 ? 'Sin' : fret}
                </button>
              ))}
            </div>
            <p style={{ margin: '8px 16px 0', fontSize: 13, opacity: 0.5, lineHeight: 1.4 }}>
              El tono y el capo personal solo cambian lo que ves tú.{isMobile ? '' : ' Esc abre y cierra estos ajustes.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
