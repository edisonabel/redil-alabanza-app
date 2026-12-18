import { compareRolesForDisplay, getDirectionRoleLabel, isRetiredEventRoleCode, withRoleDisplayNames } from '../../lib/role-permissions.js';
import { isLeaderForEventMinistry } from '../../lib/event-management-permissions.js';
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';
import microphoneIcon from '@iconify-icons/mdi/microphone';
import guitarAcousticIcon from '@iconify-icons/mdi/guitar-acoustic';
import guitarElectricIcon from '@iconify-icons/mdi/guitar-electric';
import pianoIcon from '@iconify-icons/mdi/piano';
import drumIcon from '@iconify-icons/mdi/music-circle';
import violinIcon from '@iconify-icons/mdi/violin';
import fluteIcon from '../../lib/flute-icon.js';
import speakerIcon from '@iconify-icons/mdi/speaker';
import scriptTextIcon from '@iconify-icons/mdi/script-text';
import musicNoteIcon from '@iconify-icons/mdi/music-note';
import { getEventVoiceSlotCount, normalizeRosterAssignments } from '../../lib/roster-utils';
import { getEventThemeAndPreacher } from '../../lib/event-display.js';
import { isEventRepertoryManagerRoleCode } from '../../lib/role-permissions.js';
import { getSongArtworkCandidates } from '../../utils/songArtwork.js';

const getRoleBadgeIcon = (role) => {
    const codigo = String(role?.codigo || '').toLowerCase();
    const nombre = String(role?.nombre || '').toLowerCase();
    const text = `${codigo} ${nombre}`.trim();

    if (
        text.includes('voz') ||
        text.includes('direccion') ||
        text.includes('direcciÃ³n') ||
        text.includes('talkback') ||
        text.includes('lider_alabanza') ||
        text.includes('lÃ­der de alabanza')
    ) return microphoneIcon;

    if (text.includes('guitarra_acustica') || text.includes('guitarra acÃºstica')) return guitarAcousticIcon;

    if (
        text.includes('guitarra_electrica') ||
        text.includes('guitarra elÃ©ctrica') ||
        text.includes('bajo')
    ) return guitarElectricIcon;

    if (text.includes('piano') || text.includes('teclado')) return pianoIcon;
    if (text.includes('bateria') || text.includes('baterÃ­a')) return drumIcon;
    if (text.includes('violin') || text.includes('violÃ­n')) return violinIcon;
    if (text.includes('flauta')) return fluteIcon;
    if (text.includes('caja') || text.includes('cajon') || text.includes('cajÃ³n')) return speakerIcon;
    if (text.includes('encargado_letras') || text.includes('encargado de letras')) return scriptTextIcon;

    return musicNoteIcon;
};

const RosterIcon = ({ role }) => {
    const icon = getRoleBadgeIcon(role);
    const codigo = String(role?.codigo || '').toLowerCase();
    const nombre = String(role?.nombre || '').toLowerCase();
    const isPianoBadge = codigo.includes('piano') || nombre.includes('teclado');

    return <Icon icon={icon} className={isPianoBadge ? 'w-3 h-3' : 'w-3.5 h-3.5'} />;
};

const getCleanName = (name = '') => String(name || '').replace(/\s*\(.*?\)\s*/g, '').trim();

const getInitials = (name = '') => {
    const cleanName = getCleanName(name);
    return cleanName
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => part[0])
        .join('')
        .substring(0, 2)
        .toUpperCase() || 'RD';
};

const getRoleSection = (role = {}) => {
    const codigo = String(role?.codigo || '').toLowerCase();
    const nombre = String(role?.nombre || '').toLowerCase();
    const text = `${codigo} ${nombre}`.trim();

    if (
        isEventRepertoryManagerRoleCode(codigo) ||
        text.includes('direccion') ||
        text.includes('dirección') ||
        text.includes('lider_alabanza') ||
        text.includes('líder de alabanza')
    ) {
        return { key: 'direccion', label: 'Dirección', accent: 'text-violet-400', line: 'bg-violet-400/24' };
    }

    if (codigo.startsWith('voz_') || nombre.includes('voz') || nombre.includes('vocal')) {
        return { key: 'voces', label: 'Voces', accent: 'text-blue-400', line: 'bg-blue-400/24' };
    }

    if (
        text.includes('sonido') ||
        text.includes('audio') ||
        text.includes('consola') ||
        text.includes('multimedia') ||
        text.includes('video') ||
        text.includes('visual')
    ) {
        return { key: 'produccion', label: 'Producción', accent: 'text-sky-300', line: 'bg-sky-300/24' };
    }

    return { key: 'banda', label: 'Banda', accent: 'text-teal-300', line: 'bg-teal-300/24' };
};

function SongArtwork({ song }) {
    const candidates = getSongArtworkCandidates(song);
    const candidatesKey = candidates.join('|');
    const [candidateIndex, setCandidateIndex] = useState(0);
    const artworkUrl = candidates[candidateIndex] || '';

    useEffect(() => {
        setCandidateIndex(0);
    }, [candidatesKey]);

    if (!artworkUrl) {
        return (
            <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_20%,rgba(59,130,246,0.20),transparent_36%),linear-gradient(135deg,rgba(239,246,255,0.95),rgba(226,232,240,0.72))] text-slate-400 dark:bg-[radial-gradient(circle_at_30%_20%,rgba(59,130,246,0.38),transparent_36%),linear-gradient(135deg,rgba(255,255,255,0.14),rgba(255,255,255,0.03))] dark:text-white/74">
                <Icon icon={musicNoteIcon} className="h-7 w-7" aria-hidden="true" />
            </div>
        );
    }

    return (
        <img
            src={artworkUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            onError={() => setCandidateIndex((current) => current + 1)}
        />
    );
}

/** @param {{ initialRoles?: any[], sessionUser?: any, isAdmin?: boolean, canManageAllRosters?: boolean, leaderMinistryIds?: string[], generalMinistryId?: string }} props */
export default function ModalDetalle({ initialRoles, sessionUser, isAdmin = false, canManageAllRosters = false, leaderMinistryIds = [], generalMinistryId = '' }) {
    const [isOpen, setIsOpen] = useState(false);
    const [eventData, setEventData] = useState(null);
    const [playlist, setPlaylist] = useState(null);
    const [playlistItems, setPlaylistItems] = useState([]);
    const [loadingPlaylist, setLoadingPlaylist] = useState(false);
    const [playlistError, setPlaylistError] = useState('');
    const [focusSection, setFocusSection] = useState(null);
    const [activeTab, setActiveTab] = useState('repertorio');
    const [flashPlaylistSection, setFlashPlaylistSection] = useState(false);
    const [openingRehearsal, setOpeningRehearsal] = useState(false);
    const playlistSectionRef = useRef(null);
    const playlistRequestRef = useRef(0);
    const previousBottomNavHiddenRef = useRef(null);
    const bottomNavInlineStylesRef = useRef([]);

    useEffect(() => {
        // Register global hook for CalendarioGrid
        window.openDetalleReact = (cardData, options = {}) => {
            if (!cardData) return;
            setEventData(cardData);
            setFocusSection(options?.focusSection || null);
            setActiveTab(options?.focusSection === 'equipo' ? 'equipo' : 'repertorio');
            setOpeningRehearsal(false);
            setIsOpen(true);
            document.body.style.overflow = 'hidden';
            fetchPlaylist(cardData.dbData?.id);
        };
    }, []);

    const closeRef = useRef(null);
    useEffect(() => {
        const onDeleted = () => closeRef.current?.();
        window.addEventListener('redil:event-deleted', onDeleted);
        return () => window.removeEventListener('redil:event-deleted', onDeleted);
    }, []);

    useEffect(() => {
        const resetOpeningRehearsal = () => {
            setOpeningRehearsal(false);
        };

        window.addEventListener('pageshow', resetOpeningRehearsal);
        window.addEventListener('popstate', resetOpeningRehearsal);
        return () => {
            window.removeEventListener('pageshow', resetOpeningRehearsal);
            window.removeEventListener('popstate', resetOpeningRehearsal);
        };
    }, []);

    useEffect(() => {
        if (!isOpen || focusSection !== 'repertorio') return;

        const scrollTimer = setTimeout(() => {
            if (playlistSectionRef.current) {
                playlistSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
                setFlashPlaylistSection(true);
                setTimeout(() => setFlashPlaylistSection(false), 1200);
            }
        }, 240);

        return () => clearTimeout(scrollTimer);
    }, [isOpen, focusSection, playlistItems.length, loadingPlaylist]);

    useEffect(() => {
        if (!isOpen || typeof document === 'undefined') return undefined;

        const root = document.documentElement;
        previousBottomNavHiddenRef.current = root.getAttribute('data-bottom-nav-hidden');
        root.setAttribute('data-bottom-nav-hidden', 'true');

        const styleProps = ['display', 'visibility', 'opacity', 'pointer-events', 'transform'];
        const navElements = Array.from(document.querySelectorAll('nav[data-bottom-nav="true"]'));
        bottomNavInlineStylesRef.current = navElements.map((nav) => ({
            nav,
            styles: styleProps.map((prop) => ({
                prop,
                value: nav.style.getPropertyValue(prop),
                priority: nav.style.getPropertyPriority(prop),
            })),
        }));

        navElements.forEach((nav) => {
            nav.style.setProperty('display', 'none', 'important');
            nav.style.setProperty('visibility', 'hidden', 'important');
            nav.style.setProperty('opacity', '0', 'important');
            nav.style.setProperty('pointer-events', 'none', 'important');
            nav.style.setProperty('transform', 'translate3d(0, calc(100% + env(safe-area-inset-bottom) + 1.25rem), 0)', 'important');
        });

        return () => {
            if (previousBottomNavHiddenRef.current === null) {
                root.removeAttribute('data-bottom-nav-hidden');
            } else {
                root.setAttribute('data-bottom-nav-hidden', previousBottomNavHiddenRef.current);
            }

            bottomNavInlineStylesRef.current.forEach(({ nav, styles }) => {
                styles.forEach(({ prop, value, priority }) => {
                    if (value) {
                        nav.style.setProperty(prop, value, priority);
                    } else {
                        nav.style.removeProperty(prop);
                    }
                });
            });
            bottomNavInlineStylesRef.current = [];
        };
    }, [isOpen]);

    const fetchPlaylist = async (eventoId) => {
        if (!eventoId) return;
        const requestId = playlistRequestRef.current + 1;
        playlistRequestRef.current = requestId;
        setLoadingPlaylist(true);
        setPlaylistError('');
        try {
            const response = await fetch(`/api/event-playlist?evento_id=${encodeURIComponent(eventoId)}`, {
                credentials: 'same-origin',
                headers: { accept: 'application/json' },
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(result?.error || 'No se pudo cargar el repertorio.');
            }
            if (playlistRequestRef.current !== requestId) return;

            if (!result?.playlist) {
                setPlaylist(null);
                setPlaylistItems([]);
                return;
            }
            setPlaylist(result.playlist);

            const uniqueItems = [];
            const seenSongs = new Set();

            (Array.isArray(result.items) ? result.items : []).forEach((item) => {
                const c = item?.canciones || {};
                const dedupeKey = item?.cancion_id || c?.id || `${(c?.titulo || '').trim().toLowerCase()}::${(c?.cantante || '').trim().toLowerCase()}`;
                if (!dedupeKey || seenSongs.has(dedupeKey)) return;
                seenSongs.add(dedupeKey);
                uniqueItems.push(item);
            });

            setPlaylistItems(uniqueItems);
        } catch (err) {
            console.error('Error fetching playlist:', err);
            if (playlistRequestRef.current !== requestId) return;
            setPlaylist(null);
            setPlaylistItems([]);
            setPlaylistError(err instanceof Error ? err.message : 'No se pudo cargar el repertorio.');
        } finally {
            if (playlistRequestRef.current === requestId) {
                setLoadingPlaylist(false);
            }
        }
    };

    const handleClose = () => {
        playlistRequestRef.current += 1;
        setOpeningRehearsal(false);
        setIsOpen(false);
        document.body.style.overflow = '';
        // Wait for animation before clearing data
        setTimeout(() => {
            setEventData(null);
            setPlaylist(null);
            setPlaylistItems([]);
            setPlaylistError('');
            setFocusSection(null);
            setFlashPlaylistSection(false);
        }, 300);
    };

    closeRef.current = isOpen ? handleClose : null;

    if ((!isOpen && !eventData) || typeof document === 'undefined') return null;

    const fechaObj = eventData?.fecha || new Date();
    const titulo = eventData?.dbData?.titulo || 'Actividad Redil';
    const { theme: temaPrincipal, preacher: predicador } = getEventThemeAndPreacher(eventData?.dbData || {}, titulo);
    const eventNote =
        String(eventData?.dbData?.descripcion || '').trim() ||
        String(eventData?.dbData?.anexo || '').trim() ||
        String(eventData?.dbData?.notas || '').trim() ||
        String(eventData?.dbData?.observaciones || '').trim() ||
        String(predicador || '').trim();

    const mesStr = fechaObj.toLocaleString('es-ES', { month: 'short' });
    const fechaFormat = `${fechaObj.toLocaleString('es-ES', { weekday: 'long' })} ${fechaObj.getDate()} ${mesStr}`;
    const horaInicio = fechaObj.toLocaleString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const timeString = eventData?.dbData?.hora_fin ? `${horaInicio} - ${eventData.dbData.hora_fin.substring(0, 5)}` : horaInicio;

    const rawRoster = eventData?.dbData?.asignaciones || [];
    const rosterRoles = withRoleDisplayNames(initialRoles || []);
    const voiceSlotCount = getEventVoiceSlotCount(rawRoster, rosterRoles);
    const roster = normalizeRosterAssignments(rawRoster, rosterRoles, { maxVoiceSlots: voiceSlotCount });
    const rolesById = new Map((withRoleDisplayNames(initialRoles || [])).map((role) => [role.id, role]));
    const rosterGroupsMap = new Map();

    roster.forEach((asig) => {
        if (!asig?.perfiles) return;
        const role = rolesById.get(asig.rol_id) || asig.roles || {};
        if (isRetiredEventRoleCode(role.codigo)) return;
        const section = getRoleSection(role);
        const group = rosterGroupsMap.get(section.key) || { ...section, members: [] };
        group.members.push({ assignment: asig, profile: asig.perfiles, role });
        rosterGroupsMap.set(section.key, group);
    });

    const rosterGroups = ['direccion', 'banda', 'voces', 'produccion']
        .map((key) => rosterGroupsMap.get(key))
        .filter(Boolean)
        .map((group) => ({ ...group, members: group.members.sort((first, second) => compareRolesForDisplay(first.role, second.role)) }));
    const eventoId = eventData?.dbData?.id || '';
    const ministryName = String(eventData?.dbData?.ministerios?.nombre || '').trim();
    const isMinistryLeader = isLeaderForEventMinistry(eventData?.dbData, leaderMinistryIds, generalMinistryId);
    const miAsignacion = roster.find((asig) => asig?.perfiles?.id === sessionUser?.id || asig?.perfiles?.email === sessionUser?.email);
    let isModerator = false;
    if (miAsignacion) {
        const miRolObj = initialRoles?.find?.((r) => r.id === miAsignacion.rol_id);
        if (miRolObj && (isEventRepertoryManagerRoleCode(miRolObj.codigo) || miRolObj.codigo === 'moderador')) {
            isModerator = true;
        }
    }
    const canManageRepertorio = isAdmin || isModerator || isMinistryLeader || canManageAllRosters;
    const manageRepertorioLabel = playlistItems.length > 0 ? 'Editar repertorio' : 'Armar repertorio';

    const rehearsalHref = eventoId ? `/ensayo/${eventoId}` : '/ensayo/demo';

    const handleOpenRehearsal = (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        if (openingRehearsal) return;

        setOpeningRehearsal(true);

        window.setTimeout(() => {
            const targetUrl = new URL(rehearsalHref, window.location.href);
            const currentUrl = new URL(window.location.href);

            if (targetUrl.pathname === currentUrl.pathname) {
                handleClose();
                return;
            }

            window.location.href = targetUrl.toString();
        }, 180);
    };

    const handleManageRepertorio = () => {
        if (!eventoId) return;
        window.location.href = `/repertorio?seleccionar_para=${eventoId}`;
    };

    const subtitle = temaPrincipal || ministryName;
    const showMinistryChip = Boolean(ministryName && temaPrincipal);
    const repertorioCount = !loadingPlaylist && !playlistError && playlist ? playlistItems.length : null;
    const tabs = [
        { id: 'repertorio', label: repertorioCount === null ? 'Repertorio' : `Repertorio (${repertorioCount})` },
        { id: 'equipo', label: `Equipo (${roster.length})` },
    ];
    const songMeta = (song = {}) => {
        const parts = [];
        if (song.tonalidad) parts.push(`Tono ${song.tonalidad}`);
        if (song.bpm) parts.push(`${song.bpm} BPM`);
        return parts.length ? parts.join(' · ') : (song.cantante || '');
    };
    const emptyState = (icon, title, detail, action) => (
        <div className="flex flex-col items-center px-6 py-10 text-center text-slate-400 dark:text-white/40">
            {icon}
            <p className="mt-2 text-base font-bold text-slate-800 dark:text-white/85">{title}</p>
            {detail ? <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-white/55">{detail}</p> : null}
            {action}
        </div>
    );

    return createPortal((
        <div
            role="dialog"
            aria-modal="true"
            aria-hidden={isOpen ? 'false' : 'true'}
            aria-label={`${fechaFormat}${subtitle ? ` · ${subtitle}` : ''}`}
            data-ui-modal="true"
            className={`fixed inset-0 ${openingRehearsal ? 'z-[9999]' : 'z-[140]'} flex min-h-[100dvh] items-end justify-center bg-slate-950/40 backdrop-blur-[2px] transition-opacity duration-300 dark:bg-black/60 sm:items-center sm:p-6 ${isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
            onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
        >
            <div className={`relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#F5F7FB] text-[#1C1C1E] shadow-[0_-12px_40px_rgba(15,23,42,0.18)] transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] dark:bg-[#1C1C1E] dark:text-white sm:max-h-[84dvh] sm:max-w-[600px] sm:rounded-[28px] sm:shadow-[0_28px_80px_rgba(15,23,42,0.28)] ${isOpen ? 'translate-y-0 sm:scale-100' : 'translate-y-full sm:translate-y-0 sm:scale-95'}`}>
                <div className="mx-auto mt-2 h-[5px] w-9 shrink-0 rounded-full bg-slate-300 dark:bg-white/20 sm:hidden" aria-hidden="true" />

                <div className="shrink-0 px-4 pt-3 sm:px-7 sm:pt-7">
                    <div className="flex items-start gap-2.5">
                        <div className="min-w-0 flex-1">
                            <h2 className="text-2xl font-extrabold leading-tight tracking-tight">{fechaFormat.charAt(0).toUpperCase() + fechaFormat.slice(1)}</h2>
                            {subtitle ? <p className="mt-0.5 text-[15px] font-semibold leading-snug text-action">{subtitle}</p> : null}
                            {showMinistryChip ? <p className="mt-1 text-[13px] font-medium text-slate-500 dark:text-white/55">{ministryName}</p> : null}
                        </div>
                        <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-bold tabular-nums text-slate-800 dark:bg-white/10 dark:text-white/85">
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-action" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                            {timeString}
                        </span>
                        <button
                            type="button"
                            onClick={handleClose}
                            aria-label="Cerrar detalle"
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200/90 text-slate-500 transition-colors hover:bg-slate-300 hover:text-slate-800 dark:bg-white/12 dark:text-white/70 dark:hover:bg-white/20"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                        </button>
                    </div>
                    {eventNote ? (
                        <p className="mt-2 line-clamp-2 text-sm leading-5 text-slate-500 dark:text-white/55">{eventNote}</p>
                    ) : null}

                    <a
                        href={rehearsalHref}
                        onClick={handleOpenRehearsal}
                        aria-busy={openingRehearsal ? 'true' : 'false'}
                        className={`mt-4 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl bg-action text-[17px] font-bold text-white shadow-[0_10px_22px_rgba(58,136,254,0.30)] transition-all duration-200 ${openingRehearsal ? 'pointer-events-none brightness-110' : 'hover:brightness-105 active:scale-[0.99]'}`}
                    >
                        {openingRehearsal ? (
                            <span className="h-5 w-5 rounded-full border-2 border-white/35 border-t-white motion-safe:animate-spin" aria-hidden="true" />
                        ) : (
                            <Icon icon={musicNoteIcon} className="h-5 w-5" aria-hidden="true" />
                        )}
                        <span>{openingRehearsal ? 'Abriendo Modo Ensayo' : 'Entrar a Modo Ensayo'}</span>
                    </a>

                    <div role="tablist" className="mt-4 grid grid-cols-2 gap-0.5 rounded-[10px] bg-slate-200/90 p-0.5 dark:bg-white/10">
                        {tabs.map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={activeTab === tab.id ? 'true' : 'false'}
                                onClick={() => setActiveTab(tab.id)}
                                className={`h-8 rounded-lg text-[13px] transition-colors ${activeTab === tab.id ? 'bg-white font-bold text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/20 dark:text-white' : 'font-semibold text-slate-500 hover:text-slate-700 dark:text-white/55 dark:hover:text-white/80'}`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 sm:px-7 sm:pb-7">
                    {activeTab === 'repertorio' ? (
                        <div ref={playlistSectionRef} className={`rounded-2xl transition-shadow ${flashPlaylistSection ? 'shadow-[0_0_0_2px_rgba(59,130,246,0.48)]' : ''}`}>
                            {loadingPlaylist ? (
                                <div className="flex justify-center py-12"><div className="h-8 w-8 animate-spin rounded-full border-[3px] border-action/25 border-t-action" /></div>
                            ) : playlistError ? (
                                <div role="alert">
                                    {emptyState(
                                        <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-500" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg>,
                                        'No pudimos cargar el repertorio',
                                        playlistError,
                                        <button type="button" onClick={() => fetchPlaylist(eventoId)} className="mt-4 h-11 rounded-xl bg-white px-5 text-[15px] font-semibold text-action dark:bg-white/10">Reintentar</button>,
                                    )}
                                </div>
                            ) : !playlist || playlistItems.length === 0 ? (
                                emptyState(
                                    <Icon icon={musicNoteIcon} className="h-7 w-7" aria-hidden="true" />,
                                    !playlist ? 'Sin repertorio asignado' : 'Repertorio sin canciones',
                                    canManageRepertorio ? null : 'El líder lo agrega desde Gestionar.',
                                    canManageRepertorio ? (
                                        <button type="button" onClick={handleManageRepertorio} className="mt-4 h-11 rounded-xl bg-white px-5 text-[15px] font-semibold text-action dark:bg-white/10">{manageRepertorioLabel}</button>
                                    ) : null,
                                )
                            ) : (
                                <>
                                    <ol className="divide-y divide-slate-200/80 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-white/[0.06]">
                                        {playlistItems.map((item, idx) => {
                                            const c = item.canciones || {};
                                            const order = idx + 1;
                                            return (
                                                <li key={`${item.cancion_id || c.id || idx}-${order}`} className="flex min-h-[62px] items-center gap-3 px-4 py-2.5">
                                                    <span className="w-[18px] shrink-0 text-center text-[15px] font-bold text-slate-400 dark:text-white/40">{order}</span>
                                                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-white/10">
                                                        <SongArtwork song={c} />
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-base font-bold leading-tight">{c.titulo || 'Sin título'}</span>
                                                        <span className="mt-0.5 block truncate text-sm text-slate-500 dark:text-white/55">{songMeta(c)}</span>
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ol>
                                    {canManageRepertorio && (
                                        <button
                                            type="button"
                                            onClick={handleManageRepertorio}
                                            className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[15px] font-semibold text-action transition-colors hover:bg-slate-50 dark:bg-white/[0.06] dark:hover:bg-white/10"
                                        >
                                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                                                <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                            </svg>
                                            <span>{manageRepertorioLabel}</span>
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    ) : rosterGroups.length > 0 ? (
                        <div className="grid gap-1">
                            {rosterGroups.map((group) => (
                                <section key={group.key}>
                                    <h3 className={`px-4 pb-2 pt-3 text-[12px] font-bold uppercase tracking-[0.08em] ${group.accent}`}>{group.label}</h3>
                                    <ul className="divide-y divide-slate-200/80 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-white/[0.06]">
                                        {group.members.map(({ assignment, profile, role }) => {
                                            const roleName = role?.nombre || assignment?.roles?.nombre || 'Equipo';
                                            const displayName = getCleanName(profile.nombre) || profile.nombre || 'Persona';
                                            return (
                                                <li key={`${assignment.rol_id}-${profile.id || profile.email || displayName}`} className="flex min-h-[58px] items-center gap-3 px-4 py-2">
                                                    <span className="relative h-9 w-9 shrink-0">
                                                        {profile.avatar_url ? (
                                                            <img
                                                                src={profile.avatar_url}
                                                                alt=""
                                                                crossOrigin="anonymous"
                                                                loading="lazy"
                                                                decoding="async"
                                                                className="h-full w-full rounded-full object-cover"
                                                            />
                                                        ) : (
                                                            <span className="flex h-full w-full items-center justify-center rounded-full bg-action/12 text-sm font-bold text-action">
                                                                {getInitials(profile.nombre)}
                                                            </span>
                                                        )}
                                                        <span className="absolute -bottom-1 -right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-white text-action shadow-[0_1px_4px_rgba(15,23,42,0.18)] dark:bg-zinc-800">
                                                            <RosterIcon role={role} />
                                                        </span>
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-base font-semibold leading-tight">{displayName}</span>
                                                        <span className="mt-0.5 block truncate text-sm text-slate-500 dark:text-white/55">{roleName}</span>
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    ) : (
                        emptyState(
                            <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></svg>,
                            'Nadie asignado aún al equipo',
                            null,
                            null,
                        )
                    )}
                    {isAdmin && eventoId && !eventData?.isVirtual && typeof window.requestEventDelete === 'function' && (
                        <button
                            type="button"
                            onClick={() => window.requestEventDelete(eventData.dbData)}
                            className="mt-5 flex min-h-12 w-full items-center justify-center rounded-2xl text-[15px] font-semibold text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-300"
                        >
                            Eliminar evento…
                        </button>
                    )}
                </div>
            </div>

            {openingRehearsal && (
                <div className="fixed inset-0 z-[260] flex min-h-[100dvh] items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_34%,rgba(59,130,246,0.13),transparent_32%),linear-gradient(180deg,#10151d_0%,#090c12_100%)] px-6 text-white">
                    <div className="flex w-full max-w-md flex-col items-center text-center" role="status" aria-live="polite">
                        <span className="h-12 w-12 rounded-full border-[3px] border-blue-200/20 border-t-blue-200 motion-safe:animate-spin" aria-hidden="true" />
                        <p className="mt-7 text-[0.72rem] font-black uppercase tracking-[0.3em] text-blue-200/72">Modo Ensayo</p>
                        <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Abriendo ensayo...</h2>
                        <p className="mt-3 text-sm font-semibold leading-6 text-white/58 sm:text-base">Preparando repertorio, acordes y recursos.</p>
                        <div className="mt-7 h-1.5 w-full max-w-64 overflow-hidden rounded-full bg-white/8" aria-hidden="true">
                            <div className="live-director-indeterminate h-full w-1/3 rounded-full bg-blue-300/86" />
                        </div>
                    </div>
                </div>
            )}
        </div>
    ), document.body);
}
