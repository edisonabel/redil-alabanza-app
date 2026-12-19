import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { passageUrl } from '../../utils/songScripture.js';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Disc3, MoreHorizontal, SkipBack, SkipForward, Headphones, LoaderCircle, Mic, Mic2, MicOff, Pause, Play, Radio, RadioReceiver, Repeat, Repeat1, SlidersHorizontal, TrendingUp, User, Volume2, VolumeX, X, PenLine, Eraser, Highlighter, Undo2, Trash2, Check, Plus, ListMusic } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { audioSessionService } from '../../services/AudioSessionService';
import { metronomeService } from '../../services/MetronomeEngine';
import { IndependentPadPlayer } from '../../services/IndependentPadPlayer';
import { screenWakeLockService } from '../../services/ScreenWakeLockService';
import { canUseAdvancedStreamingEngine, useMultitrackEngine } from '../../hooks/useMultitrackEngine';
import {
  FULL_SEQUENCE_SOURCE_ID,
  readStoredRehearsalSource,
  songHasRehearsalSequence,
  useRehearsalSequence,
} from '../../hooks/useRehearsalSequence';
import { useSectionFit } from '../../hooks/useSectionFit.js';
import { MAX_GROUP_LEVEL, REHEARSAL_PART_MODE_HINTS, defaultChordPreviewForRoles } from '../../utils/rehearsalSequenceMix.js';
import { isLikelyAudioSourceUrl, resolvePreferredAudioUrl } from '../../lib/audio-playback.js';
import { buildWordGroups, parseChordProLine } from '../../utils/chordProLineUtils';
import { CHORD_SPELLINGS, spellChord, spellChordProLine } from '../../utils/chordSpelling';
import { useChordSpelling } from '../../hooks/useChordSpelling';
import { CHORD_NOTATIONS, chordToNotation } from '../../utils/chordNotation.js';
import { normalizePersistedLiveDirectorSession } from '../../utils/liveDirectorSongSession';
import { getPadUrlForSongKey } from '../../utils/padAudio';
import { buildLiveDirectorSyncChannelName } from '../../utils/liveDirectorSync';
import { createLatestWinsAsyncQueue } from '../../utils/latestWinsAsyncQueue';
import {
  REHEARSAL_PERSONAL_SETTINGS_TOAST_MS,
  formatRehearsalSongSettingsSummary,
  hasPersonalRehearsalSongSettings,
  loadRehearsalSongSettings,
  sanitizeRehearsalSongSettings,
  saveRehearsalSongSettings,
} from '../../utils/rehearsalUserSongSettings';
import {
  buildSectionShortLabel,
  getSectionKind,
  SECTION_VISUALS,
  toRgba,
} from '../../utils/sectionVisuals';
import { alignMarkersToSheetSections, readMarkerSeconds } from '../../utils/sheetSectionAlignment';
import { readLiveBrowserCapabilities } from '../../utils/liveDiagnostics';
import { LIVE_SECTION_LEAD_SEC, liveAnnouncedSectionIndex, liveSectionSwitchDelayMs } from '../../utils/liveSectionLead.js';
import {
  VoiceFollower,
  isVoiceFollowerAvailable,
} from '../../services/VoiceFollowerService';
import {
  appendVoiceTransitionVote,
  buildVoiceContextPhrases,
  buildVoiceLyricIndex,
  evaluateVoiceSectionTransition,
  findBestVoiceLyricMatch,
  findVoiceAnchorIndex,
  getVoiceSectionGate,
  hasVoiceTransitionConsensus,
  normalizeVoiceToken,
} from '../../utils/voiceLyricFollower';
import { buildGuitarShapes, buildPianoShapes } from '../../utils/chordShapes.js';
import { GuitarChordDiagram, PianoChordDiagram } from './ChordDiagrams.jsx';
import { EnsayoSheet, SheetSection, SheetSegmented } from './EnsayoSheet.jsx';
import { SongMapAddSheet, SongMapKeySheet, SongMapSectionControls, SongMapToolbar } from './SongMapEditor.jsx';
import {
  applySongMap,
  buildMarkerRuns,
  buildPassingChords,
  buildSongMapAudioPlan,
  defaultSongMap,
  insertSongMapEntry,
  isOriginalSongMap,
  mapMarkersToSongMap,
  removeSongMapEntry,
  resolveSongMap,
  setSongMapKey,
  setSongMapPassing,
  setSongMapScope,
  songMapFromLiveArrangement,
  songMapIndexForSource,
  songMapNextChange,
  songMapPositionAt,
  songMapsEqual,
  songMapToEnd,
  SONG_MAP_LIMIT,
} from '../../utils/rehearsalSongMap.js';
const FONT_PRESETS = {
  normal: {
    section: 'text-[0.88rem] sm:text-[0.92rem]',
    chord: 'text-[0.88rem] sm:text-[0.94rem]',
    lyric: 'text-[0.98rem] sm:text-[1.04rem]',
    lineGap: 'gap-y-1',
  },
  grande: {
    section: 'text-[0.95rem] sm:text-[1rem]',
    chord: 'text-[1rem] sm:text-[1.06rem]',
    lyric: 'text-[1.1rem] sm:text-[1.18rem]',
    lineGap: 'gap-y-1.5',
  },
  enorme: {
    section: 'text-[1.05rem] sm:text-[1.1rem]',
    chord: 'text-[1.18rem] sm:text-[1.28rem]',
    lyric: 'text-[1.32rem] sm:text-[1.44rem]',
    lineGap: 'gap-y-2',
  },
};
const FONT_SCALE_SEQUENCE = ['normal', 'grande', 'enorme'];
// Computers: one column, bigger, to read from the music stand.
// Sizes grow with the screen so the lines fill the column instead of
// leaving half of every box empty.
const WIDE_FONT_PRESETS = {
  normal: {
    section: 'text-[clamp(0.95rem,0.9vw,1.15rem)]',
    chord: 'text-[clamp(1.1rem,1.3vw,1.7rem)]',
    lyric: 'text-[clamp(1.2rem,1.5vw,2rem)]',
    lineGap: 'gap-y-1.5',
  },
  grande: {
    section: 'text-[clamp(1rem,1vw,1.25rem)]',
    chord: 'text-[clamp(1.25rem,1.6vw,2.1rem)]',
    lyric: 'text-[clamp(1.4rem,1.9vw,2.45rem)]',
    lineGap: 'gap-y-2',
  },
  enorme: {
    section: 'text-[clamp(1.1rem,1.1vw,1.35rem)]',
    chord: 'text-[clamp(1.4rem,1.95vw,2.5rem)]',
    lyric: 'text-[clamp(1.6rem,2.35vw,3rem)]',
    lineGap: 'gap-y-2.5',
  },
};
// Breathing room so the section label doesn't sit flush against the header.
const SECTION_TOP_PAD = 14;
const STAGE_LAYOUT_KEY = 'redil:ensayo:layout';
const CHORD_NOTATION_KEY = 'redil:ensayo:notation';
const CHART_MODE_KEY = 'redil:ensayo:chart';
const INK_KEY_PREFIX = 'redil:ensayo:ink:';
// Tipo de cifrado: qué se ve de cada canción.
const CHART_MODES = [
  { id: 'full', label: 'Acordes y letra' },
  { id: 'lyrics', label: 'Solo letra' },
  { id: 'map', label: 'Mapa' },
  { id: 'chordsOnly', label: 'Solo acordes' },
];
const INK_COLORS = [
  { id: 'red', value: '#ef4444', label: 'Rojo' },
  { id: 'blue', value: '#3b82f6', label: 'Azul' },
  { id: 'green', value: '#22c55e', label: 'Verde' },
];
const INK_HIGHLIGHT = '#facc15';
const readStoredChoice = (key, allowed, fallback) => {
  try {
    const value = window.localStorage.getItem(key);
    return allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
};
const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_TO_SHARP = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
// 12 keys once: -6 and +6 are the same key.
const TRANSPOSE_OPTIONS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
const VOICE_READING_ANCHOR_RATIO = 0.28;
const VOICE_NEXT_SECTION_PREVIEW_RATIO = 0.64;
const VOICE_SECTION_LEAD_WORDS = 3;
const VOICE_MAX_FORWARD_WORDS = 12;
const VOICE_NEXT_SECTION_HEAD_WORDS = 8;
const VOICE_NEAR_END_PROGRESS = 0.68;
const VOICE_TRANSITION_EVIDENCE_TTL_MS = 3200;
const VOICE_TRANSITION_FLEX_MIN_SCORE = 0.74;
const VOICE_TRANSITION_FLEX_MIN_MARGIN = 0.08;
const VOICE_TRANSITION_BOUNDARY_MIN_SCORE = 0.68;
const VOICE_TRANSITION_BOUNDARY_MIN_MARGIN = 0.04;
const VOICE_SCROLL_DEAD_ZONE_PX = 12;
const VOICE_MANUAL_SCROLL_PAUSE_MS = 900;
const CAPO_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7];
const OPEN_SHAPE_ROOTS = new Set(['C', 'D', 'E', 'G', 'A']);
const OPEN_MINOR_ROOTS = new Set(['A', 'D', 'E']);
const TRACK_DEFAULT_GAIN = 1;
const TRACK_DUCKED_GAIN = 0.38;
const TRACK_DUCK_IN_DURATION_MS = 3200;
const TRACK_DUCK_OUT_DURATION_MS = 4200;
const GUIDE_CUE_SYNC_TOLERANCE_SECONDS = 0.35;
const REHEARSAL_MIX_MAIN_TRACK_ID = 'rehearsal-main';
const REHEARSAL_MIX_GUIDE_TRACK_PREFIX = 'rehearsal-guide';
const REHEARSAL_MIX_STEM_BOOST_DB = 2;
const REHEARSAL_MIX_STEM_GAIN = 10 ** (REHEARSAL_MIX_STEM_BOOST_DB / 20);
const TIMELINE_SEEK_COMMIT_DELAY_MS = 90;
const LATIN_TO_AMERICAN = {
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
const repairMarkerTimeline = (markers = [], durationHint = 0) => {
  if (!Array.isArray(markers) || markers.length < 2) return Array.isArray(markers) ? markers : [];
  const working = markers.map((marker) => ({
    ...marker,
    startSec: Number.isFinite(Number(marker?.startSec)) ? Math.max(0, Number(marker.startSec)) : null,
  }));
  const hasOutOfOrderValue = working.some((marker, index) => (
    Number.isFinite(marker.startSec) &&
    working.slice(index + 1).some((nextMarker) => (
      Number.isFinite(nextMarker.startSec) && nextMarker.startSec < marker.startSec
    ))
  ));
  if (!hasOutOfOrderValue) {
    return working;
  }
  const repaired = working.map((marker, index) => {
    const isOutOfOrder = Number.isFinite(marker.startSec) &&
      working.slice(index + 1).some((nextMarker) => (
        Number.isFinite(nextMarker.startSec) && nextMarker.startSec < marker.startSec
      ));
    return isOutOfOrder
      ? { ...marker, startSec: null, repaired: true }
      : marker;
  });
  let index = 0;
  while (index < repaired.length) {
    if (Number.isFinite(repaired[index].startSec)) {
      index += 1;
      continue;
    }
    const gapStart = index;
    while (index < repaired.length && !Number.isFinite(repaired[index].startSec)) {
      index += 1;
    }
    const gapEnd = index - 1;
    const prevMarker = repaired[gapStart - 1];
    const nextMarker = repaired[index];
    const gapCount = gapEnd - gapStart + 1;
    const prevStart = Number.isFinite(prevMarker?.startSec) ? prevMarker.startSec : null;
    const nextStart = Number.isFinite(nextMarker?.startSec) ? nextMarker.startSec : null;
    let segmentStart = prevStart;
    let segmentEnd = nextStart;
    if (segmentStart == null && segmentEnd == null) {
      segmentStart = 0;
      segmentEnd = Math.max(durationHint || 0, gapCount * 12);
    } else if (segmentStart == null) {
      segmentStart = 0;
    } else if (segmentEnd == null) {
      segmentEnd = Math.max(segmentStart + gapCount * 12, durationHint || (segmentStart + gapCount * 12));
    }
    const step = Math.max(1, (segmentEnd - segmentStart) / (gapCount + 1));
    for (let offset = 0; offset < gapCount; offset += 1) {
      repaired[gapStart + offset] = {
        ...repaired[gapStart + offset],
        startSec: Math.max(0, Math.round(segmentStart + step * (offset + 1))),
        repaired: true,
      };
    }
  }
  return repaired;
};
const formatSeconds = (value) => {
  const total = Math.max(0, Math.floor(value));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};
const isAudioSourceUrl = (value = '') => {
  const source = String(value || '').trim();
  if (!source) return false;
  return isLikelyAudioSourceUrl(source);
};
const normalizeTrackSearchText = (value = '') => (
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
);
const isGuideCueTrack = (track = {}) => {
  const text = normalizeTrackSearchText([
    track.id,
    track.name,
    track.sourceFileName,
  ].filter(Boolean).join(' '));
  return /\b(click|clic|cue|cues|guide|guia|metro|metronomo|metronome|count|countin|count-in)\b/.test(text);
};
const getTrackAudioUrl = (track = {}) => (
  track.optimizedUrl || track.url || track.iosUrl || track.nativeUrl || ''
);
const getRehearsalMixMainOutputRoute = (panValue = 0) => {
  if (panValue === -1) return 'left';
  if (panValue === 1) return 'right';
  return 'stereo';
};
const shouldUseStreamingRehearsalMixEngine = () => {
  if (typeof window === 'undefined') return false;
  const capabilities = readLiveBrowserCapabilities();
  if (capabilities.isIOS || capabilities.isSafari) return false;
  return Boolean(capabilities.audioDecoder && capabilities.audioWorkletNode);
};
const getReadableTrackLabel = (trackName = '', index = 0) => {
  const rawName = String(trackName || '').trim();
  const text = normalizeTrackSearchText(rawName);
  const numbered = (base) => {
    const suffix = rawName.match(/\b(\d+)\b/)?.[1] || '';
    return suffix && !base.includes(suffix) ? `${base} ${suffix}` : base;
  };

  if (/\b(bass|bajo)\b/.test(text)) return 'Bajo';
  if (/\b(drums?|bateria|percusion|percu|kick|snare|toms?)\b/.test(text)) return 'Bateria';
  if (/\b(acoustic|acustica)\b/.test(text) && /\b(gtr|guitar|guitarra)\b/.test(text)) return 'Guitarra acustica';
  if (/\b(electric|electrica)\b/.test(text) && /\b(gtr|guitar|guitarra)\b/.test(text)) return numbered('Guitarra electrica');
  if (/\b(gtr|guitar|guitarra)\b/.test(text)) return numbered('Guitarra');
  if (/\b(piano|keys?|teclas|keyboard|synth|organ)\b/.test(text)) return 'Piano';
  if (/\b(strings?|cuerdas?|str)\b/.test(text)) return 'Cuerdas';
  if (/\b(brass|vientos?|horns?)\b/.test(text)) return 'Vientos';
  if (/\b(pad)\b/.test(text)) return 'Pad';
  if (/\b(sequence|secuencia|playback|tracks?|pistas?|mix|lr)\b/.test(text)) return 'Pista';

  return rawName || `Pista ${index + 1}`;
};
const getGuideCueLabel = (sources = []) => {
  const names = sources.map((source) => normalizeTrackSearchText(source.label)).join(' ');
  const hasGuide = /\b(guide|guia)\b/.test(names);
  const hasCues = /\b(cue|cues|click|clic|metro|metronomo|metronome|count)\b/.test(names);
  if (hasGuide && hasCues) return 'Guia / Cues';
  if (hasGuide) return 'Guia';
  if (hasCues) return 'Cues / Metro';
  return 'Guia';
};
const normalizePlaybackSourceEntry = (entry, index, fallbackKind = 'sequence') => {
  if (!entry) return null;
  if (typeof entry === 'string') {
    const trimmedEntry = entry.trim();
    if (!isAudioSourceUrl(trimmedEntry)) return null;
    return {
      id: `${fallbackKind}-${index}-${trimmedEntry}`,
      label: fallbackKind === 'original' ? 'Musica original' : fallbackKind === 'stem' ? `Pista ${index + 1}` : `Secuencia ${index + 1}`,
      url: trimmedEntry,
      kind: fallbackKind,
    };
  }
  if (typeof entry === 'object') {
    const rawUrl = String(entry.url || entry.src || entry.href || entry.link || '').trim();
    if (!isAudioSourceUrl(rawUrl)) return null;
    const rawKind = String(entry.kind || entry.type || fallbackKind || 'sequence').trim().toLowerCase();
    const kind = rawKind === 'original' ? 'original' : rawKind === 'stem' ? 'stem' : 'sequence';
    const label = String(
      entry.label ||
      entry.name ||
      entry.title ||
      (kind === 'original' ? 'Musica original' : kind === 'stem' ? `Pista ${index + 1}` : `Secuencia ${index + 1}`)
    ).trim();
    return {
      id: String(entry.id || `${kind}-${index}-${rawUrl}`),
      label: label || (kind === 'original' ? 'Musica original' : kind === 'stem' ? `Pista ${index + 1}` : `Secuencia ${index + 1}`),
      url: rawUrl,
      kind,
    };
  }
  return null;
};
const parseSequenceSourceEntries = (rawValue = '') => {
  const source = String(rawValue || '').trim();
  if (!source) return [];
  if ((source.startsWith('[') || source.startsWith('{'))) {
    try {
      const parsed = JSON.parse(source);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') return [parsed];
    } catch (_error) {
      // fallback to plain-text parsing
    }
  }
  if (isAudioSourceUrl(source)) {
    return [source];
  }
  return source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [maybeLabel, ...rest] = line.split('|');
      if (rest.length === 0) return line;
      return {
        label: maybeLabel.trim(),
        url: rest.join('|').trim(),
      };
    });
};
const getPersistedLiveDirectorSession = (song) => (
  normalizePersistedLiveDirectorSession(song?.multitrackSession || song?.multitrack_session || null, {
    songId: song?.id,
    songTitle: song?.title,
  })
);
const buildPlaybackSources = (song) => {
  const sources = [];
  const seenUrls = new Set();
  const pushSource = (entry, index, fallbackKind = 'sequence') => {
    const normalized = normalizePlaybackSourceEntry(entry, index, fallbackKind);
    if (!normalized || seenUrls.has(normalized.url)) return;
    seenUrls.add(normalized.url);
    sources.push(normalized);
  };
  pushSource({
    id: 'original',
    label: song?.eventMp3Key ? `Música en ${song.eventMp3Key}` : 'Musica original',
    url: song?.mp3,
    kind: 'original',
  }, 0, 'original');
  const collectionCandidates = [];
  if (Array.isArray(song?.playbackSources)) {
    collectionCandidates.push(...song.playbackSources);
  }
  if (Array.isArray(song?.sequenceSources)) {
    collectionCandidates.push(...song.sequenceSources);
  }
  if (Array.isArray(song?.sequences)) {
    collectionCandidates.push(...song.sequences);
  }
  const rawLinkSecuencias = song?.linkSecuencias || song?.link_secuencias || '';
  if (rawLinkSecuencias) {
    collectionCandidates.push(...parseSequenceSourceEntries(rawLinkSecuencias));
  }
  const liveDirectorSession = getPersistedLiveDirectorSession(song);
  if (Array.isArray(liveDirectorSession?.tracks)) {
    liveDirectorSession.tracks.forEach((track, index) => {
      if (isGuideCueTrack(track)) return;
      collectionCandidates.push({
        id: `stem-${track.id || index}`,
        label: getReadableTrackLabel(track.name, index),
        url: getTrackAudioUrl(track),
        kind: 'stem',
      });
    });
  }
  collectionCandidates.forEach((entry, index) => {
    pushSource(entry, index, 'sequence');
  });
  return sources;
};
const buildGuideCueSources = (song) => {
  const liveDirectorSession = getPersistedLiveDirectorSession(song);
  if (!Array.isArray(liveDirectorSession?.tracks)) return [];

  const seenUrls = new Set();
  return liveDirectorSession.tracks
    .filter((track) => isGuideCueTrack(track))
    .map((track, index) => {
      const url = getTrackAudioUrl(track);
      if (!isAudioSourceUrl(url) || seenUrls.has(url)) return null;
      seenUrls.add(url);
      return {
        id: `guide-${track.id || index}`,
        label: String(track.name || `Guia ${index + 1}`).trim(),
        url,
      };
    })
    .filter(Boolean);
};
const formatChordAccidentals = (value = '') => (
  String(value || '')
    .replace(/#/g, '\u266F')
    .replace(/b/g, '\u266D')
);
const splitChordDisplayParts = (value = '') => {
  const chord = String(value || '').trim();
  if (!chord) return null;
  const chordMatch = chord.match(/^([A-G])([#b]?)([^/]*?)(?:\/([A-G])([#b]?)(.*))?$/);
  if (!chordMatch) {
    return {
      root: chord,
      accidental: '',
      suffix: '',
      bass: null,
    };
  }
  const [, root, accidental = '', suffix = '', bassRoot, bassAccidental = '', bassSuffix = ''] = chordMatch;
  return {
    root,
    accidental,
    suffix,
    bass: bassRoot
      ? {
        root: bassRoot,
        accidental: bassAccidental,
        suffix: bassSuffix,
      }
      : null,
  };
};
// Iconos pequeños para el tipo de cifrado (dibujan lo que se verá).
function ChartModeIcon({ mode }) {
  const chord = 'fill-brand';
  const line = 'fill-current opacity-80';
  return (
    <svg viewBox="0 0 28 22" className="h-6 w-8" aria-hidden="true">
      {mode === 'full' && (
        <>
          <text x="3" y="7" className={chord} fontSize="8.5" fontWeight="900">C</text>
          <text x="16" y="7" className={chord} fontSize="8.5" fontWeight="900">G</text>
          <rect x="2" y="9.5" width="24" height="2.2" rx="1.1" className={line} />
          <text x="3" y="19" className={chord} fontSize="8.5" fontWeight="900">E</text>
          <text x="16" y="19" className={chord} fontSize="8.5" fontWeight="900">G</text>
          <rect x="2" y="20" width="24" height="2" rx="1" className={line} />
        </>
      )}
      {mode === 'lyrics' && (
        <>
          <rect x="2" y="3" width="24" height="2.4" rx="1.2" className={line} />
          <rect x="2" y="9.8" width="19" height="2.4" rx="1.2" className={line} />
          <rect x="2" y="16.6" width="22" height="2.4" rx="1.2" className={line} />
        </>
      )}
      {mode === 'map' && (
        <>
          <rect x="2.5" y="2" width="10" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <rect x="15.5" y="2" width="10" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <rect x="2.5" y="12" width="10" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <rect x="15.5" y="12" width="10" height="3.2" rx="1" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <rect x="15.5" y="17" width="10" height="3.2" rx="1" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </>
      )}
      {mode === 'chordsOnly' && (
        <>
          <text x="3" y="9" className={chord} fontSize="10" fontWeight="900">C</text>
          <text x="16" y="9" className={chord} fontSize="10" fontWeight="900">G</text>
          <text x="3" y="20" className={chord} fontSize="10" fontWeight="900">E</text>
          <text x="16" y="20" className={chord} fontSize="10" fontWeight="900">G</text>
        </>
      )}
    </svg>
  );
}
const NOTATION_ICON_TEXT = { chords: 'F\u266Fm', degrees: 'vi', numbers: '6m', solfege: 'Do' };
function NotationIcon({ id }) {
  return <span className="w-8 text-center font-mono text-[1rem] font-black leading-none text-brand" aria-hidden="true">{NOTATION_ICON_TEXT[id]}</span>;
}

// Desplegable del panel de opciones: muestra la elección actual y abre la lista en el mismo sitio.
function EnsayoDropdown({ label, value, options, onChange, renderIcon, note = null }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const current = options.find((option) => option.id === value) || options[0];
  return (
    <div>
      <p className="mb-2 px-1 text-[0.72rem] font-black uppercase tracking-[0.28em] text-zinc-500 dark:text-zinc-400">{label}</p>
      <div className="overflow-hidden rounded-[1.1rem] bg-zinc-100 ring-1 ring-inset ring-zinc-200/70 transition-shadow dark:bg-white/[0.06] dark:ring-white/[0.06]">
        <button
          type="button"
          onClick={() => setOpen((previous) => !previous)}
          aria-expanded={open}
          aria-controls={listId}
          aria-label={`${label}: ${current.label}`}
          className="flex min-h-[3.5rem] w-full items-center gap-3.5 px-4 text-left text-zinc-900 transition-colors hover:bg-zinc-900/[0.03] dark:text-zinc-50 dark:hover:bg-white/[0.04]"
        >
          <span className="flex w-8 shrink-0 justify-center">{renderIcon(current.id)}</span>
          <span className="min-w-0 flex-1 truncate text-[1.02rem] font-black">{current.label}</span>
          <ChevronDown className={`h-5 w-5 shrink-0 text-zinc-400 transition-transform duration-200 dark:text-zinc-500 ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div id={listId} role="listbox" aria-label={label} className="border-t border-zinc-200/80 px-1.5 py-1.5 dark:border-white/[0.06]">
            {options.map((option) => {
              const active = option.id === value;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-option={option.id}
                  onClick={() => { onChange(option.id); setOpen(false); }}
                  className={`flex min-h-12 w-full items-center gap-3.5 rounded-[0.8rem] px-2.5 text-left transition-colors ${active
                    ? 'bg-white text-zinc-950 shadow-[0_1px_3px_rgba(15,23,42,0.08)] dark:bg-white/[0.1] dark:text-white'
                    : 'text-zinc-700 hover:bg-white/70 dark:text-zinc-300 dark:hover:bg-white/[0.05]'}`}
                >
                  <span className="flex w-8 shrink-0 justify-center">{renderIcon(option.id)}</span>
                  <span className="min-w-0 flex-1 truncate text-[0.95rem] font-bold">{option.label}</span>
                  {active && <Check className="h-4.5 w-4.5 shrink-0 text-brand" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {note}
    </div>
  );
}

// Solo la hoja de la canción lo usa: el resto (diagramas, biblioteca) sigue con acordes.
const ChordNotationContext = React.createContext(null);
function ChordDisplay({ chord, sizeClass = '' }) {
  const notate = React.useContext(ChordNotationContext);
  if (notate) {
    const label = notate(chord);
    if (label && label !== chord) {
      return (
        <span className={`ensayo-chord-token font-black leading-none ${sizeClass}`.trim()}>
          <span className="ensayo-chord-root">{formatChordAccidentals(label)}</span>
        </span>
      );
    }
  }
  const parts = splitChordDisplayParts(chord);
  if (!parts) return null;
  const fallbackLabel = formatChordAccidentals(chord);
  const rootLabel = parts.root.length === 1 ? parts.root : fallbackLabel;
  return (
    <span className={`ensayo-chord-token font-black leading-none ${sizeClass}`.trim()}>
      <span className="ensayo-chord-root">{rootLabel}</span>
      {(parts.accidental || parts.suffix) && (
        <span className="ensayo-chord-suffix">
          {formatChordAccidentals(`${parts.accidental}${parts.suffix}`)}
        </span>
      )}
      {parts.bass && (
        <span className="ensayo-chord-bass">
          <span className="ensayo-chord-bass-divider">/</span>
          <span className="ensayo-chord-root">{parts.bass.root}</span>
          {(parts.bass.accidental || parts.bass.suffix) && (
            <span className="ensayo-chord-suffix">
              {formatChordAccidentals(`${parts.bass.accidental}${parts.bass.suffix}`)}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
function ClickableChordToken({
  chord,
  sizeClass = '',
  onChordPreview,
  className = '',
}) {
  const openPreview = (event) => {
    event.preventDefault();
    event.stopPropagation();
    onChordPreview?.(chord, event.currentTarget);
  };

  return (
    <button
      type="button"
      data-chord-preview-trigger="true"
      onClick={openPreview}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') {
          openPreview(event);
        }
      }}
      onMouseEnter={openPreview}
      onFocus={openPreview}
      className={`inline-flex rounded-md px-0.5 py-0.5 text-left leading-none transition-colors hover:bg-brand/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${className}`.trim()}
      aria-label={`Ver acorde ${formatChordAccidentals(chord)}`}
    >
      <ChordDisplay chord={chord} sizeClass={sizeClass} />
    </button>
  );
}
const MINOR_KEY_RE = /^(?:[A-G]|Do|Re|Mi|Fa|Sol|La|Si|DO|RE|MI|FA|SOL|LA|SI)[#b\u266F\u266D]?\s*(?:m(?!aj)|menor)/;
const SECTION_KEY_STEPS = [0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1];
const normalizeKeyToAmerican = (rawKey = '') => {
  const source = String(rawKey || '').trim();
  if (!source) return '-';
  const normalizedSource = source
    .replace(/\u266F/g, '#')
    .replace(/\u266D/g, 'b')
    .replace(/\s+/g, '');
  if (LATIN_TO_AMERICAN[normalizedSource]) {
    return LATIN_TO_AMERICAN[normalizedSource];
  }
  const upperRoot = normalizedSource.charAt(0).toUpperCase() + normalizedSource.slice(1);
  const rootMatch = upperRoot.match(/^([A-G][#b]?)/);
  if (!rootMatch) return source;
  const root = FLAT_TO_SHARP[rootMatch[1]] || rootMatch[1];
  return root;
};
const transposeChordToken = (token, steps = 0) => {
  if (!token || !steps) return token;
  const match = String(token).match(/^([A-G][#b]?)(.*)$/);
  if (!match) return token;
  let [, root, suffix] = match;
  root = FLAT_TO_SHARP[root] || root;
  const rootIndex = SHARP_NOTES.indexOf(root);
  if (rootIndex === -1) return token;
  let nextIndex = (rootIndex + steps) % 12;
  if (nextIndex < 0) nextIndex += 12;
  let nextSuffix = suffix;
  if (suffix.startsWith('/')) {
    const bassMatch = suffix.match(/^\/([A-G][#b]?)(.*)$/);
    if (bassMatch) {
      let [, bassRoot, bassSuffix] = bassMatch;
      bassRoot = FLAT_TO_SHARP[bassRoot] || bassRoot;
      const bassIndex = SHARP_NOTES.indexOf(bassRoot);
      if (bassIndex >= 0) {
        let nextBassIndex = (bassIndex + steps) % 12;
        if (nextBassIndex < 0) nextBassIndex += 12;
        nextSuffix = `/${SHARP_NOTES[nextBassIndex]}${bassSuffix}`;
      }
    }
  } else if (suffix.includes('/')) {
    nextSuffix = suffix.replace(/\/([A-G][#b]?)/, (_match, bassRoot) => {
      const normalizedBass = FLAT_TO_SHARP[bassRoot] || bassRoot;
      const bassIndex = SHARP_NOTES.indexOf(normalizedBass);
      if (bassIndex === -1) return `/${bassRoot}`;
      let nextBassIndex = (bassIndex + steps) % 12;
      if (nextBassIndex < 0) nextBassIndex += 12;
      return `/${SHARP_NOTES[nextBassIndex]}`;
    });
  }
  return `${SHARP_NOTES[nextIndex]}${nextSuffix}`;
};
const transposeChordProLine = (line, steps = 0) => {
  if (!line || !steps) return line;
  return String(line).replace(/\[([^\]]+)\]/g, (_match, chord) => `[${transposeChordToken(chord, steps)}]`);
};
const extractChordTokensFromSections = (sections = []) => {
  if (!Array.isArray(sections)) return [];
  return sections.flatMap((section) => (
    Array.isArray(section?.lines)
      ? section.lines.flatMap((line) => (
        parseChordProLine(line)
          .map((segment) => segment?.chord)
          .filter(Boolean)
      ))
      : []
  ));
};
const normalizeChordSymbol = (value = '') => (
  String(value || '')
    .trim()
    .replace(/\u266F/g, '#')
    .replace(/\u266D/g, 'b')
    .replace(/\s+/g, '')
);
const parseChordSymbol = (value = '') => {
  const source = normalizeChordSymbol(value);
  const match = source.match(/^([A-G])([#b]?)([^/]*?)(?:\/([A-G])([#b]?))?$/);
  if (!match) return null;
  const [, root, accidental = '', suffix = '', bassRoot = '', bassAccidental = ''] = match;
  const normalizedSuffix = String(suffix || '').toLowerCase();
  const hasValidSuffix = !normalizedSuffix || /^(m|min|maj|ma|sus|dim|aug|add|no|[-+\u00B0\u00F8]|\d|[#b(])/.test(normalizedSuffix);
  if (!hasValidSuffix) return null;
  return {
    source,
    root: normalizeChordRoot(root, accidental),
    suffix,
    bass: bassRoot ? normalizeChordRoot(bassRoot, bassAccidental) : '',
  };
};
// Digitaciones de guitarra y voces de piano: src/utils/chordShapes.js (revisado nota por nota en
// scripts/test-chord-shapes.mjs). Antes vivían aquí como una tabla que solo entendía triadas y 7.as.
const buildGuitarVariations = (chord = '') => buildGuitarShapes(chord);
const buildPianoVariations = (chord = '') => buildPianoShapes(chord);
const buildChordLibrary = (chords = []) => {
  const seen = new Set();
  return chords
    .map(normalizeChordSymbol)
    .filter(Boolean)
    .filter((chord) => {
      const parsed = parseChordSymbol(chord);
      if (!parsed) return false;
      const key = `${parsed.root}${parsed.suffix}${parsed.bass ? `/${parsed.bass}` : ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => {
      const parsedA = parseChordSymbol(a);
      const parsedB = parseChordSymbol(b);
      const rootDelta = SHARP_NOTES.indexOf(parsedA?.root) - SHARP_NOTES.indexOf(parsedB?.root);
      if (rootDelta !== 0) return rootDelta;
      return a.localeCompare(b);
    });
};
const normalizeChordRoot = (root = '', accidental = '') => (
  FLAT_TO_SHARP[`${root}${accidental}`] || `${root}${accidental}`
);
const scoreCapoShapeChord = (chord = '') => {
  const parts = splitChordDisplayParts(chord);
  if (!parts) return 0;

  const root = normalizeChordRoot(parts.root, parts.accidental);
  const suffix = String(parts.suffix || '').toLowerCase();
  let score = 0;

  if (OPEN_SHAPE_ROOTS.has(root)) {
    score += 3.2;
  } else if (root === 'F' || root === 'B') {
    score -= 2.2;
  } else {
    score -= 0.8;
  }

  if (root.includes('#')) {
    score -= 3.4;
  }

  if ((suffix === 'm' || suffix.startsWith('m')) && OPEN_MINOR_ROOTS.has(root)) {
    score += 0.9;
  }

  if (parts.bass) {
    const bassRoot = normalizeChordRoot(parts.bass.root, parts.bass.accidental);
    if (OPEN_SHAPE_ROOTS.has(bassRoot)) {
      score += 0.8;
    } else {
      score -= 0.4;
    }
    if (bassRoot.includes('#')) {
      score -= 1.4;
    }
  }

  return score;
};
const scoreCapoPlayableKey = (key = '') => {
  const normalizedKey = String(key || '').trim();
  if (!normalizedKey || normalizedKey === '-') return 0;
  if (OPEN_SHAPE_ROOTS.has(normalizedKey)) return 4.5;
  if (normalizedKey === 'F' || normalizedKey === 'B') return -2.2;
  if (normalizedKey.includes('#')) return -4.2;
  return -0.6;
};
const buildChordOverlayLine = (line) => {
  const sanitizedLine = String(line || '').replace(/\{[^}]+\}/g, '');
  const segments = parseChordProLine(sanitizedLine);
  if (!segments.length) {
    return { mode: 'plain', text: sanitizedLine };
  }
  const hasChord = segments.some((segment) => segment.chord);
  const lyricLine = segments.map((segment) => segment.lyric || '').join('');
  const hasVisibleLyric = lyricLine.trim().length > 0;
  if (!hasChord) {
    return { mode: 'plain', text: lyricLine || sanitizedLine };
  }
  if (!hasVisibleLyric) {
    return {
      mode: 'instrumental',
      chords: segments.map((segment) => segment.chord).filter(Boolean),
    };
  }
  const wordGroups = buildWordGroups(segments);
  return { mode: 'overlay', wordGroups };
};

// Anotaciones a mano sobre una sección. Los puntos se guardan en fracciones (0–1000)
// del ancho y alto de la sección, así siguen al texto aunque cambie el tamaño de la pantalla.
const inkPath = (points = []) => points.map(([x, y], index) => `${index ? 'L' : 'M'}${x} ${y}`).join(' ');
function SectionInkLayer({ strokes = [], active = false, tool = 'pen', color = '#ef4444', onAddStroke, onRemoveStrokes }) {
  const [draft, setDraft] = useState(null);
  const rectRef = useRef(null);
  if (!active && strokes.length === 0) return null;
  const toPoint = (event) => {
    const rect = rectRef.current || event.currentTarget.getBoundingClientRect();
    const x = Math.round(((event.clientX - rect.left) / Math.max(rect.width, 1)) * 1000);
    const y = Math.round(((event.clientY - rect.top) / Math.max(rect.height, 1)) * 1000);
    return [Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(1000, y))];
  };
  const eraseAt = (event) => {
    const rect = rectRef.current;
    if (!rect) return;
    const [px, py] = toPoint(event);
    // Distancia en píxeles de pantalla desde el dedo a cada tramo del trazo.
    const sx = rect.width / 1000;
    const sy = rect.height / 1000;
    const nearSegment = ([ax, ay], [bx, by]) => {
      const ux = (bx - ax) * sx; const uy = (by - ay) * sy;
      const wx = (px - ax) * sx; const wy = (py - ay) * sy;
      const lengthSq = ux * ux + uy * uy;
      const t = lengthSq ? Math.max(0, Math.min(1, (wx * ux + wy * uy) / lengthSq)) : 0;
      return Math.hypot(wx - t * ux, wy - t * uy) < 18;
    };
    const hits = strokes
      .map((stroke, index) => (stroke.p.some((point, i) => nearSegment(point, stroke.p[Math.min(i + 1, stroke.p.length - 1)])) ? index : -1))
      .filter((index) => index >= 0);
    if (hits.length) onRemoveStrokes?.(hits);
  };
  const stop = (event) => event.stopPropagation();
  return (
    <svg
      className="absolute inset-0 z-20 h-full w-full overflow-visible"
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      aria-hidden={active ? undefined : 'true'}
      role={active ? 'img' : undefined}
      aria-label={active ? 'Zona para anotar' : undefined}
      style={{ pointerEvents: active ? 'auto' : 'none', touchAction: active ? 'none' : 'auto', cursor: active ? (tool === 'eraser' ? 'cell' : 'crosshair') : undefined }}
      onClick={stop}
      onPointerDown={(event) => {
        if (!active) return;
        stop(event);
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        rectRef.current = event.currentTarget.getBoundingClientRect();
        if (tool === 'eraser') { eraseAt(event); setDraft({ erasing: true }); return; }
        const point = toPoint(event);
        setDraft({ p: [point, point] });
      }}
      onPointerMove={(event) => {
        if (!active || !draft) return;
        if (draft.erasing) { eraseAt(event); return; }
        const point = toPoint(event);
        setDraft((previous) => {
          if (!previous?.p) return previous;
          const last = previous.p[previous.p.length - 1];
          if (Math.abs(last[0] - point[0]) + Math.abs(last[1] - point[1]) < 3) return previous;
          return { p: [...previous.p, point] };
        });
      }}
      onPointerUp={() => {
        if (draft?.p) onAddStroke?.({ c: tool === 'highlight' ? INK_HIGHLIGHT : color, h: tool === 'highlight' ? 1 : 0, p: draft.p });
        setDraft(null);
        rectRef.current = null;
      }}
      onPointerCancel={() => { setDraft(null); rectRef.current = null; }}
    >
      {strokes.map((stroke, index) => (
        <path
          key={`ink-${index}`}
          d={inkPath(stroke.p)}
          fill="none"
          stroke={stroke.c}
          strokeWidth={stroke.h ? 16 : 3.5}
          strokeOpacity={stroke.h ? 0.38 : 1}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {draft?.p && (
        <path
          d={inkPath(draft.p)}
          fill="none"
          stroke={tool === 'highlight' ? INK_HIGHLIGHT : color}
          strokeWidth={tool === 'highlight' ? 16 : 3.5}
          strokeOpacity={tool === 'highlight' ? 0.38 : 1}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

function ChordOverlayLine({
  renderedLine,
  fontPreset,
  lineKey,
  interactiveChords = false,
  onChordPreview,
  activeVoiceWordIndex = -1,
  voiceActive = false,
}) {
  const renderChord = (chord, key) => (
    interactiveChords ? (
      <ClickableChordToken
        key={key}
        chord={chord}
        sizeClass={`font-mono ${fontPreset.chord}`}
        onChordPreview={onChordPreview}
      />
    ) : (
      <ChordDisplay
        key={key}
        chord={chord}
        sizeClass={`font-mono ${fontPreset.chord}`}
      />
    )
  );

  let lyricWordIndex = -1;

  return (
    <div className="overflow-visible">
      <div
        className={`block w-full text-zinc-900 dark:text-zinc-50 ${fontPreset.lyric}`}
        style={{ lineHeight: '1.3' }}
      >
        {renderedLine.wordGroups.map((token, i) => {
          if (token.type === 'chord-only') {
            return (
              <React.Fragment key={`${lineKey}-co-${i}`}>
                {i > 0 && ' '}
                <span
                  className="inline-block relative align-top"
                  style={{ paddingTop: '1.3em', lineHeight: '1.3', minWidth: `${token.name.length + 0.5}ch` }}
                >
                  <span className={`${interactiveChords ? 'pointer-events-auto' : 'pointer-events-none'} absolute top-0 left-0 h-0 overflow-visible whitespace-nowrap`}>
                    {renderChord(token.name, `${lineKey}-co-token-${i}`)}
                  </span>
                  {'\u00A0'}
                </span>
              </React.Fragment>
            );
          }

          // type === 'word'
          const isLyricWord = Boolean(normalizeVoiceToken(token.word));
          if (isLyricWord) lyricWordIndex += 1;
          const isVoiceWord = isLyricWord && voiceActive && lyricWordIndex === activeVoiceWordIndex;
          return (
            <React.Fragment key={`${lineKey}-wg-${i}`}>
              {i > 0 && ' '}
              <span
                className={`inline-block relative align-top rounded-[0.35em] px-[0.08em] transition-colors duration-150 ${isVoiceWord
                  ? 'bg-sky-200/55 text-sky-950 shadow-[0_0_0_0.1em_rgba(125,211,252,0.18)] dark:bg-sky-300/20 dark:text-sky-50'
                  : ''
                  }`}
                style={{ paddingTop: '1.3em', lineHeight: '1.3' }}
                aria-current={isVoiceWord ? 'true' : undefined}
              >
                {token.chords.length > 0 && (
                  <span className={`${interactiveChords ? 'pointer-events-auto' : 'pointer-events-none'} absolute top-0 flex w-max h-0 overflow-visible`} style={{ left: '50%', transform: 'translateX(-50%)', gap: '0.4em' }}>
                    {token.chords.map((c, j) => (
                      <span
                        key={`${lineKey}-chord-${i}-${j}`}
                        className="whitespace-nowrap"
                      >
                        {renderChord(c.name, `${lineKey}-chord-token-${i}-${j}`)}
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
    </div>
  );
}

function PlainVoiceLine({ text, fontPreset, activeVoiceWordIndex = -1, voiceActive = false }) {
  let wordIndex = -1;
  return (
    <p className={`leading-[1.3] text-zinc-900 dark:text-zinc-50 ${fontPreset.lyric}`}>
      {String(text || '').split(/(\s+)/).map((part, partIndex) => {
        if (!part || /^\s+$/.test(part)) {
          return <React.Fragment key={`plain-space-${partIndex}`}>{part}</React.Fragment>;
        }
        if (normalizeVoiceToken(part)) wordIndex += 1;
        const isVoiceWord = voiceActive && wordIndex === activeVoiceWordIndex;
        return (
          <span
            key={`plain-word-${partIndex}`}
            className={`rounded-[0.35em] px-[0.08em] transition-colors duration-150 ${isVoiceWord
              ? 'bg-sky-200/55 text-sky-950 shadow-[0_0_0_0.1em_rgba(125,211,252,0.18)] dark:bg-sky-300/20 dark:text-sky-50'
              : ''
              }`}
            aria-current={isVoiceWord ? 'true' : undefined}
          >
            {part}
          </span>
        );
      })}
    </p>
  );
}
function ChordVariationStepper({ chord, instrument, variations, activeIndex, onChange }) {
  if (!Array.isArray(variations) || variations.length === 0) return null;
  const activeVariation = variations[activeIndex] || variations[0];
  const moveVariation = (direction) => {
    if (variations.length <= 1) return;
    const nextIndex = (activeIndex + direction + variations.length) % variations.length;
    onChange(`${instrument}:${chord}`, nextIndex);
  };

  return (
    <div className="mt-2 grid grid-cols-[1.45rem_minmax(0,1fr)_1.45rem] items-center gap-1">
      <button
        type="button"
        onClick={() => moveVariation(-1)}
        disabled={variations.length <= 1}
        className="flex h-7 w-5 items-center justify-center text-zinc-500 transition-colors hover:text-brand disabled:cursor-not-allowed disabled:opacity-35 dark:text-zinc-400 dark:hover:text-brand"
        aria-label={`Variación anterior de ${chord}`}
      >
        <ChevronLeft className="h-4.5 w-4.5" />
      </button>
      <p className="truncate text-center text-sm font-black text-zinc-700 dark:text-zinc-200">
        {activeVariation?.label || 'Variación'}
      </p>
      <button
        type="button"
        onClick={() => moveVariation(1)}
        disabled={variations.length <= 1}
        className="flex h-7 w-5 items-center justify-center text-zinc-500 transition-colors hover:text-brand disabled:cursor-not-allowed disabled:opacity-35 dark:text-zinc-400 dark:hover:text-brand"
        aria-label={`Siguiente variación de ${chord}`}
      >
        <ChevronRight className="h-4.5 w-4.5" />
      </button>
    </div>
  );
}

function ChordLibraryModal({
  chords,
  instrument,
  onInstrumentChange,
  variationByChord,
  onVariationChange,
  onClose,
}) {
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-zinc-950/48 px-2 pt-10 backdrop-blur-sm sm:items-center sm:px-4" role="dialog" aria-modal="true" aria-label="Acordes de la cancion">
      <div className="flex max-h-[min(92vh,48rem)] w-full max-w-5xl flex-col overflow-hidden rounded-t-[1.65rem] border border-zinc-200/90 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.26)] dark:border-white/10 dark:bg-zinc-950 sm:rounded-[1.65rem]">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200/80 px-4 py-4 dark:border-white/10 sm:px-5">
          <div className="min-w-0">
            <p className="text-[0.68rem] font-black uppercase tracking-[0.28em] text-zinc-500 dark:text-zinc-400">
              Ver acordes
            </p>
            <h3 className="mt-1 truncate text-xl font-black tracking-tight text-zinc-950 dark:text-zinc-50">
              Acordes de la canción
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            aria-label="Cerrar acordes"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
        <div className="shrink-0 border-b border-zinc-200/80 px-4 py-3 dark:border-white/10 sm:px-5">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-zinc-100 p-1 dark:bg-zinc-900">
            {[
              ['guitar', 'Guitarra'],
              ['piano', 'Piano'],
            ].map(([key, label]) => {
              const active = instrument === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onInstrumentChange(key)}
                  className={`rounded-xl px-3 py-2.5 text-sm font-black transition-all ${active
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  aria-pressed={active}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 [scrollbar-width:none] dark:bg-zinc-950 sm:px-5 sm:py-5 [&::-webkit-scrollbar]:hidden">
          {chords.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {chords.map((chord) => {
                const variations = instrument === 'guitar' ? buildGuitarVariations(chord) : buildPianoVariations(chord);
                const activeIndex = Math.min(
                  Math.max(0, variationByChord[`${instrument}:${chord}`] || 0),
                  Math.max(variations.length - 1, 0),
                );
                const activeVariation = variations[activeIndex] || variations[0] || null;
                return (
                  <article
                    key={`${instrument}-${chord}`}
                    className="flex min-h-[14.4rem] flex-col rounded-[1.15rem] border border-zinc-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-zinc-900/90"
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-2xl font-black leading-none tracking-tight text-zinc-950 dark:text-zinc-50">
                          <ChordDisplay chord={chord} />
                        </h4>
                      </div>
                    </div>
                    <div className="flex min-h-[7.4rem] flex-1 items-center justify-center rounded-[0.9rem] bg-zinc-50 px-2 py-2 text-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-200">
                      {instrument === 'guitar' ? (
                        <GuitarChordDiagram chord={chord} variation={activeVariation} />
                      ) : (
                        <PianoChordDiagram chord={chord} variation={activeVariation} />
                      )}
                    </div>
                    <ChordVariationStepper
                      chord={chord}
                      instrument={instrument}
                      variations={variations}
                      activeIndex={activeIndex}
                      onChange={onVariationChange}
                    />
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-[1.2rem] border border-dashed border-zinc-300 bg-zinc-50 px-4 py-8 text-center dark:border-white/10 dark:bg-zinc-900">
              <p className="font-bold text-zinc-600 dark:text-zinc-300">
                Esta canción no tiene acordes detectables.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ChordPreviewPopover({
  preview,
  instrument,
  variationByChord,
  onVariationChange,
  previewRef,
}) {
  if (!preview?.chord) return null;
  const chord = preview.chord;
  const variations = instrument === 'guitar' ? buildGuitarVariations(chord) : buildPianoVariations(chord);
  const activeIndex = Math.min(
    Math.max(0, variationByChord[`${instrument}:${chord}`] || 0),
    Math.max(variations.length - 1, 0),
  );
  const activeVariation = variations[activeIndex] || variations[0] || null;

  return (
    <div
      ref={previewRef}
      className="fixed z-[88] w-[min(17rem,calc(100vw-1.25rem))] overflow-hidden rounded-[1.05rem] border border-zinc-200/90 bg-white/98 p-3 text-zinc-900 shadow-[0_18px_46px_rgba(15,23,42,0.22)] dark:border-white/10 dark:bg-zinc-950/98 dark:text-zinc-50"
      style={{
        left: `${preview.left}px`,
        top: `${preview.top}px`,
      }}
      role="dialog"
      aria-label={`Acorde ${formatChordAccidentals(chord)}`}
    >
      <h4 className="text-2xl font-black leading-none tracking-tight text-zinc-950 dark:text-zinc-50">
        <ChordDisplay chord={chord} />
      </h4>
      <div className="mt-2 flex min-h-[8.5rem] items-center justify-center rounded-[0.9rem] bg-zinc-50 px-2 py-2 text-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-200">
        {instrument === 'guitar' ? (
          <GuitarChordDiagram chord={chord} variation={activeVariation} />
        ) : (
          <PianoChordDiagram chord={chord} variation={activeVariation} />
        )}
      </div>
      <ChordVariationStepper
        chord={chord}
        instrument={instrument}
        variations={variations}
        activeIndex={activeIndex}
        onChange={onVariationChange}
      />
    </div>
  );
}
// The song as it is played: one straight block per marker, in order, with a
// thin division between them. What already sounded is filled in its color.
function SectionStrip({ segments, currentTime, barClass = 'h-1.5', onJump = null, disabled = false }) {
  if (!segments.length) return null;
  return (
    <div className="flex w-full items-center gap-[2px]">
      {segments.map((segment) => {
        const span = Math.max(0.001, segment.end - segment.start);
        const fill = currentTime >= segment.end ? 100 : currentTime <= segment.start ? 0 : ((currentTime - segment.start) / span) * 100;
        const isCurrent = currentTime >= segment.start && currentTime < segment.end;
        const bar = (
          <span
            className={`relative block w-full overflow-hidden ${barClass}`}
            style={{ backgroundColor: toRgba(segment.rgb, isCurrent ? 0.55 : 0.32) }}
          >
            <span className="absolute inset-y-0 left-0" style={{ width: `${fill}%`, backgroundColor: toRgba(segment.rgb, 0.95) }} />
          </span>
        );
        const style = { flexGrow: segment.duration, flexShrink: 1, flexBasis: 0, minWidth: '3px' };
        if (!onJump || segment.sectionIndex < 0) {
          return <span key={segment.key} className="flex items-center" style={style} title={segment.name || undefined}>{bar}</span>;
        }
        return (
          <button
            key={segment.key}
            type="button"
            onClick={() => onJump(segment)}
            disabled={disabled}
            className="flex items-center py-1.5 transition-opacity hover:opacity-80 disabled:cursor-wait"
            style={style}
            title={segment.name}
            aria-label={`Ir a ${segment.name}`}
          >
            {bar}
          </button>
        );
      })}
    </div>
  );
}

// Stable empty lists: a fresh `[]` default on every render re-ran the mix
// effects in a loop when a page did not pass these props (Repertorio).
const NO_ROLE_CODES = Object.freeze([]);
const NO_SETLIST_SONGS = Object.freeze([]);

export default function ModoEnsayoCompacto({
  song,
  contextTitle = '',
  onGoBack,
  globalSyncMode = false,
  eventId = '',
  playlistId = '',
  userId = '',
  onPersonalSettingsChange,
  eventKeySemitones = 0,
  onEventKeyAnnounced,
  userRoleCodes = NO_ROLE_CODES,
  setlistPosition = null,
  onPrevSong = null,
  onNextSong = null,
  setlistSongs = NO_SETLIST_SONGS,
  onOpenSetlistSong = null,
  songMap = null,
  canEditSongMap = false,
  onSaveSongMap = null,
}) {
  if (!song) return null;
  const [headerHidden, setHeaderHidden] = useState(false);
  const [fontScale, setFontScale] = useState('enorme');
  const [chordNotation, setChordNotation] = useState(() => readStoredChoice(CHORD_NOTATION_KEY, CHORD_NOTATIONS.map((option) => option.id), 'chords'));
  const [chartMode, setChartMode] = useState(() => readStoredChoice(CHART_MODE_KEY, CHART_MODES.map((option) => option.id), 'full'));
  useEffect(() => { try { window.localStorage.setItem(CHORD_NOTATION_KEY, chordNotation); } catch { /* this session only */ } }, [chordNotation]);
  useEffect(() => { try { window.localStorage.setItem(CHART_MODE_KEY, chartMode); } catch { /* this session only */ } }, [chartMode]);
  // Anotaciones a mano: se guardan en este dispositivo, por canción y por tipo de cifrado.
  const [inkMode, setInkMode] = useState(false);
  const [inkTool, setInkTool] = useState('pen');
  const [inkColor, setInkColor] = useState(INK_COLORS[0].value);
  const [inkNotes, setInkNotes] = useState({});
  const [inkHistory, setInkHistory] = useState([]);
  const [inkConfirmClear, setInkConfirmClear] = useState(false);
  // Big screens: "columna" = one column in song order plus the "Sigue" rail;
  // "atril" = two full-height pages side by side that turn ahead of the music.
  const [stageLayout, setStageLayout] = useState(() => {
    try { return window.localStorage.getItem(STAGE_LAYOUT_KEY) === 'atril' ? 'atril' : 'columna'; } catch { return 'columna'; }
  });
  useEffect(() => { try { window.localStorage.setItem(STAGE_LAYOUT_KEY, stageLayout); } catch { /* this session only */ } }, [stageLayout]);
  const [screenSize, setScreenSize] = useState({ wide: false, atril: false });
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const wideQuery = window.matchMedia('(min-width: 1024px)');
    const atrilQuery = window.matchMedia('(min-width: 900px) and (min-height: 560px)');
    const update = () => setScreenSize({ wide: wideQuery.matches, atril: atrilQuery.matches });
    update();
    wideQuery.addEventListener?.('change', update);
    atrilQuery.addEventListener?.('change', update);
    return () => { wideQuery.removeEventListener?.('change', update); atrilQuery.removeEventListener?.('change', update); };
  }, []);
  // Mapa de la canción en esta setlist: mientras se edita se ve el borrador sobre la hoja.
  const [songMapDraft, setSongMapDraft] = useState(null);
  const [songMapSheet, setSongMapSheet] = useState(null);
  const [songMapSaving, setSongMapSaving] = useState(false);
  const [songMapError, setSongMapError] = useState('');
  const isEditingMap = Boolean(songMapDraft);
  const atrilActive = stageLayout === 'atril' && screenSize.atril && !isEditingMap;
  const wideColumnActive = !atrilActive && screenSize.wide;
  // Computers: the rest of the setlist stays on the left, one click away.
  const setlistSidebarActive = wideColumnActive && Array.isArray(setlistSongs) && setlistSongs.length > 1 && typeof onOpenSetlistSong === 'function';
  const atrilRef = useRef(null);
  const [atrilHeight, setAtrilHeight] = useState(0);
  const [atrilLeftColumn, setAtrilLeftColumn] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeSectionManualIndex, setActiveSectionManualIndex] = useState(0);
  const [, setCollapsedSections] = useState({});
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [timelineSeekPreview, setTimelineSeekPreview] = useState(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioReady, setAudioReady] = useState(false);
  const [audioLoadError, setAudioLoadError] = useState('');
  const [isPlaybackSeekPending, setIsPlaybackSeekPending] = useState(false);
  const [playbackSeekError, setPlaybackSeekError] = useState('');
  const [playbackSeekNotice, setPlaybackSeekNotice] = useState('');
  const [rehearsalMixUnavailable, setRehearsalMixUnavailable] = useState(false);
  const [transposeSteps, setTransposeSteps] = useState(0);
  const [chordSpelling, setChordSpelling] = useChordSpelling();
  const showChord = (chord) => formatChordAccidentals(spellChord(chord, chordSpelling));
  const [capoFret, setCapoFret] = useState(0);
  const [isMetronomeOn, setIsMetronomeOn] = useState(false);
  const [loopState, setLoopState] = useState(0);
  const [isLandscapeCompact, setIsLandscapeCompact] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [showPlaybackOptions, setShowPlaybackOptions] = useState(false);
  const [showChordLibrary, setShowChordLibrary] = useState(false);
  const [personalSettingsToast, setPersonalSettingsToast] = useState(null);
  const [tapChordPreviewEnabled, setTapChordPreviewEnabled] = useState(false);
  const [tapChordPreviewInstrument, setTapChordPreviewInstrument] = useState('guitar');
  const [activeChordPreview, setActiveChordPreview] = useState(null);
  const [chordLibraryInstrument, setChordLibraryInstrument] = useState('guitar');
  const [chordVariationByKey, setChordVariationByKey] = useState({});
  // Songs with a full multitrack sequence play it by default (the Live
  // Director engine with every stem); "Música original" stays one tap away.
  const fullSequenceAvailable = useMemo(() => !globalSyncMode && songHasRehearsalSequence(song), [globalSyncMode, song]);
  const defaultPlaybackSourceId = fullSequenceAvailable
    && (typeof window === 'undefined' || readStoredRehearsalSource(userId, String(song?.id || '')) !== 'original')
    ? FULL_SEQUENCE_SOURCE_ID
    : 'original';
  const [selectedPlaybackSourceId, setSelectedPlaybackSourceId] = useState(defaultPlaybackSourceId);
  const isFullSequenceSelected = fullSequenceAvailable && selectedPlaybackSourceId === FULL_SEQUENCE_SOURCE_ID;
  const [syncRole, setSyncRole] = useState(globalSyncMode ? 'musico' : 'local');
  const [remotePayload, setRemotePayload] = useState(null);
  // LIVE lead: the next lyric section lights up a little before the director gets there,
  // counted on this device's clock from the director's last message (liveSectionLead).
  // The section is worked out on every render from the last message and the clock, so a
  // new message never shows the old section for a moment (no back-and-forth jump).
  const [, setRemoteLeadTick] = useState(0);
  const remoteReadAheadSecRef = useRef(4);
  useEffect(() => {
    if (syncRole !== 'musico' || !remotePayload) return undefined;
    const delayMs = liveSectionSwitchDelayMs(remotePayload);
    if (!delayMs) return undefined;
    // Re-render when "Sigue" should light up and when the next section takes over.
    const readAheadMs = delayMs - Math.max(0, remoteReadAheadSecRef.current - LIVE_SECTION_LEAD_SEC) * 1000;
    const timers = [delayMs, readAheadMs].filter(ms => ms > 0)
      .map(ms => window.setTimeout(() => setRemoteLeadTick(tick => tick + 1), ms));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [remotePayload, syncRole]);
  const shownRemoteSectionRef = useRef({ songId: '', sectionIndex: -1 });
  const remoteAnnouncedSectionIndex = remotePayload
    ? liveAnnouncedSectionIndex(
      remotePayload,
      performance.now(),
      undefined,
      shownRemoteSectionRef.current.songId === String(remotePayload.songId) ? shownRemoteSectionRef.current.sectionIndex : -1,
    )
    : undefined;
  useEffect(() => {
    if (remotePayload) shownRemoteSectionRef.current = { songId: String(remotePayload.songId), sectionIndex: remoteAnnouncedSectionIndex };
  });
  const [panValue, setPanValue] = useState(0);
  const [guideCueEnabled, setGuideCueEnabled] = useState(true);
  const [guideCueVolume, setGuideCueVolume] = useState(0.72);
  const [voiceFollowerEnabled, setVoiceFollowerEnabled] = useState(false);
  const [voiceFollowerStatus, setVoiceFollowerStatus] = useState('idle');
  const [voiceFollowerError, setVoiceFollowerError] = useState('');
  const [voiceFollowerLocale, setVoiceFollowerLocale] = useState('');
  const [voiceMatch, setVoiceMatch] = useState(null);
  const syncChannelRef = useRef(null);
  const syncSnapshotRef = useRef({
    songId: '',
    sectionIndex: 0,
    currentTime: 0,
    isPlaying: false,
  });
  const audioRef = useRef(null);
  const guideCueAudioRefs = useRef([]);
  const headerRef = useRef(null);
  const scrollRef = useRef(null);
  const lastScrollTop = useRef(0);
  const sectionRefs = useRef([]);
  const lineRefs = useRef([]);
  const optionsMenuRef = useRef(null);
  const playbackOptionsRef = useRef(null);
  const chordPreviewRef = useRef(null);
  const personalSettingsLoadedRef = useRef(false);
  const lastPersistedPersonalSettingsRef = useRef('');
  const personalSettingsToastTimeoutRef = useRef(null);
  const pendingPlaybackResumeRef = useRef(false);
  // Song position to restore after switching between the full sequence and the original.
  const pendingSourceSeekRef = useRef(null);
  const playbackSeekOperationRef = useRef(0);
  const playbackSeekPendingRef = useRef(false);
  const playbackSeekResumeAfterRef = useRef(false);
  const playbackSeekEnsurePlayingRef = useRef(false);
  const isMetronomeOnRef = useRef(false);
  const metronomeIntentGenerationRef = useRef(0);
  const timelineSeekPreviewRef = useRef(null);
  const timelineSeekCommitTimeoutRef = useRef(null);
  const lastRehearsalMixSourceRef = useRef('');
  const voiceLyricWordsRef = useRef([]);
  const voiceFollowerEnabledRef = useRef(false);
  const voiceProgressIndexRef = useRef(0);
  const voiceHasConfirmedWordRef = useRef(false);
  const voiceAuthorizedSectionRef = useRef(0);
  const voiceManualScrollUntilRef = useRef(0);
  const voiceManualGestureActiveRef = useRef(false);
  const voiceCandidateRef = useRef({ globalIndex: -1, hits: 0 });
  const voiceTransitionVotesRef = useRef([]);
  const audioCtxRef = useRef(null);
  const trackSourceRef = useRef(null);
  const trackGainRef = useRef(null);
  const trackPanRef = useRef(null);
  const trackGainFadeFrameRef = useRef(null);
  const trackTargetGainRef = useRef(TRACK_DEFAULT_GAIN);
  const independentPadPlayerRef = useRef(null);
  const padGestureStartUrlRef = useRef(null);
  const [padVolume, setPadVolume] = useState(0.5);
  const [isPadActive, setIsPadActive] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(148);
  const useStreamingRehearsalMixEngine = useMemo(() => shouldUseStreamingRehearsalMixEngine(), []);
  const rehearsalMixEngine = useMultitrackEngine({
    useStreamingEngine: isFullSequenceSelected ? canUseAdvancedStreamingEngine() : useStreamingRehearsalMixEngine,
  });
  const {
    currentTime: rehearsalMixCurrentTime,
    duration: rehearsalMixDuration,
    initialize: initializeRehearsalMix,
    isPlaying: rehearsalMixIsPlaying,
    isReady: rehearsalMixIsReady,
    loadProgress: rehearsalMixLoadProgress,
    getCurrentTimeSnapshot: getRehearsalMixCurrentTimeSnapshot,
    pause: pauseRehearsalMix,
    play: playRehearsalMix,
    seekTo: seekRehearsalMixTo,
    setTrackOutputRoute: setRehearsalMixTrackOutputRoute,
    setVolume: setRehearsalMixVolume,
    setMasterVolume: setRehearsalMixMasterVolume,
    fadeMasterVolume: fadeRehearsalMixMasterVolume,
    unlockAudioForUserGesture: unlockRehearsalMixAudio,
    stop: stopRehearsalMix,
  } = rehearsalMixEngine;
  const rehearsalMixSeekQueue = useMemo(() => createLatestWinsAsyncQueue(
    async (targetTime) => {
      await seekRehearsalMixTo(targetTime);
    },
    {
      isEquivalent: (left, right) => Math.abs(left - right) < 0.02,
    },
  ), [seekRehearsalMixTo]);
  const requestRehearsalMixSeek = useCallback((targetTime) => (
    rehearsalMixSeekQueue.request(Math.max(0, Number(targetTime) || 0))
  ), [rehearsalMixSeekQueue]);
  useEffect(() => {
    screenWakeLockService.setRequested('modo-ensayo-compacto', true);
    return () => {
      screenWakeLockService.setRequested('modo-ensayo-compacto', false);
    };
  }, []);
  // ── Herencia de sincronización global desde EnsayoHub ──
  useEffect(() => {
    if (globalSyncMode) {
      setSyncRole('musico');
    } else if (syncRole === 'musico') {
      setSyncRole('local');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalSyncMode]);

  const currentSong = song;
  const currentSongBpm = Number.isFinite(Number(currentSong?.bpm)) ? Math.max(0, Math.round(Number(currentSong.bpm))) : 0;
  const songChordTokens = useMemo(() => extractChordTokensFromSections(currentSong?.sections || []), [currentSong?.sections]);
  const explicitSongKey = normalizeKeyToAmerican(currentSong?.originalKey || currentSong?.key || '-');
  const originalSongKey = useMemo(() => {
    // El tono del evento es la base; el ajuste personal se suma encima.
    if (explicitSongKey !== '-') return transposeChordToken(explicitSongKey, eventKeySemitones);
    const firstParsedChord = songChordTokens
      .map((token) => parseChordSymbol(token))
      .find(Boolean);
    return firstParsedChord?.root ? transposeChordToken(firstParsedChord.root, eventKeySemitones) : '-';
  }, [eventKeySemitones, explicitSongKey, songChordTokens]);
  const currentSongDisplayKey = useMemo(() => transposeChordToken(originalSongKey, transposeSteps), [originalSongKey, transposeSteps]);
  const capoShapeKey = useMemo(() => (
    capoFret > 0 ? transposeChordToken(currentSongDisplayKey, -capoFret) : currentSongDisplayKey
  ), [capoFret, currentSongDisplayKey]);
  const displayTransposeSteps = eventKeySemitones + transposeSteps - capoFret;
  const transposeKeyOptions = useMemo(() => (
    TRANSPOSE_OPTIONS.map((steps) => ({
      steps,
      label: transposeChordToken(originalSongKey, steps),
    }))
  ), [originalSongKey]);
  const capoOptions = useMemo(() => (
    CAPO_OPTIONS.map((fret) => {
      const shapeKey = fret > 0 ? transposeChordToken(currentSongDisplayKey, -fret) : currentSongDisplayKey;
      const score = songChordTokens.reduce((total, token) => (
        total + scoreCapoShapeChord(transposeChordToken(token, eventKeySemitones + transposeSteps - fret))
      ), 0) + scoreCapoPlayableKey(shapeKey);
      return {
        fret,
        shapeKey,
        score,
      };
    })
  ), [currentSongDisplayKey, eventKeySemitones, songChordTokens, transposeSteps]);
  const recommendedCapoOption = useMemo(() => {
    const candidates = capoOptions.filter((option) => option.fret > 0 && option.shapeKey !== '-' && songChordTokens.length > 0);
    if (candidates.length === 0) return null;
    return candidates.reduce((bestOption, option) => {
      if (!bestOption) return option;
      if (option.score > bestOption.score + 0.01) return option;
      if (Math.abs(option.score - bestOption.score) <= 0.01 && option.fret < bestOption.fret) return option;
      return bestOption;
    }, null);
  }, [capoOptions, songChordTokens]);
  const activePadUrl = useMemo(() => {
    const sourceKey = currentSong?.originalKey || currentSong?.key || currentSongDisplayKey;
    return getPadUrlForSongKey(sourceKey) || null;
  }, [currentSong?.key, currentSong?.originalKey, currentSongDisplayKey]);
  useEffect(() => {
    const padPlayer = new IndependentPadPlayer({ transitionMs: 5000 });
    independentPadPlayerRef.current = padPlayer;

    return () => {
      if (independentPadPlayerRef.current === padPlayer) {
        independentPadPlayerRef.current = null;
      }
      padPlayer.dispose();
    };
  }, []);
  const handleTogglePad = useCallback(() => {
    const nextActive = !isPadActive;
    const padPlayer = independentPadPlayerRef.current;

    if (nextActive && activePadUrl) {
      // Start from the tap itself so iPhone keeps the media gesture valid.
      padGestureStartUrlRef.current = activePadUrl;
      void padPlayer?.switchTo(activePadUrl, padVolume).then((result) => {
        if (result.status === 'failed') {
          padGestureStartUrlRef.current = null;
          console.warn('[Pads] No se pudo activar el pad independiente', result.error);
          setIsPadActive(false);
        }
      });
    } else if (!nextActive) {
      padGestureStartUrlRef.current = null;
    }

    setIsPadActive(nextActive);
  }, [activePadUrl, isPadActive, padVolume]);
  const sourceSections = useMemo(() => (Array.isArray(currentSong?.sections) ? currentSong.sections : []), [currentSong?.sections]);
  const savedSongMap = useMemo(() => resolveSongMap(songMap, sourceSections), [songMap, sourceSections]);
  const songMapOutdated = Boolean(songMap?.length) && !savedSongMap;
  const songMapEntries = songMapDraft || savedSongMap;
  const songIsMinor = MINOR_KEY_RE.test(String(currentSong?.originalKey || currentSong?.key || '').trim());
  const passingChordsIn = useCallback((key, semitones, passing) => (
    buildPassingChords(key === '-' ? '' : `${transposeChordToken(key, semitones)}${songIsMinor ? 'm' : ''}`, passing)
      .map((chord) => spellChord(chord, chordSpelling))
  ), [chordSpelling, songIsMinor]);
  const currentSections = useMemo(() => (
    applySongMap(sourceSections, songMapEntries).map((section) => ({
      ...section,
      lines: Array.isArray(section?.lines)
        ? section.lines.map((line) => spellChordProLine(transposeChordProLine(line, displayTransposeSteps + section.semitones), chordSpelling))
        : [],
      passingChords: section.passingToNext
        ? passingChordsIn(capoShapeKey, section.passingToNext.semitones, section.passingToNext.passing)
        : [],
    }))
  ), [capoShapeKey, chordSpelling, displayTransposeSteps, passingChordsIn, songMapEntries, sourceSections]);
  const voiceLyricWords = useMemo(() => buildVoiceLyricIndex(currentSections), [currentSections]);
  const currentChordLibrary = useMemo(() => (
    buildChordLibrary(extractChordTokensFromSections(currentSections.map((section) => (
      section.passingChords.length ? { ...section, lines: [...section.lines, section.passingChords.map((chord) => `[${chord}]`).join(' ')] } : section
    ))))
  ), [currentSections]);
  const chordPreviewChosenRef = useRef(false);
  const applyDefaultChordPreview = useCallback(() => {
    if (chordPreviewChosenRef.current) return;
    const isComputer = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    const preset = defaultChordPreviewForRoles(userRoleCodes, { isComputer });
    setTapChordPreviewEnabled(preset.enabled);
    setTapChordPreviewInstrument(preset.instrument);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(userRoleCodes || [])]);
  useEffect(() => { applyDefaultChordPreview(); }, [applyDefaultChordPreview]);
  const toggleTapChordPreview = useCallback(() => {
    chordPreviewChosenRef.current = true;
    setTapChordPreviewEnabled((enabled) => {
      const nextEnabled = !enabled;
      if (!nextEnabled) {
        setActiveChordPreview(null);
      }
      return nextEnabled;
    });
  }, []);
  const selectTapChordPreviewInstrument = useCallback((instrument) => {
    chordPreviewChosenRef.current = true;
    setTapChordPreviewInstrument(instrument);
    setTapChordPreviewEnabled(true);
    setActiveChordPreview(null);
  }, []);
  const getChordPreviewPlacement = useCallback((triggerNode) => {
    if (typeof window === 'undefined' || !triggerNode?.getBoundingClientRect) {
      return { left: 12, top: 88 };
    }
    const rect = triggerNode.getBoundingClientRect();
    const viewportWidth = window.innerWidth || 360;
    const viewportHeight = window.innerHeight || 640;
    const margin = 10;
    const popoverWidth = Math.min(272, Math.max(220, viewportWidth - (margin * 2)));
    const estimatedHeight = tapChordPreviewInstrument === 'piano' ? 240 : 286;
    const left = Math.min(
      Math.max(margin, rect.left + (rect.width / 2) - (popoverWidth / 2)),
      Math.max(margin, viewportWidth - popoverWidth - margin),
    );
    let top = rect.bottom + 8;
    if (top + estimatedHeight > viewportHeight - margin) {
      top = rect.top - estimatedHeight - 8;
    }
    return {
      left,
      top: Math.max(margin, top),
    };
  }, [tapChordPreviewInstrument]);
  const handleChordPreviewOpen = useCallback((chord, triggerNode) => {
    if (!tapChordPreviewEnabled) return;
    const normalizedChord = normalizeChordSymbol(chord);
    if (!normalizedChord || !parseChordSymbol(normalizedChord)) return;
    setShowChordLibrary(false);
    setActiveChordPreview({
      chord: normalizedChord,
      ...getChordPreviewPlacement(triggerNode),
    });
  }, [getChordPreviewPlacement, tapChordPreviewEnabled]);
  const sourceSectionItems = useMemo(() => {
    const kindOccurrences = new Map();
    return sourceSections.map((section, index) => {
      const kind = getSectionKind(section?.name || '');
      const nextOccurrence = (kindOccurrences.get(kind) || 0) + 1;
      kindOccurrences.set(kind, nextOccurrence);
      const visual = SECTION_VISUALS[kind] || SECTION_VISUALS.default;
      return {
        index,
        name: section?.name || `Sección ${index + 1}`,
        kind,
        occurrence: nextOccurrence,
        shortLabel: buildSectionShortLabel(section?.name || '', kind, nextOccurrence),
        rgb: visual.rgb,
      };
    });
  }, [sourceSections]);
  const sectionMapItems = useMemo(() => (
    currentSections.map((section, index) => ({ ...sourceSectionItems[section.sourceIndex], index }))
  ), [currentSections, sourceSectionItems]);
  const fontPreset = (wideColumnActive ? WIDE_FONT_PRESETS[fontScale] : FONT_PRESETS[fontScale]) || FONT_PRESETS.grande;
  const currentSongKey = String(currentSong?.id || 'demo');
  // Por canción, tipo de cifrado y tamaño de letra: si la letra se reacomoda, los trazos no caerían en su sitio.
  const inkStorageKey = `${INK_KEY_PREFIX}${currentSongKey}:${chartMode}:${fontScale}`;
  const inkLoadedKeyRef = useRef('');
  useEffect(() => {
    let stored = {};
    try { stored = JSON.parse(window.localStorage.getItem(inkStorageKey) || '{}') || {}; } catch { stored = {}; }
    inkLoadedKeyRef.current = inkStorageKey;
    setInkNotes(stored && typeof stored === 'object' ? stored : {});
    setInkHistory([]);
    setInkConfirmClear(false);
  }, [inkStorageKey]);
  useEffect(() => {
    if (inkLoadedKeyRef.current !== inkStorageKey) return;
    try {
      const hasStrokes = Object.values(inkNotes).some((strokes) => Array.isArray(strokes) && strokes.length > 0);
      if (hasStrokes) window.localStorage.setItem(inkStorageKey, JSON.stringify(inkNotes));
      else window.localStorage.removeItem(inkStorageKey);
    } catch { /* almacenamiento lleno o bloqueado: quedan solo en esta sesión */ }
  }, [inkNotes, inkStorageKey]);
  useEffect(() => {
    if (!inkConfirmClear) return undefined;
    const timer = window.setTimeout(() => setInkConfirmClear(false), 3500);
    return () => window.clearTimeout(timer);
  }, [inkConfirmClear]);
  const updateInkNotes = (updater) => {
    setInkNotes((previous) => {
      const next = updater(previous);
      if (next !== previous) setInkHistory((history) => [...history.slice(-39), previous]);
      return next;
    });
  };
  const addInkStroke = (sectionIndex, stroke) => updateInkNotes((previous) => ({
    ...previous,
    [sectionIndex]: [...(previous[sectionIndex] || []), stroke],
  }));
  const removeInkStrokes = (sectionIndex, indexes) => updateInkNotes((previous) => {
    const current = previous[sectionIndex] || [];
    const drop = new Set(indexes);
    const kept = current.filter((_, index) => !drop.has(index));
    if (kept.length === current.length) return previous;
    return { ...previous, [sectionIndex]: kept };
  });
  const undoInk = () => {
    setInkHistory((history) => {
      if (!history.length) return history;
      setInkNotes(history[history.length - 1]);
      return history.slice(0, -1);
    });
  };
  const clearInk = () => {
    if (!inkConfirmClear) { setInkConfirmClear(true); return; }
    updateInkNotes((previous) => (Object.keys(previous).length ? {} : previous));
    setInkConfirmClear(false);
  };
  const inkStrokeCount = Object.values(inkNotes).reduce((total, strokes) => total + (Array.isArray(strokes) ? strokes.length : 0), 0);
  const notationNeedsKey = chordNotation === 'degrees' || chordNotation === 'numbers';
  const notationKeyMissing = notationNeedsKey && (!capoShapeKey || capoShapeKey === '-');
  // Los grados y números de una sección en otro tono se cuentan desde ese tono.
  const notateChordIn = useMemo(() => {
    const byKey = new Map();
    return (semitones = 0) => {
      if (chordNotation === 'chords') return null;
      if (!byKey.has(semitones)) {
        const key = semitones && capoShapeKey !== '-' ? transposeChordToken(capoShapeKey, semitones) : capoShapeKey;
        byKey.set(semitones, (chord) => chordToNotation(chord, chordNotation, key));
      }
      return byKey.get(semitones);
    };
  }, [capoShapeKey, chordNotation]);
  useEffect(() => {
    voiceLyricWordsRef.current = voiceLyricWords;
  }, [voiceLyricWords]);
  useEffect(() => {
    voiceFollowerEnabledRef.current = voiceFollowerEnabled;
  }, [voiceFollowerEnabled]);
  useEffect(() => {
    if (!isVoiceFollowerAvailable()) setVoiceFollowerStatus('unavailable');
  }, []);
  useEffect(() => {
    if (!isVoiceFollowerAvailable()) return undefined;

    let disposed = false;
    let transcriptListener = null;
    let errorListener = null;

    void VoiceFollower.addListener('transcript', (result) => {
      if (!voiceFollowerEnabledRef.current) return;
      if (Date.now() < voiceManualScrollUntilRef.current) return;
      const words = voiceLyricWordsRef.current;
      const authorizedSectionIndex = voiceAuthorizedSectionRef.current;
      const gate = getVoiceSectionGate({
        words,
        sectionIndex: authorizedSectionIndex,
        currentIndex: voiceProgressIndexRef.current,
        leadWords: VOICE_SECTION_LEAD_WORDS,
        maxForwardWords: VOICE_MAX_FORWARD_WORDS,
        nearEndProgress: VOICE_NEAR_END_PROGRESS,
        hasConfirmedWord: voiceHasConfirmedWordRef.current,
      });
      if (!gate) return;
      if (voiceAuthorizedSectionRef.current !== gate.sectionIndex) {
        voiceAuthorizedSectionRef.current = gate.sectionIndex;
        voiceProgressIndexRef.current = Math.max(
          voiceProgressIndexRef.current,
          gate.sectionStartIndex,
        );
      }
      if (!gate.nextSectionPrepared) voiceTransitionVotesRef.current = [];

      const currentMatch = findBestVoiceLyricMatch({
        transcript: result?.text || '',
        lyricWords: words,
        currentIndex: voiceProgressIndexRef.current,
        searchStartIndex: Math.max(
          gate.sectionStartIndex,
          voiceProgressIndexRef.current - 8,
        ),
        searchEndIndex: Math.min(
          gate.sectionEndIndex,
          voiceProgressIndexRef.current + VOICE_MAX_FORWARD_WORDS,
        ),
      });
      const nextMatch = gate.nextSectionPrepared &&
        Number.isInteger(gate.nextSectionStartIndex) &&
        Number.isInteger(gate.nextSectionEndIndex)
        ? findBestVoiceLyricMatch({
          transcript: result?.text || '',
          lyricWords: words,
          currentIndex: voiceProgressIndexRef.current,
          searchStartIndex: gate.nextSectionStartIndex,
          searchEndIndex: Math.min(
            gate.nextSectionEndIndex,
            gate.nextSectionStartIndex + VOICE_NEXT_SECTION_HEAD_WORDS - 1,
          ),
          minimumScoreOverride: 0.58,
          singleWordMaxJump: gate.nextSectionUnlocked ? VOICE_SECTION_LEAD_WORDS + 1 : 0,
        })
        : null;

      if (gate.nextSectionPrepared && (currentMatch || nextMatch)) {
        const transitionDecision = evaluateVoiceSectionTransition({
          gate,
          currentMatch,
          nextMatch,
          isFinal: Boolean(result?.isFinal),
          flexMinScore: VOICE_TRANSITION_FLEX_MIN_SCORE,
          flexMinMargin: VOICE_TRANSITION_FLEX_MIN_MARGIN,
          boundaryMinScore: VOICE_TRANSITION_BOUNDARY_MIN_SCORE,
          boundaryMinMargin: VOICE_TRANSITION_BOUNDARY_MIN_MARGIN,
        });

        voiceTransitionVotesRef.current = appendVoiceTransitionVote({
          votes: voiceTransitionVotesRef.current,
          sectionIndex: gate.nextSectionIndex,
          supportsNext: transitionDecision.supportsNext,
          ambiguous: transitionDecision.ambiguous,
          transcript: result?.text || '',
          ttlMs: VOICE_TRANSITION_EVIDENCE_TTL_MS,
        });

        const transitionConfirmed = Boolean(
          transitionDecision.supportsNext &&
          nextMatch &&
          hasVoiceTransitionConsensus({
            votes: voiceTransitionVotesRef.current,
            sectionIndex: gate.nextSectionIndex,
            requiredVotes: transitionDecision.requiredVotes,
          })
        );

        if (transitionConfirmed) {
          const transitionWord = words[nextMatch.globalIndex];
          if (transitionWord?.sectionIndex === gate.nextSectionIndex) {
            voiceAuthorizedSectionRef.current = transitionWord.sectionIndex;
            voiceProgressIndexRef.current = nextMatch.globalIndex;
            voiceHasConfirmedWordRef.current = true;
            voiceCandidateRef.current = { globalIndex: -1, hits: 0 };
            voiceTransitionVotesRef.current = [];
            setVoiceMatch({
              ...transitionWord,
              confidence: nextMatch.score,
              transcript: String(result?.text || ''),
            });
            return;
          }
        }
      }

      if (!currentMatch) return;
      const candidateWord = words[currentMatch.globalIndex];
      if (!candidateWord || candidateWord.sectionIndex !== gate.sectionIndex) return;

      const jump = currentMatch.globalIndex - voiceProgressIndexRef.current;
      const previousCandidate = voiceCandidateRef.current;
      const sameCandidate = Math.abs(previousCandidate.globalIndex - currentMatch.globalIndex) <= 3;
      const hits = sameCandidate ? previousCandidate.hits + 1 : 1;
      voiceCandidateRef.current = { globalIndex: currentMatch.globalIndex, hits };

      const requiredHits = jump > 4 ? 2 : 1;
      if (hits < requiredHits) return;

      const nextIndex = Math.max(voiceProgressIndexRef.current, currentMatch.globalIndex);
      const word = words[nextIndex];
      if (!word) return;

      voiceProgressIndexRef.current = nextIndex;
      voiceHasConfirmedWordRef.current = true;
      setVoiceMatch({
        ...word,
        confidence: currentMatch.score,
        transcript: String(result?.text || ''),
      });
    }).then((listener) => {
      if (disposed) {
        void listener.remove();
      } else {
        transcriptListener = listener;
      }
    });

    void VoiceFollower.addListener('voiceError', (error) => {
      setVoiceFollowerEnabled(false);
      setVoiceFollowerStatus('error');
      setVoiceFollowerError(error?.message || 'El seguimiento de voz se detuvo.');
    }).then((listener) => {
      if (disposed) {
        void listener.remove();
      } else {
        errorListener = listener;
      }
    });

    return () => {
      disposed = true;
      if (transcriptListener) void transcriptListener.remove();
      if (errorListener) void errorListener.remove();
      void VoiceFollower.stop().catch(() => undefined);
    };
  }, []);
  useEffect(() => {
    if (!voiceFollowerEnabled) return;
    setVoiceFollowerEnabled(false);
    setVoiceFollowerStatus('idle');
    setVoiceFollowerError('');
    setVoiceMatch(null);
    voiceProgressIndexRef.current = 0;
    voiceHasConfirmedWordRef.current = false;
    voiceAuthorizedSectionRef.current = 0;
    voiceManualScrollUntilRef.current = 0;
    voiceManualGestureActiveRef.current = false;
    voiceCandidateRef.current = { globalIndex: -1, hits: 0 };
    voiceTransitionVotesRef.current = [];
    void VoiceFollower.stop().catch(() => undefined);
  }, [currentSongKey]);
  const personalSettingsContext = useMemo(() => ({
    userId,
    eventId,
    playlistId,
    songId: currentSongKey,
  }), [currentSongKey, eventId, playlistId, userId]);
  const buildPersonalSettingsToastDetail = useCallback((settings, options = {}) => (
    formatRehearsalSongSettingsSummary(settings, {
      includeNeutral: Boolean(options.includeNeutral),
      targetTone: transposeChordToken(originalSongKey, sanitizeRehearsalSongSettings(settings).transposeSteps),
    })
  ), [originalSongKey]);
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
  const titleLine = currentSong.title || 'Titulo de Cancion';
  const artistLine = currentSong.artist || 'Artista';
  const shouldRotateHeaderMeta = Boolean(artistLine) && titleLine.trim() !== artistLine.trim();
  const playbackSources = useMemo(() => {
    const base = buildPlaybackSources(currentSong);
    return fullSequenceAvailable
      ? [{ id: FULL_SEQUENCE_SOURCE_ID, label: 'Secuencia completa', url: '', kind: 'full-sequence' }, ...base]
      : base;
  }, [currentSong, fullSequenceAvailable]);
  const guideCueSources = useMemo(() => buildGuideCueSources(currentSong), [currentSong]);
  const processedGuideCueSources = useMemo(() => (
    guideCueSources.map((source) => {
      const playbackUrl = resolvePreferredAudioUrl(source.url, {
        origin: typeof window !== 'undefined' ? window.location.origin : '',
      }) || source.url;
      return { ...source, playbackUrl, rehearsalMixUrl: playbackUrl };
    })
  ), [guideCueSources]);
  const hasPersistedGuideCueSources = processedGuideCueSources.length > 0;
  const guideCueDisplayLabel = useMemo(() => getGuideCueLabel(guideCueSources), [guideCueSources]);
  const originalPlaybackSource = useMemo(() => (
    playbackSources.find((source) => source.kind === 'original') || null
  ), [playbackSources]);
  const activePlaybackSource = useMemo(() => (
    playbackSources.find((source) => source.id === selectedPlaybackSourceId) || originalPlaybackSource || null
  ), [originalPlaybackSource, playbackSources, selectedPlaybackSourceId]);
  const isFullSequence = activePlaybackSource?.kind === 'full-sequence';
  const hasGuideCueSources = Boolean(
    hasPersistedGuideCueSources &&
    activePlaybackSource?.kind !== 'original' &&
    !isFullSequence
  );
  const activePlaybackUrl = activePlaybackSource?.url || '';
  const processedActivePlaybackUrl = useMemo(() => (
    resolvePreferredAudioUrl(activePlaybackUrl, {
      origin: typeof window !== 'undefined' ? window.location.origin : '',
    })
  ), [activePlaybackUrl]);
  const rehearsalMixActivePlaybackUrl = processedActivePlaybackUrl;
  const hasSupplementalPlaybackSources = useMemo(() => (
    playbackSources.some((source) => source.kind === 'sequence' || source.kind === 'stem') || hasGuideCueSources
  ), [hasGuideCueSources, playbackSources]);
  const shouldUseTrackWebAudio = panValue !== 0;
  const liveDirectorSectionOffsetSeconds = useMemo(() => {
    const session = getPersistedLiveDirectorSession(currentSong);
    return Number.isFinite(Number(session?.sectionOffsetSeconds))
      ? Number(session.sectionOffsetSeconds)
      : 0;
  }, [currentSong]);
  const playbackSectionOffsetSeconds = activePlaybackSource && activePlaybackSource.kind !== 'original'
    ? liveDirectorSectionOffsetSeconds
    : 0;
  const multitrackSectionMarkers = useMemo(() => {
    const markers = getPersistedLiveDirectorSession(currentSong)?.sectionMarkers;
    return Array.isArray(markers) && markers.length ? markers : null;
  }, [currentSong]);
  const activeSongSectionMarkers = activePlaybackSource?.kind !== 'original' && multitrackSectionMarkers
    ? multitrackSectionMarkers
    : currentSong?.sectionMarkers;
  const sourceSongMarkers = useMemo(() => (
    Array.isArray(activeSongSectionMarkers)
      ? (() => {
        const mappedMarkers = activeSongSectionMarkers
          .filter((marker) => readMarkerSeconds(marker?.startSec) !== null)
          .map((marker, index) => ({
            id: marker?.id || `${currentSongKey}-marker-${index}`,
            sectionName: String(marker?.sectionName || '').trim(),
            startSec: Math.max(0, (Number(marker?.startSec) || 0) + playbackSectionOffsetSeconds),
            endSec: readMarkerSeconds(marker?.endSec) !== null ? Math.max(0, Number(marker.endSec) + playbackSectionOffsetSeconds) : null,
            originalOrder: index,
            rawSectionIndex: marker?.sectionIndex != null && Number.isInteger(Number(marker.sectionIndex)) ? Number(marker.sectionIndex) : null,
            rawSectionOccurrence: marker?.sectionOccurrence != null && Number.isInteger(Number(marker.sectionOccurrence)) ? Number(marker.sectionOccurrence) : null,
          }));
        // REAPER numbers its markers on its own ("Coro 2" can be the second half of
        // the sheet's first chorus): kind and order decide, never the number.
        const alignedIndexes = alignMarkersToSheetSections(
          mappedMarkers.map((marker) => ({
            name: marker.sectionName,
            sectionIndex: marker.rawSectionIndex,
            sectionOccurrence: marker.rawSectionOccurrence,
          })),
          sourceSections.map((section) => section?.name || ''),
        );
        mappedMarkers.forEach((marker, index) => {
          const sectionIndex = alignedIndexes[index] >= 0
            ? alignedIndexes[index]
            : Math.min(index, Math.max(sourceSections.length - 1, 0));
          mappedMarkers[index] = {
            ...marker,
            sectionIndex,
            ...(index > 0 && /^repetir(\s+\d+)?$/i.test(marker.sectionName) ? { isRepeatPass: true } : {}),
          };
        });
        return repairMarkerTimeline(mappedMarkers, Math.max(0, currentSong?.duration || 0));
      })()
      : []
  ), [activePlaybackSource?.kind, activeSongSectionMarkers, currentSong?.duration, currentSongKey, playbackSectionOffsetSeconds, sourceSections]);
  const markerRuns = useMemo(() => buildMarkerRuns(sourceSongMarkers.map((marker) => marker.sectionIndex)), [sourceSongMarkers]);
  const currentSongMarkers = useMemo(() => {
    if (!songMapEntries) return sourceSongMarkers;
    const shown = mapMarkersToSongMap(markerRuns, songMapEntries);
    return sourceSongMarkers.map((marker, index) => ({
      ...marker, sectionIndex: shown[index], isSkipped: songMapEntries[shown[index]]?.section !== marker.sectionIndex,
    }));
  }, [markerRuns, songMapEntries, sourceSongMarkers]);
  const hasAudio = isFullSequence || (typeof processedActivePlaybackUrl === 'string' && processedActivePlaybackUrl.trim() !== '');
  // ---- Full sequence (all stems on the Live Director engine) ----
  const sequenceSections = useMemo(() => sourceSongMarkers.map((marker, index) => ({
    id: String(marker.id || `marker-${index}`),
    name: marker.sectionName || sourceSections[marker.sectionIndex]?.name || `Sección ${index + 1}`,
    startTime: marker.startSec,
    // A marker's end is the next start when it has none of its own.
    endTime: Number.isFinite(marker.endSec) && marker.endSec > marker.startSec
      ? marker.endSec
      : (sourceSongMarkers[index + 1]?.startSec ?? null),
  })), [sourceSections, sourceSongMarkers]);
  // La secuencia sigue el mapa; el mp3 original suena entero y la hoja lo acompaña.
  const songMapAudio = useMemo(() => (
    songMapEntries && isFullSequence ? buildSongMapAudioPlan(songMapEntries, markerRuns) : null
  ), [isFullSequence, markerRuns, songMapEntries]);
  const songMapPlan = songMapAudio?.plan || null;
  const songMapSequenceEntries = useMemo(() => {
    if (!songMapEntries) return undefined;
    return songMapPlan ? songMapPlan.map((item) => ({ id: item.id, sectionId: sequenceSections[item.markerIndex].id })) : null;
  }, [sequenceSections, songMapEntries, songMapPlan]);
  const sequenceJumpRef = useRef(null);
  const sequence = useRehearsalSequence({
    enabled: fullSequenceAvailable,
    song,
    eventId,
    userId,
    userRoleCodes,
    eventKeySemitones,
    sheetSections: sourceSections,
    engine: rehearsalMixEngine,
    isOriginal: !isFullSequence,
    sections: isFullSequence ? sequenceSections : [],
    bpm: currentSongBpm,
    isSeeking: isPlaybackSeekPending,
    onJump: (time) => sequenceJumpRef.current?.(time),
    songMapEntries: songMapSequenceEntries,
  });
  const shouldUseRehearsalMixCandidate = isFullSequence
    ? sequence.engineTracks.length > 0
    : Boolean(
      hasAudio &&
      hasGuideCueSources &&
      activePlaybackSource?.kind !== 'original'
    );
  const shouldUseRehearsalMix = shouldUseRehearsalMixCandidate && !rehearsalMixUnavailable;
  const rehearsalMixMainOutputRoute = useMemo(() => (
    getRehearsalMixMainOutputRoute(panValue)
  ), [panValue]);
  const rehearsalMixGuideTrackIds = useMemo(() => (
    processedGuideCueSources.map((source, index) => `${REHEARSAL_MIX_GUIDE_TRACK_PREFIX}-${source.id || index}`)
  ), [processedGuideCueSources]);
  const rehearsalMixTracks = useMemo(() => {
    if (isFullSequence) return shouldUseRehearsalMix ? sequence.engineTracks : [];
    const mainUrl = String(rehearsalMixActivePlaybackUrl || processedActivePlaybackUrl || activePlaybackUrl || '').trim();
    if (!shouldUseRehearsalMix || !mainUrl || processedGuideCueSources.length === 0) {
      return [];
    }

    const guideTracks = processedGuideCueSources
      .map((source, index) => {
        const url = String(source.rehearsalMixUrl || source.playbackUrl || source.url || '').trim();
        if (!url) return null;
        return {
          id: `${REHEARSAL_MIX_GUIDE_TRACK_PREFIX}-${source.id || index}`,
          name: source.label || `Guia ${index + 1}`,
          url,
          volume: 0.72,
          isMuted: false,
          outputRoute: 'left',
          sourceFileName: source.url || source.label || '',
        };
      })
      .filter(Boolean);

    if (guideTracks.length === 0) {
      return [];
    }

    return [
      {
        id: REHEARSAL_MIX_MAIN_TRACK_ID,
        name: activePlaybackSource?.label || 'Pista de ensayo',
        url: mainUrl,
        volume: REHEARSAL_MIX_STEM_GAIN,
        isMuted: false,
        outputRoute: 'right',
        sourceFileName: activePlaybackUrl || activePlaybackSource?.label || '',
      },
      ...guideTracks,
    ];
  }, [
    activePlaybackSource?.label,
    activePlaybackUrl,
    isFullSequence,
    processedActivePlaybackUrl,
    processedGuideCueSources,
    rehearsalMixActivePlaybackUrl,
    sequence.engineTracks,
    shouldUseRehearsalMix,
  ]);
  useEffect(() => {
    setRehearsalMixUnavailable(false);
  }, [activePlaybackUrl, currentSongKey, selectedPlaybackSourceId, shouldUseRehearsalMixCandidate]);
  const markerBySectionIndex = useMemo(() => {
    const map = new Map();
    if (songMapEntries) {
      songMapEntries.forEach((entry, index) => {
        const run = markerRuns.find((item) => item.source === entry.section && item.pass === entry.pass)
          || markerRuns.find((item) => item.source === entry.section);
        if (!run) return;
        const last = run.markerIndexes[run.markerIndexes.length - 1];
        map.set(index, {
          ...currentSongMarkers[run.markerIndexes[0]],
          sectionIndex: index,
          runEndSec: currentSongMarkers[last].endSec ?? currentSongMarkers[last + 1]?.startSec ?? null,
        });
      });
      return map;
    }
    currentSongMarkers.forEach((marker) => {
      if (Number.isInteger(marker.sectionIndex) && !map.has(marker.sectionIndex)) {
        map.set(marker.sectionIndex, marker);
      }
    });
    return map;
  }, [currentSongMarkers, markerRuns, songMapEntries]);
  const fallbackTrackDuration = useMemo(() => {
    const highestMarkerPoint = currentSongMarkers.reduce((maxValue, marker) => {
      const markerEdge = Number.isFinite(marker?.endSec) ? marker.endSec : marker?.startSec;
      return Math.max(maxValue, markerEdge || 0);
    }, 0);
    // With the full sequence the song's duration is only a lyrics estimate: use the stems.
    if (isFullSequence) return Math.max(0, highestMarkerPoint, sequence.envelopeDuration || 0);
    return Math.max(0, currentSong?.duration || 0, highestMarkerPoint);
  }, [currentSong?.duration, currentSongMarkers, isFullSequence, sequence.envelopeDuration]);
  const timelineDuration = Math.max(1, audioDuration > 0 ? audioDuration : fallbackTrackDuration || 1);
  const durationLabel = audioDuration > 0
    ? formatSeconds(audioDuration)
    : hasAudio
      ? '--:--'
      : formatSeconds(fallbackTrackDuration);
  const activeMarkerIndex = useMemo(() => {
    if (!hasAudio || currentSongMarkers.length === 0 || timelineDuration <= 0) return -1;
    let activeIndex = -1;
    currentSongMarkers.forEach((marker, markerIndex) => {
      const nextMarker = currentSongMarkers[markerIndex + 1];
      const markerEnd = marker.endSec ?? nextMarker?.startSec ?? timelineDuration + 0.001;
      if (audioCurrentTime >= marker.startSec && audioCurrentTime < markerEnd) {
        activeIndex = markerIndex;
      }
    });
    return activeIndex;
  }, [audioCurrentTime, currentSongMarkers, hasAudio, timelineDuration]);
  // Receiving LIVE: the director already announces the lyric section (kind + order, like
  // Ensayo). Follow it instead of the local markers, which may belong to the mp3 timeline.
  // The director names sections of the original sheet: find them in this setlist's map.
  const remoteDisplaySectionIndex = songMapEntries
    ? songMapIndexForSource(currentSections, remoteAnnouncedSectionIndex, activeSectionManualIndex)
    : remoteAnnouncedSectionIndex;
  const remoteSheetSectionIndex = syncRole === 'musico'
    && remotePayload?.sheetAligned === true
    && String(remotePayload.songId) === String(currentSongKey)
    && Number.isInteger(remoteDisplaySectionIndex)
    && remoteDisplaySectionIndex >= 0
    && remoteDisplaySectionIndex < currentSections.length
    ? remoteDisplaySectionIndex
    : -1;
  // While it plays the cursor decides (two passes of a chorus share their time); paused, the position does.
  const arrangedSections = songMapPlan && hasAudio ? sequence.arrangedSections : null;
  const songMapPosition = !arrangedSections
    ? -1
    : isPlaying || isPlaybackSeekPending
      ? Math.min(sequence.arrangementIndex, arrangedSections.length - 1)
      : songMapPositionAt(arrangedSections, sequence.arrangementIndex, audioCurrentTime);
  const songMapSectionIndex = songMapPosition < 0 || (songMapPosition === 0 && audioCurrentTime < arrangedSections[0].startTime - 0.1)
    ? -1
    : songMapPlan[songMapPosition].mapIndex;
  const activeSectionByAudioIndex = remoteSheetSectionIndex >= 0
    ? remoteSheetSectionIndex
    : songMapSectionIndex >= 0
    ? songMapSectionIndex
    : activeMarkerIndex >= 0 && !arrangedSections
    ? (
      Number.isInteger(currentSongMarkers[activeMarkerIndex]?.sectionIndex)
        ? currentSongMarkers[activeMarkerIndex].sectionIndex
        : Math.min(activeMarkerIndex, currentSections.length - 1)
    )
    : -1;
  const activeSectionByVoiceIndex = voiceFollowerEnabled && Number.isInteger(voiceMatch?.sectionIndex)
    ? voiceMatch.sectionIndex
    : -1;
  const activeSectionIndex = activeSectionByVoiceIndex >= 0
    ? activeSectionByVoiceIndex
    : activeSectionByAudioIndex >= 0
      ? activeSectionByAudioIndex
      : activeSectionManualIndex;
  // Musicians read ahead: in the last 2 bars of a section the next one lights
  // up ("Sigue") and comes into view, so the change never arrives by surprise.
  const meterBeats = useMemo(() => {
    const meter = String(sequence.session?.reaperTiming?.meter || currentSong?.meter || currentSong?.compas || '');
    const beats = Number(/^(\d{1,2})\//.exec(meter)?.[1]);
    return Number.isFinite(beats) && beats > 0 ? beats : 4;
  }, [currentSong?.compas, currentSong?.meter, sequence.session?.reaperTiming?.meter]);
  const anticipationSeconds = currentSongBpm > 0
    ? Math.max(2, Math.min(8, (2 * meterBeats * 60) / currentSongBpm))
    : 4;
  const nextMarker = activeMarkerIndex >= 0 ? currentSongMarkers[activeMarkerIndex + 1] : null;
  const nextSectionIndex = Number.isInteger(nextMarker?.sectionIndex)
    ? nextMarker.sectionIndex
    : (activeSectionIndex >= 0 && activeSectionIndex < currentSections.length - 1 ? activeSectionIndex + 1 : -1);
  // Receiving LIVE: "Sigue" follows the director's next lyric section (REAPER halves of
  // the same section never count), not the local markers.
  const remoteNextDelayMs = remoteSheetSectionIndex >= 0 ? liveSectionSwitchDelayMs(remotePayload) : null;
  const remoteNextSectionIndex = remoteNextDelayMs === null
    ? -1
    : songMapEntries
      ? songMapIndexForSource(currentSections, remotePayload.nextSectionIndex, remoteSheetSectionIndex)
      : remotePayload.nextSectionIndex;
  const songMapNext = songMapSectionIndex >= 0 && isPlaying && !isPlaybackSeekPending
    ? songMapNextChange(songMapPlan, arrangedSections, songMapPosition, audioCurrentTime)
    : null;
  const upcomingSectionIndex = remoteSheetSectionIndex >= 0
    ? (
      remoteNextDelayMs !== null
      && remoteNextDelayMs > 0
      && remoteNextSectionIndex !== remoteSheetSectionIndex
      && remoteNextDelayMs / 1000 + LIVE_SECTION_LEAD_SEC <= anticipationSeconds
        ? remoteNextSectionIndex
        : -1
    )
    : arrangedSections
    ? (songMapNext && songMapNext.inSec <= anticipationSeconds ? songMapNext.mapIndex : -1)
    : isPlaying
    && nextMarker
    && nextSectionIndex !== activeSectionIndex
    && audioCurrentTime >= nextMarker.startSec - anticipationSeconds
    ? nextSectionIndex
    : -1;
  remoteReadAheadSecRef.current = anticipationSeconds;
  // LIVE always names sections of the original sheet, whatever map each one has.
  const syncSectionIndex = currentSections[activeSectionIndex]?.sourceIndex ?? activeSectionIndex;
  useEffect(() => {
    syncSnapshotRef.current = {
      songId: String(currentSongKey || ''),
      sectionIndex: syncSectionIndex,
      currentTime: Math.max(0, audioCurrentTime),
      isPlaying,
    };
  }, [audioCurrentTime, currentSongKey, isPlaying, syncSectionIndex]);

  const pushSyncSnapshot = useCallback((snapshotOverride = null) => {
    if (syncRole !== 'director' || !syncChannelRef.current) return;

    const snapshot = snapshotOverride || syncSnapshotRef.current;
    if (!snapshot?.songId) return;

    syncChannelRef.current.send({
      type: 'broadcast',
      event: 'SECTION_CHANGE',
      payload: {
        songId: String(snapshot.songId),
        sectionIndex: Number.isFinite(Number(snapshot.sectionIndex)) ? Number(snapshot.sectionIndex) : 0,
        currentTime: Math.max(0, (Number(snapshot.currentTime) || 0) - playbackSectionOffsetSeconds),
        currentTimeRaw: Math.max(0, Number(snapshot.currentTime) || 0),
        sectionOffsetSeconds: playbackSectionOffsetSeconds,
        isPlaying: Boolean(snapshot.isPlaying),
      },
    }).catch((error) => console.warn('[LiveSync] Error enviando snapshot:', error));
  }, [playbackSectionOffsetSeconds, syncRole]);
  const playbackSectionStrip = useMemo(() => (
    currentSections.map((section, index) => {
      const marker = markerBySectionIndex.get(index) || null;
      const visual = sectionMapItems[index] || {
        shortLabel: section?.name || `${index + 1}`,
        rgb: SECTION_VISUALS.default.rgb,
      };
      const nextMarker = (() => {
        for (let candidate = index + 1; candidate < currentSections.length; candidate += 1) {
          const found = markerBySectionIndex.get(candidate);
          if (found) return found;
        }
        return null;
      })();
      const previousMarker = (() => {
        for (let candidate = index - 1; candidate >= 0; candidate -= 1) {
          const found = markerBySectionIndex.get(candidate);
          if (found) return found;
        }
        return null;
      })();
      let startSec = marker?.startSec;
      let endSec = songMapEntries && marker ? marker.runEndSec : nextMarker?.startSec;
      if (!Number.isFinite(startSec)) {
        if (Number.isFinite(previousMarker?.startSec) && Number.isFinite(nextMarker?.startSec)) {
          startSec = previousMarker.startSec + ((nextMarker.startSec - previousMarker.startSec) / 2);
        } else if (Number.isFinite(previousMarker?.startSec)) {
          startSec = previousMarker.startSec;
        } else {
          startSec = 0;
        }
      }
      if (!Number.isFinite(endSec)) {
        endSec = timelineDuration;
      }
      const safeStart = Math.max(0, Math.min(startSec, timelineDuration));
      const safeEnd = Math.max(safeStart, Math.min(endSec, timelineDuration));
      return {
        section,
        index,
        marker,
        isActive: index === activeSectionIndex,
        visual,
        startSec: safeStart,
        endSec: safeEnd,
        startPercent: (safeStart / timelineDuration) * 100,
        widthPercent: Math.max(2.8, ((safeEnd - safeStart) / timelineDuration) * 100),
      };
    })
  ), [activeSectionIndex, currentSections, markerBySectionIndex, sectionMapItems, songMapEntries, timelineDuration]);
  const activeLoopSection = playbackSectionStrip[activeSectionIndex] || null;
  const sectionStripSegments = useMemo(() => {
    const rgbOf = (index) => (sectionMapItems[index] || SECTION_VISUALS.default).rgb;
    const markers = currentSongMarkers
      .filter((marker) => Number.isFinite(marker?.startSec) && marker.startSec < timelineDuration)
      .sort((a, b) => a.startSec - b.startSec);
    if (markers.length >= 2 && timelineDuration > 1) {
      const segments = [];
      if (markers[0].startSec > 0.75) {
        segments.push({ key: 'lead-in', sectionIndex: -1, start: 0, end: markers[0].startSec, rgb: SECTION_VISUALS.default.rgb, name: '' });
      }
      markers.forEach((marker, index) => {
        const end = index < markers.length - 1 ? markers[index + 1].startSec : timelineDuration;
        if (end - marker.startSec < 0.05) return;
        // Lo que el mapa quitó queda en gris: no se toca.
        const sectionIndex = Number.isInteger(marker.sectionIndex) && !marker.isSkipped ? marker.sectionIndex : -1;
        segments.push({
          key: marker.id || `marker-${index}`,
          sectionIndex,
          start: marker.startSec,
          end,
          rgb: rgbOf(sectionIndex),
          name: currentSections[sectionIndex]?.name || marker.sectionName || '',
        });
      });
      return segments.map((segment) => ({ ...segment, duration: segment.end - segment.start }));
    }
    if (!currentSections.length) return [];
    // Sin tiempos marcados solo se ve el avance: repartir las secciones en partes iguales mostraba inicios falsos.
    return [{
      key: 'sin-tiempos', sectionIndex: -1, start: 0, end: timelineDuration, duration: timelineDuration,
      rgb: SECTION_VISUALS.default.rgb, name: '',
    }];
  }, [currentSections, currentSongMarkers, sectionMapItems, timelineDuration]);
  const currentHeaderOffset = headerHidden
    ? (isLandscapeCompact ? 8 : 18)
    : headerHeight + (isLandscapeCompact ? 8 : 18);
  const cancelTrackGainFade = React.useCallback(() => {
    if (typeof window !== 'undefined' && trackGainFadeFrameRef.current) {
      window.cancelAnimationFrame(trackGainFadeFrameRef.current);
      trackGainFadeFrameRef.current = null;
    }
    const ctx = audioCtxRef.current;
    const gainNode = trackGainRef.current;
    if (ctx && gainNode && ctx.state !== 'closed') {
      try {
        gainNode.gain.cancelScheduledValues(ctx.currentTime);
      } catch {
        // ignore gain automation cleanup errors
      }
    }
  }, []);
  const setTrackGainImmediate = React.useCallback((nextGain) => {
    const safeGain = Math.min(TRACK_DEFAULT_GAIN, Math.max(0, Number(nextGain) || 0));
    trackTargetGainRef.current = safeGain;
    cancelTrackGainFade();

    const ctx = audioCtxRef.current;
    const gainNode = trackGainRef.current;
    if (ctx && gainNode && ctx.state !== 'closed') {
      gainNode.gain.setValueAtTime(safeGain, ctx.currentTime);
      if (audioRef.current) {
        audioRef.current.volume = TRACK_DEFAULT_GAIN;
      }
      return;
    }

    if (audioRef.current) {
      audioRef.current.volume = safeGain;
    }
  }, [cancelTrackGainFade]);
  const fadeTrackGainTo = React.useCallback((targetGain, durationMs) => {
    const safeTarget = Math.min(TRACK_DEFAULT_GAIN, Math.max(0, Number(targetGain) || 0));
    const safeDuration = Math.max(0, Number(durationMs) || 0);
    trackTargetGainRef.current = safeTarget;
    cancelTrackGainFade();

    const ctx = audioCtxRef.current;
    const gainNode = trackGainRef.current;
    if (ctx && gainNode && ctx.state !== 'closed') {
      const now = ctx.currentTime;
      const currentValue = Number.isFinite(gainNode.gain.value) ? gainNode.gain.value : TRACK_DEFAULT_GAIN;
      gainNode.gain.setValueAtTime(currentValue, now);
      gainNode.gain.linearRampToValueAtTime(safeTarget, now + (safeDuration / 1000));
      if (audioRef.current) {
        audioRef.current.volume = TRACK_DEFAULT_GAIN;
      }
      return;
    }

    if (!audioRef.current || typeof window === 'undefined') return;

    const startVolume = Number.isFinite(audioRef.current.volume) ? audioRef.current.volume : TRACK_DEFAULT_GAIN;
    if (safeDuration === 0) {
      audioRef.current.volume = safeTarget;
      return;
    }

    const startedAt = window.performance.now();
    const animateVolume = (now) => {
      const progress = Math.min(1, (now - startedAt) / safeDuration);
      const eased = 1 - ((1 - progress) * (1 - progress) * (1 - progress));
      if (audioRef.current) {
        audioRef.current.volume = startVolume + ((safeTarget - startVolume) * eased);
      }
      if (progress < 1) {
        trackGainFadeFrameRef.current = window.requestAnimationFrame(animateVolume);
      } else {
        trackGainFadeFrameRef.current = null;
      }
    };

    trackGainFadeFrameRef.current = window.requestAnimationFrame(animateVolume);
  }, [cancelTrackGainFade]);
  const disconnectTrackWebAudio = React.useCallback(() => {
    const audioElement = audioRef.current;
    if (audioElement) {
      delete audioElement.dataset.webaudioConnected;
    }

    trackSourceRef.current = null;
    trackGainRef.current = null;
    trackPanRef.current = null;

    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (ctx && ctx.state !== 'closed') {
      try { ctx.close(); } catch { }
    }
  }, []);
  const ensureWebAudioConnected = React.useCallback(async () => {
    const audioElement = audioRef.current;
    if (!audioElement || typeof window === 'undefined') return;
    if (!shouldUseTrackWebAudio) return;
    if (audioElement.dataset.webaudioConnected === 'true') return;

    disconnectTrackWebAudio();

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    audioCtxRef.current = ctx;

    const source = ctx.createMediaElementSource(audioElement);
    const gainNode = ctx.createGain();
    const panNode = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createPanner();

    // Cadena: Source -> Panner -> Gain -> Salida
    source.connect(panNode);
    panNode.connect(gainNode);
    gainNode.connect(ctx.destination);

    trackSourceRef.current = source;
    trackGainRef.current = gainNode;
    trackPanRef.current = panNode;

    gainNode.gain.setValueAtTime(trackTargetGainRef.current, ctx.currentTime);
    audioElement.volume = TRACK_DEFAULT_GAIN;
    audioElement.dataset.webaudioConnected = 'true';

    // Aplicar paneo actual
    if (panNode.pan) {
      panNode.pan.setTargetAtTime(panValue, ctx.currentTime, 0.05);
    }
  }, [disconnectTrackWebAudio, panValue, shouldUseTrackWebAudio]);
  const getGuideCueAudioElements = React.useCallback(() => (
    guideCueAudioRefs.current.filter(Boolean)
  ), []);
  const syncGuideCueTracks = React.useCallback((nextTime = 0, { force = false } = {}) => {
    const safeTime = Math.max(0, Number(nextTime) || 0);
    getGuideCueAudioElements().forEach((element) => {
      if (!element) return;
      const currentTime = Number.isFinite(element.currentTime) ? element.currentTime : 0;
      if (force || Math.abs(currentTime - safeTime) > GUIDE_CUE_SYNC_TOLERANCE_SECONDS) {
        try {
          element.currentTime = safeTime;
        } catch {
          // Some browsers reject seeks before metadata is ready.
        }
      }
    });
  }, [getGuideCueAudioElements]);
  const scheduleGuideCueResync = React.useCallback(() => {
    if (typeof window === 'undefined' || !audioRef.current) return;
    [80, 220, 520].forEach((delayMs) => {
      window.setTimeout(() => {
        if (!audioRef.current || audioRef.current.paused) return;
        syncGuideCueTracks(audioRef.current.currentTime);
      }, delayMs);
    });
  }, [syncGuideCueTracks]);
  const pauseGuideCueTracks = React.useCallback(() => {
    getGuideCueAudioElements().forEach((element) => {
      try { element.pause(); } catch { }
    });
  }, [getGuideCueAudioElements]);
  const playGuideCueTracks = React.useCallback(async (nextTime = 0) => {
    if (!hasGuideCueSources || !guideCueEnabled) return;
    const elements = getGuideCueAudioElements();
    if (elements.length === 0) return;

    syncGuideCueTracks(nextTime, { force: true });
    await Promise.all(elements.map(async (element) => {
      element.volume = Math.max(0, Math.min(1, guideCueVolume));
      try {
        await element.play();
      } catch {
        // Browser autoplay rules can block the auxiliary layer; the main track keeps working.
      }
    }));
  }, [getGuideCueAudioElements, guideCueEnabled, guideCueVolume, hasGuideCueSources, syncGuideCueTracks]);
  useEffect(() => {
    if (!shouldUseRehearsalMix) {
      lastRehearsalMixSourceRef.current = '';
      return;
    }

    const mixSourceKey = `${currentSongKey}:${selectedPlaybackSourceId}`;
    if (lastRehearsalMixSourceRef.current === mixSourceKey) return;

    lastRehearsalMixSourceRef.current = mixSourceKey;
    if (!isFullSequence) setPanValue(1);
  }, [currentSongKey, selectedPlaybackSourceId, shouldUseRehearsalMix]);
  useEffect(() => {
    let cancelled = false;
    let fallbackTimeoutId = null;

    if (!shouldUseRehearsalMix || rehearsalMixTracks.length === 0) {
      stopRehearsalMix();
      return undefined;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    pauseGuideCueTracks();
    setIsPlaying(false);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    setAudioReady(false);

    fallbackTimeoutId = window.setTimeout(() => {
      if (cancelled) return;
      if (isFullSequence) {
        setAudioLoadError('La secuencia está tardando en cargar. Revisa tu conexión o usa Música original.');
        return;
      }
      console.warn('[ModoEnsayoCompacto] La mezcla de ensayo tardo demasiado; usando reproductor simple.');
      setPanValue(0);
      setRehearsalMixUnavailable(true);
    }, isFullSequence ? 45000 : 5000);

    initializeRehearsalMix(rehearsalMixTracks).then(() => {
      if (fallbackTimeoutId !== null) {
        window.clearTimeout(fallbackTimeoutId);
      }
    }).catch((error) => {
      if (fallbackTimeoutId !== null) {
        window.clearTimeout(fallbackTimeoutId);
      }
      if (cancelled) return;
      console.warn('[ModoEnsayoCompacto] No se pudo preparar la mezcla de ensayo.', error);
      if (isFullSequence) {
        setAudioLoadError('No se pudo cargar la secuencia en este equipo. Puedes ensayar con Música original.');
        setAudioReady(false);
        setIsPlaying(false);
        return;
      }
      setPanValue(0);
      setRehearsalMixUnavailable(true);
      setAudioReady(false);
      setIsPlaying(false);
    });

    return () => {
      cancelled = true;
      if (fallbackTimeoutId !== null) {
        window.clearTimeout(fallbackTimeoutId);
      }
      stopRehearsalMix();
    };
  }, [
    initializeRehearsalMix,
    isFullSequence,
    pauseGuideCueTracks,
    rehearsalMixTracks,
    shouldUseRehearsalMix,
    stopRehearsalMix,
  ]);
  useEffect(() => {
    if (!shouldUseRehearsalMix || !rehearsalMixIsReady || isFullSequence) return;

    const guideVolume = guideCueEnabled ? Math.max(0, Math.min(1, guideCueVolume)) : 0;
    rehearsalMixGuideTrackIds.forEach((trackId) => {
      setRehearsalMixVolume(trackId, guideVolume);
      setRehearsalMixTrackOutputRoute(trackId, 'left');
    });
  }, [
    guideCueEnabled,
    guideCueVolume,
    isFullSequence,
    rehearsalMixGuideTrackIds,
    rehearsalMixIsReady,
    setRehearsalMixTrackOutputRoute,
    setRehearsalMixVolume,
    shouldUseRehearsalMix,
  ]);
  useEffect(() => {
    if (!shouldUseRehearsalMix || !rehearsalMixIsReady || isFullSequence) return;

    setRehearsalMixVolume(
      REHEARSAL_MIX_MAIN_TRACK_ID,
      (isMetronomeOn ? TRACK_DUCKED_GAIN : TRACK_DEFAULT_GAIN) * REHEARSAL_MIX_STEM_GAIN,
    );
    setRehearsalMixTrackOutputRoute(REHEARSAL_MIX_MAIN_TRACK_ID, rehearsalMixMainOutputRoute);
  }, [
    isFullSequence,
    isMetronomeOn,
    rehearsalMixIsReady,
    rehearsalMixMainOutputRoute,
    setRehearsalMixTrackOutputRoute,
    setRehearsalMixVolume,
    shouldUseRehearsalMix,
  ]);
  useEffect(() => {
    if (!shouldUseRehearsalMix) return;

    const engineMixDuration = Number.isFinite(Number(rehearsalMixDuration)) ? Number(rehearsalMixDuration) : 0;
    const resolvedMixDuration = isFullSequence && engineMixDuration > 0
      ? engineMixDuration
      : Math.max(engineMixDuration, fallbackTrackDuration || 0);
    const resolvedMixTime = resolvedMixDuration > 0
      ? Math.min(rehearsalMixCurrentTime, resolvedMixDuration)
      : rehearsalMixCurrentTime;

    setIsPlaying(rehearsalMixIsPlaying);
    setAudioReady(rehearsalMixIsReady);
    setAudioCurrentTime((previousTime) => (
      Math.abs(previousTime - resolvedMixTime) < 0.05 ? previousTime : resolvedMixTime
    ));
    setAudioDuration((previousDuration) => (
      Math.abs(previousDuration - resolvedMixDuration) < 0.05 ? previousDuration : resolvedMixDuration
    ));
  }, [
    fallbackTrackDuration,
    isFullSequence,
    rehearsalMixCurrentTime,
    rehearsalMixDuration,
    rehearsalMixIsPlaying,
    rehearsalMixIsReady,
    shouldUseRehearsalMix,
  ]);
  // Own clock for the full sequence, read from the engine like the Live
  // Director: the hook's React clock stops when the engine pauses for an
  // instant during a seek and only restarts when isPlaying toggles.
  useEffect(() => {
    if (!isFullSequence || !rehearsalMixIsReady || !rehearsalMixIsPlaying) return undefined;
    let frame = 0;
    let last = 0;
    const tick = (now) => {
      if (now - last >= 80) {
        last = now;
        const value = Number(getRehearsalMixCurrentTimeSnapshot());
        if (Number.isFinite(value) && !playbackSeekPendingRef.current) {
          setAudioCurrentTime((previous) => (Math.abs(previous - value) < 0.04 ? previous : value));
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [getRehearsalMixCurrentTimeSnapshot, isFullSequence, rehearsalMixIsPlaying, rehearsalMixIsReady]);
  const sequenceSeekFadeRef = useRef(false);
  useEffect(() => {
    if (!isFullSequence || !rehearsalMixIsReady || sequenceSeekFadeRef.current) return;
    setRehearsalMixMasterVolume(sequence.prefs.master);
  }, [isFullSequence, rehearsalMixIsReady, sequence.prefs.master, setRehearsalMixMasterVolume]);
  const stopMetronome = React.useCallback(() => {
    metronomeIntentGenerationRef.current += 1;
    metronomeService.stop();
    isMetronomeOnRef.current = false;
    setIsMetronomeOn(false);
  }, []);
  const startMetronomeAtTransportTime = React.useCallback(async (transportTime = 0) => {
    if (!currentSongBpm) return;
    metronomeService.stop();
    await metronomeService.start({
      tempo: currentSongBpm,
      beatsPerMeasure: 1,
      subdivision: 1,
      accentFirstBeat: false,
      resetCycle: true,
      transportTimeSeconds: Math.max(0, Number(transportTime) || 0),
    });
  }, [currentSongBpm]);
  const rephaseMetronomeAtTransportTime = React.useCallback(async (transportTime = 0) => {
    if (!isMetronomeOnRef.current) return;
    await startMetronomeAtTransportTime(transportTime);
  }, [startMetronomeAtTransportTime]);
  const handleToggleMetronome = React.useCallback(async () => {
    if (isFullSequence) {
      if (sequence.clickAvailable) sequence.toggleClick();
      return;
    }
    if (!currentSongBpm || playbackSeekPendingRef.current) return;
    if (isMetronomeOnRef.current) {
      stopMetronome();
      return;
    }
    const intentGeneration = ++metronomeIntentGenerationRef.current;
    isMetronomeOnRef.current = true;
    setIsMetronomeOn(true);
    const transportTime = shouldUseRehearsalMix
      ? getRehearsalMixCurrentTimeSnapshot()
      : audioRef.current?.currentTime || audioCurrentTime;
    try {
      await startMetronomeAtTransportTime(transportTime);
      if (metronomeIntentGenerationRef.current !== intentGeneration) return;
    } catch (error) {
      if (metronomeIntentGenerationRef.current === intentGeneration) {
        stopMetronome();
      }
      console.warn('[ModoEnsayoCompacto] No se pudo iniciar el metronomo.', error);
    }
  }, [
    audioCurrentTime,
    currentSongBpm,
    getRehearsalMixCurrentTimeSnapshot,
    isFullSequence,
    sequence.clickAvailable,
    sequence.toggleClick,
    shouldUseRehearsalMix,
    startMetronomeAtTransportTime,
    stopMetronome,
  ]);
  const commitPlaybackSeek = React.useCallback(async (
    targetTime,
    { ensurePlayingAfterSeek = false, fromNavigation = false } = {},
  ) => {
    const safeTargetTime = Math.max(0, Number(targetTime) || 0);

    if (isFullSequence) {
      const seekOperation = ++playbackSeekOperationRef.current;
      if (!fromNavigation) sequence.cancelNavigation();
      const wasPlaying = rehearsalMixIsPlaying;
      playbackSeekPendingRef.current = true;
      setIsPlaybackSeekPending(true);
      setPlaybackSeekError('');
      setPlaybackSeekNotice('');
      try {
        if (wasPlaying) {
          sequenceSeekFadeRef.current = true;
          fadeRehearsalMixMasterVolume(0, 170);
          await new Promise((resolve) => window.setTimeout(resolve, 170));
        }
        if (playbackSeekOperationRef.current !== seekOperation) return;
        await seekRehearsalMixTo(safeTargetTime, { wasPlayingBeforeUiSeek: wasPlaying });
        if (playbackSeekOperationRef.current !== seekOperation) return;
        if (!wasPlaying && ensurePlayingAfterSeek) {
          await unlockRehearsalMixAudio();
          await playRehearsalMix();
        }
        const snapshot = Number(getRehearsalMixCurrentTimeSnapshot());
        setAudioCurrentTime(Math.max(0, Number.isFinite(snapshot) ? snapshot : safeTargetTime));
      } catch (error) {
        if (playbackSeekOperationRef.current === seekOperation) {
          setPlaybackSeekError('No se pudieron alinear las pistas. Intenta nuevamente.');
        }
        throw error;
      } finally {
        if (wasPlaying) fadeRehearsalMixMasterVolume(sequence.prefs.master, 180);
        sequenceSeekFadeRef.current = false;
        if (playbackSeekOperationRef.current === seekOperation) {
          playbackSeekPendingRef.current = false;
          setIsPlaybackSeekPending(false);
        }
      }
      return;
    }

    if (shouldUseRehearsalMix) {
      const seekOperation = ++playbackSeekOperationRef.current;
      const startsSeekTransaction = !playbackSeekPendingRef.current;
      if (startsSeekTransaction) {
        playbackSeekPendingRef.current = true;
        playbackSeekResumeAfterRef.current = rehearsalMixIsPlaying;
        playbackSeekEnsurePlayingRef.current = ensurePlayingAfterSeek;
        setIsPlaybackSeekPending(true);
        setPlaybackSeekError('');
        setPlaybackSeekNotice('');
        if (rehearsalMixIsPlaying) {
          pauseRehearsalMix();
        }
        if (isMetronomeOnRef.current) {
          metronomeService.stop();
        }
      } else if (ensurePlayingAfterSeek) {
        playbackSeekEnsurePlayingRef.current = true;
      }

      try {
        await requestRehearsalMixSeek(safeTargetTime);
        if (playbackSeekOperationRef.current !== seekOperation) return;

        if (
          playbackSeekResumeAfterRef.current
          || playbackSeekEnsurePlayingRef.current
        ) {
          await playRehearsalMix();
          if (playbackSeekOperationRef.current !== seekOperation) return;
        }

        const currentTimeSnapshot = Number(getRehearsalMixCurrentTimeSnapshot());
        const resolvedTime = Math.max(
          0,
          Number.isFinite(currentTimeSnapshot) ? currentTimeSnapshot : safeTargetTime,
        );
        setAudioCurrentTime(resolvedTime);
        await rephaseMetronomeAtTransportTime(resolvedTime);
      } catch (error) {
        if (playbackSeekOperationRef.current === seekOperation) {
          setPlaybackSeekError('No se pudieron alinear las pistas. Intenta nuevamente.');
          if (isMetronomeOnRef.current) {
            stopMetronome();
          }
        }
        throw error;
      } finally {
        if (playbackSeekOperationRef.current === seekOperation) {
          playbackSeekPendingRef.current = false;
          playbackSeekResumeAfterRef.current = false;
          playbackSeekEnsurePlayingRef.current = false;
          setIsPlaybackSeekPending(false);
        }
      }
      return;
    }

    if (audioRef.current) {
      audioRef.current.currentTime = safeTargetTime;
    }
    setAudioCurrentTime(safeTargetTime);
    syncGuideCueTracks(safeTargetTime, { force: true });
    if (audioRef.current && !audioRef.current.paused) {
      scheduleGuideCueResync();
    }
    await rephaseMetronomeAtTransportTime(safeTargetTime);
  }, [
    fadeRehearsalMixMasterVolume,
    getRehearsalMixCurrentTimeSnapshot,
    isFullSequence,
    pauseRehearsalMix,
    playRehearsalMix,
    rehearsalMixIsPlaying,
    rephaseMetronomeAtTransportTime,
    requestRehearsalMixSeek,
    scheduleGuideCueResync,
    seekRehearsalMixTo,
    sequence,
    shouldUseRehearsalMix,
    stopMetronome,
    syncGuideCueTracks,
    unlockRehearsalMixAudio,
  ]);
  // The gapless repeat falls back to a normal seek on devices without prepared jumps.
  sequenceJumpRef.current = (time) => commitPlaybackSeek(time, { fromNavigation: true });
  useEffect(() => {
    if (
      !shouldUseRehearsalMix
      || !rehearsalMixIsReady
      || !rehearsalMixIsPlaying
      || playbackSeekPendingRef.current
    ) {
      return;
    }

    const resolvedMixDuration = Math.max(
      Number.isFinite(Number(rehearsalMixDuration)) ? Number(rehearsalMixDuration) : 0,
      fallbackTrackDuration || 0,
    );

    if (loopState === 2 && activeLoopSection) {
      const loopEnd = Number.isFinite(activeLoopSection.endSec)
        ? activeLoopSection.endSec
        : resolvedMixDuration;
      if (
        Number.isFinite(loopEnd)
        && Number.isFinite(activeLoopSection.startSec)
        && rehearsalMixCurrentTime >= Math.max(loopEnd - 0.08, activeLoopSection.startSec)
      ) {
        void commitPlaybackSeek(activeLoopSection.startSec).catch((error) => {
          console.warn('[ModoEnsayoCompacto] No se pudo repetir la seccion.', error);
        });
      }
    } else if (resolvedMixDuration > 0 && rehearsalMixCurrentTime >= resolvedMixDuration - 0.05) {
      if (loopState === 1) {
        void commitPlaybackSeek(0, { ensurePlayingAfterSeek: true }).catch((error) => {
          console.warn('[ModoEnsayoCompacto] No se pudo repetir la cancion.', error);
        });
      } else {
        pauseRehearsalMix();
        setIsPlaying(false);
        setAudioCurrentTime(resolvedMixDuration);
      }
    }
  }, [
    activeLoopSection,
    commitPlaybackSeek,
    fallbackTrackDuration,
    loopState,
    pauseRehearsalMix,
    rehearsalMixCurrentTime,
    rehearsalMixDuration,
    rehearsalMixIsPlaying,
    rehearsalMixIsReady,
    shouldUseRehearsalMix,
  ]);
  const clearTimelineSeekCommit = React.useCallback(() => {
    if (timelineSeekCommitTimeoutRef.current !== null) {
      window.clearTimeout(timelineSeekCommitTimeoutRef.current);
      timelineSeekCommitTimeoutRef.current = null;
    }
  }, []);
  const commitTimelineSeekPreview = React.useCallback(async (targetTime) => {
    const safeTargetTime = Math.max(0, Number(targetTime) || 0);
    clearTimelineSeekCommit();
    if (
      timelineSeekPreviewRef.current !== null
      && Math.abs(timelineSeekPreviewRef.current - safeTargetTime) < 0.02
    ) {
      timelineSeekPreviewRef.current = null;
    }

    try {
      await commitPlaybackSeek(safeTargetTime);
    } catch (error) {
      console.warn('[ModoEnsayoCompacto] No se pudo completar el salto de reproducción.', error);
    } finally {
      setTimelineSeekPreview((currentPreview) => (
        currentPreview !== null
        && Math.abs(currentPreview - safeTargetTime) < 0.02
          ? null
          : currentPreview
      ));
    }
  }, [clearTimelineSeekCommit, commitPlaybackSeek]);
  const scheduleTimelineSeekCommit = React.useCallback((targetTime) => {
    clearTimelineSeekCommit();
    timelineSeekCommitTimeoutRef.current = window.setTimeout(() => {
      timelineSeekCommitTimeoutRef.current = null;
      void commitTimelineSeekPreview(targetTime);
    }, TIMELINE_SEEK_COMMIT_DELAY_MS);
  }, [clearTimelineSeekCommit, commitTimelineSeekPreview]);
  const flushTimelineSeekCommit = React.useCallback(() => {
    const targetTime = timelineSeekPreviewRef.current;
    if (targetTime === null) return;
    void commitTimelineSeekPreview(targetTime);
  }, [commitTimelineSeekPreview]);
  useEffect(() => () => {
    clearTimelineSeekCommit();
    rehearsalMixSeekQueue.clearPending();
    playbackSeekOperationRef.current += 1;
    playbackSeekPendingRef.current = false;
    playbackSeekResumeAfterRef.current = false;
    playbackSeekEnsurePlayingRef.current = false;
  }, [clearTimelineSeekCommit, rehearsalMixSeekQueue]);
  useEffect(() => {
    if (shouldUseRehearsalMix) return undefined;

    const audioElement = audioRef.current;
    if (!audioElement) return undefined;

    return audioSessionService.registerPrimaryAudio(
      'modo-ensayo-compacto',
      {
        audioElement,
        onPlay: async () => {
          if (shouldUseTrackWebAudio) {
            await ensureWebAudioConnected();
            if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
              await audioCtxRef.current.resume();
            }
          }
          await audioElement.play();
        },
        onPause: () => {
          audioElement.pause();
        },
      },
      30
    );
  }, [ensureWebAudioConnected, processedActivePlaybackUrl, shouldUseRehearsalMix, shouldUseTrackWebAudio]);
  useEffect(() => {
    if (shouldUseTrackWebAudio) return;
    disconnectTrackWebAudio();
    setTrackGainImmediate(isMetronomeOn ? TRACK_DUCKED_GAIN : TRACK_DEFAULT_GAIN);
  }, [disconnectTrackWebAudio, isMetronomeOn, setTrackGainImmediate, shouldUseTrackWebAudio]);
  useEffect(() => {
    audioSessionService.setMetadata({
      title: currentSong?.title || 'Ensayo',
      artist: currentSong?.artist || contextTitle || 'ALABANZA App',
    });
    return () => {
      audioSessionService.resetMetadata();
    };
  }, [contextTitle, currentSong?.artist, currentSong?.id, currentSong?.title]);
  useEffect(() => {
    // Solo actualiza el panner si Web Audio ya está conectado (requiere CORS en R2)
    const panner = trackPanRef.current;
    if (!panner) return;
    if (panner.pan) {
      panner.pan.setTargetAtTime(panValue, audioCtxRef.current?.currentTime || 0, 0.05);
    } else if (panner.setPosition) {
      panner.setPosition(panValue, 0, 1 - Math.abs(panValue));
    }
  }, [panValue]);
  // El pad vive fuera del reloj y del ciclo de carga de la secuencia.
  // El reproductor independiente conserva solo los dos elementos del crossfade.
  useEffect(() => {
    const padPlayer = independentPadPlayerRef.current;
    if (!padPlayer) return undefined;
    let cancelled = false;

    if (isPadActive && activePadUrl) {
      const alreadyStartedFromGesture = padGestureStartUrlRef.current === activePadUrl;
      padGestureStartUrlRef.current = null;
      if (!alreadyStartedFromGesture) {
        void padPlayer.switchTo(activePadUrl, padVolume).then((result) => {
          if (!cancelled && result.status === 'failed') {
            console.warn('[Pads] No se pudo cambiar el pad independiente', result.error);
            setIsPadActive(false);
          }
        });
      }
    } else {
      padGestureStartUrlRef.current = null;
      padPlayer.stop(5000);
    }

    return () => {
      cancelled = true;
    };
  }, [activePadUrl, isPadActive]);
  useEffect(() => {
    independentPadPlayerRef.current?.setVolume(padVolume);
  }, [padVolume]);
  useEffect(() => {
    guideCueAudioRefs.current = guideCueAudioRefs.current.slice(0, processedGuideCueSources.length);
  }, [processedGuideCueSources.length]);
  useEffect(() => {
    getGuideCueAudioElements().forEach((element) => {
      element.volume = guideCueEnabled ? Math.max(0, Math.min(1, guideCueVolume)) : 0;
      if (!guideCueEnabled) {
        try { element.pause(); } catch { }
      }
    });
  }, [getGuideCueAudioElements, guideCueEnabled, guideCueVolume, processedGuideCueSources]);
  useEffect(() => {
    if (shouldUseRehearsalMix) return;

    if (!isPlaying) {
      pauseGuideCueTracks();
      return;
    }
    void playGuideCueTracks(audioRef.current?.currentTime || audioCurrentTime);
  }, [audioCurrentTime, guideCueEnabled, isPlaying, pauseGuideCueTracks, playGuideCueTracks, processedGuideCueSources, shouldUseRehearsalMix]);
  useEffect(() => {
    fadeTrackGainTo(
      isMetronomeOn ? TRACK_DUCKED_GAIN : TRACK_DEFAULT_GAIN,
      isMetronomeOn ? TRACK_DUCK_IN_DURATION_MS : TRACK_DUCK_OUT_DURATION_MS,
    );
  }, [fadeTrackGainTo, isMetronomeOn]);
  const songResetKeyRef = useRef(null);
  useEffect(() => {
    // Reset only when the song really changes. Rotating the phone or a new
    // callback identity used to land here too, which stopped playback and
    // saved capo 0 / tone 0 over the musician's personal settings.
    const songResetKey = `${currentSongKey}|${currentSong?.mp3 || ''}`;
    if (songResetKeyRef.current === songResetKey) {
      setHeaderHidden(isLandscapeCompact);
      return;
    }
    songResetKeyRef.current = songResetKey;
    clearTimelineSeekCommit();
    timelineSeekPreviewRef.current = null;
    setTimelineSeekPreview(null);
    rehearsalMixSeekQueue.clearPending();
    playbackSeekOperationRef.current += 1;
    playbackSeekPendingRef.current = false;
    playbackSeekResumeAfterRef.current = false;
    playbackSeekEnsurePlayingRef.current = false;
    setIsPlaybackSeekPending(false);
    setPlaybackSeekError('');
    setPlaybackSeekNotice('');
    setIsPlaying(false);
    setActiveSectionManualIndex(0);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    setAudioReady(false);
    setAudioLoadError('');
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setTransposeSteps(0);
    setCapoFret(0);
    setLoopState(0);
    setShowOptionsMenu(false);
    setShowPlaybackOptions(false);
    setShowChordLibrary(false);
    applyDefaultChordPreview();
    setActiveChordPreview(null);
    setChordVariationByKey({});
    setSelectedPlaybackSourceId(defaultPlaybackSourceId);
    setGuideCueEnabled(true);
    setHeaderHidden(isLandscapeCompact);
    pauseGuideCueTracks();
    stopRehearsalMix();
    stopMetronome();
    setTrackGainImmediate(TRACK_DEFAULT_GAIN);
  }, [
    applyDefaultChordPreview,
    clearTimelineSeekCommit,
    currentSongKey,
    currentSong?.mp3,
    isLandscapeCompact,
    pauseGuideCueTracks,
    rehearsalMixSeekQueue,
    setTrackGainImmediate,
    stopMetronome,
    stopRehearsalMix,
  ]);
  useEffect(() => () => {
    if (personalSettingsToastTimeoutRef.current) {
      window.clearTimeout(personalSettingsToastTimeoutRef.current);
      personalSettingsToastTimeoutRef.current = null;
    }
  }, []);
  useEffect(() => {
    let cancelled = false;

    personalSettingsLoadedRef.current = false;
    lastPersistedPersonalSettingsRef.current = '';
    setTransposeSteps(0);
    setCapoFret(0);

    const loadPersonalSettings = async () => {
      const loadedSettings = sanitizeRehearsalSongSettings(
        await loadRehearsalSongSettings(supabase, personalSettingsContext),
      );
      if (cancelled) return;

      setTransposeSteps(loadedSettings.transposeSteps);
      setCapoFret(loadedSettings.capoFret);
      lastPersistedPersonalSettingsRef.current = JSON.stringify(loadedSettings);
      personalSettingsLoadedRef.current = true;
      onPersonalSettingsChange?.(currentSongKey, loadedSettings);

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
  }, [
    buildPersonalSettingsToastDetail,
    currentSongKey,
    onPersonalSettingsChange,
    personalSettingsContext,
    showPersonalSettingsToast,
  ]);
  useEffect(() => {
    if (!personalSettingsLoadedRef.current) return undefined;

    const nextSettings = sanitizeRehearsalSongSettings({ transposeSteps, capoFret });
    const nextSignature = JSON.stringify(nextSettings);
    if (lastPersistedPersonalSettingsRef.current === nextSignature) return undefined;

    const saveTimeout = window.setTimeout(() => {
      void saveRehearsalSongSettings(supabase, personalSettingsContext, nextSettings).then((savedSettings) => {
        const safeSettings = sanitizeRehearsalSongSettings(savedSettings);
        lastPersistedPersonalSettingsRef.current = JSON.stringify(safeSettings);
        onPersonalSettingsChange?.(currentSongKey, safeSettings);
        showPersonalSettingsToast(
          'Ajuste guardado para este domingo.',
          buildPersonalSettingsToastDetail(safeSettings, { includeNeutral: true }),
        );
      });
    }, 450);

    return () => window.clearTimeout(saveTimeout);
  }, [
    capoFret,
    buildPersonalSettingsToastDetail,
    currentSongKey,
    onPersonalSettingsChange,
    personalSettingsContext,
    showPersonalSettingsToast,
    transposeSteps,
  ]);
  useEffect(() => {
    if (playbackSources.length === 0) return;
    const hasSelectedSource = playbackSources.some((source) => source.id === selectedPlaybackSourceId);
    if (!hasSelectedSource) {
      setSelectedPlaybackSourceId(fullSequenceAvailable ? FULL_SEQUENCE_SOURCE_ID : (originalPlaybackSource?.id || 'original'));
    }
  }, [fullSequenceAvailable, originalPlaybackSource?.id, playbackSources, selectedPlaybackSourceId]);
  useEffect(() => {
    if (!showOptionsMenu || typeof window === 'undefined') return undefined;
    const handlePointerDown = (event) => {
      if (!optionsMenuRef.current?.contains(event.target)) {
        setShowOptionsMenu(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('touchstart', handlePointerDown);
    };
  }, [showOptionsMenu]);
  useEffect(() => {
    if (!showPlaybackOptions || typeof window === 'undefined') return undefined;
    const handlePointerDown = (event) => {
      if (!playbackOptionsRef.current?.contains(event.target)) {
        setShowPlaybackOptions(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('touchstart', handlePointerDown);
    };
  }, [showPlaybackOptions]);
  useEffect(() => {
    if (!activeChordPreview || typeof window === 'undefined') return undefined;
    const handlePointerDown = (event) => {
      if (chordPreviewRef.current?.contains(event.target)) return;
      if (event.target?.closest?.('[data-chord-preview-trigger="true"]')) return;
      setActiveChordPreview(null);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('touchstart', handlePointerDown);
    };
  }, [activeChordPreview]);
  // Mouse: the diagram follows the hover. It stays while the pointer is on a
  // chord or on the diagram itself (to change shape) and closes shortly after
  // leaving both. Touch keeps tap to open / tap outside to close.
  useEffect(() => {
    if (!activeChordPreview || typeof window === 'undefined') return undefined;
    let closeTimer = null;
    const scheduleClose = () => {
      if (closeTimer === null) closeTimer = window.setTimeout(() => setActiveChordPreview(null), 160);
    };
    const handlePointerMove = (event) => {
      if (event.pointerType === 'touch') return;
      const target = event.target;
      const overPreview = chordPreviewRef.current?.contains(target)
        || target?.closest?.('[data-chord-preview-trigger="true"]');
      if (overPreview) {
        if (closeTimer !== null) window.clearTimeout(closeTimer);
        closeTimer = null;
        return;
      }
      scheduleClose();
    };
    const handleLeaveWindow = () => scheduleClose();
    window.addEventListener('pointermove', handlePointerMove);
    document.documentElement.addEventListener('mouseleave', handleLeaveWindow);
    return () => {
      if (closeTimer !== null) window.clearTimeout(closeTimer);
      window.removeEventListener('pointermove', handlePointerMove);
      document.documentElement.removeEventListener('mouseleave', handleLeaveWindow);
    };
  }, [activeChordPreview]);
  useEffect(() => {
    if (!activeChordPreview || typeof window === 'undefined') return undefined;
    const closePreview = () => setActiveChordPreview(null);
    window.addEventListener('resize', closePreview);
    window.addEventListener('scroll', closePreview, true);
    return () => {
      window.removeEventListener('resize', closePreview);
      window.removeEventListener('scroll', closePreview, true);
    };
  }, [activeChordPreview]);
  useEffect(() => {
    if ((!showChordLibrary && !activeChordPreview) || typeof window === 'undefined') return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowChordLibrary(false);
        setActiveChordPreview(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeChordPreview, showChordLibrary]);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mediaQuery = window.matchMedia('(orientation: landscape) and (max-height: 540px)');
    const syncLandscapeCompact = (event) => {
      const matches = typeof event?.matches === 'boolean' ? event.matches : mediaQuery.matches;
      setIsLandscapeCompact((prev) => (prev === matches ? prev : matches));
      setHeaderHidden((prev) => {
        if (matches) return true;
        return prev ? false : prev;
      });
    };
    syncLandscapeCompact();
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncLandscapeCompact);
      return () => mediaQuery.removeEventListener('change', syncLandscapeCompact);
    }
    const legacyMediaQuery = /** @type {{
     * addListener: (listener: (event: MediaQueryListEvent) => void) => void,
     * removeListener: (listener: (event: MediaQueryListEvent) => void) => void
     * }} */ (mediaQuery);
    legacyMediaQuery.addListener(syncLandscapeCompact);
    return () => legacyMediaQuery.removeListener(syncLandscapeCompact);
  }, []);
  useEffect(() => {
    const headerNode = headerRef.current;
    if (!headerNode || typeof ResizeObserver === 'undefined') return undefined;
    const syncHeaderHeight = () => {
      const nextHeight = headerNode.getBoundingClientRect().height || 0;
      setHeaderHeight((prev) => (Math.abs(prev - nextHeight) < 1 ? prev : nextHeight));
    };
    syncHeaderHeight();
    const observer = new ResizeObserver(syncHeaderHeight);
    observer.observe(headerNode);
    return () => observer.disconnect();
  }, [currentSections.length, currentSongKey]);
  useEffect(() => {
    setCollapsedSections((prev) => {
      if (prev[currentSongKey]) return prev;
      const defaults = currentSections.reduce((acc, _section, index) => {
        acc[index] = false;
        return acc;
      }, {});
      return {
        ...prev,
        [currentSongKey]: defaults,
      };
    });
  }, [currentSections, currentSongKey]);
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return undefined;
    const beginManualScroll = () => {
      if (!voiceFollowerEnabledRef.current) return;
      voiceManualGestureActiveRef.current = true;
      voiceManualScrollUntilRef.current = Date.now() + VOICE_MANUAL_SCROLL_PAUSE_MS;
    };
    const handleScroll = () => {
      const currentTop = scroller.scrollTop;
      if (isLandscapeCompact) {
        if (currentTop < lastScrollTop.current - 8) {
          setHeaderHidden(false);
        } else if (currentTop > lastScrollTop.current + 8) {
          setHeaderHidden(true);
        }
      } else {
        // Portrait: header always visible — safe zone for notch / dynamic island
        setHeaderHidden(false);
      }
      lastScrollTop.current = currentTop;
      let nextSectionIndex = 0;
      sectionRefs.current.forEach((node, index) => {
        if (!node) return;
        if (node.offsetTop - currentHeaderOffset <= currentTop) {
          nextSectionIndex = index;
        }
      });
      setActiveSectionManualIndex((prev) => (prev === nextSectionIndex ? prev : nextSectionIndex));

      if (
        voiceFollowerEnabledRef.current &&
        voiceManualGestureActiveRef.current &&
        Date.now() < voiceManualScrollUntilRef.current
      ) {
        voiceManualScrollUntilRef.current = Date.now() + VOICE_MANUAL_SCROLL_PAUSE_MS;
        const scrollerRect = scroller.getBoundingClientRect();
        const readingAnchorY = scrollerRect.top + currentHeaderOffset + Math.max(
          56,
          (scroller.clientHeight - currentHeaderOffset) * VOICE_READING_ANCHOR_RATIO,
        );
        let nextLineIndex = 0;
        (lineRefs.current[nextSectionIndex] || []).forEach((lineNode, lineIndex) => {
          if (lineNode?.getBoundingClientRect().top <= readingAnchorY) {
            nextLineIndex = lineIndex;
          }
        });
        const manualAnchorIndex = findVoiceAnchorIndex(
          voiceLyricWordsRef.current,
          nextSectionIndex,
          nextLineIndex,
        );
        if (
          voiceAuthorizedSectionRef.current !== nextSectionIndex ||
          voiceProgressIndexRef.current !== manualAnchorIndex
        ) {
          voiceAuthorizedSectionRef.current = nextSectionIndex;
          voiceProgressIndexRef.current = manualAnchorIndex;
          voiceHasConfirmedWordRef.current = false;
          voiceCandidateRef.current = { globalIndex: -1, hits: 0 };
          voiceTransitionVotesRef.current = [];
          setVoiceMatch(null);
        }
      }
    };
    scroller.addEventListener('pointerdown', beginManualScroll, { passive: true });
    scroller.addEventListener('touchstart', beginManualScroll, { passive: true });
    scroller.addEventListener('wheel', beginManualScroll, { passive: true });
    scroller.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      scroller.removeEventListener('pointerdown', beginManualScroll);
      scroller.removeEventListener('touchstart', beginManualScroll);
      scroller.removeEventListener('wheel', beginManualScroll);
      scroller.removeEventListener('scroll', handleScroll);
    };
  }, [currentHeaderOffset, currentSections.length, isLandscapeCompact]);
  useEffect(() => {
    const sectionIndex = activeSectionByVoiceIndex >= 0
      ? activeSectionByVoiceIndex
      : activeSectionByAudioIndex;
    if (sectionIndex < 0 || !scrollRef.current) return;
    setCollapsedSections((prev) => {
      const songState = prev[currentSongKey] || {};
      if (songState[sectionIndex] === false) return prev;
      return {
        ...prev,
        [currentSongKey]: {
          ...songState,
          [sectionIndex]: false,
        },
      };
    });
  }, [activeSectionByAudioIndex, activeSectionByVoiceIndex, currentSongKey]);
  useSectionFit({
    enabled: wideColumnActive && !isEditingMap && chartMode !== 'map',
    scrollRef,
    sectionRefs,
    topOffset: headerHeight + 18 + SECTION_TOP_PAD,
    notes: inkNotes,
    sections: currentSections,
    layoutKey: `${currentSongKey}:${chartMode}:${fontScale}:${setlistSidebarActive}:${chordNotation}`,
  });
  const getSectionScrollTop = (index) => {
    const scroller = scrollRef.current;
    const node = sectionRefs.current[index];
    if (!scroller || !node) return null;
    const scrollerRect = scroller.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const targetTop = scroller.scrollTop + (nodeRect.top - scrollerRect.top) - currentHeaderOffset - SECTION_TOP_PAD;
    return Math.max(0, targetTop);
  };
  const scrollToSectionIndex = (index, behavior = 'smooth') => {
    const scroller = scrollRef.current;
    const targetTop = getSectionScrollTop(index);
    if (!scroller || targetTop === null) return;
    const distance = Math.abs(scroller.scrollTop - targetTop);
    // On a computer the section is fitted to the screen: leave none of it under the player.
    if (distance < (wideColumnActive ? 4 : 40)) return;
    scroller.scrollTo({
      top: targetTop,
      behavior,
    });
  };
  // Right after changing songs the playback time still belongs to the previous
  // song for one render (e.g. 4:46 at its end), which would point at the new
  // song's last section and scroll the sheet to the bottom. The new song starts
  // at the top: skip that first follow-scroll.
  const followScrollSongKeyRef = useRef(currentSongKey);
  const readAheadSongKeyRef = useRef(currentSongKey);
  useEffect(() => {
    if (followScrollSongKeyRef.current !== currentSongKey) {
      followScrollSongKeyRef.current = currentSongKey;
      return;
    }
    if (activeSectionByVoiceIndex >= 0) return;
    const sectionIndex = activeSectionByVoiceIndex >= 0
      ? activeSectionByVoiceIndex
      : activeSectionByAudioIndex;
    if (sectionIndex < 0) return;
    window.requestAnimationFrame(() => {
      scrollToSectionIndex(sectionIndex, 'smooth');
    });
  }, [activeSectionByAudioIndex, activeSectionByVoiceIndex, currentSongKey]);
  // Read ahead: when the next section lights up, bring it into view while the
  // end of the current one stays on screen.
  useEffect(() => {
    if (readAheadSongKeyRef.current !== currentSongKey) {
      readAheadSongKeyRef.current = currentSongKey;
      return;
    }
    // Receiving LIVE the sheet moves once, at the change: "Sigue" only lights up.
    if (upcomingSectionIndex < 0 || atrilActive || remoteSheetSectionIndex >= 0) return;
    const scroller = scrollRef.current;
    const node = sectionRefs.current[upcomingSectionIndex];
    if (!scroller || !node) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    if (nodeRect.top < scrollerRect.bottom - scroller.clientHeight * 0.35) return;
    let target = scroller.scrollTop + (nodeRect.top - scrollerRect.top) - scroller.clientHeight * 0.5;
    // On a computer the section that sounds stays whole: read ahead only with the room it leaves.
    if (wideColumnActive) target = Math.min(target, getSectionScrollTop(activeSectionIndex) ?? target);
    if (wideColumnActive && target <= scroller.scrollTop) return;
    scroller.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  }, [atrilActive, currentSongKey, remoteSheetSectionIndex, upcomingSectionIndex]);
  // Atril: the pages are as tall as the screen; sections never split.
  useEffect(() => {
    if (!atrilActive) return undefined;
    const measure = () => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      const styles = window.getComputedStyle(scroller);
      const height = scroller.clientHeight - parseFloat(styles.paddingTop || '0') - parseFloat(styles.paddingBottom || '0');
      setAtrilHeight(Math.max(240, Math.floor(height)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [atrilActive, currentHeaderOffset]);
  const getAtrilColumnStep = () => {
    const container = atrilRef.current;
    if (!container) return 0;
    const gap = parseFloat(window.getComputedStyle(container).columnGap || '0') || 0;
    return (container.clientWidth + gap) / 2;
  };
  const getAtrilColumnOf = (index) => {
    const node = sectionRefs.current[index];
    const step = getAtrilColumnStep();
    const container = atrilRef.current;
    if (!node || !step || !container) return 0;
    // Rects follow column fragments; offsetLeft does not in every browser.
    const left = node.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft;
    return Math.max(0, Math.floor((left + 4) / step));
  };
  const atrilColumnCount = () => {
    const container = atrilRef.current;
    const step = getAtrilColumnStep();
    return container && step ? Math.max(1, Math.round(container.scrollWidth / step)) : 1;
  };
  const showAtrilColumn = (leftColumn) => {
    const container = atrilRef.current;
    const step = getAtrilColumnStep();
    if (!container || !step) return;
    const safeLeft = Math.max(0, Math.min(leftColumn, Math.max(0, atrilColumnCount() - 2)));
    setAtrilLeftColumn(safeLeft);
    container.scrollTo({ left: safeLeft * step, behavior: 'smooth' });
  };
  // Turn the page ahead of the music: the current section on the left page
  // and, as soon as it lights up, what follows on the right one.
  useEffect(() => {
    if (!atrilActive || activeSectionIndex < 0) return;
    const activeColumn = getAtrilColumnOf(activeSectionIndex);
    let left = atrilLeftColumn;
    if (activeColumn < left || activeColumn > left + 1) left = activeColumn;
    if (upcomingSectionIndex >= 0) {
      const upcomingColumn = getAtrilColumnOf(upcomingSectionIndex);
      if (upcomingColumn > left + 1) left = upcomingColumn - 1;
    }
    if (left !== atrilLeftColumn) showAtrilColumn(left);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSectionIndex, atrilActive, upcomingSectionIndex, atrilHeight]);
  useEffect(() => { setAtrilLeftColumn(0); atrilRef.current?.scrollTo({ left: 0 }); }, [currentSongKey, atrilActive]);
  useEffect(() => {
    if (!voiceFollowerEnabled || !voiceMatch || !scrollRef.current) return;
    const scroller = scrollRef.current;
    const lineNode = lineRefs.current[voiceMatch.sectionIndex]?.[voiceMatch.lineIndex];
    if (!lineNode) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const lineRect = lineNode.getBoundingClientRect();
    const visibleTop = scrollerRect.top + currentHeaderOffset + 18;
    const visibleBottom = scrollerRect.bottom - 92;
    const readableHeight = Math.max(160, visibleBottom - visibleTop);
    const readingAnchor = visibleTop + (readableHeight * VOICE_READING_ANCHOR_RATIO);
    const sectionInColumns = sectionRefs.current[voiceMatch.sectionIndex]?.dataset.columns === '2';
    // In two columns the whole section is on screen: hold it still instead of chasing the line.
    let targetTop = sectionInColumns
      ? getSectionScrollTop(voiceMatch.sectionIndex) ?? scroller.scrollTop
      : scroller.scrollTop + (lineRect.top - readingAnchor);

    const lyricWords = voiceLyricWordsRef.current;
    const matchedWordIndex = Number(voiceMatch.globalIndex);
    const previewGate = Number.isInteger(matchedWordIndex)
      ? getVoiceSectionGate({
        words: lyricWords,
        sectionIndex: voiceMatch.sectionIndex,
        currentIndex: matchedWordIndex,
        leadWords: VOICE_SECTION_LEAD_WORDS,
        maxForwardWords: VOICE_MAX_FORWARD_WORDS,
        nearEndProgress: VOICE_NEAR_END_PROGRESS,
        hasConfirmedWord: true,
      })
      : null;

    if (previewGate?.nextSectionPrepared) {
      const nextSectionNode = sectionRefs.current[voiceMatch.sectionIndex + 1];
      if (nextSectionNode) {
        const nextSectionRect = nextSectionNode.getBoundingClientRect();
        const nextSectionPreviewAnchor = visibleTop + (
          readableHeight * VOICE_NEXT_SECTION_PREVIEW_RATIO
        );
        const previewTargetTop = scroller.scrollTop + (
          nextSectionRect.top - nextSectionPreviewAnchor
        );
        targetTop = Math.max(targetTop, previewTargetTop);
      }
    }

    // A teleprompter should reveal what comes next without pulling the singer backward.
    targetTop = Math.max(scroller.scrollTop, targetTop);
    targetTop = Math.min(
      Math.max(0, targetTop),
      Math.max(0, scroller.scrollHeight - scroller.clientHeight),
    );
    if (targetTop - scroller.scrollTop < VOICE_SCROLL_DEAD_ZONE_PX) return;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({
      top: targetTop,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }, [
    currentHeaderOffset,
    voiceFollowerEnabled,
    voiceMatch?.globalIndex,
    voiceMatch?.lineIndex,
    voiceMatch?.sectionIndex,
  ]);
  useEffect(() => {
    if (shouldUseRehearsalMix) return undefined;
    if (loopState !== 2 || !isPlaying || !audioRef.current || !activeLoopSection) return undefined;
    const audioElement = audioRef.current;
    const handleSectionLoop = () => {
      if (!Number.isFinite(activeLoopSection.endSec) || !Number.isFinite(activeLoopSection.startSec)) return;
      if (audioElement.currentTime >= Math.max(activeLoopSection.endSec - 0.08, activeLoopSection.startSec)) {
        audioElement.currentTime = activeLoopSection.startSec;
        setAudioCurrentTime(activeLoopSection.startSec);
      }
    };
    audioElement.addEventListener('timeupdate', handleSectionLoop);
    return () => audioElement.removeEventListener('timeupdate', handleSectionLoop);
  }, [activeLoopSection, isPlaying, loopState, shouldUseRehearsalMix]);
  useEffect(() => {
    if (currentSongBpm > 0) return;
    stopMetronome();
  }, [currentSongBpm, stopMetronome]);
  useEffect(() => () => {
    cancelTrackGainFade();
    setTrackGainImmediate(TRACK_DEFAULT_GAIN);
    stopMetronome();
  }, [cancelTrackGainFade, setTrackGainImmediate, stopMetronome]);
  const displayAudioCurrentTime = timelineSeekPreview ?? audioCurrentTime;
  const progressPercent = useMemo(() => {
    if (!timelineDuration) return 0;
    return Math.min(100, Math.max(0, (displayAudioCurrentTime / timelineDuration) * 100));
  }, [displayAudioCurrentTime, timelineDuration]);
  // ---- Editar el mapa de esta setlist ----
  const songMapBaseline = useMemo(() => {
    const live = sequence.eventArrangementEntries;
    const fromLive = live && songMapFromLiveArrangement(
      live.map((entry) => sequenceSections.findIndex((section) => section.id === entry.sectionId)), sourceSections, markerRuns,
    );
    return fromLive || defaultSongMap(sourceSections, markerRuns);
  }, [markerRuns, sequence.eventArrangementEntries, sequenceSections, sourceSections]);
  const songMapDirty = isEditingMap && !songMapsEqual(songMapDraft, savedSongMap || songMapBaseline);
  const closeMapEditor = () => { setSongMapDraft(null); setSongMapSheet(null); setSongMapError(''); };
  const openMapEditor = () => {
    if (isPlaying) handleTogglePlayback();
    setShowOptionsMenu(false);
    setInkMode(false);
    setActiveChordPreview(null);
    setSongMapError('');
    setSongMapDraft(savedSongMap || songMapBaseline);
  };
  const saveMapEditor = async () => {
    if (!songMapDirty && !songMapOutdated) { closeMapEditor(); return; }
    setSongMapSaving(true);
    setSongMapError('');
    try {
      await onSaveSongMap(isOriginalSongMap(songMapDraft, songMapBaseline) ? null : songMapDraft);
      closeMapEditor();
    } catch (error) {
      setSongMapError(error instanceof Error ? error.message : 'No se pudo guardar el mapa. Intenta otra vez.');
    } finally {
      setSongMapSaving(false);
    }
  };
  const addMapSection = (sectionIndex) => {
    // Si se quitó una pasada de esta sección vuelve esa misma, con su propio audio.
    const passes = songMapBaseline.filter((entry) => entry.section === sectionIndex).map((entry) => entry.pass);
    const pass = passes.find((item) => !songMapDraft.some((entry) => entry.section === sectionIndex && entry.pass === item)) ?? passes[0] ?? 0;
    setSongMapDraft(insertSongMapEntry(songMapDraft, songMapSheet.index, { section: sectionIndex, pass, name: sourceSectionItems[sectionIndex].name }));
    setSongMapSheet(null);
  };
  // Cambiar de canción a medio editar perdería los cambios: primero se guarda o se descarta.
  const leavingMapEditor = (action) => (...args) => {
    if (songMapDirty) { setSongMapError('Guarda el mapa con «Listo» o descártalo con la X antes de salir de esta canción.'); return; }
    closeMapEditor();
    action?.(...args);
  };
  useEffect(() => { setSongMapDraft(null); setSongMapSheet(null); setSongMapError(''); }, [currentSongKey]);
  const sectionKeyLabel = (semitones) => (currentSongDisplayKey === '-' ? '' : showChord(transposeChordToken(currentSongDisplayKey, semitones)));

  const handleGoBack = () => {
    playbackSeekOperationRef.current += 1;
    playbackSeekPendingRef.current = false;
    playbackSeekResumeAfterRef.current = false;
    playbackSeekEnsurePlayingRef.current = false;
    rehearsalMixSeekQueue.clearPending();
    setIsPlaybackSeekPending(false);
    setPlaybackSeekError('');
    setPlaybackSeekNotice('');
    independentPadPlayerRef.current?.stop(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    stopRehearsalMix();
    setIsPlaying(false);
    setAudioCurrentTime(0);
    stopMetronome();
    if (typeof window !== 'undefined') {
      window.__REDIL_PRO_PLAYER__?.close?.();
    }
    if (typeof onGoBack === 'function') {
      onGoBack();
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.href = '/repertorio';
  };
  const syncAudioMetrics = (audioElement) => {
    if (!audioElement) return;
    const nextDuration =
      Number.isFinite(audioElement.duration) && audioElement.duration > 0
        ? audioElement.duration
        : 0;
    const nextTime =
      Number.isFinite(audioElement.currentTime) && audioElement.currentTime >= 0
        ? audioElement.currentTime
        : 0;
    setAudioDuration((prev) => (Math.abs(prev - nextDuration) < 0.05 ? prev : nextDuration));
    setAudioReady(nextDuration > 0);
    if (nextDuration > 0 && audioElement.readyState >= 1) setAudioLoadError('');
    setAudioCurrentTime((prev) => (Math.abs(prev - nextTime) < 0.05 ? prev : nextTime));
  };
  useEffect(() => {
    if (shouldUseRehearsalMix) return;
    if (!hasAudio || !audioRef.current) return;
    const audioElement = audioRef.current;
    window.requestAnimationFrame(() => {
      syncAudioMetrics(audioElement);
    });
  }, [hasAudio, processedActivePlaybackUrl, shouldUseRehearsalMix]);
  useEffect(() => {
    const target = pendingSourceSeekRef.current;
    if (target === null) return;
    if (shouldUseRehearsalMix) {
      if (!rehearsalMixIsReady) return;
      pendingSourceSeekRef.current = null;
      const resume = pendingPlaybackResumeRef.current;
      pendingPlaybackResumeRef.current = false;
      void seekRehearsalMixTo(target)
        .then(async () => {
          setAudioCurrentTime(target);
          if (resume) {
            await unlockRehearsalMixAudio();
            await playRehearsalMix();
          }
        })
        .catch(() => setIsPlaying(false));
      return;
    }
    if (!audioReady || !audioRef.current) return;
    pendingSourceSeekRef.current = null;
    audioRef.current.currentTime = target;
    setAudioCurrentTime(target);
  }, [audioReady, playRehearsalMix, rehearsalMixIsReady, seekRehearsalMixTo, shouldUseRehearsalMix, unlockRehearsalMixAudio]);
  useEffect(() => {
    if (shouldUseRehearsalMix) {
      if (!pendingPlaybackResumeRef.current || !rehearsalMixIsReady) return;
      pendingPlaybackResumeRef.current = false;
      playRehearsalMix().catch(() => {
        setIsPlaying(false);
      });
      return;
    }

    if (!pendingPlaybackResumeRef.current || !audioReady || !audioRef.current) return;
    pendingPlaybackResumeRef.current = false;
    audioRef.current.play().then(() => {
      void playGuideCueTracks(audioRef.current?.currentTime || audioCurrentTime);
      scheduleGuideCueResync();
    }).catch(() => {
      setIsPlaying(false);
    });
  }, [
    audioCurrentTime,
    audioReady,
    playGuideCueTracks,
    playRehearsalMix,
    rehearsalMixIsReady,
    scheduleGuideCueResync,
    shouldUseRehearsalMix,
  ]);
  useEffect(() => {
    if (syncRole === 'local' || typeof window === 'undefined') {
      if (syncChannelRef.current) {
        supabase.removeChannel(syncChannelRef.current);
        syncChannelRef.current = null;
      }
      return;
    }
    const channel = supabase.channel(buildLiveDirectorSyncChannelName({ eventId, playlistId }), {
      config: { broadcast: { self: false } },
    });
    channel.on('broadcast', { event: 'SECTION_CHANGE' }, (payload) => {
      if (payload.payload) {
        setRemotePayload({ ...payload.payload, receivedAt: performance.now() });
        onEventKeyAnnounced?.(String(payload.payload.songId || ''), payload.payload.eventKeyTarget);
      }
    }).subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        console.log(`[LiveSync] Conectado como ${syncRole}`);
        if (syncRole === 'director') {
          pushSyncSnapshot();
        }
      }
    });
    syncChannelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, onEventKeyAnnounced, playlistId, pushSyncSnapshot, syncRole]);
  useEffect(() => {
    if (syncRole !== 'director' || !syncChannelRef.current) return undefined;

    pushSyncSnapshot({
      songId: currentSongKey,
      sectionIndex: syncSectionIndex,
      currentTime: syncSnapshotRef.current.currentTime,
      isPlaying,
    });

    const heartbeat = window.setInterval(() => {
      pushSyncSnapshot();
    }, 700);

    return () => {
      window.clearInterval(heartbeat);
    };
  }, [currentSongKey, isPlaying, pushSyncSnapshot, syncRole, syncSectionIndex]);
  useEffect(() => {
    if (syncRole !== 'director' || !syncChannelRef.current) return;
    console.log('[LiveSync] Emitiendo cambio de sección:', syncSectionIndex);
    syncChannelRef.current.send({
      type: 'broadcast',
      event: 'SECTION_CHANGE',
      payload: {
        songId: currentSongKey,
        sectionIndex: syncSectionIndex,
      },
    }).catch(err => console.warn('[LiveSync] Error enviando señal:', err));
  }, [syncSectionIndex, syncRole, currentSongKey]);

  // ── Receptor: procesa el payload remoto en un ciclo seguro de React ──
  useEffect(() => {
    if (!remotePayload || syncRole !== 'musico') return;

    const {
      songId,
      currentTime,
      currentTimeRaw,
      sectionOffsetSeconds,
    } = remotePayload;
    const offsetSeconds = Number.isFinite(Number(sectionOffsetSeconds)) ? Number(sectionOffsetSeconds) : 0;
    const directorTime =
      typeof currentTimeRaw === 'number'
        ? Math.max(0, currentTimeRaw)
        : typeof currentTime === 'number'
          ? Math.max(0, currentTime + offsetSeconds)
          : null;

    if (String(songId) === String(currentSongKey)) {
      // Mover la barra de progreso al tiempo del Director
      if (typeof directorTime === 'number') {
        setAudioCurrentTime(directorTime);
      }
    }
  }, [remotePayload, currentSongKey, syncRole]);
  // Scroll to the director's section as soon as it changes, including the early switch
  // counted on this device (remoteAnnouncedSectionIndex), not only when a message arrives.
  useEffect(() => {
    if (syncRole !== 'musico' || !remotePayload || String(remotePayload.songId) !== String(currentSongKey)) return undefined;
    const sectionIndex = remoteDisplaySectionIndex;
    if (!Number.isInteger(sectionIndex) || sectionIndex < 0 || activeSectionManualIndex === sectionIndex) return undefined;
    setActiveSectionManualIndex(sectionIndex);
    // With the lyric section announced, the follow-scroll above already moves the sheet
    // once; a second scroll here would fight it.
    if (remoteSheetSectionIndex < 0) {
      window.requestAnimationFrame(() => {
        scrollToSectionIndex(sectionIndex, 'smooth');
      });
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteDisplaySectionIndex, remotePayload, currentSongKey, syncRole]);

  const selectSection = (index, {
    seekAudio = true,
    scrollBehavior = 'smooth',
    lineIndex = 0,
  } = {}) => {
    if (seekAudio && playbackSeekPendingRef.current) return;

    if (seekAudio) {
      clearTimelineSeekCommit();
      timelineSeekPreviewRef.current = null;
      setTimelineSeekPreview(null);
    }
    setActiveSectionManualIndex(index);
    if (voiceFollowerEnabled) {
      voiceProgressIndexRef.current = findVoiceAnchorIndex(voiceLyricWords, index, lineIndex);
      voiceHasConfirmedWordRef.current = false;
      voiceAuthorizedSectionRef.current = index;
      voiceManualGestureActiveRef.current = false;
      voiceManualScrollUntilRef.current = Date.now() + VOICE_MANUAL_SCROLL_PAUSE_MS;
      voiceCandidateRef.current = { globalIndex: -1, hits: 0 };
      voiceTransitionVotesRef.current = [];
      setVoiceMatch(null);
    }
    setCollapsedSections((prev) => ({
      ...prev,
      [currentSongKey]: {
        ...(prev[currentSongKey] || {}),
        [index]: false,
      },
    }));
    const marker = markerBySectionIndex.get(index);
    if (marker && seekAudio) {
      const planned = arrangedSections && songMapPlan.find((item) => item.mapIndex === index);
      if (planned) sequence.focusArrangement(planned.id);
      if (isMetronomeOn) {
        metronomeService.stop();
      }
      if (shouldUseRehearsalMix) {
        void commitPlaybackSeek(marker.startSec).catch((error) => {
          console.warn('[ModoEnsayoCompacto] No se pudo preparar el salto de seccion.', error);
        });
        setAudioCurrentTime(marker.startSec);
      } else if (audioRef.current) {
        const gainNode = trackGainRef?.current;
        const ctx = audioCtxRef?.current;
        if (gainNode && ctx && ctx.state === 'running') {
          // Micro Fade-out de 150ms (Anti-pop)
          gainNode.gain.cancelScheduledValues(ctx.currentTime);
          gainNode.gain.setValueAtTime(gainNode.gain.value, ctx.currentTime);
          gainNode.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.15);
          setTimeout(() => {
            if (audioRef.current) {
              audioRef.current.currentTime = marker.startSec;
              setAudioCurrentTime(marker.startSec);
              syncGuideCueTracks(marker.startSec, { force: true });
              scheduleGuideCueResync();
              void rephaseMetronomeAtTransportTime(marker.startSec);
            }
            // Micro Fade-in de 150ms tras el salto
            gainNode.gain.cancelScheduledValues(ctx.currentTime);
            gainNode.gain.setValueAtTime(0, ctx.currentTime);
            gainNode.gain.linearRampToValueAtTime(trackTargetGainRef.current, ctx.currentTime + 0.15);
          }, 150);
        } else {
          // Fallback si Web Audio no está inicializado
          audioRef.current.currentTime = marker.startSec;
          setAudioCurrentTime(marker.startSec);
          syncGuideCueTracks(marker.startSec, { force: true });
          scheduleGuideCueResync();
          void rephaseMetronomeAtTransportTime(marker.startSec);
        }
      }
    }
    window.requestAnimationFrame(() => {
      scrollToSectionIndex(index, scrollBehavior);
    });
  };
  const handleToggleVoiceFollower = async () => {
    if (voiceFollowerStatus === 'starting' || voiceFollowerStatus === 'unavailable') return;

    if (voiceFollowerEnabled) {
      setVoiceFollowerEnabled(false);
      setVoiceFollowerStatus('idle');
      setVoiceFollowerError('');
      setVoiceMatch(null);
      voiceHasConfirmedWordRef.current = false;
      voiceManualGestureActiveRef.current = false;
      voiceCandidateRef.current = { globalIndex: -1, hits: 0 };
      voiceTransitionVotesRef.current = [];
      await VoiceFollower.stop().catch(() => undefined);
      return;
    }

    if (!isVoiceFollowerAvailable()) {
      setVoiceFollowerStatus('unavailable');
      setVoiceFollowerError('Este navegador no ofrece reconocimiento de voz compatible.');
      return;
    }

    const anchorIndex = findVoiceAnchorIndex(
      voiceLyricWords,
      activeSectionIndex,
      voiceMatch?.lineIndex || 0,
    );
    voiceProgressIndexRef.current = anchorIndex;
    voiceHasConfirmedWordRef.current = false;
    voiceAuthorizedSectionRef.current = activeSectionIndex;
    voiceManualScrollUntilRef.current = 0;
    voiceManualGestureActiveRef.current = false;
    voiceCandidateRef.current = { globalIndex: -1, hits: 0 };
    voiceTransitionVotesRef.current = [];
    setVoiceMatch(null);
    setVoiceFollowerStatus('starting');
    setVoiceFollowerError('');

    try {
      const result = await VoiceFollower.start({
        locales: ['es-CO', 'es-ES', 'es-US'],
        contextualStrings: buildVoiceContextPhrases(voiceLyricWords, anchorIndex),
      });
      setVoiceFollowerLocale(result.locale || 'es');
      setVoiceFollowerEnabled(true);
      setVoiceFollowerStatus('listening');
    } catch (error) {
      setVoiceFollowerEnabled(false);
      setVoiceFollowerStatus('error');
      setVoiceFollowerError(
        error instanceof Error
          ? error.message
          : 'No se pudo iniciar el reconocimiento de voz.',
      );
    }
  };
  const handleTogglePlayback = async () => {
    if (!hasAudio || playbackSeekPendingRef.current) return;
    if (shouldUseRehearsalMix) {
      if (!rehearsalMixIsReady) return;
      try {
        if (isFullSequence) await unlockRehearsalMixAudio();
        if (playbackSeekError) {
          await commitPlaybackSeek(audioCurrentTime);
          setPlaybackSeekNotice('Pistas listas. Presiona Play nuevamente.');
        } else if (rehearsalMixIsPlaying) {
          pauseRehearsalMix();
        } else {
          setPlaybackSeekNotice('');
          if (audioDuration > 0 && audioCurrentTime >= audioDuration - 0.05) {
            await commitPlaybackSeek(0);
          }
          await playRehearsalMix();
          await rephaseMetronomeAtTransportTime(
            getRehearsalMixCurrentTimeSnapshot(),
          );
        }
      } catch (_error) {
        setIsPlaying(false);
      }
      return;
    }
    if (!audioRef.current) return;

    try {
      if (audioRef.current.paused) {
        setAudioLoadError('');
        if (audioRef.current.error) audioRef.current.load();
        await ensureWebAudioConnected();
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          await audioCtxRef.current.resume();
        }
        const startTime = audioRef.current.currentTime || audioCurrentTime;
        syncGuideCueTracks(startTime, { force: true });
        const results = await Promise.allSettled([
          audioRef.current.play(),
          playGuideCueTracks(startTime),
        ]);
        const mainPlayback = results[0];
        if (mainPlayback.status === 'rejected') {
          throw mainPlayback.reason;
        }
        scheduleGuideCueResync();
      } else {
        audioRef.current.pause();
        pauseGuideCueTracks();
      }
    } catch (_error) {
      setIsPlaying(false);
      setAudioLoadError('No se pudo reproducir el audio. Pulsa reproducir para reintentar.');
    }
  };
  const handleSeekChange = (event) => {
    const nextTime = Math.max(0, Number(event.target.value || 0));
    timelineSeekPreviewRef.current = nextTime;
    setTimelineSeekPreview(nextTime);
    scheduleTimelineSeekCommit(nextTime);
  };
  const handlePartModeChange = (mode) => {
    if (!isFullSequence) void handleSelectPlaybackSource(FULL_SEQUENCE_SOURCE_ID);
    if (mode === 'normal') sequence.updatePrefs({ partMode: 'normal' });
    else if (sequence.partMode !== mode) sequence.setPartMode(mode);
  };
  const handleAudioSourceChange = (value) => {
    if (!originalPlaybackSource) return;
    void handleSelectPlaybackSource(value === 'original' ? originalPlaybackSource.id : FULL_SEQUENCE_SOURCE_ID);
  };
  const showPartModeControls = fullSequenceAvailable && !sequence.singerWithoutStems && sequence.partTrackIds.length > 0;
  const handleSelectPlaybackSource = async (sourceId) => {
    setAudioLoadError('');
    if (sourceId === selectedPlaybackSourceId) {
      setShowPlaybackOptions(false);
      return;
    }
    const fromKind = activePlaybackSource?.kind;
    const toKind = playbackSources.find((source) => source.id === sourceId)?.kind;
    const crossing = fullSequenceAvailable && (
      (fromKind === 'full-sequence' && toKind === 'original') || (fromKind === 'original' && toKind === 'full-sequence')
    );
    let wasPlaying = Boolean(audioRef.current && !audioRef.current.paused);
    pendingSourceSeekRef.current = null;
    if (crossing) {
      sequence.cancelNavigation();
      sequence.updatePrefs({ source: toKind === 'original' ? 'original' : 'secuencia' });
      // The first time, the shift is measured while the current audio keeps playing.
      const offset = toKind === 'original' ? await sequence.resolveMp3Offset() : sequence.mp3Offset;
      const fromSequence = fromKind === 'full-sequence';
      const time = fromSequence
        ? Number(getRehearsalMixCurrentTimeSnapshot()) || 0
        : (audioRef.current?.currentTime || audioCurrentTime || 0);
      wasPlaying = fromSequence ? rehearsalMixIsPlaying : Boolean(audioRef.current && !audioRef.current.paused);
      pendingSourceSeekRef.current = Math.max(0, fromSequence ? time - offset : time + offset);
    }
    pendingPlaybackResumeRef.current = wasPlaying;
    playbackSeekOperationRef.current += 1;
    playbackSeekPendingRef.current = false;
    playbackSeekResumeAfterRef.current = false;
    playbackSeekEnsurePlayingRef.current = false;
    rehearsalMixSeekQueue.clearPending();
    setIsPlaybackSeekPending(false);
    setPlaybackSeekError('');
    setPlaybackSeekNotice('');
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    stopRehearsalMix();
    stopMetronome();
    pauseGuideCueTracks();
    setIsPlaying(false);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    setAudioReady(false);
    setSelectedPlaybackSourceId(sourceId);
    setShowPlaybackOptions(false);
  };
  // ---- Repeat with the full sequence (Live Director controller, gapless) ----
  const [pendingSectionRepeat, setPendingSectionRepeat] = useState(null); // null | 'once' | 'hold'
  const [expandedMixGroups, setExpandedMixGroups] = useState([]);
  useEffect(() => {
    if (!pendingSectionRepeat || !isFullSequence) return;
    if (!rehearsalMixIsPlaying) return;
    const mode = pendingSectionRepeat;
    setPendingSectionRepeat(null);
    sequence.startRepeat(mode);
  }, [isFullSequence, pendingSectionRepeat, rehearsalMixIsPlaying, sequence]);
  useEffect(() => { setPendingSectionRepeat(null); }, [currentSongKey, selectedPlaybackSourceId]);
  const sectionRepeatMode = isFullSequence ? (sequence.repeatMode || pendingSectionRepeat) : null;
  const handleLoopButton = () => {
    if (!isFullSequence) {
      setLoopState((prev) => ((prev + 1) % 3));
      return;
    }
    if (loopState === 1) { setLoopState(0); return; }
    if (!sectionRepeatMode) {
      if (!sequence.startRepeat('once') && rehearsalMixIsReady) {
        setPendingSectionRepeat('once');
        if (!rehearsalMixIsPlaying) void handleTogglePlayback();
      }
      return;
    }
    if (sectionRepeatMode === 'once') {
      if (pendingSectionRepeat) { setPendingSectionRepeat('hold'); return; }
      sequence.cancelNavigation();
      sequence.startRepeat('hold');
      return;
    }
    sequence.cancelNavigation();
    setPendingSectionRepeat(null);
    setLoopState(1);
  };
  const loopButtonLabel = sectionRepeatMode === 'once'
    ? 'Repetir esta sección una vez (toca para repetirla siempre)'
    : sectionRepeatMode === 'hold'
      ? 'Repitiendo esta sección (toca para repetir toda la canción)'
      : loopState === 1
        ? 'Repetir toda la canción (toca para apagar)'
        : loopState === 2
          ? 'Repetir seccion'
          : isFullSequence ? 'Repetir esta sección' : 'Loop apagado';
  const metronomeChipOn = isFullSequence ? (sequence.clickAvailable && !sequence.clickMuted) : isMetronomeOn;
  const sequenceNavigationLabel = (() => {
    if (!isFullSequence) return '';
    if (sequence.aligningOriginal) return 'Ajustando el Original a la secuencia…';
    const { repeat, preparation } = sequence.sectionJump;
    if (pendingSectionRepeat) return 'Preparando repetición…';
    if (!repeat) return '';
    const marker = currentSongMarkers.find((item) => Math.abs(item.startSec - repeat.section.startTime) < 0.01);
    const name = currentSections[marker?.sectionIndex]?.name || repeat.section.name;
    if (preparation === 'preparing') return `Preparando ${name}…`;
    return repeat.mode === 'once' ? `${name}: una vez más` : `Repitiendo ${name} · ∞`;
  })();
  const voiceFollowerStatusLabel = voiceFollowerStatus === 'starting'
    ? 'Preparando micrófono…'
    : voiceFollowerStatus === 'listening'
      ? voiceMatch
        ? `${currentSections[voiceMatch.sectionIndex]?.name || 'Siguiendo'} · ${voiceMatch.display}`
        : `Escuchando${voiceFollowerLocale ? ` · ${voiceFollowerLocale}` : ''}`
      : voiceFollowerStatus === 'error'
        ? 'Necesita atención'
        : voiceFollowerStatus === 'unavailable'
          ? 'Navegador no compatible'
          : 'Resalta la letra mientras cantas';
  return (
    <div className="ensayo-mobile-shell relative flex h-screen w-full flex-col overflow-hidden bg-white text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <audio
        key={`${currentSongKey}-${selectedPlaybackSourceId}-${processedActivePlaybackUrl || activePlaybackUrl || 'no-audio'}`}
        ref={audioRef}
        src={!shouldUseRehearsalMix && !isFullSequence && hasAudio ? (processedActivePlaybackUrl || activePlaybackUrl) || undefined : undefined}
        crossOrigin="anonymous"
        preload="auto"
        playsInline
        onLoadedMetadata={(event) => syncAudioMetrics(event.currentTarget)}
        onLoadedData={(event) => syncAudioMetrics(event.currentTarget)}
        onDurationChange={(event) => syncAudioMetrics(event.currentTarget)}
        onCanPlay={(event) => syncAudioMetrics(event.currentTarget)}
        onTimeUpdate={(event) => {
          const nextTime = Number.isFinite(event.currentTarget.currentTime) ? event.currentTarget.currentTime : 0;
          setAudioCurrentTime(nextTime);
          syncGuideCueTracks(nextTime);
        }}
        onPlay={(event) => {
          setIsPlaying(true);
          void playGuideCueTracks(event.currentTarget.currentTime || audioCurrentTime);
          scheduleGuideCueResync();
          void rephaseMetronomeAtTransportTime(
            event.currentTarget.currentTime || audioCurrentTime,
          );
        }}
        onPause={() => {
          setIsPlaying(false);
          pauseGuideCueTracks();
        }}
        onEnded={async () => {
          if (loopState === 1 && audioRef.current) {
            audioRef.current.currentTime = 0;
            setAudioCurrentTime(0);
            syncGuideCueTracks(0, { force: true });
            try {
              await audioRef.current.play();
              await playGuideCueTracks(0);
              return;
            } catch (_error) {
              // keep regular ended fallback
            }
          }
          setIsPlaying(false);
          pauseGuideCueTracks();
          const finalTime = Number.isFinite(audioRef.current?.duration) ? audioRef.current.duration : 0;
          setAudioCurrentTime(finalTime || 0);
        }}
        onError={() => {
          setIsPlaying(false);
          setAudioReady(false);
          setAudioDuration(0);
          setAudioLoadError('No se pudo cargar el audio. Pulsa reproducir para reintentar.');
        }}
      />
      {!shouldUseRehearsalMix && hasGuideCueSources && processedGuideCueSources.map((source, index) => (
        <audio
          key={`${currentSongKey}-${source.id}-${source.playbackUrl || source.url}`}
          ref={(element) => {
            guideCueAudioRefs.current[index] = element;
          }}
          src={source.playbackUrl || source.url}
          crossOrigin="anonymous"
          preload="auto"
          playsInline
        />
      ))}
      {personalSettingsToast && (
        <div
          className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[80] flex justify-center px-4"
          aria-live="polite"
        >
          <div className="max-w-[min(92vw,28rem)] rounded-2xl border border-zinc-200/85 bg-white/96 px-5 py-3.5 text-center text-base font-black leading-snug text-zinc-800 shadow-[0_18px_60px_rgba(15,23,42,0.18)] backdrop-blur-xl sm:text-[17px] dark:border-white/10 dark:bg-zinc-950/96 dark:text-zinc-100">
            <div>{personalSettingsToast.title}</div>
            {personalSettingsToast.detail && (
              <div className="mt-1.5 text-sm font-extrabold leading-tight text-brand sm:text-[15px] dark:text-brand-light">
                {personalSettingsToast.detail}
              </div>
            )}
          </div>
        </div>
      )}
      <header
        ref={headerRef}
        className={`absolute inset-x-0 top-0 z-30 border-b border-zinc-900/[0.08] bg-white/90 backdrop-blur-xl dark:border-white/[0.08] dark:bg-black/85 transition-transform duration-300 ${headerHidden ? '-translate-y-full' : 'translate-y-0'
          }`}
      >
        <div
          className="ensayo-header-top flex items-center justify-between gap-3 pb-1 pt-[calc(env(safe-area-inset-top)+0.45rem)]"
          style={{
            paddingLeft: 'calc(env(safe-area-inset-left) + 0.75rem)',
            paddingRight: 'calc(env(safe-area-inset-right) + 0.75rem)',
          }}
        >
          <button
            type="button"
            onClick={leavingMapEditor(handleGoBack)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-900/[0.06] text-zinc-900 transition-colors hover:bg-zinc-900/[0.1] dark:bg-white/[0.1] dark:text-zinc-50 dark:hover:bg-white/[0.16]"
            aria-label="Volver"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2.4} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="ensayo-header-title truncate font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
              {titleLine}
            </p>
            {shouldRotateHeaderMeta && (
              <p className="ensayo-header-artist truncate text-zinc-500 dark:text-zinc-400">
                {artistLine}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* Sync mode moved to the Opciones sheet; previous/next song to the Ensayo sheet. */}
            {syncRole !== 'local' && (
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${syncRole === 'director' ? 'bg-brand text-white' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'}`} title={syncRole === 'director' ? 'Modo Director (Enviando)' : 'Modo Músico (Recibiendo)'}>
                {syncRole === 'director' ? <Radio className="h-4.5 w-4.5 animate-pulse" /> : <RadioReceiver className="h-4.5 w-4.5" />}
              </span>
            )}
            {originalSongKey !== '-' && (
              <button
                type="button"
                onClick={() => setShowOptionsMenu(true)}
                className="ensayo-control-chip flex h-10 min-w-10 shrink-0 flex-col items-center justify-center rounded-full px-2.5 bg-zinc-900/[0.06] text-zinc-900 transition-colors hover:bg-zinc-900/[0.1] dark:bg-white/[0.1] dark:text-zinc-50 dark:hover:bg-white/[0.16]"
                aria-label={`Tono ${showChord(currentSongDisplayKey)}${capoFret ? `, capo ${capoFret}` : ''}`}
              >
                <span className="text-sm font-black leading-none">{showChord(currentSongDisplayKey)}</span>
                <span className="mt-0.5 text-[9px] font-medium leading-none text-zinc-500 dark:text-zinc-400">{capoFret ? `Capo ${capoFret}` : 'Tono'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleMetronome}
              disabled={(isFullSequence ? !sequence.clickAvailable : !currentSongBpm) || isPlaybackSeekPending}
              className={`ensayo-control-chip ensayo-bpm-chip relative inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-900/[0.06] text-zinc-900 transition-colors dark:bg-white/[0.1] dark:text-zinc-50 ${currentSongBpm
                && !isPlaybackSeekPending
                ? 'hover:bg-zinc-900/[0.1] dark:hover:bg-white/[0.16]'
                : 'cursor-not-allowed text-zinc-400 dark:text-zinc-500'
                } ${metronomeChipOn && !isPlaybackSeekPending ? 'beat-active' : ''}`}
              style={metronomeChipOn && currentSongBpm && !isPlaybackSeekPending ? { '--bpm-duration': `${60 / currentSongBpm}s` } : undefined}
              aria-label={isFullSequence
                ? (metronomeChipOn ? `Silenciar el click (${currentSongBpm} BPM)` : `Activar el click (${currentSongBpm || 0} BPM)`)
                : (isMetronomeOn ? `Detener metr\u00F3nomo ${currentSongBpm} BPM` : `Activar metr\u00F3nomo ${currentSongBpm || 0} BPM`)}
              title={currentSongBpm ? `${currentSongBpm} BPM` : 'Sin BPM'}
            >
              <span className={`relative z-[1] font-black leading-none ${String(currentSongBpm || '--').length > 2 ? 'text-[11px]' : 'text-sm'}`}>
                {currentSongBpm || '--'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInkConfirmClear(false);
                if (!inkMode) setInkTool('pen');
                setInkMode((previous) => !previous);
              }}
              className={`ensayo-control-chip relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${inkMode
                ? 'bg-brand text-white shadow-[0_6px_16px_rgba(59,130,246,0.35)]'
                : 'bg-zinc-900/[0.06] text-zinc-900 hover:bg-zinc-900/[0.1] dark:bg-white/[0.1] dark:text-zinc-50 dark:hover:bg-white/[0.16]'}`}
              aria-label={inkMode ? 'Dejar de anotar' : 'Anotar en la hoja'}
              aria-pressed={inkMode}
              title={inkMode ? 'Dejar de anotar' : 'Anotar'}
            >
              <PenLine className="h-4.5 w-4.5" />
              {!inkMode && inkStrokeCount > 0 && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-brand ring-2 ring-white dark:ring-zinc-950" aria-hidden="true" />
              )}
            </button>
            <button type="button" hidden data-tutorial-help="CAN" data-tutorial-label="la canción" aria-label="Ver tutoriales de la canción" className="tutorial-help-btn !h-10 !w-10 !rounded-full">?</button>
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowOptionsMenu((prev) => !prev)}
                className={`ensayo-control-chip flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-900/[0.06] text-zinc-900 transition-colors hover:bg-zinc-900/[0.1] dark:bg-white/[0.1] dark:text-zinc-50 dark:hover:bg-white/[0.16] ${showOptionsMenu ? 'ring-2 ring-brand/25' : ''
                  }`}
                aria-label="Opciones de ensayo"
                aria-expanded={showOptionsMenu}
                title="Opciones"
              >
                <MoreHorizontal className="h-4.5 w-4.5" />
              </button>
              <EnsayoSheet open={showOptionsMenu} title="Opciones" onClose={() => setShowOptionsMenu(false)} panelRef={optionsMenuRef} desktopWidth="md:max-w-4xl">
                <div className="ensayo-options-sheet mx-auto flex max-w-xl flex-col gap-4 rounded-2xl bg-white p-3 dark:bg-zinc-800/80 md:block md:max-w-none md:columns-2 md:gap-10 md:rounded-[1.35rem] md:p-6 md:[&>*]:mb-6 md:[&>*]:break-inside-avoid">
                  {/* Tono */}
                  {originalSongKey !== '-' && (
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2 px-1">
                        <p className="text-[0.72rem] font-black uppercase tracking-[0.28em] text-zinc-500 dark:text-zinc-400">
                          Tonalidad
                        </p>
                        <span className="rounded-full border border-zinc-200/80 bg-zinc-100/80 px-2 py-1 text-[0.72rem] font-black leading-none text-zinc-700 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200">
                          {showChord(currentSongDisplayKey)}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {transposeKeyOptions.map((option, optionIndex) => {
                          const active = option.steps === transposeSteps || (option.steps === 6 && transposeSteps === -6);
                          const original = option.steps === 0;
                          return (
                            <button
                              key={`transpose-option-${option.steps}-${optionIndex}`}
                              type="button"
                              onClick={() => setTransposeSteps(option.steps)}
                              className={`flex min-h-[3.15rem] flex-col items-center justify-center rounded-[0.85rem] border px-1.5 py-2 text-center text-sm font-black leading-none transition-all ${active
                                ? 'border-brand bg-brand text-white shadow-[0_8px_20px_rgba(59,130,246,0.32)]'
                                : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-50 dark:hover:bg-zinc-800'
                                }`}
                              aria-pressed={active}
                              aria-label={`${showChord(option.label)}${original ? (eventKeySemitones ? ', tono del evento' : ', tono original') : ''}`}
                              title={original ? (eventKeySemitones ? 'Tono del evento' : 'Tono original') : undefined}
                            >
                              <span>{showChord(option.label)}</span>
                              {original && (
                                <span className={`mt-1 text-[0.48rem] font-black uppercase tracking-[0.08em] ${active
                                  ? 'text-white/80'
                                  : 'text-amber-600 dark:text-amber-300'
                                  }`}>
                                  {eventKeySemitones ? 'Evento' : 'Orig'}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {canEditSongMap && onSaveSongMap && sourceSections.length > 0 && (
                    <button
                      type="button"
                      onClick={openMapEditor}
                      className="flex w-full items-center gap-3 rounded-[1rem] border border-zinc-200 bg-white px-4 py-3.5 text-left text-zinc-900 transition-colors hover:border-brand/35 hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-50 dark:hover:bg-zinc-800"
                    >
                      <ListMusic className="h-5 w-5 shrink-0 text-action" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-black leading-tight">Editar mapa</span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-zinc-500 dark:text-zinc-400">
                          {songMapOutdated
                            ? 'La letra cambió y el mapa guardado ya no coincide: hazlo de nuevo.'
                            : savedSongMap ? 'Esta canción tiene un mapa propio aquí.' : 'Quita o agrega secciones y sube el tono de una.'}
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-zinc-400 dark:text-zinc-500" />
                    </button>
                  )}
                  {sequence.eventKeyNotApplied && (
                    <p className="px-1 text-xs font-semibold text-amber-600 dark:text-amber-300">
                      La secuencia todavía suena en el tono original: el tono del evento no está listo para estas pistas.
                    </p>
                  )}
                  {/* Tipo de cifrado */}
                  <EnsayoDropdown
                    label="Tipo de cifrado"
                    value={chartMode}
                    options={CHART_MODES}
                    onChange={setChartMode}
                    renderIcon={(id) => <ChartModeIcon mode={id} />}
                  />
                  {/* Visualización de acordes */}
                  <EnsayoDropdown
                    label="Visualización de acordes"
                    value={chordNotation}
                    options={CHORD_NOTATIONS}
                    onChange={setChordNotation}
                    renderIcon={(id) => <NotationIcon id={id} />}
                    note={notationKeyMissing ? (
                      <p className="mt-1.5 px-1 text-xs font-semibold text-amber-600 dark:text-amber-300">
                        Esta canción no tiene tono: los acordes se ven como están.
                      </p>
                    ) : null}
                  />
                  {/* Alteraciones */}
                  <div>
                    <p className="mb-2 px-1 text-[0.72rem] font-black uppercase tracking-[0.28em] text-zinc-500 dark:text-zinc-400">
                      Ver acordes en
                    </p>
                    <div role="radiogroup" aria-label="Ver acordes en" className="grid grid-cols-3 gap-1.5">
                      {CHORD_SPELLINGS.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={chordSpelling === option.id}
                          aria-label={option.id === 'sharp' ? 'Sostenidos' : option.id === 'flat' ? 'Bemoles' : 'Como está escrito'}
                          data-chord-spelling={option.id}
                          onClick={() => setChordSpelling(option.id)}
                          className={`min-h-11 rounded-[0.85rem] border px-1 font-black transition-colors ${option.id === 'written' ? 'text-[0.8rem]' : 'text-[1.15rem]'} ${chordSpelling === option.id
                            ? 'border-brand bg-brand text-white'
                            : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-100 dark:hover:bg-white/[0.08]'}`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Tamaño */}
                  {originalSongKey !== '-' && songChordTokens.length > 0 && (
                    <div>
                      <div className="mb-2 flex items-start justify-between gap-2 px-1">
                        <div className="min-w-0">
                          <p className="text-[0.72rem] font-black uppercase tracking-[0.28em] text-zinc-500 dark:text-zinc-400">
                            Capo
                          </p>
                          <p className="mt-1 text-[0.68rem] font-semibold leading-tight text-zinc-500 dark:text-zinc-400">
                            {capoFret > 0
                              ? `Suena ${showChord(currentSongDisplayKey)} · Tocas ${showChord(capoShapeKey)}`
                              : `Sin capo · Tocas ${showChord(currentSongDisplayKey)}`}
                          </p>
                        </div>
                        {recommendedCapoOption && (
                          <span className="shrink-0 rounded-full border border-amber-300/70 bg-amber-400/12 px-2 py-1 text-[0.62rem] font-black uppercase tracking-[0.12em] text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/12 dark:text-amber-200">
                            Sug {recommendedCapoOption.fret}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {capoOptions.map((option) => {
                          const active = option.fret === capoFret;
                          const suggested = option.fret > 0 && option.fret === recommendedCapoOption?.fret;
                          return (
                            <button
                              key={`capo-option-${option.fret}`}
                              type="button"
                              onClick={() => setCapoFret(option.fret)}
                              className={`relative flex min-h-[3.7rem] flex-col items-start justify-between rounded-[0.95rem] border px-2.5 py-2 text-left transition-all ${active
                                ? 'border-brand bg-brand text-white shadow-[0_8px_20px_rgba(59,130,246,0.32)]'
                                : suggested
                                  ? 'border-amber-300/70 bg-amber-400/10 text-zinc-900 shadow-[0_8px_18px_rgba(245,158,11,0.16)] dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-zinc-50'
                                  : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-50 dark:hover:bg-zinc-800'
                                }`}
                              aria-pressed={active}
                              title={option.fret === 0 ? 'Sin capo' : `Capo ${option.fret}`}
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <span className={`text-[0.62rem] font-black uppercase tracking-[0.18em] ${active ? 'text-white/80' : 'text-zinc-500 dark:text-zinc-400'}`}>
                                  {option.fret === 0 ? 'Off' : `C${option.fret}`}
                                </span>
                                {suggested && !active && (
                                  <span className="rounded-full bg-amber-500/14 px-1.5 py-0.5 text-[0.5rem] font-black uppercase tracking-[0.08em] text-amber-700 dark:text-amber-200">
                                    Sug
                                  </span>
                                )}
                              </div>
                              <span className={`text-lg font-black leading-none ${active ? 'text-white' : ''}`}>
                                {showChord(option.shapeKey)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowOptionsMenu(false);
                        setChordLibraryInstrument('guitar');
                        setShowChordLibrary(true);
                      }}
                      disabled={currentChordLibrary.length === 0}
                      className={`flex w-full items-center justify-between gap-3 rounded-[1rem] border px-4 py-4.5 text-left transition-all ${currentChordLibrary.length > 0
                        ? 'border-zinc-200 bg-white text-zinc-900 hover:border-brand/35 hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-50 dark:hover:bg-zinc-800'
                        : 'cursor-not-allowed border-zinc-200/70 bg-zinc-50 text-zinc-400 dark:border-white/10 dark:bg-zinc-900/60 dark:text-zinc-500'
                        }`}
                    >
                      <span className="min-w-0">
                        <span className="block text-base font-black leading-tight">
                          Ver acordes
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-zinc-400 dark:text-zinc-500" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleTapChordPreview}
                      disabled={currentChordLibrary.length === 0}
                      className={`flex w-full items-center justify-between gap-3 rounded-[1rem] border px-4 py-3.5 text-left transition-all ${currentChordLibrary.length === 0
                        ? 'cursor-not-allowed border-zinc-200/70 bg-zinc-50 text-zinc-400 dark:border-white/10 dark:bg-zinc-900/60 dark:text-zinc-500'
                        : tapChordPreviewEnabled
                          ? 'border-brand/35 bg-brand/10 text-brand dark:border-brand/45 dark:bg-brand/15'
                          : 'border-zinc-200 bg-white text-zinc-900 hover:border-brand/35 hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-50 dark:hover:bg-zinc-800'
                        }`}
                      aria-pressed={tapChordPreviewEnabled}
                    >
                      <span className="min-w-0">
                        <span className="block text-base font-black leading-tight">
                          Mostrar al tocar
                        </span>
                      </span>
                      <span className={`shrink-0 text-[0.62rem] font-black uppercase tracking-[0.16em] ${tapChordPreviewEnabled ? 'text-brand' : 'text-zinc-400 dark:text-zinc-500'}`}>
                        {tapChordPreviewEnabled ? 'Activo' : 'Off'}
                      </span>
                    </button>
                    {/* Only needed while "Mostrar al tocar" is on. */}
                    {tapChordPreviewEnabled && (
                    <div className={`grid grid-cols-2 gap-1 rounded-[0.85rem] bg-zinc-100 p-1 dark:bg-zinc-900 ${currentChordLibrary.length === 0 ? 'opacity-50' : ''}`}>
                      {[
                        ['guitar', 'Guitarra'],
                        ['piano', 'Piano'],
                      ].map(([instrument, label]) => {
                        const active = tapChordPreviewEnabled && tapChordPreviewInstrument === instrument;
                        return (
                          <button
                            key={`tap-preview-${instrument}`}
                            type="button"
                            onClick={() => selectTapChordPreviewInstrument(instrument)}
                            disabled={currentChordLibrary.length === 0}
                            className={`rounded-[0.68rem] px-2 py-2 text-sm font-black transition-all ${active
                              ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                              : 'text-zinc-500 hover:text-zinc-800 disabled:cursor-not-allowed dark:text-zinc-400 dark:hover:text-zinc-200'
                              }`}
                            aria-pressed={active}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    )}
                  </div>
                  <div className={`rounded-[1rem] border p-1 transition-colors ${voiceFollowerEnabled
                    ? 'border-sky-200/70 bg-sky-50/35 dark:border-sky-300/20 dark:bg-sky-400/5'
                    : voiceFollowerStatus === 'error'
                      ? 'border-red-300/70 bg-red-50/80 dark:border-red-400/30 dark:bg-red-400/8'
                      : 'border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900'
                    }`}>
                    <button
                      type="button"
                      onClick={() => void handleToggleVoiceFollower()}
                      disabled={voiceFollowerStatus === 'starting' || voiceFollowerStatus === 'unavailable'}
                      className="flex min-h-14 w-full items-center gap-3 rounded-[0.8rem] px-2.5 py-2 text-left transition-colors hover:bg-black/[0.025] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 disabled:cursor-not-allowed disabled:opacity-65 dark:hover:bg-white/[0.035]"
                      aria-pressed={voiceFollowerEnabled}
                      aria-describedby="voice-follower-status"
                    >
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${voiceFollowerEnabled
                        ? 'bg-sky-100/75 text-sky-700 dark:bg-sky-300/12 dark:text-sky-200'
                        : voiceFollowerStatus === 'error'
                          ? 'bg-red-100 text-red-600 dark:bg-red-400/15 dark:text-red-300'
                          : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                        }`}>
                        {voiceFollowerStatus === 'starting' ? (
                          <LoaderCircle className="h-5 w-5 animate-spin" />
                        ) : voiceFollowerStatus === 'error' || voiceFollowerStatus === 'unavailable' ? (
                          <MicOff className="h-5 w-5" />
                        ) : (
                          <Mic className={`h-5 w-5 ${voiceFollowerEnabled ? 'animate-pulse' : ''}`} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-black leading-tight text-zinc-950 dark:text-zinc-50">
                          Seguir voz
                        </span>
                        <span
                          id="voice-follower-status"
                          className={`mt-0.5 block truncate text-[0.68rem] font-semibold leading-tight ${voiceFollowerStatus === 'error'
                            ? 'text-red-600 dark:text-red-300'
                            : voiceFollowerEnabled
                              ? 'text-sky-700 dark:text-sky-200'
                              : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          aria-live="polite"
                        >
                          {voiceFollowerStatusLabel}
                        </span>
                      </span>
                      <span
                        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${voiceFollowerEnabled
                          ? 'bg-sky-300/80 dark:bg-sky-400/65'
                          : 'bg-zinc-300 dark:bg-zinc-700'
                          }`}
                        aria-hidden="true"
                      >
                        <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${voiceFollowerEnabled
                          ? 'translate-x-5'
                          : 'translate-x-1'
                          }`} />
                      </span>
                    </button>
                    {voiceFollowerError && voiceFollowerStatus === 'error' && (
                      <p className="px-3 pb-2 pt-1 text-[0.68rem] font-semibold leading-snug text-red-600 dark:text-red-300" role="alert">
                        {voiceFollowerError}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="mb-2 px-1 text-[0.72rem] font-black uppercase tracking-[0.28em] text-zinc-500 dark:text-zinc-400">
                      Tamaño de texto
                    </p>
                    <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Tamaño de texto">
                      {FONT_SCALE_SEQUENCE.map((size) => {
                        const active = fontScale === size;
                        return (
                          <button
                            key={size}
                            type="button"
                            onClick={() => setFontScale(size)}
                            className={`flex h-14 items-center justify-center rounded-[1rem] font-black leading-none transition-all ${size === 'normal' ? 'text-base' : size === 'grande' ? 'text-xl' : 'text-[1.75rem]'
                              } ${active
                                ? 'bg-brand text-white shadow-[0_8px_20px_rgba(59,130,246,0.32)]'
                                : 'bg-zinc-100 text-zinc-900 ring-1 ring-inset ring-zinc-200/70 hover:bg-zinc-200/60 dark:bg-white/[0.06] dark:text-zinc-50 dark:ring-white/[0.06] dark:hover:bg-white/[0.1]'
                              }`}
                            role="radio"
                            aria-checked={active}
                            aria-label={size === 'normal' ? 'Normal' : size === 'grande' ? 'Grande' : 'Enorme'}
                            title={size === 'normal' ? 'Normal' : size === 'grande' ? 'Grande' : 'Enorme'}
                          >
                            A
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                {screenSize.atril && (
                  <SheetSection title="Vista en pantalla grande" note={stageLayout === 'atril' ? 'Dos páginas del alto de la pantalla; la página pasa sola antes de que cambie la sección.' : 'Una sola columna en el orden de la canción, con letra grande para leer de lejos.'}>
                    <SheetSegmented
                      label="Vista en pantalla grande"
                      value={stageLayout}
                      onChange={(value) => setStageLayout(value)}
                      options={[
                        { value: 'columna', label: 'Columna grande' },
                        { value: 'atril', label: 'Atril (2 páginas)' },
                      ]}
                    />
                  </SheetSection>
                )}
                <SheetSection title="Sincronización con el director" note={syncRole === 'local' ? 'Ensayas por tu cuenta.' : syncRole === 'director' ? 'Tu equipo envía la sección a los músicos.' : 'Sigues la sección que envía el director.'}>
                  <SheetSegmented
                    label="Sincronización"
                    value={syncRole}
                    onChange={(value) => setSyncRole(value)}
                    options={[
                      { value: 'local', label: 'Solo yo' },
                      { value: 'director', label: 'Director', icon: <Radio className="h-3.5 w-3.5" /> },
                      { value: 'musico', label: 'Músico', icon: <RadioReceiver className="h-3.5 w-3.5" /> },
                    ]}
                  />
                </SheetSection>
              </EnsayoSheet>
            </div>
          </div>
        </div>
        <div
          className="ensayo-section-map px-3 pb-2"
          style={{
            paddingLeft: 'calc(env(safe-area-inset-left) + 0.75rem)',
            paddingRight: 'calc(env(safe-area-inset-right) + 0.75rem)',
          }}
        >
          <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {currentSections.map((section, index) => {
              const active = index === activeSectionIndex;
              const upcoming = index === upcomingSectionIndex;
              const visual = sectionMapItems[index] || SECTION_VISUALS.default;
              return (
                <button
                  key={`${currentSong.id || 'song'}-${section.name}-${index}`}
                  type="button"
                  onClick={() => selectSection(index, { seekAudio: !isEditingMap, scrollBehavior: 'smooth' })}
                  disabled={isPlaybackSeekPending}
                  className="ensayo-section-chip shrink-0 rounded-full px-2 text-[12px] font-semibold transition-all disabled:cursor-wait disabled:opacity-55"
                  style={{
                    minWidth: '2.45rem',
                    height: '2.2rem',
                    backgroundColor: active ? toRgba(visual.rgb, 1) : toRgba(visual.rgb, 0.12),
                    color: active ? '#fff' : toRgba(visual.rgb, 1),
                    boxShadow: upcoming && !active ? `inset 0 0 0 1.5px ${toRgba(visual.rgb, 0.7)}` : 'none',
                  }}
                  title={section.name}
                  aria-label={`Ir a ${section.name}`}
                >
                  {visual.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </header>
      <main
        ref={scrollRef}
        className={`ensayo-main-scroll min-h-0 flex-1 overflow-y-auto pb-24 transition-[padding-top] duration-300 ${setlistSidebarActive ? 'pl-[19.5rem] 2xl:pl-[22.5rem]' : ''}`}
        style={{
          paddingTop: `${currentHeaderOffset + (isLandscapeCompact ? 4 : 8) + (isEditingMap ? 60 : 0)}px`,
          paddingLeft: setlistSidebarActive ? undefined : 'calc(env(safe-area-inset-left) + 0.75rem)',
          paddingRight: 'calc(env(safe-area-inset-right) + 0.75rem)',
          // Room for the floating bar.
          paddingBottom: `calc(env(safe-area-inset-bottom) + ${fullSequenceAvailable && !setlistSidebarActive ? '10rem' : '7.5rem'})`,
        }}
      >
        <div
          ref={atrilRef}
          className={atrilActive ? 'ensayo-sections-layout ensayo-atril relative mx-auto max-w-[110rem] overflow-hidden' : `ensayo-sections-layout mx-auto ${wideColumnActive ? 'max-w-[66rem] 2xl:max-w-[78rem]' : 'max-w-3xl'}`}
          style={atrilActive ? { height: atrilHeight || undefined, columnCount: 2, columnGap: '3rem', columnFill: 'auto', paddingTop: '1rem' } : undefined}
        >
          {isEditingMap && (
            <button
              type="button"
              onClick={() => setSongMapSheet({ kind: 'add', index: -1 })}
              className="mb-2 mt-1 flex min-h-11 w-full items-center justify-center gap-2 rounded-[1.15rem] border border-dashed border-zinc-300 text-[15px] font-semibold text-zinc-600 transition-colors hover:bg-zinc-900/[0.04] dark:border-white/20 dark:text-zinc-300 dark:hover:bg-white/[0.05]"
            >
              <Plus className="h-4.5 w-4.5" /> Agregar al principio
            </button>
          )}
          {currentSections.map((section, sectionIndex) => {
            const isCollapsed = false;
            const isActiveSection = sectionIndex === activeSectionIndex;
            const isUpcomingSection = sectionIndex === upcomingSectionIndex;
            const isDimmedSection = !isEditingMap && isPlaying && !isActiveSection && !isUpcomingSection;
            const visual = sectionMapItems[sectionIndex] || SECTION_VISUALS.default;
            return (
              <ChordNotationContext.Provider key={`${currentSongKey}-${section.name}-${section.mapEntryId || sectionIndex}`} value={notateChordIn(section.semitones)}>
              <details
                ref={(node) => {
                  sectionRefs.current[sectionIndex] = node;
                }}
                open={!isCollapsed}
                // align-top: Safari places the baseline of a two-column section as if it were
                // one column, and would leave that height empty below it.
                className={`ensayo-section-block relative inline-block w-full align-top break-inside-avoid-column self-start overflow-visible rounded-[1.15rem] px-3 pb-3 pt-2.5 transition-all ${sectionIndex === 0 ? 'mt-1 mb-2 xl:mb-3' : 'mb-2 xl:mb-3'
                  } duration-500 ${isDimmedSection ? 'opacity-40' : 'opacity-100'}`}
                style={isEditingMap ? {
                  boxShadow: `inset 0 0 0 1.5px ${toRgba(visual.rgb, 0.45)}`,
                } : isActiveSection ? {
                  backgroundColor: toRgba(visual.rgb, 0.08),
                } : undefined}
                onClick={(event) => {
                  if (isEditingMap || event.target.closest('summary')) return;
                  const lineNode = event.target.closest('[data-voice-line-index]');
                  const selectedLineIndex = Number(lineNode?.dataset?.voiceLineIndex);
                  selectSection(sectionIndex, {
                    seekAudio: true,
                    scrollBehavior: 'smooth',
                    lineIndex: Number.isInteger(selectedLineIndex) ? selectedLineIndex : 0,
                  });
                }}
              >
                <summary
                  className="relative z-10 mb-1 flex cursor-pointer list-none items-center justify-between gap-2 text-left marker:hidden [&::-webkit-details-marker]:hidden"
                  aria-expanded={!isCollapsed}
                  onClick={(event) => {
                    event.preventDefault();
                    if (isEditingMap) return;
                    selectSection(sectionIndex, { seekAudio: true, scrollBehavior: 'smooth' });
                  }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className="flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: isActiveSection ? toRgba(visual.rgb, 1) : toRgba(visual.rgb, 0.12),
                        color: isActiveSection ? '#fff' : toRgba(visual.rgb, 1),
                      }}
                    >
                      {visual.shortLabel}
                    </span>
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <h2
                        className={`truncate font-semibold ${fontPreset.section}`}
                        style={{
                          color: toRgba(visual.rgb, 1),
                        }}
                      >
                        {section.name}
                      </h2>
                      {!isEditingMap && (section.keyChanges || (sectionIndex === 0 && section.semitones !== 0)) && sectionKeyLabel(0) && (
                        <span className="shrink-0 rounded-full bg-action px-2 py-0.5 text-[12px] font-bold text-white">
                          Tono {sectionKeyLabel(section.semitones)}
                        </span>
                      )}
                      {isUpcomingSection && !isEditingMap && (
                        <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: toRgba(visual.rgb, 0.14), color: toRgba(visual.rgb, 1) }}>
                          Sigue
                        </span>
                      )}
                    </div>
                  </div>
                  {isEditingMap && (
                    <SongMapSectionControls
                      name={section.name}
                      keyLabel={sectionKeyLabel(section.semitones)}
                      changed={section.semitones !== 0}
                      canRemove={songMapEntries.length > 1}
                      canAdd={songMapEntries.length < SONG_MAP_LIMIT}
                      onKey={() => setSongMapSheet({ kind: 'key', index: sectionIndex })}
                      onRemove={() => setSongMapDraft(removeSongMapEntry(songMapDraft, sectionIndex))}
                      onAdd={() => setSongMapSheet({ kind: 'add', index: sectionIndex })}
                    />
                  )}
                  {section.note && !isEditingMap && (
                    <span className="min-w-0 max-w-[12rem] truncate text-[13px] text-zinc-500 dark:text-zinc-400">
                      {section.note}
                    </span>
                  )}
                </summary>
                {!isCollapsed && chartMode !== 'map' && (
                  <div data-section-body className="space-y-1.5 pt-2">
                    {section.lines.map((line, lineIndex) => {
                      let renderedLine = buildChordOverlayLine(line);
                      if (chartMode === 'lyrics') {
                        if (renderedLine.mode === 'instrumental') return null;
                        if (renderedLine.mode === 'overlay') {
                          renderedLine = { mode: 'plain', text: String(line || '').replace(/\{[^}]+\}/g, '').replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim() };
                        }
                      } else if (chartMode === 'chordsOnly') {
                        if (renderedLine.mode === 'plain') return null;
                        if (renderedLine.mode === 'overlay') {
                          renderedLine = {
                            mode: 'instrumental',
                            chords: renderedLine.wordGroups.flatMap((token) => (
                              token.type === 'chord-only' ? [token.name] : (token.chords || []).map((chord) => chord.name)
                            )).filter(Boolean),
                          };
                        }
                      }
                      const isVoiceLine = Boolean(
                        voiceFollowerEnabled &&
                        voiceMatch?.sectionIndex === sectionIndex &&
                        voiceMatch?.lineIndex === lineIndex
                      );
                      return (
                        <div
                          key={`${section.name}-${lineIndex}`}
                          ref={(node) => {
                            if (!lineRefs.current[sectionIndex]) lineRefs.current[sectionIndex] = [];
                            lineRefs.current[sectionIndex][lineIndex] = node;
                          }}
                          data-voice-line-index={lineIndex}
                          className={`grid break-inside-avoid rounded-lg px-1 py-0.5 transition-colors ${fontPreset.lineGap} ${isVoiceLine
                            ? 'bg-sky-100/30 dark:bg-sky-400/5'
                            : ''
                            }`}
                        >
                          {renderedLine.mode === 'plain' && (
                            <PlainVoiceLine
                              text={renderedLine.text}
                              fontPreset={fontPreset}
                              activeVoiceWordIndex={isVoiceLine ? voiceMatch.wordIndex : -1}
                              voiceActive={isVoiceLine}
                            />
                          )}
                          {renderedLine.mode === 'instrumental' && (
                            <div className="flex flex-row flex-wrap gap-x-6 gap-y-2">
                              {renderedLine.chords.map((chord, chordIndex) => (
                                tapChordPreviewEnabled ? (
                                  <ClickableChordToken
                                    key={`${section.name}-${lineIndex}-chord-${chordIndex}`}
                                    chord={chord}
                                    sizeClass={`font-mono ${fontPreset.chord}`}
                                    onChordPreview={handleChordPreviewOpen}
                                  />
                                ) : (
                                  <ChordDisplay
                                    key={`${section.name}-${lineIndex}-chord-${chordIndex}`}
                                    chord={chord}
                                    sizeClass={`font-mono ${fontPreset.chord}`}
                                  />
                                )
                              ))}
                            </div>
                          )}
                          {renderedLine.mode === 'overlay' && (
                            <ChordOverlayLine
                              renderedLine={renderedLine}
                              fontPreset={fontPreset}
                              lineKey={`${section.name}-${lineIndex}`}
                              interactiveChords={tapChordPreviewEnabled}
                              onChordPreview={handleChordPreviewOpen}
                              activeVoiceWordIndex={isVoiceLine ? voiceMatch.wordIndex : -1}
                              voiceActive={isVoiceLine}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {section.passingChords.length > 0 && chartMode !== 'lyrics' && (
                  <ChordNotationContext.Provider value={notateChordIn(section.passingToNext.semitones)}>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1">
                      <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-action">
                        <TrendingUp className={`h-4 w-4 ${section.passingToNext.semitones < section.semitones ? '-scale-y-100' : ''}`} aria-hidden="true" />
                        Paso a {sectionKeyLabel(section.passingToNext.semitones)}
                      </span>
                      {section.passingChords.map((chord, chordIndex) => (tapChordPreviewEnabled && !isEditingMap
                        ? <ClickableChordToken key={chordIndex} chord={chord} sizeClass={`font-mono ${fontPreset.chord}`} onChordPreview={handleChordPreviewOpen} />
                        : <ChordDisplay key={chordIndex} chord={chord} sizeClass={`font-mono ${fontPreset.chord}`} />))}
                    </div>
                  </ChordNotationContext.Provider>
                )}
                <SectionInkLayer
                  strokes={inkNotes[section.sourceIndex] || []}
                  active={inkMode}
                  tool={inkTool}
                  color={inkColor}
                  onAddStroke={(stroke) => addInkStroke(section.sourceIndex, sectionRefs.current[sectionIndex]?.dataset.columns === '2' ? { ...stroke, k: 2 } : stroke)}
                  onRemoveStrokes={(indexes) => removeInkStrokes(section.sourceIndex, indexes)}
                />
              </details>
              </ChordNotationContext.Provider>
            );
          })}
        </div>
        {currentSong?.references?.length > 0 && (
          <aside aria-label="Pasajes relacionados" className="mx-auto mt-6 flex max-w-3xl flex-wrap items-center justify-center gap-x-3 px-2 pb-2 text-[13px] leading-5 text-content-muted">
            <span>Pasajes relacionados</span>
            {currentSong.references.map((ref) => (
              <a key={ref} href={passageUrl(ref)} target="_blank" rel="noopener noreferrer"
                aria-label={`Leer ${ref} en Reina-Valera 1960 (nueva pestaña)`}
                className="inline-flex min-h-9 items-center font-medium text-action underline-offset-4 hover:underline">
                {ref}
              </a>
            ))}
          </aside>
        )}
      </main>
      {isEditingMap && (
        <SongMapToolbar
          top={currentHeaderOffset}
          dirty={songMapDirty}
          canReset={!isOriginalSongMap(songMapDraft, songMapBaseline)}
          saving={songMapSaving}
          error={songMapError}
          onCancel={closeMapEditor}
          onReset={() => setSongMapDraft(songMapBaseline)}
          onDone={() => void saveMapEditor()}
        />
      )}
      {isEditingMap && (
        <SongMapAddSheet
          open={songMapSheet?.kind === 'add'}
          place={songMapSheet?.index >= 0 ? `Se agrega después de «${songMapDraft[songMapSheet.index]?.name}».` : 'Se agrega al principio.'}
          sections={sourceSectionItems}
          onPick={addMapSection}
          onClose={() => setSongMapSheet(null)}
        />
      )}
      {songMapSheet?.kind === 'key' && isEditingMap && (
        <SongMapKeySheet
          open
          entry={songMapDraft[songMapSheet.index]}
          previous={songMapDraft[songMapSheet.index - 1] || null}
          next={songMapDraft[songMapSheet.index + 1] || null}
          steps={SECTION_KEY_STEPS}
          keyAt={sectionKeyLabel}
          chordsAt={(semitones, passing) => passingChordsIn(currentSongDisplayKey, semitones, passing).map(formatChordAccidentals)}
          toEnd={songMapSheet.toEnd ?? songMapToEnd(songMapDraft, songMapSheet.index)}
          hasAudio={hasAudio}
          onKey={(semitones) => {
            const toEnd = songMapSheet.toEnd ?? songMapToEnd(songMapDraft, songMapSheet.index);
            setSongMapSheet({ ...songMapSheet, toEnd });
            setSongMapDraft(setSongMapKey(songMapDraft, songMapSheet.index, { semitones, toEnd }));
          }}
          onScope={(toEnd) => {
            setSongMapSheet({ ...songMapSheet, toEnd });
            setSongMapDraft(setSongMapScope(songMapDraft, songMapSheet.index, toEnd));
          }}
          onPassing={(passing) => setSongMapDraft(setSongMapPassing(songMapDraft, songMapSheet.index, passing))}
          onNextPassing={(passing) => setSongMapDraft(setSongMapPassing(songMapDraft, songMapSheet.index + 1, passing))}
          onClose={() => setSongMapSheet(null)}
        />
      )}
      {inkMode && (
        <div
          role="toolbar"
          aria-label="Herramientas para anotar"
          className="fixed left-1/2 z-[70] flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-full sm:gap-1 border border-zinc-200 bg-white/95 p-1.5 shadow-[0_12px_32px_rgba(15,23,42,0.18)] backdrop-blur-xl [scrollbar-width:none] dark:border-white/10 dark:bg-zinc-900/95"
          style={{ top: currentHeaderOffset + 8 }}
        >
          {INK_COLORS.map((option) => {
            const active = inkTool === 'pen' && inkColor === option.value;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => { setInkTool('pen'); setInkColor(option.value); }}
                aria-label={`Lápiz ${option.label.toLowerCase()}`}
                aria-pressed={active}
                className={`flex h-9 w-9 shrink-0 sm:h-10 sm:w-10 items-center justify-center rounded-full transition-colors ${active ? 'bg-zinc-900/[0.08] dark:bg-white/[0.12]' : 'hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.06]'}`}
              >
                <span className="h-5 w-5 rounded-full" style={{ backgroundColor: option.value, boxShadow: active ? `0 0 0 2px #fff, 0 0 0 4px ${option.value}` : 'none' }} />
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setInkTool('highlight')}
            aria-label="Resaltador"
            aria-pressed={inkTool === 'highlight'}
            className={`flex h-9 w-9 shrink-0 sm:h-10 sm:w-10 items-center justify-center rounded-full transition-colors ${inkTool === 'highlight' ? 'bg-amber-300/40 text-amber-700 dark:text-amber-200' : 'text-zinc-600 hover:bg-zinc-900/[0.05] dark:text-zinc-300 dark:hover:bg-white/[0.06]'}`}
          >
            <Highlighter className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setInkTool('eraser')}
            aria-label="Borrador"
            aria-pressed={inkTool === 'eraser'}
            className={`flex h-9 w-9 shrink-0 sm:h-10 sm:w-10 items-center justify-center rounded-full transition-colors ${inkTool === 'eraser' ? 'bg-brand/15 text-brand' : 'text-zinc-600 hover:bg-zinc-900/[0.05] dark:text-zinc-300 dark:hover:bg-white/[0.06]'}`}
          >
            <Eraser className="h-5 w-5" />
          </button>
          <span className="mx-0.5 h-6 w-px shrink-0 bg-zinc-200 dark:bg-white/10" aria-hidden="true" />
          <button
            type="button"
            onClick={undoInk}
            disabled={inkHistory.length === 0}
            aria-label="Deshacer"
            className="flex h-9 w-9 shrink-0 sm:h-10 sm:w-10 items-center justify-center rounded-full text-zinc-600 transition-colors hover:bg-zinc-900/[0.05] disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-white/[0.06]"
          >
            <Undo2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={clearInk}
            disabled={inkStrokeCount === 0}
            aria-label={inkConfirmClear ? 'Toca otra vez para borrar todo' : 'Borrar todas las anotaciones'}
            className={`flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-full text-[0.78rem] sm:h-10 sm:min-w-10 ${inkConfirmClear ? 'px-2.5' : ''} font-black transition-colors disabled:opacity-30 ${inkConfirmClear ? 'bg-red-600 text-white' : 'text-zinc-600 hover:bg-zinc-900/[0.05] dark:text-zinc-300 dark:hover:bg-white/[0.06]'}`}
          >
            <Trash2 className="h-5 w-5" />
            {inkConfirmClear && <span>¿Borrar todo?</span>}
          </button>
          <button
            type="button"
            onClick={() => { setInkMode(false); setInkConfirmClear(false); }}
            aria-label="Listo, dejar de anotar"
            className="ml-0.5 flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand text-[0.85rem] font-black text-white transition-colors hover:bg-brand/90 sm:h-10 sm:w-auto sm:px-4"
          >
            <Check className="h-4 w-4" />
            <span className="hidden sm:inline">Listo</span>
          </button>
        </div>
      )}
      {setlistSidebarActive && (
        <nav
          aria-label="Canciones del ensayo"
          className="fixed left-3 z-20 flex w-[18rem] flex-col overflow-y-auto transition-[top] duration-300 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden 2xl:w-[21rem]"
          style={{ top: currentHeaderOffset + 12, maxHeight: `calc(100dvh - ${currentHeaderOffset + 12}px - env(safe-area-inset-bottom) - 7rem)` }}
        >
          <p className="px-3 pb-2 pt-1 text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">
            Canciones del ensayo
          </p>
          <ol>
            {setlistSongs.map((setlistSong, index) => {
              const isCurrent = setlistPosition?.index === index;
              return (
                <li key={setlistSong.id || index}>
                  <button
                    type="button"
                    onClick={() => { if (!isCurrent) leavingMapEditor(onOpenSetlistSong)(index); }}
                    aria-current={isCurrent ? 'true' : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${isCurrent ? 'bg-zinc-900/[0.06] dark:bg-white/[0.08]' : 'hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04]'}`}
                  >
                    <span className={`flex w-5 shrink-0 justify-center text-[13px] tabular-nums ${isCurrent ? 'font-semibold text-brand' : 'text-zinc-400 dark:text-zinc-500'}`}>
                      {isCurrent ? <Volume2 className="h-4 w-4" /> : index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[15px] ${isCurrent ? 'font-semibold text-brand' : 'font-medium text-zinc-800 dark:text-zinc-100'}`}>{setlistSong.title}</span>
                      {setlistSong.artist && <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{setlistSong.artist}</span>}
                    </span>
                    {setlistSong.keyLabel && (
                      <span className="shrink-0 text-xs text-zinc-400 dark:text-zinc-500">{setlistSong.keyLabel}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
          {fullSequenceAvailable && originalPlaybackSource && (
            <div className="mt-5 px-1">
              <p className="px-2 pb-2 text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">
                Audio{sequence.aligningOriginal ? <span className="font-normal"> · ajustando…</span> : null}
              </p>
              <SheetSegmented
                label="Audio"
                value={isFullSequence ? 'secuencia' : 'original'}
                onChange={handleAudioSourceChange}
                options={[
                  { value: 'secuencia', label: 'Secuencia' },
                  { value: 'original', label: 'Original', icon: <Disc3 className="h-3.5 w-3.5" /> },
                ]}
              />
            </div>
          )}
        </nav>
      )}
      {atrilActive && (
        <>
          <button type="button" onClick={() => showAtrilColumn(atrilLeftColumn - 2)} disabled={atrilLeftColumn <= 0} aria-label="Página anterior"
            className="fixed left-2 top-1/2 z-30 flex h-12 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-zinc-700 shadow disabled:opacity-0 dark:bg-zinc-900/80 dark:text-zinc-200">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => showAtrilColumn(atrilLeftColumn + 2)} aria-label="Página siguiente"
            className="fixed right-2 top-1/2 z-30 flex h-12 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-zinc-700 shadow dark:bg-zinc-900/80 dark:text-zinc-200">
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}
      {/* Bottom bar. Phones: a floating pill. Computers with the songs list:
          a full-width bar, transport under the list and the timeline under the lyrics. */}
      {(() => {
        const prevSectionButton = (
            <button
              type="button"
              onClick={() => selectSection(Math.max(0, activeSectionIndex - 1), { seekAudio: true })}
              disabled={isPlaybackSeekPending || activeSectionIndex <= 0}
              aria-label="Sección anterior"
              title="Sección anterior"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-600 transition-colors hover:bg-zinc-900/5 disabled:opacity-35 dark:text-zinc-300 dark:hover:bg-white/5"
            >
              <SkipBack className="h-5 w-5" />
            </button>
        );
        const playButton = (
            <button
              type="button"
              onClick={handleTogglePlayback}
              disabled={!hasAudio || isPlaybackSeekPending || (shouldUseRehearsalMix && !audioReady)}
              className={`ensayo-footer-play flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-transform active:scale-95 md:h-12 md:w-12 ${hasAudio && !isPlaybackSeekPending && (!shouldUseRehearsalMix || audioReady) ? 'bg-action' : 'bg-zinc-500/50 cursor-not-allowed'}`}
              aria-label={isPlaybackSeekPending
                ? 'Preparando pistas'
                : playbackSeekError
                  ? 'Reintentar preparar pistas'
                  : isPlaying
                    ? 'Pausar ensayo'
                    : 'Reproducir ensayo'}
            >
              {isPlaybackSeekPending
                ? <LoaderCircle className="h-5 w-5 animate-spin" />
                : isPlaying
                  ? <Pause className="h-5 w-5" />
                  : <Play className="ml-0.5 h-5 w-5" />}
            </button>
        );
        const nextSectionButton = (
            <button
              type="button"
              onClick={() => selectSection(Math.min(currentSections.length - 1, activeSectionIndex + 1), { seekAudio: true })}
              disabled={isPlaybackSeekPending || activeSectionIndex >= currentSections.length - 1}
              aria-label="Sección siguiente"
              title="Sección siguiente"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-600 transition-colors hover:bg-zinc-900/5 disabled:opacity-35 dark:text-zinc-300 dark:hover:bg-white/5 lg:flex"
            >
              <SkipForward className="h-5 w-5" />
            </button>
        );
        const timelineButton = (
            <button
              type="button"
              onClick={() => setShowPlaybackOptions(true)}
              className="ensayo-footer-timeline min-w-0 flex-1 text-left"
              aria-label="Abrir ensayo: tu parte, mezcla y secciones"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className={`truncate text-[13px] font-bold md:text-[15px] ${sequenceNavigationLabel ? 'text-brand' : ''}`}>
                  {sequenceNavigationLabel || currentSections[activeSectionIndex]?.name || 'Sección'}
                </span>
                <span className="shrink-0 text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400 md:text-[13px]">
                  {formatSeconds(displayAudioCurrentTime)} / {durationLabel}
                </span>
              </div>
              <div className="mt-1.5">
                <SectionStrip segments={sectionStripSegments} currentTime={displayAudioCurrentTime} barClass={setlistSidebarActive ? 'h-1.5' : 'h-[4px]'} />
              </div>
              {(rehearsalMixLoadProgress && shouldUseRehearsalMix) || audioLoadError || playbackSeekError || playbackSeekNotice || (fullSequenceAvailable && (!isFullSequence || (sequence.partMode !== 'normal' && !showPartModeControls))) ? (
                <div className="mt-1 truncate text-[11px] font-semibold">
                  {shouldUseRehearsalMix && rehearsalMixLoadProgress
                    ? <span className="text-zinc-500">Cargando secuencia {rehearsalMixLoadProgress.loaded}/{rehearsalMixLoadProgress.total}</span>
                    : (audioLoadError || playbackSeekError)
                      ? <span className="text-red-600 dark:text-red-400">{audioLoadError || playbackSeekError}</span>
                      : playbackSeekNotice
                        ? <span className="text-emerald-600 dark:text-emerald-400">{playbackSeekNotice}</span>
                        : !isFullSequence
                          ? <span className="text-brand">Original</span>
                          : <span className="text-brand">{({ aumentada: 'Subir', aislada: 'Aislar', muteada: 'Mutear' })[sequence.partMode]} · {sequence.partLabel}</span>}
                </div>
              ) : null}
            </button>
        );
        // Normal / Subir / Aislar / Mutear: always at hand while rehearsing.
        const currentPartMode = isFullSequence ? sequence.partMode : 'normal';
        const partModeSwitch = showPartModeControls ? (
          <div role="radiogroup" aria-label={`Tu parte: ${sequence.partLabel}`} className="flex shrink-0 rounded-full bg-zinc-100 p-0.5 dark:bg-white/[0.07]">
            {[['normal', 'Normal'], ['aumentada', 'Subir'], ['aislada', 'Aislar'], ['muteada', 'Mutear']].map(([value, label]) => {
              const active = currentPartMode === value;
              return (
                <button
                  key={`part-mode-${value}`}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handlePartModeChange(value)}
                  className={`rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors md:px-3 md:text-[13px] ${active ? 'bg-brand text-white shadow-sm' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white'}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : null;
        const choosePartButton = !showPartModeControls && fullSequenceAvailable && !sequence.singerWithoutStems ? (
          <button
            type="button"
            onClick={() => setShowPlaybackOptions(true)}
            className="shrink-0 rounded-full bg-zinc-100 px-3 py-1 text-[12px] font-semibold text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300 md:text-[13px]"
          >
            Elegir tu parte
          </button>
        ) : null;
        const partLabelButton = showPartModeControls ? (
          <button
            type="button"
            onClick={() => setShowPlaybackOptions(true)}
            className="min-w-0 truncate text-left text-[12px] font-semibold text-brand"
            title="Cambiar tu parte"
          >
            {sequence.partLabel}
          </button>
        ) : null;
        const loopButton = (
            <button
              type="button"
              onClick={handleLoopButton}
              disabled={isPlaybackSeekPending}
              className={`ensayo-footer-icon relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-55 ${loopState || sectionRepeatMode ? 'bg-brand/10 text-brand' : 'text-zinc-500 dark:text-zinc-300'}`}
              aria-label={loopButtonLabel}
              title={loopButtonLabel}
            >
              {loopState === 1 ? <Repeat1 className="h-4.5 w-4.5" /> : <Repeat className="h-4.5 w-4.5" />}
              {(loopState === 2 || sectionRepeatMode) && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-0.5 text-[9px] font-black text-white">
                  {sectionRepeatMode === 'once' ? '1' : sectionRepeatMode === 'hold' ? '∞' : 'S'}
                </span>
              )}
            </button>
        );
        const mixButton = (
            <button
              type="button"
              onClick={() => setShowPlaybackOptions(true)}
              className="ensayo-footer-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-500 dark:text-zinc-300"
              aria-label={fullSequenceAvailable ? 'Tu parte y mezcla' : 'Abrir fuentes de reproduccion'}
              title={fullSequenceAvailable ? 'Tu parte y mezcla' : 'Fuentes de reproduccion'}
              aria-expanded={showPlaybackOptions}
            >
              <SlidersHorizontal className="h-4.5 w-4.5" />
            </button>
        );
        if (setlistSidebarActive) {
          return (
            <div className="ensayo-footer-shell fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-white/10 dark:bg-zinc-950/95">
              <div className="flex h-[5.25rem] items-center">
                <div className="flex w-[19.5rem] shrink-0 items-center justify-center gap-5 2xl:w-[22.5rem]">
                  {prevSectionButton}
                  {playButton}
                  {nextSectionButton}
                </div>
                <div className="min-w-0 flex-1 pr-3">
                  <div className="mx-auto flex w-full max-w-[66rem] items-center gap-4 2xl:max-w-[78rem]">
                    {timelineButton}
                    {partModeSwitch ? (
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="max-w-[10rem] truncate">{partLabelButton}</span>
                        {partModeSwitch}
                      </div>
                    ) : choosePartButton}
                    {loopButton}
                    {mixButton}
                  </div>
                </div>
              </div>
            </div>
          );
        }
        return (
          <div
            className="ensayo-footer-shell fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+0.6rem)]"
            style={{
              paddingLeft: 'calc(env(safe-area-inset-left) + 0.6rem)',
              paddingRight: 'calc(env(safe-area-inset-right) + 0.6rem)',
            }}
          >
            <div className={`mx-auto ${wideColumnActive ? 'max-w-[66rem] 2xl:max-w-[78rem]' : 'max-w-3xl md:max-w-4xl'} rounded-[1.4rem] border border-zinc-200/80 bg-white/95 px-2.5 py-2 shadow-[0_12px_34px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:border-white/10 dark:bg-zinc-900/95 md:rounded-[1.75rem] md:px-4 md:py-3`}>
              <div className="ensayo-footer-row flex items-center gap-2.5 md:gap-4">
                {wideColumnActive || atrilActive ? prevSectionButton : null}
                {playButton}
                {wideColumnActive || atrilActive ? nextSectionButton : null}
                {timelineButton}
                {partModeSwitch || choosePartButton ? (
                  <div className="hidden shrink-0 items-center gap-2.5 md:flex">
                    {partModeSwitch ? <span className="max-w-[9rem] truncate">{partLabelButton}</span> : null}
                    {partModeSwitch || choosePartButton}
                  </div>
                ) : null}
                {loopButton}
                {mixButton}
              </div>
              {partModeSwitch || choosePartButton ? (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-zinc-200/70 pt-2 dark:border-white/10 md:hidden">
                  {partLabelButton || <span className="text-[12px] font-semibold text-zinc-500">Tu parte</span>}
                  {partModeSwitch || choosePartButton}
                </div>
              ) : null}
            </div>
          </div>
        );
      })()}
      <EnsayoSheet
        open={showPlaybackOptions}
        title="Ensayo"
        onClose={() => setShowPlaybackOptions(false)}
        panelRef={playbackOptionsRef}
        trailing={setlistPosition ? <span className="text-xs font-semibold text-zinc-500">{setlistPosition.index + 1} de {setlistPosition.total}</span> : null}
      >
        <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start md:gap-x-10">
        <div className="min-w-0">
        {/* Song and transport */}
        <SheetSection>
          <div className="flex items-center gap-2">
            <button type="button" onClick={leavingMapEditor(() => onPrevSong?.())} disabled={!onPrevSong} aria-label="Canción anterior" className={`${setlistSidebarActive ? 'invisible' : ''} flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-600 disabled:opacity-30 dark:text-zinc-300`}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1 text-center">
              <p className="truncate text-[15px] font-bold md:text-xl">{titleLine}</p>
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400 md:mt-0.5 md:text-sm">{artistLine}{currentSongBpm ? ` · ${currentSongBpm} BPM` : ''}</p>
            </div>
            <button type="button" onClick={leavingMapEditor(() => onNextSong?.())} disabled={!onNextSong} aria-label="Canción siguiente" className={`${setlistSidebarActive ? 'invisible' : ''} flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-600 disabled:opacity-30 dark:text-zinc-300`}>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-3">
            <div className="relative pt-1">
              <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-zinc-300/75 dark:bg-white/10" />
              <div className="pointer-events-none absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-action" style={{ width: `${progressPercent}%` }} />
              <input
                type="range"
                min="0"
                max={timelineDuration}
                step="0.1"
                value={Math.min(displayAudioCurrentTime, timelineDuration)}
                onChange={handleSeekChange}
                onPointerUp={flushTimelineSeekCommit}
                onTouchEnd={flushTimelineSeekCommit}
                onKeyUp={flushTimelineSeekCommit}
                onBlur={flushTimelineSeekCommit}
                disabled={!hasAudio || !audioReady || isPlaybackSeekPending}
                className="ensayo-seek relative z-10 h-5 w-full cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed"
                aria-label="Posición de reproducción"
              />
            </div>
            <div className="flex justify-between text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400 md:text-[13px]">
              <span>{formatSeconds(displayAudioCurrentTime)}</span>
              <span className="truncate px-2">{sequenceNavigationLabel || currentSections[activeSectionIndex]?.name || ''}</span>
              <span>{durationLabel}</span>
            </div>
            <div className="mt-2">
              <SectionStrip
                segments={sectionStripSegments}
                currentTime={displayAudioCurrentTime}
                barClass="h-2"
                onJump={(segment) => selectSection(segment.sectionIndex, { seekAudio: true, scrollBehavior: 'smooth' })}
                disabled={isPlaybackSeekPending}
              />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-center gap-6 md:mt-5 md:gap-10">
            <button type="button" onClick={() => selectSection(Math.max(0, activeSectionIndex - 1), { seekAudio: true })} disabled={isPlaybackSeekPending} aria-label="Sección anterior" className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-700 dark:text-zinc-200">
              <SkipBack className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={handleTogglePlayback}
              disabled={!hasAudio || isPlaybackSeekPending || (shouldUseRehearsalMix && !audioReady)}
              aria-label={isPlaying ? 'Pausar ensayo' : 'Reproducir ensayo'}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-action text-white disabled:opacity-50 md:h-16 md:w-16"
            >
              {isPlaybackSeekPending ? <LoaderCircle className="h-6 w-6 animate-spin" /> : isPlaying ? <Pause className="h-6 w-6" /> : <Play className="ml-0.5 h-6 w-6" />}
            </button>
            <button type="button" onClick={() => selectSection(Math.min(currentSections.length - 1, activeSectionIndex + 1), { seekAudio: true })} disabled={isPlaybackSeekPending} aria-label="Sección siguiente" className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-700 dark:text-zinc-200">
              <SkipForward className="h-5 w-5" />
            </button>
          </div>
        </SheetSection>

        {fullSequenceAvailable && (
          <>
            <SheetSection
              title="Tu parte"
              note={sequence.singerWithoutStems
                ? 'Esta secuencia no trae pistas de voz: ya suena sin voz para que cantes encima. La melodía está en Original.'
                : (!sequence.prefs.hasChosenPart && sequence.suggestedPartIds.length > 0 ? 'Tomado de tu asignación en este evento.' : '')}
            >
              <div className="flex flex-wrap gap-1.5 md:gap-2">
                <button
                  type="button"
                  onClick={sequence.toggleVoice}
                  aria-pressed={sequence.voiceSelected}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-semibold md:px-4 md:py-2 md:text-[15px] ${sequence.voiceSelected ? 'bg-brand text-white' : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'}`}
                >
                  <Mic2 className="h-3.5 w-3.5" /> Voz
                </button>
                {sequence.partGroups.map((group) => (
                  <button
                    key={`part-${group.id}`}
                    type="button"
                    onClick={() => sequence.togglePartGroup(group.id)}
                    aria-pressed={group.selected}
                    className={`rounded-full px-3 py-1.5 text-[13px] font-semibold md:px-4 md:py-2 md:text-[15px] ${group.selected ? 'bg-brand text-white' : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'}`}
                  >
                    {group.label}
                  </button>
                ))}
              </div>
              {!sequence.singerWithoutStems && sequence.partTrackIds.length > 0 && (
                <div className="mt-3">
                  <SheetSegmented
                    label="Qué hacer con tu parte"
                    value={isFullSequence ? sequence.partMode : 'normal'}
                    onChange={handlePartModeChange}
                    options={[
                      { value: 'normal', label: 'Normal' },
                      { value: 'aumentada', label: 'Subir', icon: <TrendingUp className="h-3.5 w-3.5" /> },
                      { value: 'aislada', label: 'Aislar', icon: <Headphones className="h-3.5 w-3.5" /> },
                      { value: 'muteada', label: 'Mutear', icon: <VolumeX className="h-3.5 w-3.5" /> },
                    ]}
                  />
                  <p className="mt-1.5 px-1 text-xs text-zinc-500 dark:text-zinc-400 md:mt-2.5 md:text-sm">{REHEARSAL_PART_MODE_HINTS[isFullSequence ? sequence.partMode : 'normal']}</p>
                </div>
              )}
            </SheetSection>

            {originalPlaybackSource && (
              <SheetSection title="Audio" note={sequence.aligningOriginal ? 'Ajustando el Original a la secuencia…' : ''}>
                <SheetSegmented
                  label="Audio"
                  value={isFullSequence ? 'secuencia' : 'original'}
                  onChange={handleAudioSourceChange}
                  options={[
                    { value: 'secuencia', label: 'Secuencia' },
                    { value: 'original', label: 'Original', icon: <Disc3 className="h-3.5 w-3.5" /> },
                  ]}
                />
              </SheetSection>
            )}

          </>
        )}

        {!fullSequenceAvailable && (
          <>
            <SheetSection title="Audio">
              <div className="flex flex-wrap gap-1.5 md:gap-2">
                {playbackSources.map((source) => {
                  const active = source.id === selectedPlaybackSourceId;
                  return (
                    <button
                      key={`playback-source-${source.id}`}
                      type="button"
                      onClick={() => handleSelectPlaybackSource(source.id)}
                      aria-pressed={active}
                      className={`rounded-full px-3 py-1.5 text-[13px] font-semibold md:px-4 md:py-2 md:text-[15px] ${active ? 'bg-brand text-white' : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'}`}
                    >
                      {source.label}
                    </button>
                  );
                })}
              </div>
            </SheetSection>
          </>
        )}

        </div>
        <div className="min-w-0">
        {fullSequenceAvailable && (
          <>
            {isFullSequence ? (
              <SheetSection title="Mezcla">
                {sequence.mixerGroups.map((group) => {
                  const muted = Boolean(sequence.prefs.mutedGroups[group.id]);
                  const level = sequence.prefs.groupLevels[group.id] ?? 1;
                  const expandable = group.tracks.length > 1;
                  const expanded = expandedMixGroups.includes(group.id);
                  return (
                    <div key={`mix-${group.id}`} className="border-b border-zinc-200/70 py-1.5 last:border-b-0 dark:border-white/10 md:py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => sequence.updatePrefs({ mutedGroups: { ...sequence.prefs.mutedGroups, [group.id]: !muted } })}
                          aria-label={muted ? `Activar ${group.label}` : `Silenciar ${group.label}`}
                          aria-pressed={muted}
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${muted ? 'bg-red-500/10 text-red-600 dark:text-red-400' : 'text-zinc-500'}`}
                        >
                          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => expandable && setExpandedMixGroups((current) => (current.includes(group.id) ? current.filter((id) => id !== group.id) : [...current, group.id]))}
                          className="flex w-28 shrink-0 items-center gap-1 text-left text-[13px] font-semibold md:w-44 md:text-[15px]"
                          aria-expanded={expandable ? expanded : undefined}
                        >
                          <span className="truncate">{group.label}</span>
                          {expandable && <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />}
                        </button>
                        <input
                          type="range"
                          min="0"
                          max={MAX_GROUP_LEVEL}
                          step="0.05"
                          value={level}
                          onChange={(event) => sequence.updatePrefs({ groupLevels: { ...sequence.prefs.groupLevels, [group.id]: Number(event.target.value) } })}
                          className="h-6 min-w-0 flex-1 cursor-pointer accent-brand"
                          aria-label={`Volumen ${group.label}`}
                        />
                        <span className="w-8 text-right text-[11px] font-semibold tabular-nums text-zinc-500">{Math.round(level * 100)}</span>
                      </div>
                      {expandable && expanded && group.tracks.map((track) => {
                        const trackMuted = Boolean(sequence.prefs.mutedTracks?.[track.id]);
                        const trackLevel = sequence.prefs.trackLevels?.[track.id] ?? 1;
                        return (
                          <div key={`mix-track-${track.id}`} className="mt-1 flex items-center gap-2 pl-6">
                            <button
                              type="button"
                              onClick={() => sequence.updatePrefs({ mutedTracks: { ...sequence.prefs.mutedTracks, [track.id]: !trackMuted } })}
                              aria-label={trackMuted ? `Activar ${track.label}` : `Silenciar ${track.label}`}
                              aria-pressed={trackMuted}
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${trackMuted ? 'bg-red-500/10 text-red-600 dark:text-red-400' : 'text-zinc-400'}`}
                            >
                              {trackMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                            </button>
                            <span className="w-[5.6rem] shrink-0 truncate text-xs text-zinc-600 dark:text-zinc-300 md:w-[9.5rem] md:text-sm">{track.label}</span>
                            <input
                              type="range"
                              min="0"
                              max={MAX_GROUP_LEVEL}
                              step="0.05"
                              value={trackLevel}
                              onChange={(event) => sequence.updatePrefs({ trackLevels: { ...sequence.prefs.trackLevels, [track.id]: Number(event.target.value) } })}
                              className="h-5 min-w-0 flex-1 cursor-pointer accent-brand"
                              aria-label={`Volumen ${track.label}`}
                            />
                            <span className="w-8 text-right text-[11px] tabular-nums text-zinc-500">{Math.round(trackLevel * 100)}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
                <div className="flex items-center gap-2 pt-2">
                  <span className="w-[9.5rem] shrink-0 pl-1 text-[13px] font-bold md:w-[13.25rem] md:text-[15px]">Master</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={sequence.prefs.master}
                    onChange={(event) => sequence.updatePrefs({ master: Number(event.target.value) })}
                    className="h-6 min-w-0 flex-1 cursor-pointer accent-brand"
                    aria-label="Volumen master"
                  />
                  <span className="w-8 text-right text-[11px] font-semibold tabular-nums text-zinc-500">{Math.round(sequence.prefs.master * 100)}</span>
                </div>
                <button type="button" onClick={() => sequence.updatePrefs({ groupLevels: {}, mutedGroups: {}, trackLevels: {}, mutedTracks: {}, master: 1 })} className="mt-2 text-xs font-semibold text-brand">
                  Restablecer mezcla
                </button>
              </SheetSection>
            ) : (
              <p className="mt-3 px-1 text-xs text-zinc-500 dark:text-zinc-400">Estás escuchando la grabación original: la mezcla aplica a la secuencia.</p>
            )}
          </>
        )}
        {!fullSequenceAvailable && (
          <>
            {hasGuideCueSources && (
              <SheetSection title="Guía">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setGuideCueEnabled((current) => !current)}
                    aria-pressed={guideCueEnabled}
                    aria-label={guideCueEnabled ? `Silenciar ${guideCueDisplayLabel}` : `Activar ${guideCueDisplayLabel}`}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${guideCueEnabled ? 'text-zinc-500' : 'bg-red-500/10 text-red-600'}`}
                  >
                    {guideCueEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                  </button>
                  <span className="w-28 shrink-0 truncate text-[13px] font-semibold">{guideCueDisplayLabel}</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={guideCueVolume}
                    onChange={(event) => setGuideCueVolume(parseFloat(event.target.value))}
                    className="h-6 min-w-0 flex-1 cursor-pointer accent-brand"
                    aria-label={`Volumen ${guideCueDisplayLabel}`}
                  />
                </div>
              </SheetSection>
            )}
            {hasAudio && (
              <SheetSection title="Salida (split track)">
                <SheetSegmented
                  label="Salida"
                  value={String(panValue)}
                  onChange={(value) => setPanValue(Number(value))}
                  options={[
                    { value: '-1', label: 'Click izq.' },
                    { value: '0', label: 'Estéreo' },
                    { value: '1', label: 'Pistas der.' },
                  ]}
                />
              </SheetSection>
            )}
          </>
        )}
        {activePadUrl && (
          <SheetSection title={`Pad ambiental (${currentSongDisplayKey})`}>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePad}
                aria-pressed={isPadActive}
                aria-label={isPadActive ? 'Apagar pad ambiental' : 'Activar pad ambiental'}
                className={`rounded-full px-3 py-1.5 text-[13px] font-semibold md:px-4 md:py-2 md:text-[15px] ${isPadActive ? 'bg-brand text-white' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300'}`}
              >
                {isPadActive ? 'Encendido' : 'Apagado'}
              </button>
              {isPadActive && (
                <input
                  type="range"
                  aria-label="Volumen del pad ambiental"
                  min="0"
                  max="1"
                  step="0.05"
                  value={padVolume}
                  onChange={(e) => setPadVolume(parseFloat(e.target.value))}
                  className="h-6 min-w-0 flex-1 cursor-pointer accent-brand"
                />
              )}
            </div>
          </SheetSection>
        )}
        </div>
        </div>
      </EnsayoSheet>
      {showChordLibrary && (
        <ChordLibraryModal
          chords={currentChordLibrary}
          instrument={chordLibraryInstrument}
          onInstrumentChange={setChordLibraryInstrument}
          variationByChord={chordVariationByKey}
          onVariationChange={(key, index) => setChordVariationByKey((current) => ({
            ...current,
            [key]: index,
          }))}
          onClose={() => setShowChordLibrary(false)}
        />
      )}
      {activeChordPreview && (
        <ChordPreviewPopover
          preview={activeChordPreview}
          instrument={tapChordPreviewInstrument}
          variationByChord={chordVariationByKey}
          onVariationChange={(key, index) => setChordVariationByKey((current) => ({
            ...current,
            [key]: index,
          }))}
          previewRef={chordPreviewRef}
        />
      )}
      <style>{`
        .ensayo-seek::-webkit-slider-runnable-track {
          height: 3px;
          background: transparent;
        }
        .ensayo-seek::-moz-range-track {
          height: 3px;
          background: transparent;
        }
        .ensayo-seek::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 3px;
          height: 18px;
          border-radius: 999px;
          background: rgb(var(--color-action));
          border: 0;
          margin-top: -7px;
          box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08);
        }
        .ensayo-seek::-moz-range-thumb {
          width: 3px;
          height: 18px;
          border-radius: 999px;
          background: rgb(var(--color-action));
          border: 0;
          box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08);
        }
        .ensayo-chord-token {
          color: rgb(var(--color-brand));
          text-rendering: geometricPrecision;
        }
        .ensayo-chord-root {
          display: inline-block;
        }
        .ensayo-chord-suffix {
          position: relative;
          top: -0.34em;
          margin-left: 0.02em;
          font-size: 0.72em;
          font-weight: 900;
          letter-spacing: -0.03em;
          vertical-align: baseline;
        }
        .ensayo-chord-bass {
          margin-left: 0.05em;
          white-space: nowrap;
        }
        .ensayo-chord-bass-divider {
          margin-right: 0.02em;
        }
        .dark .ensayo-chord-token {
          color: rgb(var(--color-brand));
          text-shadow: 0 0 12px rgba(var(--color-brand), 0.15);
        }
        .ensayo-header-title {
          font-size: 1.2rem;
          line-height: 1.2;
          letter-spacing: -0.015em;
        }
        .ensayo-header-artist {
          margin-top: 1px;
          font-size: 0.82rem;
          line-height: 1.2;
        }
        @keyframes ensayo-bpm-pulse {
          0% {
            transform: scale(1);
          }
          45% {
            transform: scale(1.04);
            background-color: rgba(16, 185, 129, 0.16);
            box-shadow: 0 0 0 1.5px rgba(52, 199, 89, 0.5);
          }
          100% {
            transform: scale(1);
          }
        }
        .ensayo-bpm-chip.beat-active {
          animation: ensayo-bpm-pulse var(--bpm-duration, 1s) infinite;
        }
        .ensayo-header-mask {
          animation: ensayo-header-rotate 8.4s infinite ease-in-out;
          will-change: transform;
        }
        @keyframes ensayo-header-rotate {
          0%,
          34% {
            transform: translateY(0);
          }
          40%,
          72% {
            transform: translateY(calc(var(--header-mask-step, 2.25rem) * -1));
          }
          78%,
          100% {
            transform: translateY(calc(var(--header-mask-step, 2.25rem) * -2));
          }
        }
        /* App instalada en el teléfono: el sistema difumina la franja de la hora y un poco más;
           bajamos la barra para que el título y los botones queden fuera de ese desenfoque. */
        @media (orientation: portrait) {
          html[data-standalone-app='true'] .ensayo-header-top {
            padding-top: calc(env(safe-area-inset-top) + 1.15rem);
          }
        }
        @media (orientation: landscape) and (max-height: 540px) {
          .ensayo-header-top {
            gap: 0.55rem;
            padding-top: calc(env(safe-area-inset-top) + 0.3rem);
            padding-bottom: 0.1rem;
          }
          .ensayo-header-title {
            font-size: 1.05rem;
          }
          .ensayo-header-artist {
            font-size: 0.82rem;
          }
          .ensayo-control-chip,
          .ensayo-header-top > button {
            width: 2.35rem;
            height: 2.35rem;
            border-radius: 999px;
          }
          .ensayo-control-chip {
            font-size: 0.88rem;
          }
          .ensayo-section-map {
            padding-bottom: 0.2rem;
          }
          .ensayo-section-chip {
            min-width: 2rem !important;
            height: 1.9rem !important;
            font-size: 0.7rem !important;
          }
          .ensayo-sections-layout:not(.ensayo-atril) {
            max-width: 48rem;
          }
          .ensayo-main-scroll {
            padding-bottom: 5.15rem !important;
          }
          .ensayo-footer-shell {
            padding-top: 0.35rem;
            padding-bottom: calc(env(safe-area-inset-bottom) + 0.35rem);
          }
          .ensayo-footer-row {
            gap: 0.55rem;
            align-items: flex-end;
          }
          .ensayo-footer-play,
          .ensayo-footer-icon {
            width: 2.7rem;
            height: 2.7rem;
            border-radius: 1rem;
          }
          .ensayo-footer-meta {
            margin-bottom: 0.35rem;
            font-size: 0.52rem;
            letter-spacing: 0.16em;
          }
          .ensayo-footer-timeline .ensayo-seek {
            height: 0.95rem;
          }
          .ensayo-playback-strip {
            margin-top: 0.35rem;
            height: 0.5rem;
          }
          .ensayo-playback-strip button {
            height: 0.45rem;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .ensayo-header-mask,
          .ensayo-bpm-chip.beat-active {
            animation: none;
          }
        }
      `}</style>
    </div>
  );
}

// Shared with ModoEnsayoSecuencia so both rehearsal views render chords,
// tap-to-see diagrams and the chord library the same way.
export {
  ChordDisplay,
  ChordLibraryModal,
  ChordPreviewPopover,
  buildChordLibrary,
  extractChordTokensFromSections,
  normalizeChordSymbol,
  parseChordSymbol,
};
