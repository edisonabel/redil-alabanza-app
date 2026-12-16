// Prueba local: cuenta hacia una sección con mapa REAPER (parado y «Parar y contar»), y mide dónde arranca el motor.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require('/Users/edisonaular/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const LAB = process.env.LD_LAB_URL || 'http://127.0.0.1:4322'; // laboratorio (node scripts/start-providencia-lab.mjs)
const legacy = process.argv.includes('--legacy');
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1728, height: 1000 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const engine = fn => page.evaluate(fn);
async function instrument() {
  await page.evaluate(legacy => {
    const e = window.__streamingEngineDumpOwner;
    window.__starts = [];
    const original = e.playAt.bind(e);
    e.playAt = function (at) {
      const calledAt = e.context.currentTime;
      window.__starts.push({ requested: at, calledAt });
      if (!legacy) return original(at);
      // Como antes: un temporizador y play() al llegar el «entra».
      return new Promise(resolve => { const wait = () => e.context.currentTime >= at ? resolve(e.play()) : setTimeout(wait, 10); wait(); });
    };
  }, legacy);
}
// Dónde arrancó realmente el worklet: reloj de audio menos lo que avanzó la posición del worklet.
async function measureStart(sectionStart) {
  return page.evaluate(async sectionStart => {
    const e = window.__streamingEngineDumpOwner, t = e.getSharedTelemetry();
    const samples = [];
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 15));
      const pos = t.currentTime[0], ctx = e.context.currentTime;
      if (pos > sectionStart + .01) samples.push(ctx - (pos - sectionStart));
    }
    samples.sort((a, b) => a - b);
    return { median: samples[Math.floor(samples.length / 2)], min: samples[0], max: samples[samples.length - 1], n: samples.length };
  }, sectionStart);
}
async function readBeats(untilMs) {
  return page.evaluate(untilMs => new Promise(resolve => {
    const seen = []; const started = performance.now();
    const tick = () => {
      const el = document.querySelector('[data-live-entry-count]');
      const value = el?.getAttribute('data-live-entry-count') ?? null;
      const title = el?.querySelector('p')?.textContent ?? null;
      if (value !== null && seen.at(-1)?.value !== value) seen.push({ value, title, at: window.__streamingEngineDumpOwner.context.currentTime });
      if (performance.now() - started > untilMs || (seen.at(-1)?.value === 'ENTRA' && !el)) resolve(seen); else requestAnimationFrame(tick);
    };
    tick();
  }), untilMs);
}
try {
  await page.goto(`${LAB}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const control = document.querySelector('[data-live-director-control="play-pause"]');
    return control && !control.disabled && typeof window.__streamingEngineDumpOwner?.playAt === 'function';
  }, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  if (await page.getByRole('button', { name: 'Mostrar secciones', exact: true }).count()) await page.getByRole('button', { name: 'Mostrar secciones', exact: true }).click();
  await instrument();
  const sections = await page.locator('[data-live-section-index]').evaluateAll(els => els.map(el => ({ index: +el.dataset.liveSectionIndex, start: +el.dataset.liveSectionStart, name: el.innerText.split('\n')[0] })));
  console.log('Secciones:', sections.map(s => `${s.name}@${s.start}`).join(', '));
  const coro = sections.find(s => /coro/i.test(s.name)) ?? sections[2];

  // 1) Parado: tocar la sección → cuenta → entra exacto.
  const beatsPromise = readBeats(20000);
  await page.locator(`[data-live-section-index="${coro.index}"]`).scrollIntoViewIfNeeded();
  await page.locator(`[data-live-section-index="${coro.index}"]`).click();
  const beats = await beatsPromise;
  console.log('Cuenta parado:', beats.map(b => b.value).join(' '), '| título:', beats[0]?.title);
  assert.ok(beats.length >= 4, 'hubo cuenta');
  assert.ok(beats[0].title.startsWith('Entrada ·') && !beats[0].title.includes('fidelidad'), 'la pantalla dice la sección');
  await page.waitForFunction(() => window.__streamingEngineDumpOwner.getIsPlaying(), null, { timeout: 10000 });
  const start1 = await measureStart(coro.start);
  const req1 = await page.evaluate(() => window.__starts.at(-1));
  const lastNumberAt = beats.filter(b => b.value !== 'ENTRA').at(-1).at;
  console.log(`Parado: pedido ${req1.requested.toFixed(4)} (agendado ${(req1.requested - req1.calledAt).toFixed(3)} s antes); arrancó ${start1.median.toFixed(4)} → desfase ${((start1.median - req1.requested) * 1000).toFixed(1)} ms (min ${((start1.min - req1.requested) * 1000).toFixed(1)}, max ${((start1.max - req1.requested) * 1000).toFixed(1)}, n=${start1.n})`);
  const beat = 60 / 75;
  console.log(`  último número mostrado → entrada: ${((req1.requested - lastNumberAt) / beat).toFixed(2)} tiempos`);

  // 2) Sonando: seleccionar otra sección y «Parar y contar».
  await page.waitForTimeout(2500);
  const target = sections.find(s => s.start > coro.start) ?? sections[1];
  await page.locator(`[data-live-section-index="${target.index}"]`).scrollIntoViewIfNeeded();
  await page.locator(`[data-live-section-index="${target.index}"]`).click();
  const button = page.locator('[data-live-director-control="count-into-section"]');
  await button.waitFor({ timeout: 5000 });
  const beats2Promise = readBeats(20000);
  await button.click();
  await page.waitForFunction(() => !window.__streamingEngineDumpOwner.getIsPlaying(), null, { timeout: 3000 });
  const beats2 = await beats2Promise;
  console.log('Cuenta sonando:', beats2.map(b => b.value).join(' '), '| título:', beats2[0]?.title);
  assert.ok(beats2[0].title.startsWith('Entrada ·') && !beats2[0].title.includes('fidelidad'), 'la pantalla dice la sección');
  await page.waitForFunction(() => window.__streamingEngineDumpOwner.getIsPlaying(), null, { timeout: 10000 });
  const start2 = await measureStart(target.start);
  const req2 = await page.evaluate(() => window.__starts.at(-1));
  console.log(`Sonando: arrancó ${((start2.median - req2.requested) * 1000).toFixed(1)} ms después de lo pedido (min ${((start2.min - req2.requested) * 1000).toFixed(1)}, max ${((start2.max - req2.requested) * 1000).toFixed(1)})`);

  // 3) Parado otra vez justo en el inicio de una sección: Play cuenta hacia ella.
  await page.locator('[data-live-director-control="play-pause"]').click();
  await page.waitForFunction(() => !window.__streamingEngineDumpOwner.getIsPlaying());
  const third = sections.find(s => s.start > target.start) ?? sections[1];
  await page.evaluate(t => window.__streamingEngineDumpOwner.seekTo(t, { wasPlayingBeforeUiSeek: false }), third.start);
  await page.waitForTimeout(800);
  const beats3Promise = readBeats(20000);
  await page.locator('[data-live-director-control="play-pause"]').click();
  const beats3 = await beats3Promise;
  console.log('Play en inicio de sección:', beats3.map(b => b.value).join(' '), '| título:', beats3[0]?.title);
  assert.ok((beats3[0]?.title ?? '').startsWith('Entrada ·') && !beats3[0].title.includes('fidelidad'), 'Play cuenta hacia la sección');
  await page.waitForFunction(() => window.__streamingEngineDumpOwner.getIsPlaying(), null, { timeout: 10000 });
  const start3 = await measureStart(third.start);
  const req3 = await page.evaluate(() => window.__starts.at(-1));
  console.log(`Play: arrancó ${((start3.median - req3.requested) * 1000).toFixed(1)} ms después de lo pedido`);
  assert.deepEqual(errors, []);
  console.log(legacy ? 'Medición del arranque anterior: listo' : 'Conteo hacia sección con REAPER: ok');
} finally { await browser.close(); }
