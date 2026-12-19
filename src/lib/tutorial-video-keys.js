// Nombre de los videos de tutoriales en el almacenamiento: tutoriales/REP-03-<al azar>.mp4
// El enlace de cada video es público para quien lo tenga, y en los videos se ven nombres, fotos y cumpleaños
// del equipo: la parte al azar hace que nadie pueda adivinarlo sin haber entrado a la app.
const KEY_PATTERN = /^tutoriales\/([A-Z]{2,5}-\d{2})(?:-[a-f0-9]{32})?\.(mp4|mov|m4v|webm)$/i;

export const tutorialVideoKey = (code, extension, random = crypto.randomUUID()) =>
  `tutoriales/${code}-${String(random).replace(/-/g, '')}.${extension}`;

export const tutorialCodeFromKey = (key) => String(key || '').match(KEY_PATTERN)?.[1]?.toUpperCase() || null;

// Versiones viejas de un video: todas menos la más reciente, que sigue a la vista hasta que termine la subida nueva.
export const outdatedTutorialKeys = (objects, code) => (objects || [])
  .filter((object) => tutorialCodeFromKey(object.Key) === code)
  .sort((a, b) => new Date(b.LastModified || 0) - new Date(a.LastModified || 0))
  .slice(1)
  .map((object) => object.Key);
