// "BORRAR SESION + R2" del panel de carga elimina todos los stems de la canción: debe preguntar antes.
// Toma el botón real de LiveDirectorView y lo pulsa con funciones simuladas.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url);
const viewPath = process.env.LIVE_DIRECTOR_CLEAR_SESSION_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const label = view.indexOf('BORRAR SESION + R2');
assert.ok(label > 0 && view.indexOf('BORRAR SESION + R2', label + 1) === -1, 'un solo botón de borrar sesión');
const button = view.slice(view.lastIndexOf('<button', label), view.indexOf('</button>', label) + '</button>'.length);
const scope = ['hasPersistedSongContext', 'songTitle', 'window', 'clearManualSession', 'isCompactLandscape'];
const { code } = transformSync(`export const draw = ({ ${scope.join(', ')} }: any) => (${button});`, { loader: 'tsx', format: 'cjs', jsx: 'automatic' });
const mod = { exports: {} };
new Function('module', 'exports', 'require', code)(mod, mod.exports, require);

const press = ({ answer = false, hasPersistedSongContext = true, songTitle = 'Providencia' } = {}) => {
  const log = [];
  mod.exports.draw({
    hasPersistedSongContext, songTitle, isCompactLandscape: false,
    window: { confirm: (text) => { log.push(text); return answer; } },
    clearManualSession: async () => { log.push('BORRA'); },
  }).props.onClick({ type: 'click' });
  return log;
};
const question = (name) => `¿Borrar la secuencia de ${name}? Se eliminan todos sus stems de la canción y de R2. No se puede deshacer.`;

assert.deepEqual(press(), [question('"Providencia"')], 'si se cancela no borra nada');
assert.deepEqual(press({ answer: true }), [question('"Providencia"'), 'BORRA'], 'si se acepta borra una sola vez');
assert.deepEqual(press({ songTitle: '' }), [question('esta canción')]);
assert.deepEqual(press({ hasPersistedSongContext: false }), ['BORRA'], 'una sesión local no toca la nube y no pregunta');

// Ningún otro botón borra la sesión directamente, sin pasar por una pregunta.
assert.doesNotMatch(view, /on[A-Z]\w*=\{clearManualSession\}/);
console.log('PASS: borrar la sesión del panel de carga pregunta antes.');
