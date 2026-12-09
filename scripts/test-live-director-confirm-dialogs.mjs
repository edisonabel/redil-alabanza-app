// Ventanas de confirmación del Live Director (guía, volver a descargar, salir): se dibujan en todos sus
// estados y se pulsan sus botones y Escape, anotando qué avisan. El HTML y los avisos se comparan con una
// huella fija sacada del dibujo original de LiveDirectorView.
// LIVE_DIRECTOR_CONFIRM_DIALOGS_SOURCE apunta a otro archivo con las mismas ventanas (por ejemplo el dibujo
// original envuelto con los mismos datos) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const sourcePath = process.env.LIVE_DIRECTOR_CONFIRM_DIALOGS_SOURCE;
const { outputFiles } = buildSync({
  ...(sourcePath
    ? { stdin: { contents: readFileSync(sourcePath, 'utf8'), resolveDir: 'src/components/react/live-director', loader: 'tsx', sourcefile: sourcePath } }
    : { entryPoints: ['src/components/react/live-director/LiveDirectorConfirmDialogs.tsx'] }),
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const { LiveDirectorGuideChooserDialog: Guide, LiveDirectorRedownloadConfirmDialog: Redownload, LiveDirectorBackConfirmDialog: Back } = mod.exports;

// Recorre lo que dibuja un componente sin hooks y devuelve sus elementos DOM en orden.
const elements = (node, out = []) => {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return out;
  if (Array.isArray(node)) { node.forEach(child => elements(child, out)); return out; }
  if (typeof node.type === 'function') return elements(node.type(node.props), out);
  if (node.type === React.Fragment) return elements(node.props.children, out);
  out.push(node);
  return elements(node.props?.children, out);
};
const textOf = (node) => renderToStaticMarkup(node).replace(/<[^>]+>/g, '');

// Los avisos se pasan como los pasa LiveDirectorView y se anota lo que harían en la vista.
const log = [];
const effect = (name, ...args) => log.push([name, ...args]);
const guideProps = { effect, onChoose: (mode) => effect('chooseGuideMode', mode), onClose: () => effect('setShowGuideChooser', false) };
const redownloadProps = { effect, onCancel: () => effect('setShowRedownloadConfirm', false), onConfirm: () => { effect('setShowRedownloadConfirm', false); effect('rehearsalDownload.start'); } };
const backProps = { effect, onCancel: () => effect('setShowBackConfirm', false), onExit: () => effect('exitLiveDirector') };
const key = (keyName) => { const event = { key: keyName, stopped: false, stopPropagation() { this.stopped = true; } }; return event; };

// Elegir guía.
const guideHtml = [];
for (const guideMode of ['recorded', 'dynamic']) {
  for (const [dynamicGuideStatus, dynamicGuideError] of [['off', ''], ['loading', ''], ['ready', ''], ['error', 'sin pista Guide']]) {
    const props = { guideMode, dynamicGuideStatus, dynamicGuideError, guideModeNotice: `aviso ${guideMode}`, ...guideProps };
    const element = React.createElement(Guide, props);
    const html = renderToStaticMarkup(element);
    guideHtml.push(html);
    assert.match(html, new RegExp(`data-live-director-guide-chooser="${guideMode}"`));
    assert.match(html, new RegExp(`aria-checked="true" autofocus=""[^>]*>[^]*?${guideMode === 'recorded' ? 'Guía grabada' : 'Guía dinámica'}`));
    const status = dynamicGuideStatus === 'loading' ? 'Preparando la voz automática…' : dynamicGuideStatus === 'error' ? 'La voz automática no está disponible: sin pista Guide' : `aviso ${guideMode}`;
    assert.ok(html.includes(`<p role="status" class="mt-3 min-h-[1.25rem] text-[0.78rem] text-white/55">${status}</p>`), `estado ${dynamicGuideStatus}`);
  }
}
{
  const tree = elements(React.createElement(Guide, { guideMode: 'recorded', dynamicGuideStatus: 'off', dynamicGuideError: '', guideModeNotice: '', ...guideProps }));
  const dialog = tree.find(el => el.props.role === 'dialog');
  const buttons = tree.filter(el => el.type === 'button');
  assert.deepEqual(buttons.map(textOf), [
    'Guía grabadaSuena la pista Guide. La voz automática solo habla al saltar de sección y en las instrucciones.',
    'Guía dinámicaSilencia la pista Guide. La voz automática anuncia cada sección antes de que entre y dice las instrucciones.',
    'Cerrar',
  ]);
  log.length = 0;
  buttons.forEach(button => button.props.onClick());
  const escape = key('Escape'); dialog.props.onKeyDown(escape);
  const other = key('Enter'); dialog.props.onKeyDown(other);
  assert.deepEqual(log, [['chooseGuideMode', 'recorded'], ['chooseGuideMode', 'dynamic'], ['setShowGuideChooser', false], ['setShowGuideChooser', false]]);
  assert.equal(escape.stopped, true, 'Escape no sigue hacia los atajos de la vista');
  assert.equal(other.stopped, false);
}

// Volver a descargar.
const redownloadHtml = renderToStaticMarkup(React.createElement(Redownload, redownloadProps));
{
  const tree = elements(React.createElement(Redownload, redownloadProps));
  const dialog = tree.find(el => el.props.role === 'dialog');
  const buttons = tree.filter(el => el.type === 'button');
  assert.deepEqual(buttons.map(textOf), ['Cancelar', 'Volver a descargar']);
  assert.equal(buttons[0].props.autoFocus, true, 'el foco empieza en Cancelar');
  log.length = 0;
  buttons.forEach(button => button.props.onClick());
  const escape = key('Escape'); dialog.props.onKeyDown(escape);
  assert.deepEqual(log, [['setShowRedownloadConfirm', false], ['setShowRedownloadConfirm', false], ['rehearsalDownload.start'], ['setShowRedownloadConfirm', false]]);
  assert.equal(escape.stopped, true);
}

// Salir mientras suena.
const backHtml = ['Volver al ensayo', 'Ir a repertorio'].map(exitLabel => renderToStaticMarkup(React.createElement(Back, { exitLabel, ...backProps })));
{
  const tree = elements(React.createElement(Back, { exitLabel: 'Ir a repertorio', ...backProps }));
  const buttons = tree.filter(el => el.type === 'button');
  assert.deepEqual(buttons.map(textOf), ['Cancelar', 'Ir a repertorio']);
  assert.equal(tree.find(el => el.props.role === 'dialog').props.onKeyDown, undefined, 'esta ventana no se cierra con Escape');
  log.length = 0;
  buttons.forEach(button => button.props.onClick());
  assert.deepEqual(log, [['setShowBackConfirm', false], ['exitLiveDirector']]);
}

const fingerprint = createHash('sha256').update([...guideHtml, redownloadHtml, ...backHtml].join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'cf429a87b563c6e5', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: ventanas de confirmación (${sourcePath ? 'código comparado' : 'módulo'}).`);
