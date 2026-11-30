export const DIRECTION_LEADERSHIP_ROLE_CODES = new Set([
  'talkback',
  'director_musical',
]);

export const EVENT_REPERTORY_MANAGER_ROLE_CODES = new Set([
  'lider_alabanza',
  ...DIRECTION_LEADERSHIP_ROLE_CODES,
]);

export const EVENT_REHEARSAL_MANAGER_ROLE_CODES = new Set([
  'lider_alabanza',
  ...DIRECTION_LEADERSHIP_ROLE_CODES,
]);

export const VOICE_ASSIGNMENT_MANAGER_ROLE_CODES = new Set([
  ...EVENT_REPERTORY_MANAGER_ROLE_CODES,
  'lider_vocal',
]);

export const VOCAL_LEADER_ROLE_CODE = 'lider_vocal';
export const LIVE_DIRECTOR_SEQUENCE_MANAGER_ROLE_CODE = 'gestor_secuencias';

// Funciones visibles en Liderazgo. La gestion de secuencias no requiere
// permiso para liderar un ministerio.
export const LEADERSHIP_ROLE_CODE_ORDER = Object.freeze([
  'lider_alabanza',
  'lider_vocal',
  'talkback',
  LIVE_DIRECTOR_SEQUENCE_MANAGER_ROLE_CODE,
]);

// Roles que ya no se usan: no se asignan ni se muestran en ninguna pantalla.
// Siguen en la tabla de roles para conservar las asignaciones pasadas.
export const RETIRED_EVENT_ROLE_CODES = new Set([
  'encargado_letras',
]);

// Responsabilidades operativas: no convierten a la persona en lider y se
// administran junto a los demas roles del equipo.
export const OPERATIONAL_ROLE_CODE_ORDER = Object.freeze([
  'audiovisuales',
  'pastor',
]);

export const LEADERSHIP_ROLE_CODES = new Set([
  ...LEADERSHIP_ROLE_CODE_ORDER,
  ...DIRECTION_LEADERSHIP_ROLE_CODES,
]);
export const OPERATIONAL_ROLE_CODES = new Set(OPERATIONAL_ROLE_CODE_ORDER);

// Union de compatibilidad para consumidores que solo necesitan excluir todas
// las responsabilidades especiales de la lista de instrumentos.
export const LEADERSHIP_PERMISSION_ROLE_CODE_ORDER = Object.freeze([
  ...LEADERSHIP_ROLE_CODE_ORDER,
  'director_musical',
  ...OPERATIONAL_ROLE_CODE_ORDER,
  // A retired role must not reappear as an instrument either.
  ...RETIRED_EVENT_ROLE_CODES,
]);

export const LEADERSHIP_PERMISSION_ROLE_CODES = new Set(
  LEADERSHIP_PERMISSION_ROLE_CODE_ORDER,
);

// Capacidades instrumentales que cada músico puede declarar en su perfil.
// Esta lista excluye deliberadamente voz, liderazgo y permisos operativos.
export const SELF_MANAGED_INSTRUMENT_ROLE_CODES = new Set([
  'bajo',
  'bateria',
  'caja',
  'caja_peruana',
  'cajon_peruano',
  'flauta',
  'guitarra_acustica',
  'guitarra_electrica',
  'piano',
  'violin',
]);

// Roles musicales/operativos que un gestor ligero puede asignar desde Equipo.
// Los liderazgos quedan reservados a quien administra su llave ministerial.
export const TEAM_ASSIGNABLE_ROLE_CODES = new Set([
  'audiovisuales',
  'bajo',
  'bateria',
  'caja',
  'flauta',
  'guitarra_acustica',
  'guitarra_electrica',
  'piano',
  'violin',
  'voz_principal',
  'voz_soprano',
  'voz_tenor',
]);

export const HIDDEN_EVENT_ASSIGNMENT_ROLE_CODES = new Set([
  ...RETIRED_EVENT_ROLE_CODES,
  'audiovisuales',
  'pastor',
  'lider_vocal',
  LIVE_DIRECTOR_SEQUENCE_MANAGER_ROLE_CODE,
]);

export const normalizeRoleCode = (value) =>
  String(value || '').trim().toLowerCase();

export const isEventRepertoryManagerRoleCode = (value) =>
  EVENT_REPERTORY_MANAGER_ROLE_CODES.has(normalizeRoleCode(value));

export const isEventRehearsalManagerRoleCode = (value) =>
  EVENT_REHEARSAL_MANAGER_ROLE_CODES.has(normalizeRoleCode(value));

export const isVoiceAssignmentManagerRoleCode = (value) =>
  VOICE_ASSIGNMENT_MANAGER_ROLE_CODES.has(normalizeRoleCode(value));

export const isEventVoiceRoleCode = (value) =>
  normalizeRoleCode(value).startsWith('voz_');

export const isVocalLeaderRoleCode = (value) =>
  normalizeRoleCode(value) === VOCAL_LEADER_ROLE_CODE;

export const isLiveDirectorSequenceManagerRoleCode = (value) =>
  normalizeRoleCode(value) === LIVE_DIRECTOR_SEQUENCE_MANAGER_ROLE_CODE;

export const isLeadershipRoleCode = (value) =>
  LEADERSHIP_ROLE_CODES.has(normalizeRoleCode(value));

export const isMinistryLeadershipRoleCode = (value) =>
  isLeadershipRoleCode(value) && !isLiveDirectorSequenceManagerRoleCode(value);

export const isDirectionLeadershipRoleCode = (value) =>
  DIRECTION_LEADERSHIP_ROLE_CODES.has(normalizeRoleCode(value));

export const isRetiredEventRoleCode = (value) =>
  RETIRED_EVENT_ROLE_CODES.has(normalizeRoleCode(value));

/** Label under a person in the Dirección group: the two direction roles. */
export const getDirectionRoleLabel = (value) => {
  if (isDirectionLeadershipRoleCode(value)) return 'Director musical';
  if (normalizeRoleCode(value) === 'lider_alabanza') return 'Director de alabanza';
  return '';
};

export const getRoleDisplayName = (role) => (
  getDirectionRoleLabel(role?.codigo) || String(role?.nombre || '')
);

export const withRoleDisplayNames = (roles = []) =>
  roles.map((role) => ({ ...role, nombre: getRoleDisplayName(role) }));

export const compareRolesForDisplay = (first, second) => (
  Number(isDirectionLeadershipRoleCode(second?.codigo))
  - Number(isDirectionLeadershipRoleCode(first?.codigo))
);

// Talkback conserva su ID y sus permisos; el alias anterior no crea otro cargo.
export const getEventAssignableRoles = (roles = []) => {
  return withRoleDisplayNames(roles).filter((role) => (
    !isHiddenEventAssignmentRoleCode(role.codigo)
    && normalizeRoleCode(role.codigo) !== 'director_musical'
  )).sort(compareRolesForDisplay);
};

export const isOperationalRoleCode = (value) =>
  OPERATIONAL_ROLE_CODES.has(normalizeRoleCode(value));

export const isLeadershipPermissionRoleCode = (value) =>
  LEADERSHIP_PERMISSION_ROLE_CODES.has(normalizeRoleCode(value));

export const isSelfManagedInstrumentRoleCode = (value) =>
  SELF_MANAGED_INSTRUMENT_ROLE_CODES.has(normalizeRoleCode(value));

export const isTeamAssignableRoleCode = (value) =>
  TEAM_ASSIGNABLE_ROLE_CODES.has(normalizeRoleCode(value));

export const isHiddenEventAssignmentRoleCode = (value) =>
  HIDDEN_EVENT_ASSIGNMENT_ROLE_CODES.has(normalizeRoleCode(value));
