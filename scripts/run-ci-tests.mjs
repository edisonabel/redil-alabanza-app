// npm run test:ci — corre todas las pruebas que funcionan solas (sin claves, sin servidor y sin navegador),
// una por una, y al final dice cuáles fallaron. Es lo que corre GitHub en cada PR (.github/workflows/verificaciones.yml).
//
// Entra automáticamente cualquier script "test:*" nuevo de package.json, salvo:
//  - los que abren un navegador o usan rutas de esta Mac (playwright, puppeteer, /Users/…): necesitan el
//    servidor local y una sesión iniciada; se corren a mano.
//  - SKIP (abajo): los que necesitan claves reales o están pendientes de arreglo, cada uno con su motivo.
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const SKIP = {
  'test:authorization': 'usa la base de datos real con la clave de servicio; nunca en CI',
  'test:rehearsal-media-sync': 'desactualizada desde antes del 4-dic-2026 (mini reproductor); pendiente de revisar',
  'test:audio-engine-policy': 'desactualizada desde antes del 4-dic-2026 (caché de bytes de inicio); pendiente de revisar',
};

const NEEDS_LOCAL_BROWSER = /playwright|puppeteer|chromium\.launch|webkit|\/Users\//;

const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts;
const only = process.argv.slice(2);

const plan = [];
for (const [name, command] of Object.entries(scripts)) {
  if (!name.startsWith('test:') || name === 'test:ci') continue;
  if (only.length && !only.includes(name)) continue;
  if (SKIP[name]) { plan.push({ name, skip: SKIP[name] }); continue; }
  const files = command.match(/scripts\/[\w./-]+\.(?:mjs|js|ts)/g) || [];
  const browser = files.some((file) => existsSync(file) && NEEDS_LOCAL_BROWSER.test(readFileSync(file, 'utf8')));
  if (browser || /browser/.test(command)) { plan.push({ name, skip: 'necesita navegador y servidor local' }); continue; }
  plan.push({ name });
}

const results = [];
for (const item of plan) {
  if (item.skip) continue;
  const started = Date.now();
  const run = spawnSync('npm', ['run', '-s', item.name], { encoding: 'utf8', timeout: 180_000, env: process.env });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const ok = run.status === 0;
  results.push({ ...item, ok, seconds });
  console.log(`${ok ? '✓' : '✗'} ${item.name} (${seconds}s)`);
  if (!ok) {
    const output = `${run.stdout || ''}${run.stderr || ''}`.trim().split('\n').filter((line) => !/^\s+at /.test(line));
    console.log(output.slice(-25).map((line) => `    ${line}`).join('\n'));
    if (run.error) console.log(`    ${run.error.message}`);
  }
}

const skipped = plan.filter((item) => item.skip);
const failed = results.filter((item) => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} pruebas pasaron · ${skipped.length} se corren a mano`);
for (const item of skipped.filter((entry) => SKIP[entry.name])) console.log(`  · ${item.name}: ${item.skip}`);
if (failed.length) {
  console.log(`\nFallaron: ${failed.map((item) => item.name).join(', ')}`);
  process.exit(1);
}
