import { useState } from 'react';

// Estadísticas del ministerio. Mismos datos del servidor que antes; solo cambia cómo se ven.

const SECTIONS = [
  { id: 'operacion', label: 'Servicios' },
  { id: 'repertorio', label: 'Repertorio' },
  { id: 'equipo', label: 'Equipo' },
  { id: 'sistema', label: 'Sistema' },
];

const SUBTABS = {
  operacion: [
    { id: 'resumen', label: 'Resumen' },
    { id: 'servicios', label: 'Servicios' },
    { id: 'alertas', label: 'Alertas' },
    { id: 'checks', label: 'Checks' },
  ],
  repertorio: [
    { id: 'ranking', label: 'Más cantadas' },
    { id: 'rotacion', label: 'Rotación' },
    { id: 'recursos', label: 'Recursos' },
    { id: 'distribucion', label: 'Distribución' },
  ],
  equipo: [
    { id: 'carga', label: 'Carga' },
    { id: 'roles', label: 'Roles' },
    { id: 'ausencias', label: 'Ausencias' },
    { id: 'disponibles', label: 'Disponibles' },
  ],
  sistema: [
    { id: 'eventos', label: 'Eventos' },
    { id: 'catalogo', label: 'Catálogo' },
    { id: 'perfiles', label: 'Perfiles' },
    { id: 'tecnico', label: 'Técnico' },
  ],
};

const PERIOD_SHORT = {
  proximos_45: 'Próx. 45 d',
  ultimos_30: '30 días',
  ultimos_90: '90 días',
  ultimos_365: '12 meses',
};

const TONE = {
  brand: '#175FE6',
  blue: '#0EA5E9',
  amber: '#F59E0B',
  emerald: '#10B981',
  danger: '#F43F5E',
  neutral: '#8A94A6',
};

const STATUS = {
  listo: { label: 'Listo', cls: 'bg-[#E2F6EA] text-[#1F7A4D] dark:bg-emerald-500/15 dark:text-emerald-300' },
  riesgo: { label: 'Con pendientes', cls: 'bg-[#FFF3E0] text-[#B4610E] dark:bg-amber-500/15 dark:text-amber-300' },
  incompleto: { label: 'Incompleto', cls: 'bg-[#FFE8EC] text-[#C0263F] dark:bg-rose-500/15 dark:text-rose-300' },
};

const APP_TIME_ZONE = 'America/Bogota';
const formatWith = (value, options) => {
  if (!value) return 'Sin fecha';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Sin fecha';
  return new Intl.DateTimeFormat('es-CO', { ...options, timeZone: APP_TIME_ZONE }).format(date);
};
const formatDateTime = (value) => formatWith(value, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const formatShortDate = (value) => formatWith(value, { day: 'numeric', month: 'short' });
const formatFullDateTime = (value) => formatWith(value, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

const getInitials = (name = '') =>
  String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((chunk) => chunk[0]?.toUpperCase() || '').join('') || 'RD';

// "3/4" o "75%" se dibujan como anillo; un número solo, sin anillo.
const parseRatio = (value) => {
  const text = String(value ?? '');
  const fraction = text.match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/);
  if (fraction) return Number(fraction[2]) > 0 ? Number(fraction[1]) / Number(fraction[2]) : 0;
  const percent = text.match(/^\s*(\d+(?:\.\d+)?)\s*%\s*$/);
  if (percent) return Number(percent[1]) / 100;
  return null;
};

/* ---------- piezas básicas ---------- */

function Ring({ ratio = 0, color = TONE.brand, size = 44, stroke = 6, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const safe = Math.max(0, Math.min(1, ratio));
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity="0.16" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - safe)}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      {children ? <span className="absolute inset-0 flex items-center justify-center">{children}</span> : null}
    </span>
  );
}

const Label = ({ children }) => (
  <p className="mb-2 mt-6 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted">{children}</p>
);
const Foot = ({ children }) => <p className="mt-2 px-4 text-[13px] leading-5 text-content-muted">{children}</p>;
const Group = ({ children }) => (
  <div className="divide-y divide-[#E5E8EE] overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1C1C1E]">{children}</div>
);

function Empty({ title, detail }) {
  return (
    <Group>
      <div className="px-4 py-7 text-center">
        <p className="text-[17px] font-semibold text-content">{title}</p>
        {detail ? <p className="mt-1 text-[15px] text-content-muted">{detail}</p> : null}
      </div>
    </Group>
  );
}

function Bar({ ratio = 0, color = TONE.brand }) {
  return (
    <span className="mt-2 block h-1.5 overflow-hidden rounded-full" style={{ background: `${color}22` }}>
      <span className="block h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, ratio * 100))}%`, background: color, transition: 'width 500ms ease' }} />
    </span>
  );
}

function Chevron({ open }) {
  return (
    <svg className={`h-4 w-4 shrink-0 text-[#C2C8D2] transition-transform ${open ? 'rotate-90' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
  );
}

function Avatar({ name, url, size = 36 }) {
  return url ? (
    <img src={url} alt="" crossOrigin="anonymous" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-[#EEF1F6] text-[12px] font-bold text-content-muted dark:bg-white/[0.08]" style={{ width: size, height: size }}>
      {getInitials(name)}
    </span>
  );
}

function Pill({ status }) {
  const meta = STATUS[status] || STATUS.riesgo;
  return <span className={`inline-flex h-[22px] shrink-0 items-center rounded-md px-2 text-[11px] font-bold ${meta.cls}`}>{meta.label}</span>;
}

function Segmented({ items, value, onChange, label }) {
  return (
    <div className="grid h-9 gap-0.5 rounded-[10px] bg-[#E3E7EE] p-0.5 dark:bg-white/[0.08]" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} role="tablist" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={item.id === value}
          onClick={() => onChange(item.id)}
          className={`ui-no-press truncate rounded-lg px-1 text-[13px] transition-colors ${item.id === value ? '!font-bold bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/[0.16]' : '!font-semibold text-content-muted hover:text-content'}`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function Chips({ items, value, onChange }) {
  return (
    <div className="-mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}
          className={`ui-no-press h-9 shrink-0 rounded-full px-4 text-[15px] !font-semibold transition-colors ${item.id === value ? 'bg-action text-white' : 'bg-white text-content hover:bg-[#EEF1F6] dark:bg-[#1C1C1E] dark:hover:bg-white/[0.08]'}`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- bloques ---------- */

function Kpi({ metric }) {
  const color = TONE[metric?.tone] || TONE.neutral;
  const ratio = parseRatio(metric?.value);
  return (
    <article className="flex flex-col rounded-2xl bg-white p-4 dark:bg-[#1C1C1E]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-semibold leading-4 text-content-muted">{metric?.label || 'Métrica'}</p>
        {ratio !== null ? <Ring ratio={ratio} color={color} size={30} stroke={4.5} /> : <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />}
      </div>
      <p className="mt-2 text-[30px] font-extrabold leading-none tracking-[-0.03em] text-content tabular-nums">{metric?.value || '—'}</p>
      {metric?.detail ? <p className="mt-1.5 text-[13px] leading-4 text-content-muted">{metric.detail}</p> : null}
    </article>
  );
}

function Checks({ service }) {
  const checks = service?.readinessChecks || [];
  if (!checks.length) return null;
  return (
    <>
      <Label>Para estar listos</Label>
      <Group>
        {checks.map((check) => (
          <div key={check.key} className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${check.ok ? 'bg-emerald-500 text-white' : 'bg-[#FFF3E0] text-[#B4610E] dark:bg-amber-500/15 dark:text-amber-300'}`}>
              {check.ok ? (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>
              ) : (
                <span className="text-[13px] font-extrabold leading-none">!</span>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] text-content">{check.label}</span>
              {check.detail ? <span className="block text-[13px] text-content-muted">{check.detail}</span> : null}
            </span>
          </div>
        ))}
      </Group>
    </>
  );
}

function NextService({ data }) {
  const service = data?.nextService;
  if (!service) return <Empty title={data?.emptyFocusTitle || 'Sin servicios cercanos'} detail={data?.emptyFocusDetail} />;
  const score = Number(service.readinessScore || 0);
  const color = score >= 80 ? TONE.emerald : score >= 50 ? TONE.amber : TONE.danger;
  return (
    <>
      <section className="rounded-3xl bg-white p-5 dark:bg-[#1C1C1E]">
        <div className="flex items-center gap-4">
          <Ring ratio={score / 100} color={color} size={92} stroke={10}>
            <span className="text-center">
              <span className="block text-[24px] font-extrabold leading-none tracking-[-0.03em] text-content">{score}%</span>
              <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.04em] text-content-muted">listo</span>
            </span>
          </Ring>
          <div className="min-w-0 flex-1">
            <Pill status={service.status} />
            <p className="mt-1.5 text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-content">{service.title}</p>
            <p className="mt-0.5 text-[15px] text-content-muted">{formatDateTime(service.dateIso)}</p>
            {service.leaderName ? <p className="text-[15px] text-content-muted">Dirige <span className="font-semibold text-content">{service.leaderName}</span></p> : null}
          </div>
        </div>
        {(service.summary || []).length ? (
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-[#E5E8EE] pt-4 dark:border-white/10 md:grid-cols-4">
            {service.summary.map((item) => (
              <div key={item.label} className="min-w-0">
                <p className="text-[12px] font-semibold uppercase tracking-[0.02em] text-content-muted">{item.label}</p>
                <p className="mt-0.5 text-[22px] font-extrabold tracking-[-0.02em] text-content">{item.value}</p>
                {item.detail ? <p className="text-[13px] leading-4 text-content-muted">{item.detail}</p> : null}
              </div>
            ))}
          </div>
        ) : null}
        <div className="mt-5 grid grid-cols-2 gap-2">
          {service.programacionHref ? <a href={service.programacionHref} className="flex h-11 items-center justify-center rounded-xl bg-[#EEF1F6] text-[15px] font-semibold text-content dark:bg-white/[0.08]">Programación</a> : null}
          {service.ensayoHref ? (
            <a href={service.ensayoHref} className="flex h-11 items-center justify-center rounded-xl bg-action text-[15px] font-semibold text-white">Abrir ensayo</a>
          ) : service.repertorioHref ? (
            <a href={service.repertorioHref} className="flex h-11 items-center justify-center rounded-xl bg-action text-[15px] font-semibold text-white">Cargar setlist</a>
          ) : null}
        </div>
      </section>
      <Checks service={service} />
    </>
  );
}

function ServiceRows({ items = [], data }) {
  if (!items.length) return <Empty title={data?.emptyListTitle || 'Sin servicios'} detail={data?.emptyListDetail} />;
  return (
    <Group>
      {items.map((item) => (
        <a key={item.id} href={item.ensayoHref || item.programacionHref || '#'} className="flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors hover:bg-[#F5F7FB] dark:hover:bg-white/[0.04]">
          <span className="flex w-11 shrink-0 flex-col items-center rounded-xl bg-[#EEF3FF] py-1 text-action dark:bg-action/20">
            <span className="text-[10px] font-bold uppercase leading-none">{formatWith(item.dateIso, { month: 'short' }).replace('.', '')}</span>
            <span className="text-[19px] font-extrabold leading-tight">{formatWith(item.dateIso, { day: 'numeric' })}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px] font-semibold text-content">{item.title}</span>
            <span className="block truncate text-[13px] text-content-muted">
              {item.leaderName || 'Sin líder'} · {item.setlistCount || 0} canciones · {item.rosterCount || 0} personas
            </span>
          </span>
          <Pill status={item.status} />
        </a>
      ))}
    </Group>
  );
}

function AlertRows({ items = [] }) {
  if (!items.length) return <Empty title="Sin alertas" detail="No hay pendientes que frenen un ensayo o un servicio." />;
  return (
    <Group>
      {items.map((item) => (
        <div key={item.id} className="flex items-start gap-3 px-4 py-3">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.level === 'danger' ? 'bg-rose-500' : 'bg-amber-500'}`} />
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] text-content">{item.title}</span>
            <span className="block text-[13px] text-content-muted">
              {item.serviceTitle ? `${item.serviceTitle} · ${formatShortDate(item.dateIso)} · ` : ''}{item.detail}
            </span>
          </span>
        </div>
      ))}
    </Group>
  );
}

function SongRanking({ items = [], meta = {}, errors = [] }) {
  const [open, setOpen] = useState(null);
  if (errors.length) return <Empty title="No se pudo cargar el ranking" detail={errors[0]} />;
  if (!items.length) return <Empty title={meta?.emptyTitle || 'Sin canciones usadas este año'} detail={meta?.emptyDetail} />;
  const max = Math.max(...items.map((item) => Number(item?.usage_count || item?.count || 0)), 1);
  return (
    <Group>
      {items.map((item, index) => {
        const count = Number(item?.usage_count || item?.count || 0);
        const key = item?.song_id || item?.id || index;
        const expanded = open === key;
        const color = item?.repeatAlert ? TONE.amber : TONE.brand;
        return (
          <div key={key}>
            <button type="button" onClick={() => setOpen(expanded ? null : key)} aria-expanded={expanded} className="ui-no-press flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F5F7FB] dark:hover:bg-white/[0.04]">
              <span className={`w-6 shrink-0 text-center text-[17px] !font-extrabold tabular-nums ${index < 3 ? 'text-action' : 'text-content-muted'}`}>{item?.rank || index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[17px] !font-semibold text-content">{item?.title || item?.label || 'Canción'}</span>
                  <span className="shrink-0 text-[15px] !font-bold tabular-nums" style={{ color }}>{count}×</span>
                </span>
                <span className="block text-[13px] !font-normal text-content-muted">
                  {item?.repeatAlert ? `${item.repeatAlert.label} · ` : ''}{item?.last_used_at ? `Última vez ${formatShortDate(item.last_used_at)}` : ''}
                </span>
                <Bar ratio={count / max} color={color} />
              </span>
              <Chevron open={expanded} />
            </button>
            {expanded ? (
              <div className="bg-[#F8F9FB] px-4 pb-3 pl-[52px] pt-1 dark:bg-white/[0.03]">
                {(item?.history || []).length ? item.history.map((usage) => (
                  <a key={usage.eventId} href={usage.href} className="flex items-center justify-between gap-3 py-2 text-[15px]">
                    <span className="min-w-0 truncate text-content">{usage.serviceTitle}</span>
                    <span className="shrink-0 text-content-muted">{formatShortDate(usage.dateIso)}</span>
                  </a>
                )) : <p className="py-2 text-[15px] text-content-muted">Sin fechas en el rango.</p>}
              </div>
            ) : null}
          </div>
        );
      })}
    </Group>
  );
}

function BarRows({ items = [], color = TONE.brand }) {
  if (!items.length) return <Empty title="Sin datos" />;
  const max = Math.max(...items.map((item) => Number(item?.count || 0)), 1);
  return (
    <Group>
      {items.map((item) => (
        <div key={`${item.label || item.title}-${item.count}`} className="px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-[17px] text-content">{item.label || item.title || 'Sin definir'}</span>
            <span className="shrink-0 text-[15px] font-semibold tabular-nums text-content-muted">{item.count}</span>
          </div>
          <Bar ratio={Number(item.count || 0) / max} color={color} />
        </div>
      ))}
    </Group>
  );
}

function CoverageRows({ items = [] }) {
  if (!items.length) return <Empty title="Sin recursos medibles" />;
  return (
    <Group>
      {items.map((item) => {
        const pct = Number(item.percent || 0);
        const color = pct >= 80 ? TONE.emerald : pct >= 50 ? TONE.amber : TONE.danger;
        return (
          <div key={item.label} className="flex items-center gap-3 px-4 py-3">
            <Ring ratio={pct / 100} color={color} size={40} stroke={5}>
              <span className="text-[10px] font-bold text-content">{Math.round(pct)}</span>
            </Ring>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] text-content">{item.label}</span>
              {item.detail ? <span className="block text-[13px] text-content-muted">{item.detail}</span> : null}
            </span>
            <span className="shrink-0 text-[15px] tabular-nums text-content-muted">{item.count}/{item.total}</span>
          </div>
        );
      })}
    </Group>
  );
}

function PeopleWrap({ members = [] }) {
  if (!members.length) return <p className="py-2 text-[15px] text-content-muted">Sin personas visibles.</p>;
  return (
    <div className="flex flex-wrap gap-1.5 py-1">
      {members.map((member) => {
        const name = member?.name || member || 'Sin nombre';
        return (
          <span key={member?.id || name} className="inline-flex items-center gap-1.5 rounded-full bg-white py-1 pl-1 pr-3 dark:bg-white/[0.06]">
            <Avatar name={name} url={member?.avatarUrl} size={24} />
            <span className="text-[13px] font-semibold text-content">{String(name).split(/\s+/).slice(0, 2).join(' ')}</span>
          </span>
        );
      })}
    </div>
  );
}

function RoleRows({ items = [], risky = false }) {
  const [open, setOpen] = useState(null);
  if (!items.length) return <Empty title={risky ? 'Cobertura sana' : 'Sin roles cargados'} detail={risky ? 'Ningún rol depende de muy pocas personas.' : ''} />;
  const max = Math.max(...items.map((item) => Number(item?.count || 0)), 1);
  return (
    <Group>
      {items.map((item) => {
        const key = item.id || item.label;
        const expanded = open === key;
        const count = Number(item.count || 0);
        const color = risky ? (item.risk === 'critico' ? TONE.danger : TONE.amber) : TONE.blue;
        return (
          <div key={key}>
            <button type="button" onClick={() => setOpen(expanded ? null : key)} aria-expanded={expanded} className="ui-no-press flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F5F7FB] dark:hover:bg-white/[0.04]">
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[17px] !font-normal text-content">{item.label || 'Sin definir'}</span>
                  <span className="shrink-0 text-[15px] !font-semibold tabular-nums" style={{ color }}>{count} {count === 1 ? 'persona' : 'personas'}</span>
                </span>
                {risky && item.detail ? <span className="block text-[13px] !font-normal text-content-muted">{item.detail}</span> : null}
                {!risky ? <Bar ratio={count / max} color={color} /> : null}
              </span>
              <Chevron open={expanded} />
            </button>
            {expanded ? <div className="bg-[#F8F9FB] px-4 pb-3 dark:bg-white/[0.03]"><PeopleWrap members={item.members || []} /></div> : null}
          </div>
        );
      })}
    </Group>
  );
}

function WorkloadRows({ items = [] }) {
  const [open, setOpen] = useState(null);
  if (!items.length) return <Empty title="Sin carga detectada" detail="No hay asignaciones en el periodo." />;
  const max = Math.max(...items.map((item) => Number(item?.services || 0)), 1);
  return (
    <Group>
      {items.map((item) => {
        const expanded = open === item.id;
        const services = Number(item.services || 0);
        return (
          <div key={item.id}>
            <button type="button" onClick={() => setOpen(expanded ? null : item.id)} aria-expanded={expanded} className="ui-no-press flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F5F7FB] dark:hover:bg-white/[0.04]">
              <Avatar name={item.name} url={item.avatarUrl} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[17px] !font-semibold text-content">{item.name}</span>
                  <span className="shrink-0 text-[15px] !font-bold tabular-nums text-action">{services} {services === 1 ? 'servicio' : 'servicios'}</span>
                </span>
                <span className="block truncate text-[13px] !font-normal text-content-muted">{(item.roles || []).join(' · ') || 'Sin roles'}</span>
                <Bar ratio={services / max} color={TONE.brand} />
              </span>
              <Chevron open={expanded} />
            </button>
            {expanded ? (
              <div className="bg-[#F8F9FB] px-4 pb-3 pl-[68px] pt-1 dark:bg-white/[0.03]">
                {(item.assignedServices || []).length ? item.assignedServices.map((service) => (
                  <a key={service.id} href={service.href} className="block py-2">
                    <span className="block text-[15px] text-content">{service.title}</span>
                    <span className="block text-[13px] text-content-muted">{formatFullDateTime(service.dateIso)}{(service.roles || []).length ? ` · ${service.roles.join(' · ')}` : ''}</span>
                  </a>
                )) : <p className="py-2 text-[15px] text-content-muted">Sin servicios en el rango.</p>}
              </div>
            ) : null}
          </div>
        );
      })}
    </Group>
  );
}

function TextRows({ items = [], empty = [], render }) {
  if (!items.length) return <Empty title={empty[0]} detail={empty[1]} />;
  return <Group>{items.map(render)}</Group>;
}

const rowCls = 'px-4 py-3';
const t1 = 'block text-[17px] text-content';
const t2 = 'block text-[13px] text-content-muted';

/* ---------- página ---------- */

export default function PanelControl({ data }) {
  const [section, setSection] = useState('operacion');
  const [subtabs, setSubtabs] = useState({});
  const [period, setPeriod] = useState(data?.activePeriod || data?.periods?.[0]?.id || 'proximos_45');
  const snapshot = data?.snapshots?.[period] || {};
  const d = snapshot?.[section] || {};
  const sub = subtabs[section] || SUBTABS[section][0].id;
  const setSub = (id) => setSubtabs((prev) => ({ ...prev, [section]: id }));
  const periods = (data?.periods || []).map((p) => ({ id: p.id, label: PERIOD_SHORT[p.id] || p.label }));

  return (
    <div className="app-page-width mx-auto max-w-6xl">
      <header>
        <div className="mt-2 flex items-center justify-between gap-3">
          <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-content">Estadísticas</h1>
          <button type="button" hidden data-tutorial-help="EST" data-tutorial-label="Estadísticas" aria-label="Ver tutoriales de Estadísticas" className="tutorial-help-btn">?</button>
        </div>
        <p className="mt-0.5 text-[15px] text-content-muted">{data?.header?.helper}</p>
      </header>

      <div className="mt-4 grid gap-2 md:grid-cols-2">
        <Segmented items={periods} value={period} onChange={setPeriod} label="Periodo" />
        <Segmented items={SECTIONS} value={section} onChange={setSection} label="Sección" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
        {(d?.kpis || []).map((metric) => <Kpi key={metric.label} metric={metric} />)}
      </div>

      <Chips items={SUBTABS[section]} value={sub} onChange={setSub} />

      <div className="md:max-w-3xl">
        {section === 'operacion' && sub === 'resumen' && (
          <>
            <Label>{d?.heroTitle || 'Próximo servicio'}</Label>
            <NextService data={d} />
          </>
        )}
        {section === 'operacion' && sub === 'servicios' && (
          <>
            <Label>{d?.listTitle || 'Servicios'}</Label>
            <ServiceRows items={d?.upcomingServices || []} data={d} />
          </>
        )}
        {section === 'operacion' && sub === 'alertas' && (
          <>
            <Label>Alertas</Label>
            <AlertRows items={d?.alerts || []} />
            <Foot>Pendientes que pueden frenar un ensayo o un servicio.</Foot>
          </>
        )}
        {section === 'operacion' && sub === 'checks' && (d?.nextService
          ? <Checks service={d.nextService} />
          : <><Label>Checks</Label><Empty title="Sin servicio para revisar" /></>)}

        {section === 'repertorio' && sub === 'ranking' && (
          <>
            <Label>Más cantadas en {d?.topSongsMeta?.year || ''}</Label>
            <SongRanking items={d?.topSongs || []} meta={d?.topSongsMeta || {}} errors={d?.errors || []} />
            <Foot>{d?.topSongsMeta?.servicesCount || 0} servicios analizados · {d?.topSongsMeta?.usedSongsCount || 0} canciones distintas. Toca una para ver las fechas.</Foot>
          </>
        )}
        {section === 'repertorio' && sub === 'rotacion' && (
          <>
            <Label>Repetidas muy seguido</Label>
            <TextRows
              items={d?.repeatWatch || []}
              empty={['Sin repeticiones', 'Ninguna canción se repitió 3 veces en 60 días.']}
              render={(item) => (
                <div key={item.song_id || item.id} className={rowCls}>
                  <span className={t1}>{item.title}</span>
                  <span className={t2}>{item.repeatAlert?.detail || 'Revisar rotación.'}</span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {(item.history || []).slice(0, 5).map((usage) => (
                      <a key={usage.eventId} href={usage.href} className="rounded-full bg-[#FFF3E0] px-2.5 py-1 text-[13px] font-semibold text-[#B4610E] dark:bg-amber-500/15 dark:text-amber-300">{formatShortDate(usage.dateIso)}</a>
                    ))}
                  </span>
                </div>
              )}
            />
            <Label>Sin usar en el periodo</Label>
            <TextRows
              items={d?.unusedSongs || []}
              empty={['Todo el catálogo se usó']}
              render={(item) => (
                <div key={item.id} className={rowCls}>
                  <span className={t1}>{item.title}</span>
                  <span className={t2}>{item.detail}</span>
                </div>
              )}
            />
          </>
        )}
        {section === 'repertorio' && sub === 'recursos' && (
          <>
            <Label>Listas para ensayo</Label>
            <CoverageRows items={d?.resourceCoverage || []} />
            <Label>Secuencias</Label>
            <div className="grid grid-cols-2 gap-2">
              {(d?.sequenceBreakdown || []).map((item) => (
                <div key={item.type} className="rounded-2xl bg-white p-4 dark:bg-[#1C1C1E]">
                  <p className="text-[13px] font-semibold text-content-muted">{item.label}</p>
                  <p className="mt-1 text-[28px] font-extrabold leading-none text-content">{item.count}</p>
                  <p className="mt-1 text-[13px] leading-4 text-content-muted">{item.detail}</p>
                </div>
              ))}
            </div>
            <Label>Por completar</Label>
            <TextRows
              items={d?.sequenceGaps || []}
              empty={['Secuencias al día']}
              render={(item) => (
                <div key={item.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className={t1}>{item.title}</span>
                    <span className={t2}>{item.detail}</span>
                  </span>
                  <Pill status={item.type === 'missing' ? 'incompleto' : item.type === 'simple' ? 'riesgo' : 'listo'} />
                </div>
              )}
            />
          </>
        )}
        {section === 'repertorio' && sub === 'distribucion' && (
          <div className="grid gap-x-6 lg:grid-cols-3">
            <div><Label>Categoría</Label><BarRows items={d?.categoryDistribution || []} color={TONE.amber} /></div>
            <div><Label>Voz</Label><BarRows items={d?.voiceDistribution || []} color={TONE.blue} /></div>
            <div><Label>Tema</Label><BarRows items={d?.themeDistribution || []} color={TONE.emerald} /></div>
          </div>
        )}

        {section === 'equipo' && sub === 'carga' && (
          <>
            <Label>Quién sirve más</Label>
            <WorkloadRows items={d?.workload || []} />
          </>
        )}
        {section === 'equipo' && sub === 'roles' && (
          <>
            <Label>Roles con pocas personas</Label>
            <RoleRows items={d?.lowCoverageRoles || []} risky />
            <Label>Personas por rol</Label>
            <RoleRows items={d?.roleCoverage || []} />
          </>
        )}
        {section === 'equipo' && sub === 'ausencias' && (
          <>
            <Label>Ausencias que chocan con un servicio</Label>
            <TextRows
              items={d?.conflicts || []}
              empty={['Sin choques', 'Ninguna ausencia cae en un servicio con esa persona.']}
              render={(item) => (
                <div key={item.id} className={rowCls}>
                  <span className={t1}>{item.name}</span>
                  <span className={t2}>{item.serviceTitle} · {formatShortDate(item.dateIso)} · {item.detail}</span>
                </div>
              )}
            />
          </>
        )}
        {section === 'equipo' && sub === 'disponibles' && (
          <>
            <Label>Sin asignación en el periodo</Label>
            <TextRows
              items={d?.idleProfiles || []}
              empty={['Todos están sirviendo']}
              render={(item) => (
                <div key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Avatar name={item.name} url={item.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <span className={t1}>{item.name}</span>
                    <span className={t2}>{(item.roles || []).join(' · ') || 'Sin roles'}</span>
                  </span>
                </div>
              )}
            />
            <Foot>Buenas opciones para repartir mejor la carga.</Foot>
          </>
        )}

        {section === 'sistema' && sub === 'eventos' && (
          <>
            <Label>Eventos incompletos</Label>
            <TextRows
              items={d?.eventGaps || []}
              empty={['Eventos completos']}
              render={(item) => (
                <div key={item.id} className={rowCls}>
                  <span className={t1}>{item.title}</span>
                  <span className={t2}>{formatDateTime(item.dateIso)} · {item.detail}</span>
                </div>
              )}
            />
          </>
        )}
        {section === 'sistema' && sub === 'catalogo' && (
          <>
            <Label>Canciones incompletas</Label>
            <TextRows
              items={d?.songGaps || []}
              empty={['Catálogo completo']}
              render={(item) => (
                <div key={item.title} className={rowCls}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={t1}>{item.title}</span>
                    <span className="shrink-0 text-[15px] font-bold text-content-muted">{item.count}</span>
                  </span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {(item.items || []).map((name) => <span key={name} className="rounded-full bg-[#EEF1F6] px-2.5 py-1 text-[13px] text-content dark:bg-white/[0.08]">{name}</span>)}
                  </span>
                </div>
              )}
            />
          </>
        )}
        {section === 'sistema' && sub === 'perfiles' && (
          <>
            <Label>Perfiles incompletos</Label>
            <TextRows
              items={d?.profileGaps || []}
              empty={['Perfiles completos']}
              render={(item) => (
                <div key={item.id} className={rowCls}>
                  <span className={t1}>{item.name}</span>
                  <span className={t2}>Falta: {(item.missing || []).join(', ')}</span>
                </div>
              )}
            />
          </>
        )}
        {section === 'sistema' && sub === 'tecnico' && (
          <>
            <Label>Avisos técnicos</Label>
            <TextRows
              items={d?.warnings || []}
              empty={['Sin avisos', 'Las consultas respondieron bien.']}
              render={(item, index) => (
                <div key={`${item}-${index}`} className="flex gap-3 px-4 py-3">
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" />
                  <span className="text-[15px] text-content">{item}</span>
                </div>
              )}
            />
          </>
        )}
      </div>

      <p className="mt-6 px-4 text-[13px] text-content-muted">Actualizado {formatDateTime(data?.generatedAt)}</p>
    </div>
  );
}
