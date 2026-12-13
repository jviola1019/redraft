/** Real route/auth/engine integration. Only Next header context and D1 transport are adapted. */
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { registerHooks } from 'node:module';
import { readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir, cpus, platform, arch } from 'node:os';
import { resolve, dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
process.env.NODE_ENV = 'production';
const origin = 'https://redraft.integration.test', scratch = mkdtempSync(join(tmpdir(), 'redraft-api-')), databasePath = join(scratch, 'integration.sqlite');
const context = new AsyncLocalStorage();
globalThis.__redraftHeadersContext = context;
globalThis.__redraftTestEnv = {};
const tracked = ['app/api/game/route.ts', 'lib/scouting.ts', 'lib/score-sensitivity.ts', 'lib/engine.ts', 'lib/simulation.ts', 'lib/server-data.ts', 'analytics/model.json', 'analytics/cpu-position-capital-v1.json', 'analytics/five_year_strict_2018.json', 'analytics/scoring_recalibration.json', 'data/clean/team_context_2018.json', 'data/clean/team_context_source_manifest.json', 'data/processed/scenario-coverage.json', 'tests/api.integration.mjs',
    ...readdirSync('data/processed').filter(f => /^scenario-\d{4}\.json$/.test(f)).sort().map(f => 'data/processed/' + f),
    ...readdirSync('analytics').filter(f => /^model-\d{4}\.json$/.test(f)).sort().map(f => 'analytics/' + f),
    ...readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort().map(f => 'drizzle/' + f)];
const hashes = () => Object.fromEntries(tracked.map(f => [f, createHash('sha256').update(readFileSync(f)).digest('hex')]));
const sourceHashes = hashes();
class D1SQLite {
    constructor(file) { this.sql = new DatabaseSync(file); this.sql.exec('PRAGMA foreign_keys=ON'); }
    prepare(query) { return new D1Statement(this, query, []); }
    async batch(statements) { this.sql.exec('BEGIN IMMEDIATE'); try {
        const result = statements.map(s => s.execute());
        this.sql.exec('COMMIT');
        return result;
    }
    catch (e) {
        this.sql.exec('ROLLBACK');
        throw e;
    } }
    async exec(query) { this.sql.exec(query); return { count: 1, duration: 0 }; }
    close() { this.sql.close(); }
}
class D1Statement {
    constructor(db, query, values) { this.db = db; this.query = query; this.values = values; }
    bind(...values) { return new D1Statement(this.db, this.query, values); }
    execute() { const start = performance.now(), results = this.db.sql.prepare(this.query).all(...this.values), meta = this.db.sql.prepare('SELECT changes() AS changes,last_insert_rowid() AS last_row_id').get(); return { success: true, results, meta: { changes: Number(meta.changes), last_row_id: Number(meta.last_row_id), duration: performance.now() - start } }; }
    async first(column) { const row = this.execute().results[0] ?? null; return column ? (row?.[column] ?? null) : row; }
    async all() { return this.execute(); }
    async run() { return this.execute(); }
    async raw() { return this.execute().results.map(Object.values); }
}
let database = new D1SQLite(databasePath);
globalThis.__redraftTestEnv.DB = database;
// The API now refuses requests unless the build says which identity source to trust.
// The main suite exercises the ChatGPT Sites path; guest mode has its own check below.
globalThis.__redraftTestEnv.REDRAFT_AUTH_MODE = 'chatgpt';
const migrations = readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort();
assert.ok(migrations.length);
for (const file of migrations)
    database.sql.exec(readFileSync(join('drizzle', file), 'utf8'));
function findModule(path) { return [path, `${path}.ts`, `${path}.tsx`, `${path}.mjs`, `${path}.js`, `${path}.json`, join(path, 'index.ts')].find(existsSync); }
registerHooks({
    resolve(specifier, ctx, next) {
        const mocks = { 'cloudflare:workers': 'cloudflare', 'next/headers': 'headers', 'next/navigation': 'navigation', 'server-only': 'marker' };
        if (mocks[specifier])
            return { url: `redraft-test:${mocks[specifier]}`, shortCircuit: true };
        if (specifier.startsWith('@/')) {
            const path = findModule(join(root, specifier.slice(2)));
            if (!path)
                throw Error(`Missing ${specifier}`);
            return { url: pathToFileURL(path).href, shortCircuit: true };
        }
        if (specifier.startsWith('.') && ctx.parentURL?.startsWith(pathToFileURL(root).href) && !ctx.parentURL.includes('/node_modules/')) {
            const path = findModule(resolve(dirname(fileURLToPath(ctx.parentURL)), specifier));
            if (path)
                return { url: pathToFileURL(path).href, shortCircuit: true };
        }
        return next(specifier, ctx);
    },
    load(url, ctx, next) {
        const mocks = { cloudflare: 'export const env=globalThis.__redraftTestEnv;', headers: 'export async function headers(){return globalThis.__redraftHeadersContext.getStore()??new Headers();}'
                + ' export async function cookies(){const h=globalThis.__redraftHeadersContext.getStore()??new Headers();const jar=new Map((h.get("cookie")??"").split(/;\\s*/).filter(Boolean).map(p=>{const i=p.indexOf("=");return [p.slice(0,i),p.slice(i+1)];}));'
                + 'return {get:n=>jar.has(n)?{name:n,value:jar.get(n)}:undefined,set:(n,v,o)=>{(globalThis.__redraftSetCookies??=[]).push({name:n,value:v,options:o});jar.set(n,v);}};}', navigation: 'export function redirect(path){throw Error("Redirect: "+path);}', marker: 'export {};' };
        if (url.startsWith('redraft-test:'))
            return { format: 'module', source: mocks[url.slice(13)], shortCircuit: true };
        if (url.startsWith(pathToFileURL(root).href) && !url.includes('/node_modules/')) {
            const file = fileURLToPath(url), extension = extname(file);
            if (extension === '.ts' || extension === '.tsx')
                return { format: 'module', source: ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }, fileName: file }).outputText, shortCircuit: true };
            if (extension === '.json')
                return { format: 'module', source: `export default ${readFileSync(file, 'utf8')};`, shortCircuit: true };
        }
        return next(url, ctx);
    }
});
const { GET, POST } = await import(pathToFileURL(join(root, 'app/api/game/route.ts')).href);
const dataset = JSON.parse(readFileSync('data/processed/scenario-2018.json', 'utf8'));
const scenarioData = year => JSON.parse(readFileSync(`data/processed/scenario-${year}.json`, 'utf8'));
const pinnedScenarios = await import(pathToFileURL(join(root, 'lib/server-data.ts')).href);
const scenarioMatrix = pinnedScenarios.years.map(year => {
    const scenario = scenarioData(year), bundle = pinnedScenarios.getScenario(year);
    return { year, picks: scenario.picks.length, playableCandidates: scenario.metadata.playableProspectCount, modelVersion: bundle.models.version, teamContextAvailable: bundle.teamContexts.length > 0 };
});
const developmentModel = JSON.parse(readFileSync('analytics/five_year_strict_2018.json', 'utf8'));
const { advance, LEGACY_RULE_VERSION, positionGroup, RULE_VERSION } = await import(pathToFileURL(join(root, 'lib/engine.ts')).href);
const { decisionScoreSensitivity } = await import(pathToFileURL(join(root, 'lib/score-sensitivity.ts')).href);
const cases = [], started = performance.now(), nativeDate = Date, quick = process.argv.includes('--quick');
let requests = 0, maximumResponseBytes = 0;
async function call(method, owner, { body, action = 'bootstrap', id, headers: extra = {}, rawBody } = {}) {
    requests++;
    const url = new URL('/api/game', origin);
    if (method === 'GET') {
        url.searchParams.set('action', action);
        if (id)
            url.searchParams.set('id', id);
    }
    const headers = new Headers(extra);
    if (owner) {
        headers.set('oai-authenticated-user-id', owner);
        headers.set('oai-authenticated-user-email', `${owner}@example.invalid`);
    }
    if (method === 'POST') {
        if (!headers.has('origin'))
            headers.set('origin', origin);
        if (!headers.has('content-type'))
            headers.set('content-type', 'application/json');
    }
    const request = new Request(url, { method, headers, ...(method === 'POST' ? { body: rawBody ?? JSON.stringify(body) } : {}) });
    const response = await context.run(headers, () => method === 'POST' ? POST(request) : GET(request)), text = await response.text();
    maximumResponseBytes = Math.max(maximumResponseBytes, new TextEncoder().encode(text).length);
    return { status: response.status, data: JSON.parse(text), headers: response.headers };
}
async function expect(method, owner, options, status = 200) { const result = await call(method, owner, options); assert.equal(result.status, status, JSON.stringify(result.data)); return result.data; }
async function check(name, fn) { const start = performance.now(); try {
    await fn();
    const row = { name, status: 'passed', durationMs: Math.round((performance.now() - start) * 100) / 100 };
    cases.push(row);
    console.log(`PASS ${name} (${row.durationMs} ms)`);
}
catch (e) {
    cases.push({ name, status: 'failed', message: e.message });
    throw e;
} }
const newPayload = (mode = 'historical', extra = {}) => ({ action: 'new', mode, requestId: randomUUID(), ...extra });
const mutation = (view, action, extra = {}) => ({ action, id: view.game.id, revision: view.game.revision, requestId: randomUUID(), ...extra });
const mutate = (owner, view, action, extra = {}) => expect('POST', owner, { body: mutation(view, action, extra) });
const load = (owner, id) => expect('GET', owner, { action: 'load', id });
const one = (query, ...values) => database.sql.prepare(query).get(...values);
const stored = id => JSON.parse(one('SELECT state FROM game_runs WHERE id=?', id).state);
const restore = (id, state) => database.sql.prepare('UPDATE game_runs SET state=? WHERE id=?').run(JSON.stringify(state), id);
function assertNoIds(view) { const text = JSON.stringify(view); assert.ok(!text.includes('p2018-'), 'Canonical player hashes leaked.'); assert.ok(!text.includes('blindSalt'), 'Private salt leaked.'); for (const p of view.prospects ?? [])
    assert.match(p.id, /^bp_[a-f0-9]{32}$/); }
function assertBlind(view) { const scenario = scenarioData(view.game.year); assertNoIds(view); assert.equal(view.game.identityRevealed, false); assert.equal(view.historicalSelections, undefined); for (const p of view.prospects) {
    assert.ok(!scenario.prospects.some(raw => raw.name === p.name), `Name leaked: ${p.name}`);
    assert.equal(p.college, 'Hidden until reveal');
    for (const f of ['heightIn', 'weightLb', 'forty', 'bench', 'verticalIn', 'broadJumpIn', 'cone', 'shuttle'])
        assert.equal(p[f], null, `Exact ${f} leaked.`);
    assert.equal(p.source, undefined);
    assert.equal(p.availableBy, undefined);
    assert.equal(p.eligibilitySource, undefined);
    assert.ok(p.displayMeasurements && Object.values(p.displayMeasurements).every(v => typeof v === 'string'));
    if (!p.scouted)
        assert.equal(p.projection.roleProbability, null);
} }
const signature = p => JSON.stringify([p.position, p.displayMeasurements]);
async function finishDraft(owner, initial, preferred = []) { let view = initial, turns = 0; while (view.game.status === 'drafting') {
    assert.ok(turns++ < 520);
    const pick = view.game.picks[view.game.selections.length];
    if (pick.owner !== view.game.team)
        view = await mutate(owner, view, 'advance', { pace: 'user' });
    else {
        const chosen = new Set(view.game.selections.map(p => p.prospectId)), id = preferred.find(id => !chosen.has(id)) ?? view.prospects.find(p => !chosen.has(p.id))?.id;
        assert.ok(id);
        view = await mutate(owner, view, 'pick', { prospectId: id });
    }
    assertNoIds(view);
    if (view.game.mode === 'daily')
        assertBlind(view);
} assert.equal(view.game.status, 'ready'); assert.equal(view.game.selections.length, view.game.picks.length); assert.equal(new Set(view.game.selections.map(p => p.prospectId)).size, view.game.picks.length); assert.equal(new Set(view.game.selections.map(p => p.team)).size, 32); return view; }
async function finishSimulation(owner, initial, reopen = false) { let view = initial, steps = 0; while (view.game.status !== 'complete') {
    const before = view.game.results?.replicates.length ?? 0;
    view = await mutate(owner, view, 'simulate');
    const count = view.game.results.replicates.length;
    assert.equal(count, Math.min(256, before + 4));
    assertNoIds(view);
    if (view.game.status === 'simulating')
        assert.ok(view.game.results.replicates.every(r => r.baseline.seasons.length === 0 && r.alternate.seasons.length === 0));
    if (view.game.mode === 'daily')
        assertBlind(view);
    steps++;
    assert.ok(steps <= 64);
    if (reopen && steps === 3) {
        const id = view.game.id, revision = view.game.revision;
        database.close();
        database = new D1SQLite(databasePath);
        globalThis.__redraftTestEnv.DB = database;
        view = await load(owner, id);
        assert.equal(view.game.revision, revision);
        assert.equal(view.game.results.replicates.length, count);
    }
    if (steps % 16 === 0)
        console.log(`PROGRESS ${owner}: ${count}/256 paired runs`);
} assert.equal(view.game.results.summary.samples, 256); return view; }
function setClock(iso) { const fixed = nativeDate.parse(iso); globalThis.Date = class extends nativeDate {
    constructor(...args) { if (args.length)
        super(...args);
    else
        super(fixed); }
    static now() { return fixed; }
}; }
let historical, dailyA, dailyB, peer, failure;
try {
    await check('five-year donor labels precede the draft and do not claim independent validation', async () => {
        assert.ok(Date.parse(developmentModel.cutoff) <= Date.parse(dataset.metadata.informationCutoff));
        assert.ok(developmentModel.cohorts.every(year => year + 4 < 2018));
        assert.ok(Object.keys(developmentModel.sourceCoverage).every(year => Number(year) < 2018));
        assert.equal(developmentModel.validation.chronologicallyValidatedFor2018, false);
        assert.ok(developmentModel.donors.length > 0);
        for (const donor of developmentModel.donors) {
            assert.equal(donor.games.length, 5);
            assert.equal(donor.snaps.length, 5);
            assert.ok(donor.games.every(n => Number.isInteger(n) && n >= 0 && n <= 16));
            assert.ok(donor.snaps.every(n => Number.isFinite(n) && n >= 0));
        }
    });
    await check('auth, CSRF, strict schema and body-size limits', async () => {
        await expect('POST', null, { body: newPayload() }, 401);
        await expect('GET', null, { action: 'history' }, 401);
        process.env.NODE_ENV = 'development';
        delete process.env.REDRAFT_LOCAL_IDENTITY;
        await expect('GET', null, { action: 'history' }, 401);
        process.env.REDRAFT_LOCAL_IDENTITY = '1';
        await expect('GET', null, { action: 'history' }, 200);
        process.env.NODE_ENV = 'production';
        await expect('GET', null, { action: 'history' }, 401);
        delete process.env.REDRAFT_LOCAL_IDENTITY;
        await expect('POST', 'security', { body: newPayload(), headers: { origin: 'https://untrusted.invalid' } }, 403);
        await expect('POST', 'security', { body: newPayload(), headers: { 'sec-fetch-site': 'cross-site' } }, 403);
        await expect('POST', 'security', { body: newPayload(), headers: { 'content-type': 'text/plain' } }, 415);
        await expect('POST', 'security', { rawBody: '{' }, 400);
        await expect('POST', 'security', { rawBody: ' '.repeat(16001) }, 413);
        await expect('POST', 'security', { body: { ...newPayload(), score: 100 } }, 400);
        await expect('POST', 'security', { body: { action: 'new', mode: 'historical' } }, 400);
        await expect('POST', 'security', { body: newPayload('historical', { year: 2017 }) }, 400);
        await expect('POST', 'security', { body: newPayload('historical', { team: 'ZZZ' }) }, 400);
    });
    await check('guest mode ignores identity headers, stores a hashed owner, and unknown auth modes fail closed', async () => {
        const testEnv = globalThis.__redraftTestEnv;
        try {
            const headerOwnerGame = (await expect('POST', 'guest-header-target', { body: newPayload() }, 201)).game.id;
            testEnv.REDRAFT_AUTH_MODE = 'guest';
            globalThis.__redraftSetCookies = [];
            // On a public Worker nothing strips oai-* headers, so sending them must not select that owner.
            const spoofed = await expect('GET', 'guest-header-target', { action: 'history' });
            assert.ok(!spoofed.history.some(g => g.id === headerOwnerGame), 'Guest mode trusted a client-supplied identity header.');
            await expect('GET', 'guest-header-target', { action: 'load', id: headerOwnerGame }, 404);
            const minted = globalThis.__redraftSetCookies.at(-1);
            assert.equal(minted?.name, '__Host-redraft_guest');
            assert.match(minted.value, /^[0-9a-f]{64}$/);
            assert.equal(minted.options.httpOnly, true);
            assert.equal(minted.options.secure, true);
            assert.equal(minted.options.path, '/');
            const cookie = { cookie: `${minted.name}=${minted.value}` };
            const created = await expect('POST', null, { body: newPayload(), headers: cookie }, 201);
            const owner = one('SELECT owner FROM game_runs WHERE id=?', created.game.id).owner;
            assert.equal(owner, 'guest:' + createHash('sha256').update(minted.value).digest('hex'));
            assert.ok(!JSON.stringify(database.sql.prepare('SELECT * FROM game_runs WHERE owner=?').all(owner)).includes(minted.value), 'Raw guest cookie stored in D1.');
            assert.ok((await expect('GET', null, { action: 'history', headers: cookie })).history.some(g => g.id === created.game.id));
            // A different browser (no cookie) cannot see the first browser's draft.
            await expect('GET', null, { action: 'load', id: created.game.id }, 404);
            for (const mode of [undefined, '', 'Guest', 'none']) {
                testEnv.REDRAFT_AUTH_MODE = mode;
                await expect('GET', 'guest-header-target', { action: 'history' }, 503);
                await expect('POST', 'guest-header-target', { body: newPayload() }, 503);
            }
        }
        finally {
            testEnv.REDRAFT_AUTH_MODE = 'chatgpt';
            globalThis.__redraftSetCookies = [];
        }
    });
    await check('versioned creation and request replay', async () => {
        const bootstrap = await expect('GET', 'historical-owner');
        assert.deepEqual(bootstrap.years, pinnedScenarios.years);
        assert.equal(bootstrap.teamsByYear['2019'].length, 32);
        assert.equal(bootstrap.teams.length, 32);
        assert.equal(bootstrap.teamContexts.length, 32);
        assert.equal(bootstrap.teamContextMetadata.observedSeason, 2017);
        assert.equal(bootstrap.teamContextMetadata.artifactSha256, sourceHashes['data/clean/team_context_2018.json']);
        assert.ok(bootstrap.teamContexts.every(t => t.scheme === null && t.draftDayRoster === null && t.groups.every(g => g.topContributors === undefined)));
        assert.equal(bootstrap.methodology.ensembleSize, 256);
        const payload = newPayload('historical', { team: 'CLE', seed: 'integration-seed' });
        historical = await expect('POST', 'historical-owner', { body: payload }, 201);
        const replay = await expect('POST', 'historical-owner', { body: payload });
        assert.equal(replay.game.id, historical.game.id);
        assert.equal(replay.game.revision, 0);
        assert.equal(one('SELECT count(*) AS n FROM game_runs WHERE owner=?', 'historical-owner').n, 1);
        assert.equal(historical.prospects.length, 336);
        assert.equal(historical.selectedTeamContext.teamId, 'CLE');
        assert.equal(historical.selectedTeamContext.priorSeason, 2017);
        assert.ok(historical.selectedTeamContext.groups.every(g => Array.isArray(g.topContributors) && g.topContributors.length <= 4));
        assert.match(historical.game.modelVersion, /prior-utilization-policy-v1:.*\+scoring-trailing3-v1$/);
        assertBlind(historical);
        const state = stored(historical.game.id);
        assert.equal(state.modelVersion, bootstrap.methodology.version);
        assert.equal(state.datasetVersion, bootstrap.methodology.datasetVersion);
        assert.equal(state.scoutingVersion, bootstrap.methodology.scoutingVersion);
        assert.equal(state.ensembleSize, 256);
    });
    await check('returning GM assignment and first free replay are account-scoped and idempotent', async () => {
        const enroll = { body: { action: 'replay-offer' } };
        assert.equal((await expect('POST','new-free-owner',enroll)).variant, null);
        const owner = 'returning-free-owner';
        await expect('POST',owner,{body:newPayload()},201);
        const [oneOffer,otherOffer] = await Promise.all([expect('POST',owner,enroll),expect('POST',owner,enroll)]);
        assert.ok(['compact','itemized'].includes(oneOffer.variant));
        assert.deepEqual(oneOffer,otherOffer);
        const read = () => one('SELECT first_replay_id FROM replay_offers_v1 WHERE owner=?',owner).first_replay_id;
        await expect('POST','new-free-owner',{body:newPayload()},201);
        assert.equal(read(),null);
        await expect('POST',owner,{body:newPayload('daily')},201);
        assert.equal(read(),null);
        const payload = {body:newPayload()};
        const first = await expect('POST',owner,payload,201);
        await expect('POST',owner,payload);
        await expect('POST',owner,{body:newPayload()},201);
        assert.equal(read(),first.game.id);
        const report = database.sql.prepare(readFileSync('analytics/replay_offer_v1.sql','utf8'));
        const assignedAt = one('SELECT assigned_at FROM replay_offers_v1 WHERE owner=?',owner).assigned_at;
        const cutoff = days => new Date(Date.parse(assignedAt)+days*86400000).toISOString();
        assert.equal(report.all({cutoff:cutoff(6)}).reduce((n,row)=>n+row.assigned,0),0);
        const matured = report.all({cutoff:cutoff(7)});
        assert.equal(matured.length,2);
        assert.deepEqual(matured.map(row=>[row.assigned,row.started_in_seven_days]).sort(),[[0,0],[1,1]]);
        const stranger=one('SELECT id FROM game_runs WHERE owner=?','new-free-owner').id;
        assert.throws(()=>database.sql.prepare('UPDATE replay_offers_v1 SET first_replay_id=? WHERE owner=?').run(stranger,owner),/ownership/);
        assert.throws(()=>database.sql.prepare('UPDATE game_runs SET owner=? WHERE id=?').run('other',first.game.id),/immutable/);
        assert.throws(()=>database.sql.prepare('UPDATE request_receipts SET owner=? WHERE game_id=?').run('other',first.game.id),/ownership/);
        assert.throws(()=>database.sql.prepare('UPDATE daily_attempts SET owner=? WHERE owner=?').run('other',owner),/ownership/);
        assert.equal(read(),first.game.id);
    });
    await check('owner isolation, aliases and canonical identifier rejection', async () => {
        await expect('GET', 'other-owner', { action: 'load', id: historical.game.id }, 404);
        await expect('POST', 'other-owner', { body: mutation(historical, 'save') }, 404);
        const other = await expect('POST', 'alias-owner', { body: newPayload('historical', { team: 'CLE', seed: 'integration-seed' }) }, 201);
        assert.equal(historical.prospects.filter(p => other.prospects.some(q => q.id === p.id)).length, 0);
        assert.deepEqual((await load('historical-owner', historical.game.id)).prospects.map(p => p.id), historical.prospects.map(p => p.id));
        const canonical = dataset.prospects.find(p => p.eligibilitySource === 'combine-participant').id;
        for (const action of ['pick', 'scout'])
            await expect('POST', 'historical-owner', { body: mutation(historical, action, { prospectId: canonical }) }, 400);
        await expect('POST', 'historical-owner', { body: mutation(historical, 'board', { prospectIds: [canonical] }) }, 400);
        await expect('POST', 'historical-owner', { body: mutation(historical, 'scout', { prospectId: other.prospects[0].id }) }, 400);
        const response = await call('GET', 'historical-owner', { action: 'load', id: historical.game.id });
        assert.match(response.headers.get('cache-control'), /no-store/);
        assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    });
    await check('group scouting costs once and preserves blind ranges', async () => {
        const chosen = historical.prospects[0], payload = mutation(historical, 'scout', { prospectId: chosen.id });
        historical = await expect('POST', 'historical-owner', { body: payload });
        assertBlind(historical);
        assert.equal(historical.game.scoutingPoints, 11);
        assert.equal(historical.game.scouted.length, 1);
        const unlocked = historical.prospects.filter(p => p.scouted);
        assert.ok(unlocked.length >= 5);
        peer = unlocked.find(p => p.id !== chosen.id).id;
        for (const p of unlocked)
            if (p.position !== 'ST') {
                assert.match(p.projection.roleProbabilityLabel, /^\d+–\d+%$/);
                const [lo, hi] = p.projection.roleProbabilityLabel.match(/\d+/g).map(Number);
                assert.equal(p.projection.roleProbability, (lo + hi) / 200);
            }
        const replay = await expect('POST', 'historical-owner', { body: payload });
        assert.equal(replay.game.revision, historical.game.revision);
        assert.equal(replay.game.scoutingPoints, 11);
        await expect('POST', 'historical-owner', { body: mutation(historical, 'scout', { prospectId: peer }) }, 400);
        await expect('POST', 'historical-owner', { body: { ...payload, prospectId: peer } }, 409);
        assert.equal(stored(historical.game.id).scoutingPoints, 11);
    });
    await check('stale revision and concurrent CAS cannot lose updates', async () => {
        const available = historical.prospects.filter(p => !p.scouted), a = available[0], b = available.find(p => signature(p) !== signature(a));
        assert.ok(b);
        await expect('POST', 'historical-owner', { body: { ...mutation(historical, 'save'), revision: historical.game.revision - 1 } }, 409);
        const responses = await Promise.all([a, b].map(p => call('POST', 'historical-owner', { body: mutation(historical, 'scout', { prospectId: p.id }) })));
        assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
        historical = await load('historical-owner', historical.game.id);
        assert.equal(historical.game.scoutingPoints, 10);
        assert.equal(historical.game.scouted.length, 2);
    });
    await check('counteroffers and accepted trades conserve ownership', async () => {
        const last = historical.game.picks.filter(p => p.owner === 'CLE').at(-1).overall, before = historical.game.revision;
        const declined = await expect('POST', 'historical-owner', { body: mutation(historical, 'trade', { target: 'NYG', give: [last], receive: [2], accept: false }) });
        assert.equal(declined.tradeEvaluation.accepted, false);
        assert.ok(declined.tradeEvaluation.counter);
        assert.equal(declined.game.revision, before);
        const offer = { target: 'NYG', give: [1], receive: [2], accept: false }, quoted = await expect('POST', 'historical-owner', { body: mutation(historical, 'trade', offer) });
        assert.equal(quoted.tradeEvaluation.accepted, true);
        historical = await mutate('historical-owner', historical, 'trade', { ...offer, accept: true });
        assert.equal(historical.game.picks[0].owner, 'NYG');
        assert.equal(historical.game.picks[1].owner, 'CLE');
        assert.equal(historical.game.trades.length, 1);
    });
    await check('historical full draft, reveal and persisted recovery', async () => {
        historical = await finishDraft('historical-owner', historical, [peer]);
        assert.equal(historical.game.identityRevealed, true);
        assert.equal(historical.prospects.length, 375);
        assert.equal(historical.historicalSelections.length, 256);
        assertNoIds(historical);
        assert.ok(historical.prospects.every(p => dataset.prospects.some(raw => raw.name === p.name)));
        const saved = await mutate('historical-owner', historical, 'save');
        historical = await load('historical-owner', saved.game.id);
        assert.equal(historical.game.revision, saved.game.revision);
        assert.deepEqual(historical.game.selections, saved.game.selections);
    });
    await check('retired source versions allow review but block mutations', async () => {
        const original = stored(historical.game.id);
        restore(historical.game.id, { ...original, modelVersion: 'retired-model-fixture' });
        const old = await load('historical-owner', historical.game.id);
        assert.ok(old.compatibilityWarning);
        assert.ok(old.prospects.every(p => p.projection.roleProbability === null));
        await expect('POST', 'historical-owner', { body: mutation(old, 'save') }, 409);
        restore(historical.game.id, original);
        historical = await load('historical-owner', historical.game.id);
    });
    if (!quick)
        await check('historical 256-pair simulation survives a database reopen', async () => {
            historical = await finishSimulation('historical-owner', historical, true);
            const full = historical.game.results.replicates[0];
            assert.equal(full.alternate.seasons.length, 5);
            assert.equal(full.baseline.seasons.length, 5);
            for (const s of full.alternate.seasons) {
                assert.equal(s.teams.reduce((n, t) => n + t.wins, 0), s.teams.reduce((n, t) => n + t.losses, 0));
                assert.equal(s.teams.filter(t => t.champion).length, 1);
            }
            const byId = new Map(historical.prospects.map(p => [p.id, p]));
            for (const player of full.alternate.seasons[0].players) {
                const position = positionGroup(byId.get(player.prospectId).position), group = ['K', 'P', 'LS'].includes(position) ? 'ST' : position;
                const trajectory = full.alternate.seasons.map(season => season.players.find(p => p.prospectId === player.prospectId).games);
                assert.ok(developmentModel.donors.some(d => d.position === group && JSON.stringify(d.games.map((games, age) => { const n = full.alternate.seasons[age].year >= 2021 ? 17 : 16; return Math.min(n, Math.round(games * n / 16)); })) === JSON.stringify(trajectory)), 'Five-year availability must retain one whole donor trajectory adjusted for schedule exposure.');
                if (full.baseline.seasons[0].players.some(p => p.prospectId === player.prospectId))
                    assert.deepEqual(full.baseline.seasons.map(season => season.players.find(p => p.prospectId === player.prospectId).games), trajectory, 'Common players must retain paired availability random streams.');
            }
            assert.ok(historical.game.results.scoreComponents.find(c => c.name === 'Scouting coverage').score > 0, 'Unlocked group peer should receive scouting coverage.');
            const state = stored(historical.game.id);
            assert.ok(new TextEncoder().encode(JSON.stringify(state)).length < 1800000);
            assert.equal(state.results.replicates.length, 256);
        });
        await check('a second identity cannot read or change another owner’s run, picks, outcomes or experiment row', async () => {
            const before = one('SELECT revision, updated_at, state, score FROM game_runs WHERE id=?', historical.game.id);
            const intruder = 'intruder-owner';
            await expect('POST', intruder, { body: newPayload() }, 201); // the intruder is a real, signed-in GM with their own run
            await expect('GET', intruder, { action: 'load', id: historical.game.id }, 404);
            const anyProspect = historical.prospects[0].id;
            const attempts = [['save'], ['pick', { prospectId: anyProspect }], ['scout', { prospectId: anyProspect }], ['board', { prospectIds: [anyProspect] }],
                ['advance', { pace: 'one' }], ['trade', { target: 'NYG', give: [historical.game.picks.find(p => p.owner === historical.game.team).overall], receive: [historical.game.picks.find(p => p.owner === 'NYG').overall], accept: false }], ['simulate']];
            const statuses = {};
            for (const [action, extra] of attempts) {
                const result = await call('POST', intruder, { body: mutation(historical, action, extra) });
                statuses[action] = result.status;
                assert.ok([400, 404].includes(result.status), `${action} by another identity must be rejected, got ${result.status}`);
                assert.ok(!result.data?.game, `${action} must not return the owner's game`);
            }
            const after = one('SELECT revision, updated_at, state, score FROM game_runs WHERE id=?', historical.game.id);
            assert.deepEqual(after, before, 'Owner run, picks and outcomes are byte-identical after every cross-owner attempt');
            const bootstrap = await expect('GET', intruder);
            assert.ok(!JSON.stringify(bootstrap.history).includes(historical.game.id), 'Saved-timeline list is owner-scoped');
            const ownerOffer = one('SELECT * FROM replay_offers_v1 WHERE owner=?', 'historical-owner');
            await expect('POST', intruder, { body: { action: 'replay-offer' } });
            assert.deepEqual(one('SELECT * FROM replay_offers_v1 WHERE owner=?', 'historical-owner'), ownerOffer, 'Experiment row of the owner is unchanged');
            const intruderRun = one('SELECT id FROM game_runs WHERE owner=?', intruder).id;
            assert.throws(() => database.sql.prepare('UPDATE request_receipts SET game_id=? WHERE owner=?').run(intruderRun, 'historical-owner'), /ownership/);
            console.log('OWNER_SCOPE_MATRIX ' + JSON.stringify(statuses));
        });
        await check('offer exposure diagnostics are owner-scoped, idempotent and never change assignment', async () => {
            const event = e => ({ body: { action: 'replay-offer-event', event: e } });
            assert.equal((await expect('POST', 'exposure-new-gm', event('shown'))).recorded, false, 'No assignment, no exposure row');
            const owner = 'exposure-gm';
            await expect('POST', owner, { body: newPayload() }, 201);
            const { variant } = await expect('POST', owner, { body: { action: 'replay-offer' } });
            const assignment = one('SELECT * FROM replay_offers_v1 WHERE owner=?', owner);
            for (let i = 0; i < 3; i++) assert.equal((await expect('POST', owner, event('shown'))).recorded, true);
            await expect('POST', owner, event('opened')); await expect('POST', owner, event('opened'));
            await expect('POST', owner, event('confirmed'));
            const row = one('SELECT * FROM replay_offer_exposures_v1 WHERE owner=?', owner);
            assert.equal(row.shown_count, 3); assert.ok(row.opened_at && row.confirmed_at);
            const firstOpened = row.opened_at;
            await expect('POST', owner, event('opened'));
            assert.equal(one('SELECT opened_at FROM replay_offer_exposures_v1 WHERE owner=?', owner).opened_at, firstOpened, 'First open is kept');
            assert.deepEqual(one('SELECT * FROM replay_offers_v1 WHERE owner=?', owner), assignment, 'Exposure never changes assignment');
            assert.equal((await expect('POST', owner, { body: { action: 'replay-offer' } })).variant, variant);
            await expect('POST', owner, { body: { action: 'replay-offer-event', event: 'paid' } }, 400);
            await expect('POST', null, event('shown'), 401);
            assert.throws(() => database.sql.prepare('UPDATE replay_offer_exposures_v1 SET owner=? WHERE owner=?').run('someone-else', owner), /immutable|FOREIGN KEY/);
            assert.throws(() => database.sql.prepare("INSERT INTO replay_offer_exposures_v1(owner,first_shown_at,last_shown_at) VALUES ('no-assignment','x','x')").run(), /assignment|FOREIGN KEY/);
            const purge = database.sql.prepare(readFileSync('analytics/replay_offer_retention.sql', 'utf8'));
            purge.run({ now: new Date(Date.now() + 179 * 86400000).toISOString() });
            assert.ok(one('SELECT owner FROM replay_offer_exposures_v1 WHERE owner=?', owner), 'Kept inside 180 days');
            purge.run({ now: new Date(Date.now() + 181 * 86400000).toISOString() });
            assert.equal(one('SELECT owner FROM replay_offer_exposures_v1 WHERE owner=?', owner), undefined, 'Purged after 180 days');
            assert.ok(one('SELECT owner FROM replay_offers_v1 WHERE owner=?', owner), 'Purge leaves the assignment');
        });
        await check('experiment denominator counts every assigned returning GM once, including non-starters', async () => {
            const report = database.sql.prepare(readFileSync('analytics/replay_offer_v1.sql', 'utf8'));
            const prefix = 'denominator-gm-';
            database.sql.prepare('DELETE FROM replay_offers_v1').run();
            const owners = Array.from({ length: 24 }, (_, i) => `${prefix}${String(i).padStart(2, '0')}`);
            for (const owner of owners) { await expect('POST', owner, { body: newPayload() }, 201); await expect('POST', owner, { body: { action: 'replay-offer' } }); }
            const variants = owners.map(owner => one('SELECT variant FROM replay_offers_v1 WHERE owner=?', owner).variant);
            for (const [i, owner] of owners.entries()) assert.equal((await expect('POST', owner, { body: { action: 'replay-offer' } })).variant, variants[i], 'Assignment is stable on repeat requests');
            // Starters: owners 0–11 start a replay; 0–5 start twice (the second start must not add to the numerator).
            for (const owner of owners.slice(0, 12)) await expect('POST', owner, { body: newPayload() }, 201);
            for (const owner of owners.slice(0, 6)) await expect('POST', owner, { body: newPayload() }, 201);
            // Owners 6–8 started late: move their first replay to day 8 after assignment.
            for (const owner of owners.slice(6, 9)) {
                const { assigned_at: at, first_replay_id: id } = one('SELECT assigned_at, first_replay_id FROM replay_offers_v1 WHERE owner=?', owner);
                database.sql.prepare('UPDATE game_runs SET created_at=? WHERE id=?').run(new Date(Date.parse(at) + 8 * 86400000).toISOString(), id);
            }
            const latest = one('SELECT max(assigned_at) AS t FROM replay_offers_v1').t;
            const rows = report.all({ cutoff: new Date(Date.parse(latest) + 7 * 86400000 + 1000).toISOString() });
            const total = rows.reduce((n, r) => n + r.assigned, 0), starts = rows.reduce((n, r) => n + r.started_in_seven_days, 0);
            assert.equal(total, owners.length, 'Denominator = assigned GMs, one row per GM, starters and non-starters');
            assert.equal(starts, 9, 'Numerator = first replay within seven days (12 starters − 3 late starters)');
            for (const variant of ['compact', 'itemized']) assert.equal(rows.find(r => r.variant === variant).assigned, variants.filter(v => v === variant).length);
            const immature = report.all({ cutoff: new Date(Date.parse(latest) + 6 * 86400000).toISOString() });
            assert.ok(immature.reduce((n, r) => n + r.assigned, 0) < owners.length, 'Unmatured cohorts are excluded');
            for (const owner of owners.slice(0, 10)) await expect('POST', owner, { body: { action: 'replay-offer-event', event: 'shown' } });
            const withExposure = report.all({ cutoff: new Date(Date.parse(latest) + 7 * 86400000 + 1000).toISOString() });
            assert.equal(withExposure.reduce((n, r) => n + r.assigned, 0), owners.length, 'Exposure never shrinks the intent-to-treat denominator');
            assert.equal(withExposure.reduce((n, r) => n + r.exposed, 0), 10);
            console.log('EXPERIMENT_FIXTURE ' + JSON.stringify({ assigned: total, starters7d: starts, arms: withExposure }));
        });
    await check('daily conditions, aliases and one official attempt are shared', async () => {
        await expect('POST', 'daily-a', { body: newPayload('daily', { team: 'CLE' }) }, 400);
        await expect('POST', 'daily-a', { body: newPayload('daily', { seed: 'chosen' }) }, 400);
        dailyA = await expect('POST', 'daily-a', { body: newPayload('daily') }, 201);
        dailyB = await expect('POST', 'daily-b', { body: newPayload('daily') }, 201);
        assert.ok(pinnedScenarios.years.includes(dailyA.game.year));
        assert.equal(dailyA.game.year, dailyB.game.year);
        assert.equal(stored(dailyA.game.id).datasetVersion, pinnedScenarios.getScenario(dailyA.game.year).dataset.metadata.version);
        assert.equal(stored(dailyA.game.id).modelVersion, pinnedScenarios.getScenario(dailyA.game.year).models.version);
        assert.equal(dailyA.game.picks.length, pinnedScenarios.getScenario(dailyA.game.year).dataset.picks.length);
        assertBlind(dailyA);
        assertBlind(dailyB);
        assert.equal(dailyA.game.team, dailyB.game.team);
        assert.deepEqual(dailyA.prospects, dailyB.prospects);
        assert.deepEqual(dailyA.game.picks, dailyB.game.picks);
        assert.equal(stored(dailyA.game.id).seed, stored(dailyB.game.id).seed);
        assert.equal(stored(dailyA.game.id).blindSalt, stored(dailyB.game.id).blindSalt);
        assert.notEqual(dailyA.game.seed, stored(dailyA.game.id).seed);
        const again = await expect('POST', 'daily-a', { body: newPayload('daily') });
        assert.equal(again.game.id, dailyA.game.id);
        assert.equal(one('SELECT count(*) AS n FROM daily_attempts WHERE owner=?', 'daily-a').n, 1);
    });
    await check('identical daily decisions yield identical seven-round drafts', async () => {
        const first = dailyA.prospects[0].id;
        dailyA = await mutate('daily-a', dailyA, 'scout', { prospectId: first });
        dailyB = await mutate('daily-b', dailyB, 'scout', { prospectId: first });
        const peers = dailyA.prospects.filter(p => p.scouted).map(p => p.id);
        dailyA = await finishDraft('daily-a', dailyA, peers);
        dailyB = await finishDraft('daily-b', dailyB, peers);
        assert.deepEqual(dailyA.game.selections, dailyB.game.selections);
        assert.deepEqual(dailyA.game.trades, dailyB.game.trades);
        assertBlind(dailyA);
        assertBlind(dailyB);
    });
    if (!quick)
        await check('daily 256-pair results remain blind with immutable server scores', async () => {
            dailyA = await finishSimulation('daily-a', dailyA);
            dailyB = await finishSimulation('daily-b', dailyB);
            assertBlind(dailyA);
            assertBlind(dailyB);
            assert.equal(dailyA.game.results.decisionScore, dailyB.game.results.decisionScore);
            assert.deepEqual(dailyA.game.results.summary, dailyB.game.results.summary);
            const { decisionScore, scoreComponents } = stored(dailyA.game.id).results;
            const officialTotal = scoreComponents.reduce((sum, c) => sum + c.weight * c.score, 0);
            const alternatives = scoreComponents.flatMap(({ score, weight }) => [-0.5, 0.5].map(delta =>
                Math.round((officialTotal + score * weight * delta) / (1 + weight * delta))));
            const expectedRange = { low: Math.min(decisionScore, ...alternatives), high: Math.max(decisionScore, ...alternatives) };
            assert.deepEqual(decisionScoreSensitivity(decisionScore, scoreComponents), expectedRange);
            for (const { game: { results } } of [dailyA, dailyB])
                assert.deepEqual(decisionScoreSensitivity(results.decisionScore, results.scoreComponents), expectedRange);
            for (const s of dailyA.game.results.replicates[0].baseline.seasons) {
                assert.equal(s.players.length, 0, 'Actual baseline player allocation is sealed until close.');
                assert.equal(s.starPicks.length, 0);
                assert.equal(s.awards.length, 0);
            }
            const leaders = await expect('GET', 'daily-a', { action: 'leaderboard' });
            assert.equal(leaders.leaderboard.length, 2);
            assert.deepEqual(leaders.leaderboard.map(e => e.rank), [1,1], 'Equal official scores share rank.');
            assert.ok(leaders.leaderboard.every(e => Number.isFinite(e.score) && e.score >= 0 && e.score <= 100 && /^GM-/.test(e.alias)));
            assert.equal(one('SELECT count(*) AS n FROM daily_leaderboard_entries WHERE owner=?', 'daily-a').n, 1);
            assert.equal(one('SELECT score FROM daily_leaderboard_entries WHERE owner=?', 'daily-a').score, dailyA.game.results.decisionScore);
            await expect('POST', 'daily-a', { body: { ...mutation(dailyA, 'save'), score: 100 } }, 400);
            const replay = await mutate('daily-a', dailyA, 'simulate');
            assert.equal(replay.game.results.decisionScore, decisionScore);
            assert.deepEqual(replay.game.results.scoreComponents, scoreComponents);
            assert.deepEqual(stored(dailyA.game.id).results.scoreComponents, scoreComponents);
            assert.equal(one('SELECT count(*) AS n FROM daily_leaderboard_entries WHERE owner=?', 'daily-a').n, 1);
        });
    await check('UTC rollover closes old attempts and reveals completed draft identities', async () => {
        const unfinished = await expect('POST', 'rollover-owner', { body: newPayload('daily') }, 201), today = stored(unfinished.game.id).createdAt.slice(0, 10), tomorrow = new nativeDate(nativeDate.parse(today + 'T00:00:00Z') + 86400000).toISOString();
        setClock(tomorrow);
        try {
            await expect('POST', 'rollover-owner', { body: mutation(unfinished, 'advance', { pace: 'user' }) }, 409);
            const reveal = await load('daily-a', dailyA.game.id);
            assert.equal(reveal.game.identityRevealed, true);
            const revealedScenario = scenarioData(reveal.game.year);
            assert.equal(reveal.historicalSelections.length, revealedScenario.actualPicks.length);
            assert.equal(reveal.prospects.length, revealedScenario.prospects.length);
            assert.ok(reveal.prospects.every(p => revealedScenario.prospects.some(raw => raw.name === p.name)));
            const next = await expect('POST', 'rollover-owner', { body: newPayload('daily') }, 201);
            assert.notEqual(next.game.id, unfinished.game.id);
            assert.equal(one('SELECT count(*) AS n FROM daily_attempts WHERE owner=?', 'rollover-owner').n, 2);
            assert.equal((await expect('GET', 'rollover-owner')).daily.date, tomorrow.slice(0, 10));
        }
        finally {
            globalThis.Date = nativeDate;
        }
    });
    await check('saved drafts and daily challenges retain their supported engine version', async () => {
        const date = new nativeDate().toISOString().slice(0, 10);
        const original = one('SELECT config FROM daily_challenges WHERE date=?', date).config;
        const config = { ...JSON.parse(original), engineVersion: LEGACY_RULE_VERSION };
        database.sql.prepare('UPDATE daily_challenges SET config=? WHERE date=?').run(JSON.stringify(config), date);
        try {
            const fresh = await expect('POST', 'versioned-engine-owner', { body: newPayload() }, 201);
            assert.equal(fresh.game.engineVersion, RULE_VERSION);
            const daily = await expect('POST', 'versioned-engine-owner', { body: newPayload('daily') }, 201);
            assert.equal(daily.game.engineVersion, LEGACY_RULE_VERSION);
            const saved = stored(daily.game.id);
            const { dataset, models } = pinnedScenarios.getScenario(daily.game.year);
            const expected = advance(saved, dataset, models, 'one');
            const resumed = await load('versioned-engine-owner', daily.game.id);
            assert.equal(resumed.compatibilityWarning, undefined);
            await mutate('versioned-engine-owner', resumed, 'advance', { pace: 'one' });
            const updated = stored(daily.game.id);
            assert.equal(updated.engineVersion, LEGACY_RULE_VERSION);
            assert.deepEqual(updated.selections, expected.selections);
            assert.deepEqual(updated.trades, expected.trades);
        }
        finally {
            database.sql.prepare('UPDATE daily_challenges SET config=? WHERE date=?').run(original, date);
        }
    });
    await check('frozen daily versions and rate limits are enforced', async () => {
        const date = new nativeDate().toISOString().slice(0, 10), original = one('SELECT config FROM daily_challenges WHERE date=?', date).config;
        database.sql.prepare('UPDATE daily_challenges SET config=? WHERE date=?').run(JSON.stringify({ ...JSON.parse(original), engineVersion: 'retired-engine-fixture' }), date);
        try {
            await expect('POST', 'pinned-owner', { body: newPayload('daily') }, 409);
            assert.equal(JSON.parse(one('SELECT config FROM daily_challenges WHERE date=?', date).config).engineVersion, 'retired-engine-fixture');
        }
        finally {
            database.sql.prepare('UPDATE daily_challenges SET config=? WHERE date=?').run(original, date);
        }
        const minute = Math.floor(nativeDate.now() / 60000);
        database.sql.prepare('INSERT INTO rate_windows(id,count,expires_at) VALUES(?,?,?)').run(`limited-owner:${minute}`, 240, (minute + 2) * 60000);
        await expect('POST', 'limited-owner', { body: newPayload() }, 429);
        assert.equal(one('SELECT count(*) AS n FROM game_runs WHERE owner=?', 'limited-owner').n, 0);
    });
    await check('all registered scenarios use exact bundles through draft, simulation, and reload', async () => {
        const bootstrap = await expect('GET', 'scenario-matrix-owner');
        assert.deepEqual(bootstrap.years, pinnedScenarios.years);
        const coverage2021 = bootstrap.coverage.find(s => s.year === 2021);
        assert.equal(coverage2021.status, 'research-alpha-dataset-built');
        assert.ok(coverage2021.blockers.some(text => /no strict archived pre-draft order snapshot/i.test(text)));
        await expect('POST', 'scenario-matrix-owner', { body: newPayload('historical', { year: 2017 }) }, 400);
        for (const year of pinnedScenarios.years.filter(year => year !== 2018)) {
            const source = scenarioData(year), bundle = pinnedScenarios.getScenario(year), owner = `year-${year}-owner`;
            assert.equal(source.teams.length, 32);
            assert.equal(new Set(source.teams.map(team => team.id)).size, 32);
            assert.equal(source.picks.length, source.actualPicks.length);
            assert.equal(bundle.models.usagePolicy, undefined, `${year} must not borrow 2018's usage context.`);
            assert.ok(bundle.models.prospect.projections.some(p => p.supported === true));
            const artifact = JSON.parse(readFileSync(`analytics/model-${year}.json`, 'utf8'));
            assert.ok(bundle.models.version.startsWith(artifact.version + '+'));
            assert.ok(bundle.models.version.includes('five-year-2013-exposure-v2'));
            assert.equal(bundle.teamContexts.length, 0);
            assert.equal(bundle.teamContextMetadata.available, false);
            const priorSeason = year - 1;
            for (const team of source.teams) {
                const games = source.games.filter(g => g.season === priorSeason && g.type === 'REG' && (g.home === team.id || g.away === team.id));
                assert.ok(games.length > 0, `${year} must contain the preceding regular season for ${team.id}.`);
                const margin = games.reduce((sum, g) => sum + (g.home === team.id ? g.homeScore - g.awayScore : g.awayScore - g.homeScore), 0) / games.length;
                assert.ok(Math.abs(bundle.models.team.initialStrength[team.id] - margin) < 1e-10, `${team.id} initial strength for ${year} must use known ${priorSeason} points.`);
            }
            let view = await expect('POST', owner, { body: newPayload('historical', { year, team: 'ARI', seed: `scenario-api-${year}` }) }, 201);
            assert.equal(view.game.year, year);
            assert.equal(view.game.modelVersion, bundle.models.version);
            if (year === 2021) {
                assert.equal(source.actualPicks.find(p => p.overall === 3).prospectId, 'p2021-4a3e07404f');
                const current = stored(view.game.id);
                restore(view.game.id, { ...current, datasetVersion: 'nflverse-2021-combine-pool-v1', modelVersion: 'redraft-2021-pre2018-logistic-C10-v1+blind-g5-v1+nflverse-2021-combine-pool-v1' });
                const retired = await load(owner, view.game.id);
                assert.match(retired.compatibilityWarning, /retired model or dataset/);
                await expect('POST', owner, { body: mutation(retired, 'advance', { pace: 'one' }) }, 409);
                restore(view.game.id, current);
                view = await load(owner, view.game.id);
                assert.equal(view.compatibilityWarning, undefined);
            }
            assert.equal(view.game.picks.length, source.picks.length);
            assert.equal(view.prospects.length, source.metadata.playableProspectCount);
            view = await finishDraft(owner, view);
            assert.equal(view.game.status, 'ready');
            assert.equal(view.game.selections.length, source.picks.length);
            assert.equal(view.prospects.length, source.prospects.length);
            assert.equal(view.selectedTeamContext, null);
            assert.ok(view.prospects.every(p => !('rawModelProbability' in p.projection)), 'Model diagnostic scores must stay server-side.');
            view = await mutate(owner, view, 'simulate');
            assert.equal(view.game.status, 'simulating');
            assert.equal(view.game.results.replicates.length, 4);
            assert.deepEqual(view.game.results.actual.map(x => x.year), Array.from({ length: 5 }, (_, i) => year + i));
            assert.ok(view.game.results.actual.filter(x => x.state !== 'recorded').every(x => x.wins === null && x.losses === null && x.ties === null && x.playoff === null && x.champion === null));
            if (year === 2026) assert.deepEqual(view.game.results.actual.map(x => x.state), ['incomplete', 'future', 'future', 'future', 'future']);
            const reloaded = await load(owner, view.game.id);
            assert.equal(reloaded.game.year, year);
            assert.equal(reloaded.game.revision, view.game.revision);
            assert.equal(reloaded.game.results.replicates.length, 4);
            assert.equal(reloaded.selectedTeamContext, null);
        }
    });
}
catch (e) {
    failure = e;
    console.error('FAIL', e.stack ?? e);
    process.exitCode = 1;
}
finally {
    globalThis.Date = nativeDate;
    const finalHashes = hashes(), sourceChanged = Object.keys(sourceHashes).some(f => sourceHashes[f] !== finalHashes[f]);
    const report = { executedAt: new nativeDate().toISOString(), runtime: { node: process.version, os: platform(), architecture: arch(), cpu: cpus()[0]?.model }, scope: quick ? 'Security and draft flows with four-replicate scenario smoke checks' : 'Full 256-pair historical and two daily participants plus bounded scenario smoke checks', method: 'Real route and auth helper through Node registerHooks; SQLite-backed D1 adapter and Next header-context adapter. Not a browser or production Cloudflare test.', scenarios: scenarioMatrix, migrations, sourceHashes, finalHashes, sourceChangedDuringRun: sourceChanged, cases, passed: cases.filter(c => c.status === 'passed').length, failed: cases.filter(c => c.status === 'failed').length, requests, maximumResponseBytes, durationMs: performance.now() - started, limitations: ['Does not establish Safari/WebKit behavior or production Worker CPU limits.', 'Synthetic identities and disposable SQLite database are isolated test fixtures.'] };
    mkdirSync('tests/results', { recursive: true });
    writeFileSync(`tests/results/api-integration${quick ? '-quick' : ''}.json`, JSON.stringify(report, null, 2) + '\n');
    console.log('API_INTEGRATION_REPORT', JSON.stringify({ passed: report.passed, failed: report.failed, requests, durationMs: Math.round(report.durationMs), sourceChangedDuringRun: sourceChanged }));
    database.close();
    rmSync(scratch, { recursive: true, force: true });
    if (sourceChanged) {
        console.warn('Source changed during execution; repeat on frozen source before claiming final verification.');
        process.exitCode = 1;
    }
}
if (failure)
    throw failure;
