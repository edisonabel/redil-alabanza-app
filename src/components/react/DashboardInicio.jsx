import { useEffect, useRef, useState } from 'react';
import BotonNotificaciones from './BotonNotificaciones.jsx';
import { buildEventHeadline } from '../../lib/event-display.js';
import { isEventRepertoryManagerRoleCode } from '../../lib/role-permissions.js';

const APP_TIME_ZONE = 'America/Bogota';

const getFirstName = (fullName) => {
    if (!fullName || typeof fullName !== 'string') return '';
    return fullName.trim().split(' ')[0] || '';
};

const formatDayMonth = (isoDate) => {
    if (!isoDate || typeof isoDate !== 'string') return '';
    const safeDate = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(safeDate.getTime())) return '';
    return safeDate.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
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

const getMonthName = (monthNumber) => {
    if (!monthNumber) return '';
    const safeDate = new Date(2026, monthNumber - 1, 1);
    if (Number.isNaN(safeDate.getTime())) return '';
    return safeDate.toLocaleDateString('es-ES', { month: 'long' });
};


const SERVICE_PHOTOS = ['/inicio/servicio-1.webp', '/inicio/servicio-2.webp', '/inicio/servicio-3.webp'];

const dayKeyInZone = (date) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
    return Date.parse(`${parts}T00:00:00Z`);
};

const daysUntil = (isoString) => {
    if (!isoString) return null;
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return null;
    return Math.round((dayKeyInZone(date) - dayKeyInZone(new Date())) / 86400000);
};

const whenLabel = (days, isFirst) => {
    if (days === null) return isFirst ? 'Próximo' : '';
    const text = days <= 0 ? 'Hoy' : days === 1 ? 'Mañana' : `En ${days} días`;
    return isFirst ? `Próximo · ${days > 1 ? `en ${days} días` : text.toLowerCase()}` : text;
};

const formatCardDate = (isoString) => {
    if (!isoString) return 'Fecha por definir';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return 'Fecha por definir';
    const weekday = date.toLocaleDateString('es-ES', { weekday: 'short', timeZone: APP_TIME_ZONE }).replace('.', '');
    const day = date.toLocaleDateString('es-ES', { day: 'numeric', timeZone: APP_TIME_ZONE });
    const month = date.toLocaleDateString('es-ES', { month: 'short', timeZone: APP_TIME_ZONE }).replace('.', '');
    const time = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: APP_TIME_ZONE });
    return `${weekday} ${day} ${month} · ${time}`;
};

const SectionHeader = ({ title, count, linkLabel, href, onClick }) => (
    <div className="flex items-baseline justify-between gap-3 px-5 lg:px-0">
        <h2 className="text-[22px] font-bold tracking-tight text-content">
            {title}
            {typeof count === 'number' ? <span className="text-[15px] font-semibold text-content-muted"> · {count}</span> : null}
        </h2>
        {linkLabel && href ? (
            <a href={href} data-astro-prefetch="hover" className="text-[15px] font-semibold text-action">{linkLabel}</a>
        ) : null}
        {linkLabel && onClick ? (
            <button type="button" onClick={onClick} className="text-[15px] font-semibold text-action">{linkLabel}</button>
        ) : null}
    </div>
);

const chevron = (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-content-muted/70" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
);

const ListRow = ({ icon, label, href, onClick, trailing }) => {
    const content = (
        <>
            <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg bg-slate-200/80 text-content dark:bg-white/10">{icon}</span>
            <span className="min-w-0 flex-1 text-[15px] font-medium text-content">{label}</span>
            {trailing ?? chevron}
        </>
    );
    const cls = 'flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-200/50 dark:hover:bg-white/[0.04]';
    return href
        ? <a href={href} data-astro-prefetch="hover" className={cls}>{content}</a>
        : <button type="button" onClick={onClick} className={cls}>{content}</button>;
};

const Icon = ({ d, children }) => (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {d ? <path d={d} /> : children}
    </svg>
);

const TOOLS = [
    { href: '/herramientas/metronomo', photo: '/inicio/metronomo.webp', title: 'Metrónomo', sub: 'Tempo y compás' },
    { href: '/herramientas/afinador', photo: '/inicio/afinador.webp', title: 'Afinador', sub: 'Guitarra o voz' },
    { href: '/herramientas/calentamiento-vocal', photo: '/inicio/calentamiento.webp', title: 'Calentamiento', sub: 'Ejercicios vocales' },
];

/** @param {{ usuario?: any; proximosServicios?: any[]; eventosEspeciales?: any[]; cumpleanerosMes?: any[]; cumpleanerosTodos?: any[]; todayLabel?: string; currentMonthLabel?: string; userId?: string | null; canManageOperations?: boolean }} props */
const PODIO_ORDEN = [1, 0, 2];
const PODIO_ALTURA = ['h-[76px]', 'h-[54px]', 'h-[40px]'];
// Barras del podio: oro, plata y bronce suaves (en oscuro, más tenues).
const PODIO_BARRA = [
    'bg-linear-to-b from-[#F4B400]/45 to-[#F4B400]/15 dark:from-[#F4B400]/30 dark:to-[#F4B400]/[0.06]',
    'bg-linear-to-b from-[#9AA4B2]/45 to-[#9AA4B2]/15 dark:from-[#C9D2DE]/34 dark:to-[#C9D2DE]/[0.06]',
    'bg-linear-to-b from-[#C77B43]/45 to-[#C77B43]/15 dark:from-[#C77B43]/30 dark:to-[#C77B43]/[0.06]',
];
const PODIO_MEDALLA = [
    'bg-[#F4B400] text-white',
    'bg-[#9AA4B2] text-white',
    'bg-[#C77B43] text-white',
];

const Podio = ({ items, renderTop, renderName }) => (
    <div className="grid grid-cols-3 items-end gap-2.5">
        {PODIO_ORDEN.map((posicion) => {
            const item = items[posicion];
            if (!item) return <div key={`vacio-${posicion}`} />;
            return (
                <div key={item.id} className="flex min-w-0 flex-col items-center text-center">
                    <div className="relative">
                        {renderTop(item, posicion)}
                        <span className={`absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-extrabold ring-[3px] ring-[#F5F7FB] dark:ring-black ${PODIO_MEDALLA[posicion]}`}>
                            {posicion + 1}
                        </span>
                    </div>
                    <p className="mt-2.5 line-clamp-2 w-full break-words text-[14px] font-semibold leading-tight text-content">{renderName(item)}</p>
                    <p className="mt-0.5 text-[12px] text-content-muted">{item.veces === 1 ? '1 vez' : `${item.veces} veces`}</p>
                    <div className={`mt-2 w-full rounded-t-xl ${PODIO_BARRA[posicion]} ${PODIO_ALTURA[posicion]}`} />
                </div>
            );
        })}
    </div>
);

const PodiosFinDeAno = ({ podios }) => {
    if (!podios) return null;
    const { year, personas = [], canciones = [] } = podios;
    return (
        <section className="flex flex-col gap-3" aria-label={`Podios ${year}`}>
            <div className="px-5 lg:px-0">
                <h2 className="text-[22px] font-bold tracking-tight text-content">Lo mejor de {year}</h2>
                <p className="mt-0.5 text-[15px] text-content-muted">Gracias por tu servicio este año.</p>
            </div>
            <div className="flex flex-col gap-6 px-5 lg:grid lg:grid-cols-2 lg:gap-8 lg:px-0">
                {personas.length > 0 ? (
                    <div>
                        <h3 className="mb-3 px-1 text-[13px] uppercase tracking-[0.02em] text-content-muted">Quienes más sirvieron</h3>
                        <Podio
                            items={personas}
                            renderName={(persona) => getFirstName(persona.nombre) || persona.nombre}
                            renderTop={(persona, posicion) => (
                                <span className={`flex items-center justify-center overflow-hidden rounded-full bg-action/12 font-bold text-action ${posicion === 0 ? 'h-[72px] w-[72px] text-[22px]' : 'h-[58px] w-[58px] text-[18px]'}`}>
                                    {persona.avatar_url ? (
                                        <img src={persona.avatar_url} alt="" crossOrigin="anonymous" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                                    ) : getInitials(persona.nombre)}
                                </span>
                            )}
                        />
                    </div>
                ) : null}
                {canciones.length > 0 ? (
                    <div>
                        <h3 className="mb-3 px-1 text-[13px] uppercase tracking-[0.02em] text-content-muted">Canciones más cantadas</h3>
                        <Podio
                            items={canciones}
                            renderName={(cancion) => cancion.titulo}
                            renderTop={(cancion, posicion) => (
                                <span className={`flex items-center justify-center rounded-[14px] bg-action text-white ${posicion === 0 ? 'h-[72px] w-[72px]' : 'h-[58px] w-[58px]'}`}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={posicion === 0 ? 'h-8 w-8' : 'h-6 w-6'} aria-hidden="true">
                                        <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
                                    </svg>
                                </span>
                            )}
                        />
                    </div>
                ) : null}
            </div>
        </section>
    );
};

/** @param {Record<string, any>} props */
const DashboardInicio = ({
    usuario,
    proximosServicios = [],
    eventosEspeciales = [],
    cumpleanerosMes = [],
    cumpleanerosTodos = [],
    todayLabel = '',
    currentMonthLabel = '',
    userId = null,
    canManageOperations = false,
    podios,
}) => {
    const [isDark, setIsDark] = useState(false);
    const [devicePlatform, setDevicePlatform] = useState('other');
    const [canInstallPrompt, setCanInstallPrompt] = useState(false);
    const [isStandaloneApp, setIsStandaloneApp] = useState(false);
    const [installNotice, setInstallNotice] = useState('');
    const [installModal, setInstallModal] = useState({ open: false, title: '', steps: [], platform: 'ios' });
    const [birthdaysModalOpen, setBirthdaysModalOpen] = useState(false);
    const installPromptRef = useRef(null);

    useEffect(() => {
        const scrollRoot = document.getElementById('dashboard-scroll-root');
        if (scrollRoot) scrollRoot.scrollTop = 0;
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        return () => {
        };
    }, []);

    useEffect(() => {
        const syncThemeState = () => setIsDark(document.documentElement.classList.contains('dark'));
        syncThemeState();
        window.addEventListener('redil:theme-changed', syncThemeState);
        document.addEventListener('astro:page-load', syncThemeState);
        return () => {
            window.removeEventListener('redil:theme-changed', syncThemeState);
            document.removeEventListener('astro:page-load', syncThemeState);
        };
    }, []);

    const toggleDarkMode = () => {
        setIsDark((prev) => {
            const next = !prev;
            if (window.__REDIL_THEME_MANAGER__?.setTheme) {
                window.__REDIL_THEME_MANAGER__.setTheme(next ? 'dark' : 'light');
            } else {
                document.documentElement.classList.toggle('dark', next);
                localStorage.setItem('theme', next ? 'dark' : 'light');
            }
            return next;
        });
    };

    const handleOpenOnboarding = () => {
        if (typeof window === 'undefined') return;
        if (typeof window.openOnboarding === 'function') {
            window.openOnboarding();
            return;
        }
        window.__REDIL_OPEN_ONBOARDING_PENDING__ = true;
        window.dispatchEvent(new CustomEvent('redil:open-onboarding'));
    };

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;

        const ua = window.navigator.userAgent.toLowerCase();
        const isIOS = /iphone|ipad|ipod/.test(ua);
        const isAndroid = /android/.test(ua);
        const mediaStandalone = window.matchMedia('(display-mode: standalone)');

        const syncStandalone = () => {
            const standalone = mediaStandalone.matches || window.navigator.standalone === true;
            setIsStandaloneApp(Boolean(standalone));
            if (standalone) {
                setCanInstallPrompt(false);
            }
        };

        syncStandalone();

        if (isIOS) setDevicePlatform('ios');
        else if (isAndroid) setDevicePlatform('android');
        else setDevicePlatform('other');

        const onBeforeInstallPrompt = (event) => {
            event.preventDefault();
            installPromptRef.current = event;
            setCanInstallPrompt(true);
            setInstallNotice('');
        };

        const onAppInstalled = () => {
            installPromptRef.current = null;
            setCanInstallPrompt(false);
            setInstallNotice('Aplicacion instalada correctamente.');
            syncStandalone();
        };

        const legacyMediaStandalone = /** @type {{
         * addListener?: (listener: (event: MediaQueryListEvent) => void) => void,
         * removeListener?: (listener: (event: MediaQueryListEvent) => void) => void
         * }} */ (mediaStandalone);
        if (typeof mediaStandalone.addEventListener === 'function') {
            mediaStandalone.addEventListener('change', syncStandalone);
        } else if (typeof legacyMediaStandalone.addListener === 'function') {
            legacyMediaStandalone.addListener(syncStandalone);
        }

        window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
        window.addEventListener('appinstalled', onAppInstalled);

        return () => {
            window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
            window.removeEventListener('appinstalled', onAppInstalled);
            if (typeof mediaStandalone.removeEventListener === 'function') {
                mediaStandalone.removeEventListener('change', syncStandalone);
            } else if (typeof legacyMediaStandalone.removeListener === 'function') {
                legacyMediaStandalone.removeListener(syncStandalone);
            }
        };
    }, []);

    const openInstallHelpModal = (platform) => {
        if (platform === 'android') {
            setInstallModal({
                open: true,
                platform: 'android',
                title: 'Instalar la app en Android',
                steps: [
                    'Abre el menu del navegador (tres puntos).',
                    'Toca "Agregar a pantalla de inicio" o "Instalar app".',
                    'Confirma y quedara como app en tu inicio.',
                ],
            });
            return;
        }

        setInstallModal({
            open: true,
            platform: 'ios',
            title: 'Instalar la app en iOS',
            steps: [
                'Abre esta pagina en Safari.',
                'Toca el boton Compartir.',
                'Selecciona "Añadir a pantalla de inicio".',
                'Confirma y aparecera como app en el inicio.',
            ],
        });
    };

    const handleInstallAndroid = async () => {
        if (installPromptRef.current) {
            const promptEvent = installPromptRef.current;
            promptEvent.prompt();
            const choice = await promptEvent.userChoice;
            installPromptRef.current = null;
            setCanInstallPrompt(false);
            if (choice?.outcome === 'accepted') {
                setInstallNotice('Instalacion iniciada en Android.');
            } else {
                setInstallNotice('Instalacion cancelada.');
            }
            return;
        }

        openInstallHelpModal('android');
    };

    const handleInstallIOS = () => {
        setInstallNotice('');
        openInstallHelpModal('ios');
    };

    const nombre = usuario?.nombre ? getFirstName(usuario.nombre) : 'M\u00FAsico';
    const fechaHoy = todayLabel || 'Hoy';
    const fechaHoyCorta = fechaHoy.replace(/,/g, '').replace(/\s+de\s+\d{4}$/, '');
    const fechaHoyCapitalizada = fechaHoyCorta.charAt(0).toUpperCase() + fechaHoyCorta.slice(1);
    const mesActualStr = currentMonthLabel || '';
    const cumpleanerosPorMes = cumpleanerosTodos.reduce((groups, persona) => {
        if (!persona?.mes) return groups;
        const month = persona.mes;
        const existingGroup = groups.find((group) => group.month === month);
        if (existingGroup) {
            existingGroup.personas.push(persona);
        } else {
            groups.push({
                month,
                label: getMonthName(month),
                personas: [persona],
            });
        }
        return groups;
    }, []);

    const isAdmin = Boolean(usuario?.is_admin);
    const avatarUrl = usuario?.avatar_url || '';

    const openDetalle = (evento, focusSection = 'repertorio') => {
        if (typeof window === 'undefined') return;
        const detallePayload = { id: evento.id, isVirtual: false, fecha: new Date(evento.fecha_hora), dbData: evento };
        const tryOpen = (attempt = 0) => {
            if (window.openDetalleReact) {
                window.openDetalleReact(detallePayload, { focusSection });
                return;
            }
            if (attempt < 12) window.setTimeout(() => tryOpen(attempt + 1), 120);
        };
        tryOpen();
    };

    return (
        <>
        <div className={`mx-auto flex w-full max-w-[1180px] flex-col gap-7 pb-8 selection:bg-brand/20 lg:gap-8 ${isStandaloneApp ? 'pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-8' : ''}`}>
            <header className="px-5 pt-0 lg:px-0">
                <div className="mb-3.5 flex items-center gap-2.5 lg:hidden">
                    <a href="/" aria-label="Inicio Redil" className="block h-14 w-14 overflow-hidden rounded-[13px] bg-white dark:bg-transparent">
                        <img src="/LOGO%20REDIL%20LIGHT.png" alt="Redil" decoding="async" className="h-full w-full object-contain dark:hidden" />
                        <img src="/LOGO%20REDIL.png" alt="Redil" decoding="async" className="hidden h-full w-full object-contain dark:block" />
                    </a>
                    <span className="flex-1" />
                    <button
                        type="button"
                        onClick={toggleDarkMode}
                        aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                        className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-content dark:bg-white/10"
                    >
                        {isDark ? (
                            <Icon><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Icon>
                        ) : (
                            <Icon d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                        )}
                    </button>
                    <a href="/perfil" aria-label="Tu perfil" className="flex h-[58px] w-[58px] items-center justify-center overflow-hidden rounded-full bg-[#E8EDF8] text-[19px] font-bold text-content dark:bg-white/10">
                        {avatarUrl ? <img src={avatarUrl} alt="" crossOrigin="anonymous" decoding="async" className="h-full w-full object-cover" /> : getInitials(usuario?.nombre || nombre).slice(0, 1)}
                    </a>
                </div>
                <p className="text-[13px] font-semibold uppercase tracking-[0.04em] text-content-muted">{fechaHoyCapitalizada}</p>
                <div className="mt-0.5 flex items-center justify-between gap-3">
                    <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-content">Hola, {nombre}</h1>
                    <button type="button" hidden data-tutorial-help="PP,INI" data-tutorial-label="Inicio" aria-label="Ver tutoriales de Inicio" className="tutorial-help-btn">?</button>
                </div>
            </header>

            <section className="flex flex-col gap-3" data-tour="assignments">
                <SectionHeader
                    title="Tus asignaciones"
                    count={proximosServicios.length > 0 ? proximosServicios.length : undefined}
                    linkLabel="Ver agenda"
                    href="/programacion"
                />
                {proximosServicios.length === 0 ? (
                    <div className="mx-5 flex flex-col items-center gap-1 rounded-[22px] bg-slate-100 px-6 py-10 text-center dark:bg-white/[0.06] lg:mx-0">
                        <Icon><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></Icon>
                        <p className="mt-1 text-base font-bold text-content">Sin asignaciones</p>
                        <p className="text-sm text-content-muted">No tienes servicios próximos asignados.</p>
                    </div>
                ) : (
                    <div className="hide-scrollbar flex snap-x snap-mandatory scroll-pl-5 gap-3 overflow-x-auto px-5 lg:grid lg:grid-cols-3 lg:gap-4 lg:overflow-visible lg:px-0">
                        {proximosServicios.map((servicio, index) => {
                            const evento = servicio.eventos || servicio;
                            const headline = buildEventHeadline(evento, evento.titulo || 'Servicio');
                            const hasSetlist = Boolean(servicio?.has_setlist);
                            const setlistCount = Number(servicio?.setlist_count || 0);
                            const crearSetlistHref = servicio?.crear_setlist_href || `/repertorio?seleccionar_para=${evento.id}`;
                            const roleCodes = Array.isArray(servicio?.mi_rol_codigos) ? servicio.mi_rol_codigos : [];
                            const canManageSetlist = Boolean(isAdmin || roleCodes.some(isEventRepertoryManagerRoleCode));
                            const misRoles = Array.isArray(servicio.mis_roles) && servicio.mis_roles.length > 0
                                ? servicio.mis_roles
                                : [servicio.roles?.nombre || 'Miembro'];
                            const when = whenLabel(daysUntil(evento.fecha_hora), index === 0);
                            const estado = hasSetlist
                                ? `Setlist listo · ${setlistCount} ${setlistCount === 1 ? 'canción' : 'canciones'}`
                                : canManageSetlist ? 'Falta el setlist' : 'Setlist en preparación';
                            const action = hasSetlist
                                ? { label: 'Ensayar', href: `/ensayo/${evento.id}` }
                                : canManageSetlist
                                    ? { label: 'Crear setlist', href: crearSetlistHref }
                                    : { label: 'Ver detalle', onClick: () => openDetalle(evento) };

                            return (
                                <article
                                    key={servicio.id || `${evento.id}-${evento.fecha_hora}`}
                                    className="relative h-[340px] w-[300px] shrink-0 snap-start overflow-hidden rounded-[22px] bg-slate-800 bg-cover bg-center text-white lg:h-[260px] lg:w-auto"
                                    style={{ backgroundImage: `url('${SERVICE_PHOTOS[index % SERVICE_PHOTOS.length]}')` }}
                                >
                                    <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.1)_0%,rgba(0,0,0,0.3)_40%,rgba(10,10,12,0.94)_100%)]" />
                                    {when ? (
                                        <span className="absolute left-3.5 top-3.5 rounded-full border border-white/30 bg-white/20 px-2.5 py-1.5 text-xs font-bold backdrop-blur-sm">{when}</span>
                                    ) : null}
                                    <div className="absolute inset-x-4 bottom-4 flex flex-col gap-3">
                                        <button
                                            type="button"
                                            onClick={() => openDetalle(evento)}
                                            aria-label={`Ver detalle de ${headline}`}
                                            className="block text-left text-white"
                                        >
                                            <span className="block text-xs font-semibold uppercase tracking-[0.04em] text-white/75">{formatCardDate(evento.fecha_hora)}</span>
                                            <span className="mt-1 block text-[22px] font-extrabold leading-[1.1] tracking-[-0.02em] line-clamp-2">{headline}</span>
                                            <span className="mt-1 block truncate text-sm text-white/80">{misRoles.join(' / ')}</span>
                                        </button>
                                        <div className="flex items-center gap-2">
                                            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-semibold text-white/85">
                                                <span className="h-2 w-2 shrink-0 rounded-full bg-action" />
                                                <span className="truncate">{estado}</span>
                                            </span>
                                            {action.href ? (
                                                <a
                                                    href={action.href}
                                                    data-tour={index === 0 ? 'setlist' : undefined}
                                                    className="flex h-10 shrink-0 items-center rounded-full bg-white px-4 text-sm font-bold text-[#1C1C1E]"
                                                >
                                                    {action.label}
                                                </a>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={action.onClick}
                                                    data-tour={index === 0 ? 'setlist' : undefined}
                                                    className="flex h-10 shrink-0 items-center rounded-full bg-white px-4 text-sm font-bold text-[#1C1C1E]"
                                                >
                                                    {action.label}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            <section className="flex flex-col gap-3" data-tour="environment">
                <SectionHeader title="Herramientas" linkLabel="Ver todas" href="/herramientas" />
                <div className="grid grid-cols-2 gap-3 px-5 lg:grid-cols-4 lg:gap-4 lg:px-0">
                    {TOOLS.map((tool) => (
                        <a
                            key={tool.href}
                            href={tool.href}
                            data-astro-prefetch="hover"
                            className="relative h-[120px] overflow-hidden rounded-[18px] bg-slate-700 bg-cover bg-center text-white"
                            style={{ backgroundImage: `url('${tool.photo}')` }}
                        >
                            <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0)_30%,rgba(10,10,12,0.88)_100%)]" />
                            <span className="absolute inset-x-3.5 bottom-3 flex flex-col">
                                <span className="text-base font-bold">{tool.title}</span>
                                <span className="text-xs text-white/80">{tool.sub}</span>
                            </span>
                        </a>
                    ))}
                    <a
                        href="/historial-cantos"
                        data-astro-prefetch="hover"
                        data-tour="song-history-entry"
                        className="relative h-[120px] overflow-hidden rounded-[18px] bg-[#1C1C1E] text-white dark:bg-white/10"
                    >
                        <span className="absolute left-3.5 top-3.5 text-white/70">
                            <Icon><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></Icon>
                        </span>
                        <span className="absolute inset-x-3.5 bottom-3 flex flex-col">
                            <span className="text-base font-bold">Servicios pasados</span>
                            <span className="text-xs text-white/70">Cantos y programas</span>
                        </span>
                    </a>
                </div>
            </section>

            <div className="flex flex-col gap-7 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8" data-tour="extras">
                <div className="flex flex-col gap-7">
                    {eventosEspeciales.length > 0 ? (
                        <section className="flex flex-col gap-3">
                            <SectionHeader title="Eventos especiales" />
                            <div className="mx-5 divide-y divide-slate-200/80 overflow-hidden rounded-2xl bg-slate-100 dark:divide-white/10 dark:bg-white/[0.06] lg:mx-0">
                                {eventosEspeciales.map((evento) => (
                                    <div key={evento.id} className="flex items-start gap-3 px-4 py-3">
                                        <span className="mt-0.5 flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg bg-action/12 text-action">
                                            <Icon><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></Icon>
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[15px] font-semibold text-content">{evento.titulo}</span>
                                            <span className="block text-sm text-content-muted">{formatDayMonth(evento.fecha)}</span>
                                            {evento.descripcion ? <span className="mt-0.5 block text-sm text-content-muted line-clamp-2">{evento.descripcion}</span> : null}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </section>
                    ) : null}

                    <section className="flex flex-col gap-3">
                        <SectionHeader
                            title="Cumpleaños"
                            linkLabel={cumpleanerosTodos.length > 0 ? 'Ver todos' : undefined}
                            onClick={cumpleanerosTodos.length > 0 ? () => setBirthdaysModalOpen(true) : undefined}
                        />
                        {cumpleanerosMes.length === 0 ? (
                            <p className="px-5 text-sm text-content-muted lg:px-0">Nadie cumple años este mes.</p>
                        ) : (
                            <div className="hide-scrollbar flex gap-2 overflow-x-auto px-5 py-1 lg:flex-wrap lg:overflow-visible lg:px-0">
                                {cumpleanerosMes.map((persona, index) => (
                                    <div key={persona.id} className="flex w-[84px] shrink-0 flex-col items-center gap-1.5 text-center">
                                        <span className={`flex h-[60px] w-[60px] items-center justify-center overflow-hidden rounded-full bg-slate-200 text-xl font-bold text-content dark:bg-white/10 ${index === 0 ? 'shadow-[0_0_0_3px_rgb(var(--bg-background)),0_0_0_5px_rgb(var(--color-action))]' : ''}`}>
                                            {persona.avatar_url ? (
                                                <img src={persona.avatar_url} alt="" crossOrigin="anonymous" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                                            ) : getInitials(persona.nombre).slice(0, 1)}
                                        </span>
                                        <span className="w-full truncate text-sm font-semibold leading-tight text-content">{getFirstName(persona.nombre)}</span>
                                        <span className="text-xs leading-tight text-content-muted">{`${persona.dia} de ${mesActualStr}`}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                </div>

                <section className="flex flex-col gap-3" data-tour="shortcuts">
                    <SectionHeader title="Para ti" />
                    <div className="mx-5 divide-y divide-slate-200/80 overflow-hidden rounded-2xl bg-slate-100 dark:divide-white/10 dark:bg-white/[0.06] lg:mx-0">
                        <BotonNotificaciones userId={userId || null} rowMode />
                        <ListRow
                            href="/perfil#ausencias"
                            label="Marcar mis ausencias"
                            icon={<Icon><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M10 14l4 4M14 14l-4 4" /></Icon>}
                        />
                        {!isStandaloneApp ? (
                            <ListRow
                                onClick={devicePlatform === 'ios' ? handleInstallIOS : handleInstallAndroid}
                                label="Instalar la app"
                                icon={<Icon><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M12 18h.01" /></Icon>}
                                trailing={<span className="text-sm font-semibold text-action">{canInstallPrompt ? 'Instalar' : 'Ver pasos'}</span>}
                            />
                        ) : null}
                        <ListRow
                            onClick={handleOpenOnboarding}
                            label="Ayuda y recorrido"
                            icon={<Icon><circle cx="12" cy="12" r="9" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" /></Icon>}
                        />
                        {canManageOperations ? (
                            <div className="lg:hidden">
                                <ListRow
                                    href="/configuracion"
                                    label="Configuración"
                                    icon={<Icon><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></Icon>}
                                />
                            </div>
                        ) : null}
                        {isAdmin ? (
                            <ListRow
                                href="/panel"
                                label="Estadísticas"
                                icon={<Icon><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Icon>}
                            />
                        ) : null}
                        <div className="hidden lg:block">
                            <ListRow
                                onClick={toggleDarkMode}
                                label={isDark ? 'Modo claro' : 'Modo oscuro'}
                                icon={isDark ? <Icon><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2" /></Icon> : <Icon d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />}
                                trailing={<span className={`relative h-[26px] w-11 shrink-0 rounded-full transition-colors ${isDark ? 'bg-action' : 'bg-slate-300'}`}><span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all ${isDark ? 'left-[21px]' : 'left-[3px]'}`} /></span>}
                            />
                        </div>
                    </div>
                    {installNotice && !isStandaloneApp ? <p className="px-5 text-xs text-content-muted lg:px-0">{installNotice}</p> : null}
                </section>
            </div>

            <PodiosFinDeAno podios={podios} />
        </div>

        {birthdaysModalOpen && (
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Cumpleaños del equipo"
                className="fixed inset-0 z-[155] flex min-h-[100dvh] items-end justify-center bg-slate-950/40 backdrop-blur-[2px] sm:items-center sm:p-6"
                onClick={() => setBirthdaysModalOpen(false)}
            >
                <div
                    className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#F5F7FB] text-content dark:bg-[#1C1C1E] sm:max-w-2xl sm:rounded-[28px]"
                    onClick={(event) => event.stopPropagation()}
                >
                    <div className="mx-auto mt-2 h-[5px] w-9 shrink-0 rounded-full bg-slate-300 dark:bg-white/20 sm:hidden" aria-hidden="true" />
                    <div className="flex shrink-0 items-center gap-3 px-5 pb-2 pt-4 sm:px-7 sm:pt-6">
                        <h3 className="flex-1 text-2xl font-extrabold tracking-tight">Cumpleaños</h3>
                        <button
                            type="button"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200/90 text-slate-500 dark:bg-white/12 dark:text-white/70"
                            onClick={() => setBirthdaysModalOpen(false)}
                            aria-label="Cerrar cumpleaños"
                        >
                            <Icon d="M18 6 6 18M6 6l12 12" />
                        </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] sm:px-7 sm:pb-7">
                        {cumpleanerosPorMes.map((grupo) => (
                            <section key={grupo.month}>
                                <h4 className="px-4 pb-2 pt-4 text-[12px] font-bold uppercase tracking-[0.08em] text-content-muted">{grupo.label}</h4>
                                <ul className="divide-y divide-slate-200/80 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-white/[0.06]">
                                    {grupo.personas
                                        .slice()
                                        .sort((a, b) => a.dia - b.dia)
                                        .map((persona, index) => {
                                            const isNextBirthday = index === 0
                                                && cumpleanerosTodos[0]?.id === persona.id
                                                && cumpleanerosTodos[0]?.mes === persona.mes;
                                            return (
                                                <li key={persona.id} className="flex min-h-[56px] items-center gap-3 px-4 py-2">
                                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-action/12 text-sm font-bold text-action">
                                                        {persona.avatar_url ? (
                                                            <img src={persona.avatar_url} alt="" crossOrigin="anonymous" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                                                        ) : getInitials(persona.nombre)}
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-base font-semibold">{persona.nombre}</span>
                                                        <span className="block text-sm text-content-muted">{`${persona.dia} de ${grupo.label}`}</span>
                                                    </span>
                                                    {isNextBirthday ? <span className="rounded-full bg-action/12 px-2.5 py-1 text-xs font-semibold text-action">Próximo</span> : null}
                                                </li>
                                            );
                                        })}
                                </ul>
                            </section>
                        ))}
                    </div>
                </div>
            </div>
        )}

        {installModal.open && (
            <div
                role="dialog"
                aria-modal="true"
                aria-label={installModal.title}
                className="fixed inset-0 z-[150] flex items-end justify-center bg-slate-950/40 backdrop-blur-[2px] sm:items-center sm:p-6"
                onClick={() => setInstallModal((prev) => ({ ...prev, open: false }))}
            >
                <div
                    className="w-full rounded-t-[28px] bg-[#F5F7FB] px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-4 text-content dark:bg-[#1C1C1E] sm:max-w-md sm:rounded-[28px] sm:p-7"
                    onClick={(event) => event.stopPropagation()}
                >
                    <div className="flex items-center gap-3">
                        <h3 className="flex-1 text-xl font-extrabold tracking-tight">{installModal.title}</h3>
                        <button
                            type="button"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200/90 text-slate-500 dark:bg-white/12 dark:text-white/70"
                            onClick={() => setInstallModal((prev) => ({ ...prev, open: false }))}
                            aria-label="Cerrar"
                        >
                            <Icon d="M18 6 6 18M6 6l12 12" />
                        </button>
                    </div>
                    <ol className="mt-4 divide-y divide-slate-200/80 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-white/[0.06]">
                        {installModal.steps.map((step, index) => (
                            <li key={`${step}-${index}`} className="flex items-start gap-3 px-4 py-3 text-[15px]">
                                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-action/12 text-xs font-bold text-action">{index + 1}</span>
                                <span>{step}</span>
                            </li>
                        ))}
                    </ol>
                </div>
            </div>
        )}
        </>
    );
};

export default DashboardInicio;
