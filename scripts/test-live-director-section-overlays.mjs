// Lo que flota sobre el panel de secciones del Live Director (avisos «Próxima» y «Scroll libre», y la ventana de
// desfase): toma de LiveDirectorView el bloque real, con sus condiciones y conexiones de verdad, lo dibuja en sus
// estados y llama a cada acción con funciones simuladas. El resultado se compara con una huella fija sacada del dibujo
// original. LIVE_DIRECTOR_SECTION_OVERLAYS_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a
// sacar estas piezas) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_SECTION_OVERLAYS_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorSectionOverlays'")) || '';
const START = '              {!experimentalTools && nextSectionPreview && ';
const END = '\n              , document.body)}\n';
assert.equal(view.split(START).length, 2);
const block = START + view.split(START)[1].split(END)[0] + END;
assert.equal(block.split('\n              {').length, 4, 'dos avisos, un comentario y la ventana');
const scope = ['experimentalTools', 'nextSectionPreview', 'sectionJump', 'sectionsAutoFollowStatus', 'keyboardSectionIndex', 'isPlaying', 'showOffsetModal', 'offsetAnchor', 'sectionOffsetSeconds',
  'sectionOffsetSaveError', 'handleCloseOffsetModal', 'updateSectionOffsetLocally', 'document'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { X } from 'lucide-react';\nimport { createPortal } from 'react-dom';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (<>\n${block}  </>);\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-sobre-secciones.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre, y la capa aparte por una etiqueta que dice dónde iría.
const icons = new Proxy({}, { get: (_, name) => ({ className }) => React.createElement('svg', { 'data-icon': String(name), className }) });
const dom = { createPortal: (child, target) => React.createElement('capa-aparte', { destino: target }, child) };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => ({ 'lucide-react': icons, 'react-dom': dom })[id] || require(id));
const { Block } = mod.exports;

const log = [];
const base = {
  experimentalTools: true, nextSectionPreview: null, sectionJump: { armed: null, repeat: null }, sectionsAutoFollowStatus: 'auto', keyboardSectionIndex: null, isPlaying: false, showOffsetModal: false, offsetAnchor: null,
  sectionOffsetSeconds: 0.25, sectionOffsetSaveError: null, handleCloseOffsetModal: async () => { log.push(['cerrar']); }, updateSectionOffsetLocally: (value) => { log.push(['desfase', value]); }, document: { body: 'cuerpo' },
};
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides })); html.push(out); return out; };
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  // Al entrar en un componente se conserva su clave: es la que decide si React lo vuelve a crear.
  if (typeof node.type === 'function') return walk(node.type(node.props)).map((inner, index) => (index === 0 && node.key !== null ? { ...inner, key: node.key } : inner));
  return [node, ...walk(node.props?.children)];
};
const nodes = (overrides) => walk(Block({ ...base, ...overrides }));
const run = (action) => { log.length = 0; action(); return structuredClone(log); };

// «Próxima»: solo sin las herramientas nuevas y sin un salto o repetición en marcha.
const next = { experimentalTools: false, nextSectionPreview: { name: 'Coro', seconds: 3 } };
assert.ok(render(next).includes('>Coro<'));
for (const hidden of [{ experimentalTools: true }, { nextSectionPreview: null }, { sectionJump: { armed: { section: {} }, repeat: null } }, { sectionJump: { armed: null, repeat: {} } }]) assert.equal(render({ ...next, ...hidden }), '');
// La clave cambia con cada segundo: así se repite la animación de entrada.
assert.equal(nodes(next).find(node => node.props['aria-live']).key, 'next-Coro-3');

// «Scroll libre»: en reposo no sale.
assert.equal(render(), '');
const follow = (overrides) => render(overrides).replace(/<[^>]+>/g, '');
assert.deepEqual([
  follow({ sectionsAutoFollowStatus: 'held' }), follow({ sectionsAutoFollowStatus: 'resuming' }), follow({ sectionsAutoFollowStatus: 'held', keyboardSectionIndex: 0 }),
  follow({ sectionsAutoFollowStatus: 'resuming', keyboardSectionIndex: 2, isPlaying: true }), follow({ sectionsAutoFollowStatus: 'resuming', keyboardSectionIndex: 2, isPlaying: true, experimentalTools: false }),
], ['Scroll libre', 'Auto en 5s', 'Enter para ir · Auto en 5s', 'Enter para armar · Auto en 5s', 'Enter para ir · Auto en 5s']);

// Ventana de desfase: en su propia capa, y solo cuando ya se sabe dónde va.
const open = { showOffsetModal: true, offsetAnchor: { top: 90, right: 24 } };
assert.equal(render({ ...open, offsetAnchor: null }), '');
assert.equal(render({ ...open, showOffsetModal: false }), '');
assert.ok(render(open).startsWith('<capa-aparte destino="cuerpo"><div data-live-director-offset-panel="true" style="position:fixed;top:90px;right:24px"'));
for (const state of [{ experimentalTools: false }, { sectionOffsetSeconds: -1.5 }, { sectionOffsetSeconds: 0 }, { sectionOffsetSaveError: 'No se guardó' }]) render({ ...open, ...state });
const press = (overrides) => nodes({ ...open, ...overrides }).filter(node => node.type === 'button').map(node => run(() => node.props.onClick({ type: 'click' })));
assert.deepEqual(press(), [[['cerrar']], [['desfase', 0.24]], [['desfase', 0]], [['desfase', 0.26]]], 'pasos de 10 ms');
assert.deepEqual(press({ experimentalTools: false, sectionOffsetSeconds: 1 }), [[['cerrar']], [['desfase', 0.75]], [['desfase', 0]], [['desfase', 1.25]]], 'pasos de 250 ms');
const input = nodes(open).find(node => node.type === 'input').props;
assert.equal(input.value, 0.25);
assert.deepEqual(['1.234', '', '-0.5'].map(value => run(() => input.onChange({ currentTarget: { value } }))), [[['desfase', 1.234]], [], [['desfase', -0.5]]]);

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'be008f3cffe796a2', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: avisos y desfase de secciones (${importLine ? 'componentes' : 'dibujo dentro de la vista'}).`);
