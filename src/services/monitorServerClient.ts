// Conexión con el servidor de monitores de la misma Mac (Mi Monitor, compatible con StageWave) por su canal de
// administración, para ponerle a cada canal el nombre del instrumento que suena en la canción cargada. Si el
// servidor está apagado no pasa nada: se vuelve a intentar cada pocos segundos sin bloquear la app.
//   servidor → app: {type:'state', channelsInfo:[{index, name, ...}]} al conectar, tras cada cambio y cada segundo
//   app → servidor: {type:'channel', index, patch:{name}} (index 0 = canal 1)

export const MONITOR_SERVER_URL = 'ws://localhost:8080/admin-ws';

/** waiting: la conexión no abre ni falla; en Chrome casi siempre es el permiso de red local sin responder. */
export type MonitorServerStatus = 'off' | 'connecting' | 'waiting' | 'connected' | 'disconnected';

type SocketLike = {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
};

export type MonitorServerClientOptions = {
  url?: string;
  WebSocketImpl?: new (url: string) => SocketLike;
  reconnectMs?: number;
  /** Tiempo para esperar el «state» que confirma un nombre antes de volver a mandarlo. */
  resendMs?: number;
  /** Tiempo sin abrir ni fallar para avisar que la conexión quedó esperando. */
  waitingMs?: number;
  now?: () => number;
};

export type MonitorServerClient = ReturnType<typeof createMonitorServerClient>;

const OPEN = 1;

export function createMonitorServerClient({
  url = MONITOR_SERVER_URL,
  WebSocketImpl = (globalThis as { WebSocket?: new (url: string) => SocketLike }).WebSocket,
  reconnectMs = 2500,
  resendMs = 3000,
  waitingMs = 5000,
  now = () => Date.now(),
}: MonitorServerClientOptions = {}) {
  let socket: SocketLike | null = null;
  let active = false;
  let status: MonitorServerStatus = 'off';
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let waitingTimer: ReturnType<typeof setTimeout> | null = null;
  const clearWaiting = () => { if (waitingTimer) { clearTimeout(waitingTimer); waitingTimer = null; } };
  /** Nombres que pide la canción cargada; null = canal que no se toca. */
  let desired: Array<string | null> = [];
  /** Nombres del último «state» del servidor, por índice. */
  let current: Map<number, string> | null = null;
  const sent = new Map<number, { name: string; at: number }>();
  const listeners = new Set<(status: MonitorServerStatus) => void>();

  const setStatus = (next: MonitorServerStatus) => {
    if (next === status) return;
    status = next;
    listeners.forEach(listener => listener(next));
  };

  // Solo los nombres que difieren del último «state»; uno ya mandado espera su confirmación antes de repetirse.
  const sync = () => {
    if (!socket || socket.readyState !== OPEN || !current) return;
    desired.forEach((name, index) => {
      if (name == null || !current!.has(index)) return;
      if (current!.get(index) === name) { sent.delete(index); return; }
      const last = sent.get(index);
      if (last && last.name === name && now() - last.at < resendMs) return;
      try {
        socket!.send(JSON.stringify({ type: 'channel', index, patch: { name } }));
        sent.set(index, { name, at: now() });
      } catch { /* se cerró: el próximo «state» lo reintenta */ }
    });
  };

  const scheduleRetry = () => {
    if (!active || retryTimer) return;
    retryTimer = setTimeout(() => { retryTimer = null; connect(); }, reconnectMs);
  };

  const connect = () => {
    if (!active || socket) return;
    if (!WebSocketImpl) { setStatus('disconnected'); return; }
    if (status === 'off') setStatus('connecting');
    let next: SocketLike;
    try {
      next = new WebSocketImpl(url);
    } catch {
      setStatus('disconnected');
      scheduleRetry();
      return;
    }
    socket = next;
    // No se cierra: si Chrome está mostrando el aviso de permiso, cerrar lo cancelaría.
    clearWaiting();
    waitingTimer = setTimeout(() => {
      waitingTimer = null;
      if (socket === next && next.readyState !== OPEN) setStatus('waiting');
    }, waitingMs);
    next.onopen = () => { if (socket === next) { clearWaiting(); setStatus('connected'); } };
    next.onmessage = (event) => {
      if (socket !== next) return;
      let message: { type?: string; channelsInfo?: Array<{ index?: number; name?: unknown }> };
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (message?.type !== 'state' || !Array.isArray(message.channelsInfo)) return;
      current = new Map(message.channelsInfo.map((channel, position) => [
        Number.isInteger(channel?.index) ? Number(channel.index) : position,
        String(channel?.name ?? ''),
      ]));
      sync();
    };
    next.onerror = () => { /* le sigue onclose */ };
    next.onclose = () => {
      if (socket !== next) return;
      clearWaiting();
      socket = null;
      current = null;
      sent.clear();
      setStatus(active ? 'disconnected' : 'off');
      scheduleRetry();
    };
  };

  return {
    start() {
      if (active) return;
      active = true;
      connect();
    },
    stop() {
      active = false;
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      clearWaiting();
      const closing = socket;
      socket = null;
      current = null;
      sent.clear();
      try { closing?.close(); } catch { /* ya cerrado */ }
      setStatus('off');
    },
    setNames(names: Array<string | null>) {
      desired = names.slice();
      sync();
    },
    getStatus: () => status,
    subscribe(listener: (status: MonitorServerStatus) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

let shared: MonitorServerClient | null = null;

/** La conexión de la app: una sola, compartida por el Live Director y la ventana de Salida de audio. */
export const getMonitorServerClient = () => {
  shared ??= createMonitorServerClient();
  return shared;
};

export type LocalNetworkPermission = 'granted' | 'denied' | 'prompt' | null;

/** Estado del permiso de red local de Chrome para esta página; null si el navegador no lo informa. */
export const queryLocalNetworkPermission = async (): Promise<LocalNetworkPermission> => {
  const permissions = typeof navigator === 'undefined' ? undefined : navigator.permissions;
  if (!permissions?.query) return null;
  // Chrome lo llamó «local-network-access» y luego lo separó en «loopback-network» (esta Mac) y «local-network».
  for (const name of ['loopback-network', 'local-network-access', 'local-network']) {
    try {
      const result = await permissions.query({ name } as unknown as PermissionDescriptor);
      return result.state as LocalNetworkPermission;
    } catch { /* este Chrome no conoce ese nombre */ }
  }
  return null;
};
