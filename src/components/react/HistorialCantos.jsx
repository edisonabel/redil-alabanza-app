import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';

const APP_TIME_ZONE = 'America/Bogota';
const getAppDateParts = (date, options) => Object.fromEntries(
    new Intl.DateTimeFormat('es-ES', { ...options, timeZone: APP_TIME_ZONE })
        .formatToParts(date)
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, part.value])
);

const formatServiceDate = (isoString) => {
    if (!isoString) {
        return { weekday: 'FECHA', day: '--', month: '---', year: '' };
    }

    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
        return { weekday: 'FECHA', day: '--', month: '---', year: '' };
    }

    const parts = getAppDateParts(date, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });

    return {
        weekday: String(parts.weekday || '').replace('.', '').toUpperCase(),
        day: parts.day || '--',
        month: String(parts.month || '').replace('.', '').toLowerCase(),
        year: parts.year || '',
    };
};

const formatExactDate = (isoString) => {
    if (!isoString) return 'Fecha por definir';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return 'Fecha por definir';

    return date.toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: APP_TIME_ZONE,
    });
};

const formatShortDate = (isoString) => {
    if (!isoString) return 'sin fecha';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return 'sin fecha';
    const parts = getAppDateParts(date, { day: 'numeric', month: 'short', year: 'numeric' });
    const sameYear = parts.year === getAppDateParts(new Date(), { year: 'numeric' }).year;
    const month = String(parts.month || '').replace('.', '');
    return sameYear ? `${parts.day} ${month}` : `${parts.day} ${month} ${parts.year}`;
};

const formatMonthGroup = (isoString) => {
    if (!isoString) return { key: 'sin-fecha', label: 'Fecha por definir' };
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return { key: 'sin-fecha', label: 'Fecha por definir' };

    const rawLabel = date.toLocaleDateString('es-ES', {
        month: 'long',
        year: 'numeric',
        timeZone: APP_TIME_ZONE,
    });
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    const parts = getAppDateParts(date, { month: '2-digit', year: 'numeric' });

    return {
        key: `${parts.year}-${parts.month}`,
        label,
    };
};

const getInitials = (fullName) => {
    if (!fullName || typeof fullName !== 'string') return 'RD';
    return fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('');
};

const getShortName = (fullName) => {
    if (!fullName || typeof fullName !== 'string') return 'Persona';
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'Persona';
    if (parts.length === 1) return parts[0];
    return `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`;
};

function EmptyState({ children }) {
    return (
        <p className="px-4 py-10 text-center text-sm text-content-muted">{children}</p>
    );
}

const groupClass = 'overflow-hidden rounded-2xl bg-white dark:bg-[#1C1C1E]';
const rowDivider = 'border-t border-[#EEF1F6] dark:border-white/[0.08]';

function SegmentedTabs({ activeTab, onTabChange }) {
    const tabs = [
        { id: 'servicios', label: 'Servicios' },
        { id: 'ranking', label: 'Más repetidas' },
    ];

    return (
        <div role="tablist" aria-label="Vista del historial" className="grid h-9 grid-cols-2 gap-0.5 rounded-[10px] bg-[#E3E7EE] p-0.5 dark:bg-white/[0.08] md:w-80">
            {tabs.map((tab) => (
                <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => onTabChange(tab.id)}
                    className={`ui-no-press rounded-lg text-[13px] transition-colors ${
                        activeTab === tab.id
                            ? '!font-bold bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/[0.16]'
                            : '!font-semibold text-content-muted hover:text-content'
                    }`}
                >
                    {tab.label}
                </button>
            ))}
        </div>
    );
}

function ServiceRow({ service, first, expanded, onToggle }) {
    const date = formatServiceDate(service.dateIso);
    const songs = Array.isArray(service.songs) ? service.songs : [];
    const team = Array.isArray(service.team) ? service.team : [];
    const summary = songs.map((song) => song.title || 'Canción sin título').join(' · ');

    return (
        <div className={first ? '' : rowDivider}>
            <button
                type="button"
                aria-expanded={expanded}
                onClick={onToggle}
                className="ui-no-press flex min-h-[76px] w-full items-center gap-3 px-4 text-left"
            >
                <span className="flex h-[52px] w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-[#F2F5FA] dark:bg-white/[0.08]">
                    <span className="text-[10px] font-bold tracking-[0.06em] text-action">{date.weekday}</span>
                    <span className="text-xl font-extrabold leading-[1.1] tracking-tight text-content">{date.day}</span>
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-content">{service.title || 'Servicio'}</span>
                    <span className="mt-px block truncate text-[13px] !font-normal text-content-muted">{summary}</span>
                </span>
                <ChevronRight
                    className={`h-[18px] w-[18px] shrink-0 text-[#C2C8D2] transition-transform duration-200 dark:text-white/30 ${expanded ? 'rotate-90' : ''}`}
                    aria-hidden="true"
                />
            </button>

            {expanded ? (
                <div className="px-4 pb-4 pl-[76px]">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.04em] text-content-muted">Se cantó</p>
                    <ol className="mt-1.5">
                        {songs.map((song, index) => (
                            <li key={`${service.id}-${song.id}-${index}`} className="flex items-baseline gap-2.5 py-1 text-[15px] text-content">
                                <span className="w-4 shrink-0 text-right text-[13px] font-semibold tabular-nums text-content-muted">{index + 1}</span>
                                <span className="min-w-0">{song.title || 'Canción sin título'}</span>
                            </li>
                        ))}
                    </ol>

                    {team.length > 0 ? (
                        <>
                            <p className="mt-4 text-[12px] font-semibold uppercase tracking-[0.04em] text-content-muted">Quién sirvió</p>
                            <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                                {team.map((person) => (
                                    <li
                                        key={person.id}
                                        title={[person.name, ...(person.roles || [])].filter(Boolean).join(' · ')}
                                        className="flex min-w-0 items-center gap-2"
                                    >
                                        {person.avatarUrl ? (
                                            <img
                                                src={person.avatarUrl}
                                                alt=""
                                                crossOrigin="anonymous"
                                                loading="lazy"
                                                decoding="async"
                                                className="h-9 w-9 shrink-0 rounded-full object-cover"
                                            />
                                        ) : (
                                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DCE3EE] text-[12px] font-bold text-[#3B4556] dark:bg-white/10 dark:text-white">
                                                {getInitials(person.name)}
                                            </span>
                                        )}
                                        <span className="min-w-0 leading-tight">
                                            <span className="block text-[15px] font-semibold text-content">{getShortName(person.name)}</span>
                                            {person.roles?.length ? (
                                                <span className="block text-[13px] text-content-muted">{person.roles.join(' · ')}</span>
                                            ) : null}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </>
                    ) : null}

                    {service.href ? (
                        <a href={service.href} className="mt-4 inline-flex text-[15px] font-semibold text-action">
                            Ver servicio
                        </a>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}

function SongRankRow({ song, index, maxCount, first, expanded, onToggle }) {
    const history = Array.isArray(song.history) ? song.history : [];
    const lastUsage = history[0];
    const barWidth = maxCount > 0 ? Math.max(8, Math.round((Number(song.count || 0) / maxCount) * 100)) : 0;

    return (
        <div className={first ? '' : rowDivider}>
            <button
                type="button"
                aria-expanded={expanded}
                onClick={onToggle}
                className="ui-no-press flex min-h-[70px] w-full items-center gap-3 px-4 py-3 text-left"
            >
                <span className="w-6 shrink-0 text-center text-[17px] font-extrabold text-action">{index + 1}</span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-content">{song.title || 'Canción sin título'}</span>
                    <span className="mt-px block truncate text-[13px] !font-normal text-content-muted">
                        Última vez: {lastUsage ? formatShortDate(lastUsage.dateIso) : 'sin fecha'}
                    </span>
                    <span className="mt-[7px] block h-1 overflow-hidden rounded-sm bg-[#EEF1F6] dark:bg-white/[0.08]">
                        <span className="block h-full rounded-sm bg-action" style={{ width: `${barWidth}%` }} />
                    </span>
                </span>
                <span className="shrink-0 text-[15px] font-bold tabular-nums text-content" aria-label={`${song.count} ${song.count === 1 ? 'vez' : 'veces'}`}>
                    {song.count}
                </span>
            </button>

            {expanded ? (
                <div className="pb-2 pl-[52px] pr-4">
                    {history.map((usage) => (
                        <a
                            key={`${song.id}-${usage.eventId}`}
                            href={usage.href}
                            className={`block py-2.5 ${rowDivider}`}
                        >
                            <span className="block text-[14px] font-semibold text-content first-letter:uppercase">{formatExactDate(usage.dateIso)}</span>
                            <span className="mt-px block truncate text-[13px] text-content-muted">{usage.title || 'Servicio'}</span>
                        </a>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

/** @param {{ recentServices?: any[]; topSongs?: any[]; meta?: Record<string, any> }} props */
export default function HistorialCantos({ recentServices = [], topSongs = [], meta = {} }) {
    const [activeTab, setActiveTab] = useState('servicios');
    const [expandedSongId, setExpandedSongId] = useState(null);
    const [expandedServiceId, setExpandedServiceId] = useState(null);
    const serviceGroups = useMemo(() => {
        const groups = [];
        const groupsByKey = new Map();

        for (const service of recentServices) {
            const month = formatMonthGroup(service?.dateIso);
            const currentGroup = groupsByKey.get(month.key) || {
                key: month.key,
                label: month.label,
                services: [],
            };

            currentGroup.services.push(service);

            if (!groupsByKey.has(month.key)) {
                groupsByKey.set(month.key, currentGroup);
                groups.push(currentGroup);
            }
        }

        return groups;
    }, [recentServices]);
    const maxCount = useMemo(
        () => Math.max(0, ...topSongs.map((song) => Number(song?.count || 0))),
        [topSongs],
    );
    const servicesCount = Number(meta.servicesAnalyzed || 0);
    const songsCount = Number(meta.usedSongs || 0);

    return (
        <div className="text-content">
            <header>
                <div className="flex items-center justify-between gap-3">
                    <h1 className="text-[34px] font-extrabold leading-[1.15] tracking-[-0.03em] text-content">Servicios pasados</h1>
                    <button type="button" hidden data-tutorial-help="HIST" data-tutorial-label="Servicios pasados" aria-label="Ver tutoriales de Servicios pasados" className="tutorial-help-btn">?</button>
                </div>
                <p className="mt-0.5 text-[15px] text-content-muted">
                    {servicesCount} servicio{servicesCount === 1 ? '' : 's'} · {songsCount} canci{songsCount === 1 ? 'ón' : 'ones'}
                </p>
                <div className="mt-4">
                    <SegmentedTabs activeTab={activeTab} onTabChange={setActiveTab} />
                </div>
            </header>

            {activeTab === 'servicios' ? (
                <section aria-label="Últimos servicios publicados">
                    {recentServices.length === 0 ? (
                        <EmptyState>Aún no hay servicios publicados con canciones cargadas.</EmptyState>
                    ) : (
                        <>
                            {serviceGroups.map((group) => (
                                <section key={group.key} aria-labelledby={`historial-cantos-${group.key}`}>
                                    <h2
                                        id={`historial-cantos-${group.key}`}
                                        className="mb-2 mt-6 px-4 text-[13px] font-medium uppercase tracking-[0.01em] text-content-muted"
                                    >
                                        {group.label}
                                    </h2>
                                    <div className={groupClass}>
                                        {group.services.map((service, index) => (
                                            <ServiceRow
                                                key={service.id}
                                                service={service}
                                                first={index === 0}
                                                expanded={expandedServiceId === service.id}
                                                onToggle={() => setExpandedServiceId(expandedServiceId === service.id ? null : service.id)}
                                            />
                                        ))}
                                    </div>
                                </section>
                            ))}
                            <p className="mt-2 px-4 text-[13px] leading-snug text-content-muted">
                                Toca un servicio para ver qué se cantó y quién sirvió.
                            </p>
                        </>
                    )}
                </section>
            ) : (
                <section aria-label="Canciones más cantadas">
                    <h2 className="mb-2 mt-6 px-4 text-[13px] font-medium uppercase tracking-[0.01em] text-content-muted">
                        Las que más se repiten este año
                    </h2>
                    {topSongs.length === 0 ? (
                        <EmptyState>Aún no hay suficientes canciones para armar el ranking.</EmptyState>
                    ) : (
                        <>
                            <div className={groupClass}>
                                {topSongs.map((song, index) => (
                                    <SongRankRow
                                        key={song.id}
                                        song={song}
                                        index={index}
                                        maxCount={maxCount}
                                        first={index === 0}
                                        expanded={expandedSongId === song.id}
                                        onToggle={() => setExpandedSongId(expandedSongId === song.id ? null : song.id)}
                                    />
                                ))}
                            </div>
                            <p className="mt-2 px-4 text-[13px] leading-snug text-content-muted">
                                Sirve para no repetir de más y para rescatar canciones olvidadas. Toca una para ver las fechas.
                            </p>
                        </>
                    )}
                </section>
            )}
        </div>
    );
}
