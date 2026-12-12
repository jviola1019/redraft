// Capture the five review moments for one mode at phone and desktop size from one saved game state.
// Usage: node tests/capture-moments.mjs <historical|daily> <out-dir>
// Requires a running local dev server (REDRAFT_BASE_URL, default http://127.0.0.1:4173) with REDRAFT_LOCAL_IDENTITY=1.
// Daily needs an unused local identity/day: reset .wrangler/state and re-run db:local-init first.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pw = await import(process.env.REDRAFT_PLAYWRIGHT_MODULE || 'playwright');
const [mode = 'historical', out = 'tests/results/moments'] = process.argv.slice(2);
const base = process.env.REDRAFT_BASE_URL || 'http://127.0.0.1:4173';
const SEED = 'moments-v1', TEAM = 'CLE', YEAR = '2018';
const sizes = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
mkdirSync(out, { recursive: true });
// Optional: pin blind aliases so separate UI revisions render the same game state.
// Blind aliases are salted per run (anti-memorization), so screenshots of two UI versions only match if the
// harness fixes the salt in the disposable local database. Never point this at a shared or hosted database.
const d1File = process.env.REDRAFT_D1_FILE;
const { DatabaseSync } = d1File ? await import('node:sqlite') : {};
const db = d1File ? new DatabaseSync(d1File) : null;
if (db && mode === 'daily') {
  const runs = db.prepare("SELECT id FROM game_runs WHERE mode='daily'").all().map(r => r.id);
  for (const id of runs) for (const table of ['daily_leaderboard_entries', 'daily_attempts', 'request_receipts']) db.prepare(`DELETE FROM ${table} WHERE game_id=?`).run(id);
  db.prepare("UPDATE replay_offers_v1 SET first_replay_id=NULL WHERE first_replay_id IN (SELECT id FROM game_runs WHERE mode='daily')").run();
  db.prepare("DELETE FROM game_runs WHERE mode='daily'").run();
}

const browser = await pw.chromium.launch({ headless: true, ...(process.env.REDRAFT_BROWSER_EXECUTABLE ? { executablePath: process.env.REDRAFT_BROWSER_EXECUTABLE } : {}) });
const context = await browser.newContext({ viewport: sizes.phone, deviceScaleFactor: 1, reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(60000);
const errors = [], log = [];
page.on('pageerror', e => errors.push(e.message));
let game, prospects = [];
page.on('response', async r => { if (!r.url().includes('/api/game')) return; try { const p = await r.json(); if (p.game) game = p.game; if (p.prospects) prospects = p.prospects; } catch {} });
// Same decision in every UI version: draft the available blind profile with the lowest alias.
async function apiAction(action, extra = {}) {
  const payload = await page.evaluate(async body => { const r = await fetch('/api/game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { ok: r.ok, data: await r.json() }; }, { action, id: game.id, revision: game.revision, requestId: crypto.randomUUID(), ...extra });
  assert.ok(payload.ok, `${action}: ${payload.data.error}`);
  game = payload.data.game; prospects = payload.data.prospects;
}

async function act(locator, action) {
  const pending = page.waitForResponse(r => r.url().includes('/api/game') && r.request().method() === 'POST' && (() => { try { return r.request().postDataJSON().action === action; } catch { return false; } })());
  await locator.click();
  const r = await pending; const p = await r.json();
  assert.ok(r.ok(), `${action}: ${p.error || r.status()}`);
  game = p.game;
  await page.getByRole('progressbar', { name: 'Processing request', exact: true }).waitFor({ state: 'detached' });
}
async function axe(selector) {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  return page.evaluate(async s => (await window.axe.run(s, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })).violations.map(v => ({ id: v.id, n: v.nodes.length, target: v.nodes[0]?.target })), selector);
}
// One moment = same state, both viewports. Records the vertical position of the decision controls.
async function moment(name, { full = false, probe, scrollTo } = {}) {
  for (const [size, viewport] of Object.entries(sizes)) {
    await page.setViewportSize(viewport);
    if (scrollTo) await page.evaluate(sel => { const el = document.querySelector(sel); if (el) { el.scrollIntoView({ block: 'start' }); scrollBy(0, -12); } }, scrollTo);
    await page.waitForTimeout(250);
    const metrics = await page.evaluate(sel => {
      const el = sel && document.querySelector(sel);
      const r = el?.getBoundingClientRect();
      return { scrollHeight: document.documentElement.scrollHeight, overflow: document.documentElement.scrollWidth > innerWidth + 1, probeTop: r ? Math.round(r.top + scrollY) : null };
    }, probe || null);
    await page.screenshot({ path: `${out}/${mode}-${name}-${size}.png`, fullPage: full, animations: 'disabled' });
    log.push({ moment: name, size, ...metrics });
  }
  await page.setViewportSize(sizes.phone);
}

await page.goto(`${base}/signin-with-chatgpt?return_to=/`, { waitUntil: 'networkidle' });
const a11y = { entry: await axe('body') };
if (mode === 'historical') {
  await page.getByRole('button', { name: 'Start a draft', exact: true }).waitFor();
  await moment('1-entry');
  await page.getByRole('button', { name: 'Start a draft', exact: true }).click();
  await page.getByLabel('Historical franchise').selectOption(TEAM);
  await page.getByLabel('Draft class', { exact: true }).selectOption(YEAR);
  await page.getByLabel('Run seed').fill(SEED);
  await act(page.getByRole('button', { name: 'Enter the draft room' }), 'new');
  if (db) {
    db.prepare("UPDATE game_runs SET state=json_set(state,'$.blindSalt','moments-capture-local-salt-v1-0000000000') WHERE id=?").run(game.id);
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    const loaded = page.waitForResponse(r => r.url().includes('action=load'));
    await page.getByRole('button', { name: 'Continue your saved draft' }).click();
    const payload = await (await loaded).json(); if (!payload.game) throw new Error('load: ' + JSON.stringify(payload).slice(0, 300)); game = payload.game; prospects = payload.prospects;
    assert.equal(game.blindSalt ?? 'moments-capture-local-salt-v1-0000000000', 'moments-capture-local-salt-v1-0000000000');
  }
} else {
  await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Daily challenge', exact: true }).click();
  const accept = page.getByRole('button', { name: 'Accept today’s challenge', exact: true });
  await accept.waitFor();
  await moment('1-entry');
  await act(accept, 'new');
}
// Moment 2: on the clock (first user turn).
while (game.picks[game.selections.length].owner !== game.team) await act(page.getByRole('button', { name: 'Jump to my pick', exact: true }), 'advance');
await page.evaluate(() => scrollTo(0, 0));
await moment('2-on-the-clock', { probe: '#available-prospects article, #available-prospects ~ * article, .prospect-table tbody tr, [data-prospect-row]' });
a11y.draftRoom = await axe('main');
// Moment 3: comparison of the first two visible prospects.
const boxes = page.getByRole('checkbox', { name: /^Compare / });
await boxes.nth(0).check(); await boxes.nth(1).check();
await page.getByRole('button', { name: /^Compare/ }).last().click();
await page.getByRole('dialog').waitFor();
await moment('3-comparison');
a11y.comparison = await axe('[role="dialog"]');
await page.keyboard.press('Escape');
await page.getByRole('dialog').waitFor({ state: 'detached' });
// Moment 4: selection confirmation (review dialog), then the confirmed pick.
const firstAlias = prospects.filter(p => !game.selections.some(s => s.prospectId === p.id) && p.position === 'DB').map(p => p.blindName).sort()[0];
await page.locator('article, li').filter({ hasText: firstAlias }).first().getByRole('button', { name: /^Review/ }).click();
const dialog = page.getByRole('dialog'); await dialog.waitFor();
await moment('4a-review');
await act(dialog.getByRole('button', { name: /^Draft this prospect/ }), 'pick');
await dialog.waitFor({ state: 'detached' }).catch(() => {});
await page.waitForTimeout(400);
await moment('4b-after-pick', { scrollTo: '.pick-tracker' });
const firstPick = game.selections.find(s => s.team === game.team);
// Finish the draft through the API with a UI-independent rule, then reopen the saved draft in the UI.
let ops = 0;
while (game.status === 'drafting') {
  assert.ok(++ops < 400);
  if (game.picks[game.selections.length].owner === game.team) {
    const taken = new Set(game.selections.map(s => s.prospectId));
    const next = prospects.filter(p => !taken.has(p.id) && !p.identityRevealed).sort((a, b) => a.blindName.localeCompare(b.blindName))[0];
    await apiAction('pick', { prospectId: next.id });
  } else await apiAction('advance', { pace: 'user' });
}
await page.goto(`${base}/`, { waitUntil: 'networkidle' });
if (mode === 'historical') await page.getByRole('button', { name: 'Continue your saved draft' }).click();
else { await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Daily challenge', exact: true }).click(); await page.getByRole('button', { name: 'Resume today’s challenge' }).click(); }
await page.getByRole('button', { name: 'Simulate the next five seasons', exact: true }).click();
await page.getByRole('heading', { name: 'Here’s what changed.', exact: true }).waitFor({ timeout: 900000 });
await page.evaluate(() => scrollTo(0, 0));
await moment('5a-results', { full: true });
await page.getByRole('button', { name: 'Season book', exact: true }).click();
const book = page.getByRole('region', { name: 'The season book' });
await book.locator('summary').first().click();
await book.locator('summary').first().evaluate(el => el.scrollIntoView({ block: 'start' }));
await moment('5b-season-book');
a11y.seasonBook = await axe('.season-ledger');
const report = { at: new Date().toISOString(), mode, seed: mode === 'historical' ? SEED : game.seed, team: game.team, year: game.year, gameId: game.id,
  userPicks: game.selections.filter(s => s.team === game.team).map(s => ({ overall: s.overall, round: s.round, prospectId: s.prospectId })),
  firstPick, score: game.results?.score ?? null, moments: log, a11y, errors };
writeFileSync(`${out}/${mode}-moments.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ mode, gameId: game.id, firstPick, errors, a11y: Object.fromEntries(Object.entries(a11y).map(([k, v]) => [k, v.length])) }));
await browser.close();
