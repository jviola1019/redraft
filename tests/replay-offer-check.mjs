// Exercise the simulated $0 replay offer: show, confirm, dismiss, repeat, refresh.
// Usage: node tests/replay-offer-check.mjs <local-d1.sqlite>  (dev server running; the local identity needs one saved historical run)
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const pw = await import(process.env.REDRAFT_PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.REDRAFT_BASE_URL || 'http://127.0.0.1:4173';
const db = new DatabaseSync(process.argv[2], { readOnly: true });
const out = 'tests/results/draft-room'; mkdirSync(out, { recursive: true });
const browser = await pw.chromium.launch({ headless: true, ...(process.env.REDRAFT_BROWSER_EXECUTABLE ? { executablePath: process.env.REDRAFT_BROWSER_EXECUTABLE } : {}) });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })).newPage();
const requests = []; page.on('request', r => { if (!r.url().startsWith(base)) requests.push(r.url()); else if (r.method() === 'POST') { const body = r.postDataJSON(); requests.push(`${r.method()} ${new URL(r.url()).pathname} ${body?.action}${body?.event ? ':' + body.event : ''}`); } });
const steps = [];
async function openSetup() {
  await page.goto(`${base}/signin-with-chatgpt?return_to=/`, { waitUntil: 'networkidle' });
  const offerResponse = page.waitForResponse(r => r.request().method() === 'POST' && r.request().postDataJSON()?.action === 'replay-offer');
  await page.getByRole('button', { name: 'Start a draft', exact: true }).click();
  return (await (await offerResponse).json()).variant;
}
const owner = db.prepare("SELECT owner FROM game_runs WHERE mode='historical' ORDER BY created_at DESC LIMIT 1").get().owner;
const variant = await openSetup();
assert.ok(['compact', 'itemized'].includes(variant), 'returning GM is assigned');
const pass = page.getByRole('region', { name: 'Unlimited drafts' });
await pass.waitFor();
assert.match(await pass.innerText(), /\$0/);
assert.equal(await pass.locator('.replay-lines').count(), variant === 'itemized' ? 1 : 0, 'variant controls only the presentation');
steps.push({ step: 'offer shown', variant });
await pass.locator('summary').click();
await pass.getByRole('button', { name: 'Confirm $0 demo pass' }).click();
await pass.getByRole('status').getByText('Demo pass confirmed. Amount charged $0.00.').waitFor();
assert.ok(await pass.getByRole('button', { name: 'Confirm $0 demo pass' }).isDisabled(), 'repeat confirmation is disabled in the same view');
steps.push({ step: 'confirmed', charged: '$0.00' });
await pass.locator('summary').click(); // dismiss = collapse the disclosure
assert.equal(await pass.locator('details').evaluate(d => d.open), false);
assert.ok(await page.getByRole('button', { name: 'Enter the draft room' }).isEnabled(), 'drafting never depends on the offer');
await pass.locator('summary').click();
assert.ok(await pass.getByRole('button', { name: 'Confirm $0 demo pass' }).isDisabled(), 'reopening keeps the local confirmation');
steps.push({ step: 'dismissed and reopened', confirmationKept: true });
const second = await openSetup(); // refresh
assert.equal(second, variant, 'assignment is stable across refresh');
await page.getByRole('region', { name: 'Unlimited drafts' }).locator('summary').click();
assert.ok(await page.getByRole('button', { name: 'Confirm $0 demo pass' }).isEnabled(), 'confirmation is display-only state and resets on refresh');
steps.push({ step: 'refreshed', variant: second, confirmationReset: true });
const rows = db.prepare('SELECT variant, first_replay_id FROM replay_offers_v1 WHERE owner=?').all(owner);
await page.waitForTimeout(500);
const exposure = db.prepare('SELECT shown_count, opened_at, confirmed_at FROM replay_offer_exposures_v1 WHERE owner=?').get(owner);
assert.ok(exposure && exposure.shown_count >= 2 && exposure.opened_at && exposure.confirmed_at, 'shown (each page view), opened and confirmed are recorded');
steps.push({ step: 'exposure diagnostics', shownCount: exposure.shown_count, opened: !!exposure.opened_at, confirmed: !!exposure.confirmed_at });
assert.equal(rows.length, 1); assert.equal(rows[0].variant, variant);
const external = requests.filter(r => r.startsWith('http'));
assert.deepEqual(external, [], 'no third-party or payment requests');
assert.ok(!requests.some(r => /checkout|payment|charge|billing/i.test(r)));
steps.push({ step: 'server', offerRows: rows.length, offerPosts: requests.filter(r => r.endsWith('replay-offer')).length, eventPosts: requests.filter(r => r.includes('replay-offer-event')).map(r => r.split(':').pop()), externalRequests: external.length });
await browser.close();
writeFileSync(`${out}/replay-offer-report.json`, JSON.stringify({ at: new Date().toISOString(), owner: 'local fixture', steps, limitation: 'Fixture identity on a local database; not live user behavior. The offer has no dismiss button: closing the disclosure is the only dismissal.' }, null, 2));
console.log(JSON.stringify(steps));
