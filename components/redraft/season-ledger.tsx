'use client';
import {useState} from 'react';
import type {GameState, SimulationResults} from '@/lib/types';

export function SeasonLedger({game, results, names, canExport}: {
  game: GameState; results: SimulationResults; names: Record<string,string>; canExport: boolean;
}) {
  const [world, setWorld] = useState<'alternate' | 'baseline'>('alternate');
  const featured = results.replicates.find(run => run.index === 0);
  if (!featured) return <p>The detailed replay is unavailable for this save.</p>;
  function download() {
    const receipt = {format:'redraft-replay-v1', team:game.team, year:game.year, seed:game.seed,
      engine:game.engineVersion, model:game.modelVersion, dataset:game.datasetVersion, scoring:game.scoringVersion,
      picks:game.selections, trades:game.trades, names, results};
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([JSON.stringify(receipt)], {type:'application/json'}));
    link.href = url; link.download = 'redraft-'+game.year+'-'+game.team+'.json'; link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url), 1000);
  }
  return <section className="season-ledger" aria-labelledby="ledger-title">
    <header><div className="eyebrow">Detailed replay · Run 1 of {results.replicates.length}</div>
      <h2 id="ledger-title">The season book</h2>
      <p>Open a season for {game.team}’s scorelines. Switch timelines to see how the same simulation played out with the historical draft.</p>
      <div className="ledger-controls"><label>Timeline <select value={world} onChange={event=>setWorld(event.target.value as typeof world)}>
        <option value="alternate">Your draft</option><option value="baseline">Historical draft replay</option>
      </select></label>{canExport && <button className="btn small" onClick={download}>Download outcome JSON</button>}</div>
    </header>
    {featured[world].seasons.map(season=>{
      const team = season.teams.find(t=>t.team===game.team);
      const games = season.games.filter(g=>g.home===game.team || g.away===game.team);
      return <details key={season.year}><summary><span>{season.year}</span> · {team?`${team.wins}–${team.losses}–${team.ties}`:'Record unavailable'}{team?.playoff?` · Playoffs (seed ${team.seed})`:''} · Champion {season.champion}</summary>
        <div className="ledger-body"><table><caption>{season.year} · {game.team} · {world==='alternate'?'Your draft':'Historical draft replay'}</caption>
          <thead><tr><th scope="col">Week</th><th scope="col">Matchup</th><th scope="col">Result</th><th scope="col" className="num">Final (away–home)</th></tr></thead>
          <tbody>{games.map(g=>{const us=g.home===game.team?g.homeScore:g.awayScore,them=g.home===game.team?g.awayScore:g.homeScore,result=us>them?'Win':us<them?'Loss':'Tie';return <tr key={g.id} data-result={result.toLowerCase()} className={g.type!=='REG'?'postseason':undefined}><th scope="row">{g.type==='REG'?g.week:g.type}</th><td>{g.away===game.team?<b>{g.away}</b>:g.away} at {g.home===game.team?<b>{g.home}</b>:g.home}</td><td className="result">{result} {us}–{them}</td><td className="num">{g.awayScore}–{g.homeScore}</td></tr>})}</tbody>
        </table></div></details>;
    })}
  </section>;
}
