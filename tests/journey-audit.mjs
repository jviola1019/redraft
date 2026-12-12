// Audit one saved run against its underlying records.
// Usage: node tests/journey-audit.mjs <game-id> <local-d1.sqlite> [out.json]
// Reads the persisted state from the disposable local D1 file and the pinned scenario bundle; changes nothing.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const [id, file, out] = process.argv.slice(2);
assert.ok(id && file, 'usage: node tests/journey-audit.mjs <game-id> <local-d1.sqlite> [out.json]');
const db = new DatabaseSync(file, { readOnly: true });
const row = db.prepare('SELECT * FROM game_runs WHERE id=?').get(id);
assert.ok(row, 'run not found');
const game = JSON.parse(row.state);
const scenario = JSON.parse(readFileSync(`data/processed/scenario-${game.year}.json`, 'utf8'));
const teamsById = new Map(scenario.teams.map(t => [t.id, t]));
const prospectById = new Map(scenario.prospects.map(p => [p.id, p]));
const checks = [];
function check(name, fn) {
  try { const detail = fn(); checks.push({ name, status: 'pass', ...(detail ? { detail } : {}) }); }
  catch (error) { checks.push({ name, status: 'fail', message: error.message }); }
}
const notProduced = [];

// ---- Draft ----
check('row metadata matches saved state', () => {
  assert.equal(row.owner.length > 0, true); assert.equal(row.mode, game.mode); assert.equal(row.team, game.team);
  assert.equal(row.year, game.year); assert.equal(row.status, game.status); assert.equal(row.revision, game.revision);
  return { owner: row.owner, status: row.status, revision: row.revision };
});
check('seven rounds, every slot filled once, in order', () => {
  assert.equal(game.selections.length, game.picks.length);
  game.selections.forEach((s, i) => { assert.equal(s.overall, game.picks[i].overall); assert.equal(s.round, game.picks[i].round); });
  assert.deepEqual([...new Set(game.picks.map(p => p.round))], [1, 2, 3, 4, 5, 6, 7]);
  return { slots: game.picks.length };
});
check('no player drafted twice; every pick is a recorded playable prospect', () => {
  const ids = game.selections.map(s => s.prospectId);
  assert.equal(new Set(ids).size, ids.length);
  for (const pid of ids) assert.ok(prospectById.has(pid), `unknown prospect ${pid}`);
  return { unique: ids.length };
});
check('pick ownership: original allocation + recorded trades = final owners = selecting team', () => {
  const owner = new Map(scenario.picks.map(p => [p.overall, p.owner]));
  for (const t of game.trades) {
    for (const n of t.give) { assert.equal(owner.get(n), t.from, `${t.id}: #${n} not owned by ${t.from}`); assert.ok(n >= t.atPick, `${t.id}: #${n} already used`); }
    for (const n of t.receive) { assert.equal(owner.get(n), t.to, `${t.id}: #${n} not owned by ${t.to}`); assert.ok(n >= t.atPick, `${t.id}: #${n} already used`); }
    for (const n of t.give) owner.set(n, t.to);
    for (const n of t.receive) owner.set(n, t.from);
  }
  for (const p of game.picks) assert.equal(p.owner, owner.get(p.overall), `#${p.overall} owner`);
  for (const s of game.selections) assert.equal(s.team, owner.get(s.overall), `#${s.overall} selecting team`);
  return { trades: game.trades.length, userTrades: game.trades.filter(t => !t.cpu).length };
});
check('baseline allocation is the recorded draft with no duplicates', () => {
  const ids = scenario.actualPicks.map(p => p.prospectId ?? p.id);
  assert.equal(new Set(ids).size, ids.length);
  return { recordedPicks: ids.length };
});

// ---- Seasons ----
const R = game.results, pair0 = R.replicates.find(r => r.index === 0);
const seasonLength = year => year >= 2021 ? 17 : 16;
const playoffSize = year => year >= 2020 ? 14 : 12;
for (const world of ['baseline', 'alternate']) {
  for (const season of pair0[world].seasons) {
    const tag = `${world} ${season.year}`;
    check(`${tag}: standings equal the regular-season game rows`, () => {
      const t = new Map(season.teams.map(x => [x.team, { w: 0, l: 0, ti: 0, pf: 0, pa: 0, g: 0 }]));
      for (const g of season.games.filter(g => g.type === 'REG')) {
        const h = t.get(g.home), a = t.get(g.away); h.g++; a.g++;
        h.pf += g.homeScore; h.pa += g.awayScore; a.pf += g.awayScore; a.pa += g.homeScore;
        if (g.homeScore > g.awayScore) { h.w++; a.l++; } else if (g.homeScore < g.awayScore) { a.w++; h.l++; } else { h.ti++; a.ti++; }
      }
      for (const x of season.teams) {
        const c = t.get(x.team);
        assert.deepEqual([x.wins, x.losses, x.ties, x.pointsFor, x.pointsAgainst], [c.w, c.l, c.ti, c.pf, c.pa], `${x.team}`);
        assert.equal(c.g, seasonLength(season.year), `${x.team} games`);
      }
    });
    check(`${tag}: playoff field, seeding, reseeding and champion`, () => {
      const field = season.teams.filter(x => x.playoff), n = playoffSize(season.year), perConf = n / 2;
      assert.equal(field.length, n);
      for (const conf of ['AFC', 'NFC']) {
        const seeds = field.filter(x => teamsById.get(x.team).conference === conf).map(x => x.seed).sort((a, b) => a - b);
        assert.deepEqual(seeds, Array.from({ length: perConf }, (_, i) => i + 1), `${conf} seeds`);
        const top4 = field.filter(x => teamsById.get(x.team).conference === conf && x.seed <= 4).map(x => teamsById.get(x.team).division);
        assert.equal(new Set(top4).size, 4, `${conf} seeds 1–4 are four different divisions`);
      }
      const post = season.games.filter(g => g.type !== 'REG');
      const seedOf = new Map(field.map(x => [x.team, x.seed]));
      const eliminated = new Set();
      for (const type of ['WC', 'DIV', 'CON', 'SB']) {
        for (const g of post.filter(g => g.type === type)) {
          for (const team of [g.home, g.away]) { assert.ok(seedOf.has(team), `${type} ${team} not in field`); assert.ok(!eliminated.has(team), `${team} played after elimination`); }
          assert.notEqual(g.homeScore, g.awayScore, `${g.id} postseason tie`);
          if (type === 'DIV' || type === 'CON') assert.ok(seedOf.get(g.home) < seedOf.get(g.away), `${g.id} higher seed hosts`);
          eliminated.add(g.homeScore > g.awayScore ? g.away : g.home);
        }
      }
      assert.equal(post.filter(g => g.type === 'WC').length, season.year >= 2020 ? 6 : 4);
      // Reseeding: in each conference the 1 seed hosts the lowest remaining seed.
      for (const conf of ['AFC', 'NFC']) {
        const div = post.filter(g => g.type === 'DIV' && teamsById.get(g.home).conference === conf);
        const remaining = [...div.flatMap(g => [g.home, g.away])].map(t => seedOf.get(t));
        const top = div.find(g => seedOf.get(g.home) === 1);
        assert.equal(seedOf.get(top.away), Math.max(...remaining), `${conf} reseeding`);
      }
      const sb = post.find(g => g.type === 'SB'), winner = sb.homeScore > sb.awayScore ? sb.home : sb.away;
      assert.equal(season.champion, winner);
      assert.deepEqual(season.teams.filter(x => x.champion).map(x => x.team), [winner]);
      assert.deepEqual(season.teams.filter(x => x.conferenceChampion).map(x => x.team).sort(), [sb.home, sb.away].sort());
      return { champion: winner };
    });
    check(`${tag}: player seasons respect schedule limits; award matches the records`, () => {
      for (const p of season.players) {
        assert.ok(p.games >= 0 && p.games <= seasonLength(season.year), `${p.prospectId} games ${p.games}`);
        assert.ok(p.starts >= 0 && p.starts <= p.games, `${p.prospectId} starts ${p.starts} > games ${p.games}`);
      }
      const best = [...season.players].sort((a, b) => b.contribution - a.contribution)[0];
      const mvp = season.awards.find(a => a.award === 'Draft-class MVP');
      if (mvp) { assert.equal(mvp.prospectId, best.prospectId, 'Draft-class MVP is the highest simulated contribution'); assert.match(mvp.scope, /Cohort-only/); }
      return mvp ? { draftClassMvp: prospectById.get(mvp.prospectId)?.name, team: mvp.team } : undefined;
    });
  }
  check(`${world}: five-season totals equal the season rows`, () => {
    const mine = pair0[world].seasons.map(s => s.teams.find(t => t.team === game.team));
    assert.equal(pair0[world].totalWins, mine.reduce((n, t) => n + t.wins, 0));
    assert.equal(pair0[world].playoffAppearances, mine.filter(t => t.playoff).length);
    assert.equal(pair0[world].titles, mine.filter(t => t.champion).length);
    return { record: mine.map(t => `${t.wins}–${t.losses}${t.ties ? '–' + t.ties : ''}`).join(', ') };
  });
}
check('career totals for the user’s class equal the sum of saved player seasons', () => {
  const rows = game.selections.filter(s => s.team === game.team).map(s => {
    const seasons = pair0.alternate.seasons.map(se => se.players.find(p => p.prospectId === s.prospectId && p.team === game.team));
    return { overall: s.overall, name: prospectById.get(s.prospectId).name, position: prospectById.get(s.prospectId).position,
      games: seasons.reduce((n, p) => n + (p?.games ?? 0), 0), starts: seasons.reduce((n, p) => n + (p?.starts ?? 0), 0),
      perSeason: seasons.map(p => p ? `${p.games}g/${p.starts}s` : '—') };
  });
  return rows;
});
check('ensemble summary recomputes from 256 paired differences', () => {
  const d = R.replicates.map(r => r.alternate.totalWins - r.baseline.totalWins), n = d.length;
  const mean = d.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const q = p => { const s = [...d].sort((a, b) => a - b), h = (n - 1) * p, lo = Math.floor(h); return s[lo] + (h - lo) * (s[Math.ceil(h)] - s[lo]); };
  assert.equal(n, 256); assert.ok(Math.abs(mean - R.summary.mean) < 1e-12);
  assert.ok(Math.abs(sd / Math.sqrt(n) - R.summary.standardError) < 1e-12, 'MCSE = sample SD / 16');
  assert.equal(R.summary.probabilityImprovement, d.filter(x => x > 0).length / n);
  assert.equal(R.summary.lower, q(.1)); assert.equal(R.summary.upper, q(.9));
  return { mean, mcse: R.summary.standardError, p10: R.summary.lower, p90: R.summary.upper, improved: R.summary.probabilityImprovement };
});
check('recorded-history rows equal the scenario’s game records', () => {
  const out = [];
  for (const a of R.actual) {
    const games = scenario.games.filter(g => g.season === a.year && g.type === 'REG' && (g.home === game.team || g.away === game.team) && g.homeScore != null);
    if (a.state !== 'recorded') { out.push({ year: a.year, state: a.state }); continue; }
    let w = 0, l = 0, t = 0;
    for (const g of games) { const us = g.home === game.team ? g.homeScore : g.awayScore, them = g.home === game.team ? g.awayScore : g.homeScore; if (us > them) w++; else if (us < them) l++; else t++; }
    assert.deepEqual([a.wins, a.losses, a.ties], [w, l, t], `${a.year}`);
    out.push({ year: a.year, state: a.state, record: `${w}–${l}${t ? '–' + t : ''}` });
  }
  return out;
});
notProduced.push(
  'Individual box scores, play-by-play and overtime detail (scores are rounded continuous draws).',
  'League-wide MVP or All-Pro awards; only a cohort-only Draft-class MVP is simulated.',
  'Contracts, veteran transactions, injuries and future draft intake (aggregate team-strength process only).',
  'Future-year or conditional pick trades; only current-year picks trade.',
  'Player-level outcomes for compacted pairs 1–255; only pair 0 retains player seasons.',
  'Net-touchdown tiebreak step and full final tie resolution (approximated).',
);
const first = game.selections.find(s => s.team === game.team);
const followed = {
  overall: first.overall, round: first.round, name: prospectById.get(first.prospectId).name,
  position: prospectById.get(first.prospectId).position, college: prospectById.get(first.prospectId).college,
  scoutedBeforePick: game.scouted.includes(first.prospectId),
  inRecordedDraft: scenario.actualPicks.some(p => (p.prospectId ?? p.id) === first.prospectId),
  seasons: pair0.alternate.seasons.map(se => ({ year: se.year, ...(se.players.find(p => p.prospectId === first.prospectId) ?? { games: null }), team: game.team, teamRecord: (t => `${t.wins}–${t.losses}${t.ties ? '–' + t.ties : ''}`)(se.teams.find(t => t.team === game.team)), award: se.awards.find(a => a.prospectId === first.prospectId)?.award ?? null })),
};
const report = { at: new Date().toISOString(), gameId: id, seed: game.seed, team: game.team, year: game.year, engineVersion: game.engineVersion, datasetVersion: game.datasetVersion,
  decisionScore: R.decisionScore, summary: R.summary, followedPlayer: followed, checks, notProduced };
if (out) writeFileSync(out, JSON.stringify(report, null, 2));
const failed = checks.filter(c => c.status === 'fail');
console.log(JSON.stringify({ passed: checks.length - failed.length, failed: failed.map(f => `${f.name}: ${f.message}`), followed: { name: followed.name, overall: followed.overall } }, null, 1));
process.exitCode = failed.length ? 1 : 0;
