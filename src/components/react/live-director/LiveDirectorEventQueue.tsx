// Las canciones del evento en el Live Director: portadas en fila, el círculo de transición entre cada dos, agregar
// canción y guardar para ensayo. Solo dibuja y avisa; la vista decide qué pasa al tocar una canción.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { Fragment } from 'react';
import type { RehearsalDownloadState } from '../../../hooks/useLiveDirectorRehearsalDownload';
import type { LiveDirectorManualTempo } from '../../../utils/liveDirectorManualSongs';
import { DEFAULT_SONG_TRANSITION, type SongTransition } from '../../../utils/liveDirectorSongTransitions';
import { EnsayoQueueAddCard, EnsayoQueueCard, EnsayoQueueSaveCard } from './EnsayoQueueCard';
import { SongTransitionControl } from './SongTransitionControl';

export type LiveDirectorQueueSong = {
  id: string;
  title: string;
  subtitle?: string;
  mp3?: string;
  artworkUrl?: string;
  kind?: string;
  manualTempo?: LiveDirectorManualTempo;
};

export function LiveDirectorEventQueue({
  isUltraCompactLandscape,
  isCompactLandscape,
  experimentalTools,
  songs,
  activeQueueSongId,
  currentQueueSongId,
  songCoverArtUrl,
  queueSongCoverArtMap,
  pendingNavigation,
  showSongTransitions,
  songTransitions,
  openTransitionFrom,
  preparedTransitionUnavailable,
  showAddCard,
  showRehearsalSaveCard,
  rehearsalDownloadState,
  onSelectSong,
  onRemoveQueueSong,
  onOpenTransitionChange,
  onTransitionChange,
  onAddSong,
  onSaveRehearsal,
  onCancelRehearsal,
}: {
  isUltraCompactLandscape: boolean;
  isCompactLandscape: boolean;
  experimentalTools: boolean;
  songs: LiveDirectorQueueSong[];
  activeQueueSongId: string;
  currentQueueSongId: string;
  songCoverArtUrl: string | null;
  queueSongCoverArtMap: Record<string, string | null>;
  pendingNavigation: { id: string; kind: string; phase: 'preparing' | 'ready' } | null;
  showSongTransitions: boolean;
  songTransitions: Record<string, SongTransition>;
  openTransitionFrom: string | null;
  preparedTransitionUnavailable: string | undefined;
  showAddCard: boolean;
  showRehearsalSaveCard: boolean;
  rehearsalDownloadState: RehearsalDownloadState;
  onSelectSong: (song: LiveDirectorQueueSong) => void;
  onRemoveQueueSong: ((songId: string) => void) | undefined;
  onOpenTransitionChange: (fromSongId: string | null) => void;
  onTransitionChange: (fromSongId: string, transition: SongTransition) => void;
  onAddSong: () => void;
  onSaveRehearsal: () => void;
  onCancelRehearsal: () => void;
}) {
  return (
    <div className="flex h-full items-center">
      <div className="hide-scrollbar -mx-0.5 -my-4 overflow-x-auto overflow-y-hidden">
        <div className={`flex py-4 ${isUltraCompactLandscape ? 'gap-1 px-0.5' : 'gap-1.5 px-0.5'}`}>
          {songs.map((queueSong, queueIndex) => {
            const followingSong = songs[queueIndex + 1];
            const transition = songTransitions[queueSong.id] ?? DEFAULT_SONG_TRANSITION;
            return (
            <Fragment key={queueSong.id}>
            <EnsayoQueueCard
              key={queueSong.id}
              song={queueSong}
              queueNumber={experimentalTools ? queueIndex + 1 : undefined}
              coverUrl={queueSong.artworkUrl || (queueSong.id === activeQueueSongId ? songCoverArtUrl : queueSongCoverArtMap[queueSong.id])}
              active={queueSong.id === activeQueueSongId}
              compact={isCompactLandscape}
              ultraCompact={isUltraCompactLandscape}
              onClick={() => onSelectSong(queueSong)}
              queued={pendingNavigation?.id===queueSong.id && pendingNavigation.kind==='song' ? pendingNavigation.phase : undefined}
              onRemove={queueSong.kind === 'manual-tempo' && onRemoveQueueSong
                ? () => onRemoveQueueSong(queueSong.id)
                : undefined}
            />
            {showSongTransitions && followingSong && queueSong.kind !== 'manual-tempo' && followingSong.kind !== 'manual-tempo' && (
              // Sin ancho propio: el círculo queda centrado en el hueco entre las dos portadas.
              <div className="relative w-0 shrink-0 self-stretch" style={{ margin: isUltraCompactLandscape ? '0 -0.125rem' : '0 -0.1875rem' }}>
                <SongTransitionControl
                  fromSongId={queueSong.id} fromTitle={queueSong.title} toTitle={followingSong.title}
                  transition={transition} current={queueSong.id === currentQueueSongId}
                  open={openTransitionFrom === queueSong.id} compact={isCompactLandscape}
                  preparedUnavailableReason={preparedTransitionUnavailable}
                  onOpenChange={open => onOpenTransitionChange(open ? queueSong.id : null)}
                  onChange={next => onTransitionChange(queueSong.id, next)}
                />
              </div>
            )}
            </Fragment>
            );
          })}
          {showAddCard && (
            <EnsayoQueueAddCard
              compact={isCompactLandscape}
              ultraCompact={isUltraCompactLandscape}
              onClick={onAddSong}
            />
          )}
          {showRehearsalSaveCard && (
            <EnsayoQueueSaveCard
              state={rehearsalDownloadState}
              compact={isCompactLandscape}
              ultraCompact={isUltraCompactLandscape}
              onSave={onSaveRehearsal}
              onCancel={onCancelRehearsal}
            />
          )}
        </div>
      </div>
    </div>
  );
}
