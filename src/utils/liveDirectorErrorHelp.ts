// Turns a Live Director failure (often a technical message from the audio engine,
// the network or the server) into what the director needs in the moment: what
// happened, in plain words, and the steps that fix it, in order.

export type LiveDirectorErrorAction = 'retry' | 'reload-page' | 'stems' | 'sign-in';
export type LiveDirectorErrorHelp = {
  kind: 'network' | 'session' | 'missing-file' | 'damaged-file' | 'memory' | 'browser' | 'timeout' | 'audio-blocked' | 'permission' | 'unknown';
  title: string;
  explanation: string;
  steps: string[];
  primary: LiveDirectorErrorAction;
};

const test = (pattern: RegExp, value: string) => pattern.test(value);

export function describeLiveDirectorError(raw: unknown, options: { duringPlayback?: boolean; offline?: boolean } = {}): LiveDirectorErrorHelp {
  const message = String(raw instanceof Error ? raw.message : raw ?? '').trim();
  const offline = options.offline ?? (typeof navigator !== 'undefined' && navigator.onLine === false);

  if (offline || test(/failed to fetch|networkerror|network error|load failed|err_internet|err_network|conexi[oó]n|sin internet|fetch.*(abort|fail)|\b50[234]\b/i, message)) {
    return {
      kind: 'network',
      title: 'Se cortó la conexión',
      explanation: 'La canción no pudo bajar sus archivos porque se perdió la conexión a internet o el servidor no respondió.',
      steps: ['Revisa que el equipo tenga internet (wifi o datos).', 'Toca «Reintentar carga» para volver a bajar los stems.', 'Si sigue igual, toca «Recargar página».'],
      primary: 'retry',
    };
  }
  if (test(/\b401\b|jwt|sesi[oó]n (expir|cerr|venci)|no autenticad|inicia sesi[oó]n|not authenticated|unauthori[sz]ed/i, message)) {
    return {
      kind: 'session',
      title: 'Tu sesión se cerró',
      explanation: 'La app ya no reconoce tu usuario, así que no puede bajar los stems de la canción.',
      steps: ['Toca «Recargar página».', 'Si te pide entrar, inicia sesión otra vez y vuelve a abrir el Director.'],
      primary: 'reload-page',
    };
  }
  if (test(/\b403\b|permiso|forbidden|gestor de secuencias|solo el director/i, message)) {
    return {
      kind: 'permission',
      title: 'No tienes permiso para esto',
      explanation: message || 'Tu usuario no tiene permiso para esta acción.',
      steps: ['Pide al director musical o al administrador que lo haga, o que te dé el permiso.'],
      primary: 'retry',
    };
  }
  if (test(/\b40[34]\b|\b410\b|faltan archivos|nosuchkey|not found|does not contain an audio track|no se encontr/i, message)) {
    return {
      kind: 'missing-file',
      title: 'Falta un stem en la nube',
      explanation: 'Uno o más archivos de esta secuencia ya no están en el almacenamiento.',
      steps: ['Toca «Administrar stems» y vuelve a subir el stem que falta.', 'Si no sabes cuál es, borra la secuencia y súbela completa de nuevo.'],
      primary: 'stems',
    };
  }
  if (test(/timeout|tiempo de espera|timed out/i, message)) {
    return {
      kind: 'timeout',
      title: 'La carga tardó demasiado',
      explanation: options.duringPlayback ? 'El motor de audio no alcanzó a preparar los stems a tiempo y se detuvo.' : 'Los stems no terminaron de prepararse a tiempo (conexión lenta o equipo ocupado).',
      steps: ['Toca «Reintentar carga» para volver a cargar los stems de esta canción.', 'Si sigue igual, toca «Recargar página».', 'Si pasa siempre en esta canción, revisa en «Administrar stems» que no haya un stem muy pesado.'],
      primary: 'retry',
    };
  }
  if (test(/audioworklet|webcodecs|web audio api|not supported|sharedarraybuffer|productor sincronizado|motor|worker|disposed/i, message)) {
    return {
      kind: 'browser',
      title: 'El motor de audio no arrancó',
      explanation: 'Este navegador no pudo preparar el motor que reproduce los stems sincronizados.',
      steps: ['Toca «Recargar página».', 'Si sigue igual, actualiza el navegador (Chrome o Safari al día) o usa otro equipo.'],
      primary: 'reload-page',
    };
  }
  if (test(/aac decoder|produced pcm|decoding failed|decod|demuxer|encodingerror|corrupt|dañad|m4a\/aac/i, message)) {
    return {
      kind: 'damaged-file',
      title: 'Un stem está dañado o no se puede leer',
      explanation: 'Uno de los archivos de esta secuencia está dañado o este navegador no puede leerlo.',
      steps: ['Toca «Reintentar carga» una vez: a veces fue solo una descarga incompleta.', 'Si vuelve a fallar, toca «Administrar stems» y reemplaza el stem que se nombra abajo (exporta otra vez en M4A/AAC).', 'Si no se nombra ninguno, borra la secuencia y súbela de nuevo.'],
      primary: 'retry',
    };
  }
  if (test(/memory|memoria|quota|rangeerror|array buffer allocation|out of memory/i, message)) {
    return {
      kind: 'memory',
      title: 'El equipo se quedó sin memoria',
      explanation: 'La canción tiene más audio del que este equipo puede tener abierto ahora.',
      steps: ['Cierra otras pestañas y apps.', 'Toca «Recargar página» para liberar memoria.', 'Si pasa siempre, en «Administrar stems» apaga los stems que no uses.'],
      primary: 'reload-page',
    };
  }
  if (test(/notallowederror|user gesture|suspended|autoplay|resume/i, message)) {
    return {
      kind: 'audio-blocked',
      title: 'El navegador pausó el audio',
      explanation: 'El navegador no deja sonar audio hasta que toques la pantalla.',
      steps: ['Toca «Reintentar carga».', 'Si no suena, toca la pantalla una vez y dale Play.'],
      primary: 'retry',
    };
  }
  return {
    kind: 'unknown',
    title: options.duringPlayback ? 'La reproducción se detuvo' : 'La canción no terminó de cargar',
    explanation: message ? 'Pasó algo inesperado. El detalle técnico está abajo por si hay que reportarlo.' : 'Pasó algo inesperado al cargar la canción.',
    steps: ['Toca «Reintentar carga» para volver a cargar los stems.', 'Si sigue igual, toca «Recargar página».', 'Si vuelve a fallar en esta canción, abre «Administrar stems» y revisa o vuelve a subir los stems.'],
    primary: 'retry',
  };
}
