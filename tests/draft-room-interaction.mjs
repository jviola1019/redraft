// Interaction checks for the draft-room ledger, comparison table and pick tracker.
// Usage: node tests/draft-room-interaction.mjs   (requires a running local dev server with REDRAFT_LOCAL_IDENTITY=1)
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
const pw = await import(process.env.REDRAFT_PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.REDRAFT_BASE_URL || 'http://127.0.0.1:4173';
const out = 'tests/results/draft-room'; mkdirSync(out, { recursive: true });
const browser = await pw[process.env.REDRAFT_BROWSER || 'chromium'].launch({ headless: true, ...(process.env.REDRAFT_BROWSER_EXECUTABLE ? { executablePath: process.env.REDRAFT_BROWSER_EXECUTABLE } : {}) });
const results = [];
// --start-server: same local server contract as tests/browser.mjs.
let server, log = '';
if (process.argv.includes('--start-server')) {
  const lock = '.vinext/dev/lock.json';
  if (existsSync(lock)) { try { process.kill(JSON.parse(readFileSync(lock, 'utf8')).pid, 0); } catch (error) { if (error.code === 'ESRCH') rmSync(lock); else throw error; } }
  server = spawn(process.execPath, ['scripts/run-framework.mjs', 'dev', '--host', '127.0.0.1', '--port', '4173'], { env: { ...process.env, REDRAFT_LOCAL_IDENTITY: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [server.stdout, server.stderr]) stream.on('data', b => { log += b; });
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    if (server.exitCode !== null) throw Error(`Dev server exited: ${log}`);
    try { const r = await fetch(`${base}/api/game`); ready = r.ok || r.status === 401; } catch {}
    if (!ready) await new Promise(r => setTimeout(r, 500));
  }
  assert.ok(ready, `Server did not become ready: ${log.slice(-2000)}`);
}
process.on('exit', () => server?.kill('SIGTERM'));

async function enterDraft(page, seed) {
  await page.goto(`${base}/signin-with-chatgpt?return_to=/`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Start a draft', exact: true }).click();
  await page.getByLabel('Historical franchise').selectOption('CLE');
  await page.getByLabel('Draft class', { exact: true }).selectOption('2018');
  await page.getByLabel('Run seed').fill(seed);
  await page.getByRole('button', { name: 'Enter the draft room' }).click();
  await page.getByRole('heading', { name: 'You’re up. Make your pick.' }).waitFor();
}
// Record the first animation started on the newly tracked pick.
async function watchTracker(page) {
  await page.evaluate(() => {
    window.__pickMotion = null;
    const list = () => document.querySelector('.pick-tracker');
    new MutationObserver(() => {
      const row = document.querySelector('.pick-tracker-rows li');
      const animation = row?.getAnimations().find(a => !(a instanceof CSSTransition) && !(a instanceof CSSAnimation));
      if (animation && !window.__pickMotion) {
        const timing = animation.effect.getTiming();
        window.__pickMotion = { duration: timing.duration, easing: timing.easing, keyframes: animation.effect.getKeyframes().map(k => ({ transform: k.transform ?? null, opacity: k.opacity })) };
      }
    }).observe(list(), { subtree: true, childList: true, attributes: true });
  });
}

for (const reducedMotion of ['no-preference', 'reduce']) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion });
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await enterDraft(page, `motion-${reducedMotion}`);
  await watchTracker(page);
  // Keyboard-only selection: focus the first Review & pick control, open the dialog, confirm with Enter.
  const review = page.getByRole('button', { name: 'Review & pick', exact: true }).first();
  await review.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog'); await dialog.waitFor();
  assert.ok(await dialog.evaluate(d => d.contains(document.activeElement)), 'Dialog takes focus');
  // The decision evidence precedes the measurement grid in reading order.
  const order = await dialog.evaluate(d => { const s = d.querySelector('.scout-card'), g = d.querySelector('.measure-grid'); return s && g ? !!(s.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING) : null; });
  assert.equal(order, true, 'Rookie-role evidence appears before measurements');
  await dialog.getByRole('button', { name: 'Draft this prospect' }).focus();
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'detached' });
  const row = page.locator('.pick-tracker-rows li').first();
  await row.waitFor();
  await page.waitForFunction(() => window.__pickMotion !== null, null, { timeout: 5000 }).catch(() => {});
  const motion = await page.evaluate(() => window.__pickMotion);
  const text = await row.innerText();
  const status = await page.locator('p.sr-only[role="status"]').filter({ hasText: /^Pick / }).innerText();
  assert.match(text, /R1 · #1/);
  assert.ok(!/DB-|DL-|LB-|OL-|QB-|RB-|WR-|TE-|ST-/.test(text), 'Historical pick reveals the drafted player immediately');
  assert.match(status, /^Pick 1 saved: /, 'Screen readers hear the confirmed pick');
  assert.ok(motion, 'Pick tracker animation runs');
  if (reducedMotion === 'reduce') {
    assert.equal(motion.duration, 120); assert.ok(motion.keyframes.every(k => !k.transform || k.transform === 'none'), 'Reduced motion has no movement');
  } else {
    assert.equal(motion.duration, 260); assert.equal(motion.easing, 'cubic-bezier(0.23, 1, 0.32, 1)');
    assert.ok(motion.keyframes[0].transform?.startsWith('translate('), 'Full motion travels from the confirm control');
  }
  assert.deepEqual(errors, []);
  results.push({ check: `pick motion (${reducedMotion})`, status: 'passed', motion, tracker: text.replace(/\n/g, ' · ') });
  await context.close();
}

// Touch targets, accessible names and comparison table semantics on a phone.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  await enterDraft(page, 'targets');
  const small = await page.evaluate(() => [...document.querySelectorAll('.ledger-row button, .ledger-row label, .pick-tracker button, .draft-page-header button')]
    .map(e => { const r = e.getBoundingClientRect(); return { name: e.getAttribute('aria-label') || e.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) }; })
    .filter(t => t.w < 44 || t.h < 44));
  assert.deepEqual(small, [], 'Ledger, tracker and header controls are at least 44×44 CSS px');
  const firstRowTop = await page.locator('[data-prospect-row]').first().evaluate(e => Math.round(e.getBoundingClientRect().top + scrollY));
  assert.ok(firstRowTop < 844, `First prospect row starts above the 844 px fold (top ${firstRowTop})`);
  const boxes = page.getByRole('checkbox', { name: /^Compare / });
  assert.match(await boxes.first().getAttribute('type'), /checkbox/);
  await boxes.nth(0).check(); await boxes.nth(1).check();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const table = page.getByRole('dialog').getByRole('table');
  assert.equal(await table.getByRole('columnheader').count(), 3, 'Measure column plus two prospects');
  assert.ok(await table.getByRole('rowheader', { name: /Rookie role/ }).isVisible());
  const fits = await page.getByRole('dialog').evaluate(d => d.querySelector('.compare-table').getBoundingClientRect().width <= d.getBoundingClientRect().width + 1);
  assert.ok(fits, 'Two-profile comparison fits a 390 px dialog without horizontal scroll');
  // Kowalski standards: strong ease-out, visible press feedback, no hover motion on touch.
  const motionRules = await page.evaluate(() => {
    const flat = [];
    const walk = (rules, media) => { for (const r of rules) { if (r.cssRules && !r.selectorText) walk(r.cssRules, r.conditionText || r.media?.mediaText || ''); else flat.push({ media, text: r.cssText }); } };
    for (const sheet of document.styleSheets) { try { walk(sheet.cssRules, ''); } catch {} }
    const cs = getComputedStyle(document.querySelector('.ledger-row .btn'));
    return { easing: cs.transitionTimingFunction,
      press: flat.some(r => !r.media && /\.btn:active:not\(:disabled\)/.test(r.text) && /transform: (translate|scale)/.test(r.text)),
      touchGate: flat.some(r => /hover: none|pointer: coarse/.test(r.media) && /\.btn:hover/.test(r.text) && /transform: none/.test(r.text)) };
  });
  assert.match(motionRules.easing, /cubic-bezier\(0\.23, 1, 0\.32, 1\)/);
  assert.ok(motionRules.press, 'Buttons give press feedback (sink into their offset shadow)');
  assert.ok(motionRules.touchGate, 'Hover lift is disabled on touch / coarse pointers');
  results.push({ check: 'phone targets, fold, comparison table and motion standards', status: 'passed', firstRowTop, motionRules });
  await context.close();
}
// 200% zoom on a 1280 px desktop reflows to the 640 px layout; 400% reflows to 320 px (checked in tests/browser.mjs).
{
  const context = await browser.newContext({ viewport: { width: 640, height: 450 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await enterDraft(page, 'zoom');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, `200% zoom equivalent has ${overflow}px horizontal overflow`);
  results.push({ check: '200% zoom reflow (640 CSS px)', status: 'passed' });
  await context.close();
}
await browser.close();
writeFileSync(`${out}/interaction-report.json`, JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
console.log(JSON.stringify(results));
server?.kill('SIGTERM');
