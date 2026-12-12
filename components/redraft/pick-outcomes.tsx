'use client';

import { useId } from 'react';
import { ArrowRight } from 'lucide-react';
import type { GameState, ReplicateResult } from '@/lib/types';
import { playerDevelopment } from './player-development';
import { roleLabel, type ProspectView } from './types';

type Props = {
  game: GameState;
  runs: ReplicateResult[];
  revealed: boolean;
  prospects: ProspectView[];
  playerName: (id: string) => string;
  onDetails: () => void;
};

const sum = (values: (number | null)[]) => values.some(v => v !== null) ? values.reduce<number>((a, v) => a + (v ?? 0), 0) : null;

/**
 * Answers "what happened after I picked him?" on the first results screen:
 * each of the user's picks beside its five-season workload in the featured simulated timeline (pair zero).
 * Daily outcomes stay sealed with identities until the challenge closes.
 */
export default function PickOutcomes({ game, runs, revealed, prospects, playerName, onDetails }: Props) {
  const headingId = useId(), noteId = useId();
  const mine = game.selections.filter(s => s.team === game.team).sort((a, b) => a.overall - b.overall);
  const development = new Map(playerDevelopment(game, runs, revealed).map(row => [row.pick.overall, row]));
  return (
    <section className="pick-outcomes panel space-bottom" aria-labelledby={headingId}>
      <div className="panel-head">
        <h2 id={headingId}>Your picks, five seasons later</h2>
        <button className="text-button" onClick={onDetails}>Season by season<ArrowRight size={14} aria-hidden="true" /></button>
      </div>
      <p className="small-copy pick-outcomes-note" id={noteId}>
        {revealed
          ? `One simulated alternate timeline, ${game.year}–${game.year + 4}. Starter seasons count years with at least half of team games started. A dash means the player did not appear in the simulator’s records.`
          : 'Daily identities and player outcomes stay sealed until the challenge closes at 00:00 UTC. Team results below are already final.'}
      </p>
      <div className="mobile-scroll" role="region" aria-label="Pick outcomes table" tabIndex={0}>
        <table className="outcome-table" aria-describedby={noteId}>
          <thead><tr>
            <th scope="col" className="outcome-pick">Pick</th><th scope="col">Player</th><th scope="col" className="num">Games</th>
            <th scope="col" className="num">Starts</th><th scope="col">Starter seasons</th><th scope="col" className="desktop-column">Rookie role est.</th>
          </tr></thead>
          <tbody>{mine.map(pick => {
            const row = development.get(pick.overall), p = prospects.find(x => x.id === pick.prospectId);
            const games = row ? sum(row.seasons.map(s => s.games)) : null, starts = row ? sum(row.seasons.map(s => s.starts)) : null;
            return <tr key={pick.overall}>
              <td className="mono outcome-pick">R{pick.round} · #{pick.overall}</td>
              <th scope="row"><strong>{playerName(pick.prospectId)}</strong><small><span className="outcome-pick-inline">#{pick.overall} · </span>{p?.position}{revealed && p?.college ? ` · ${p.college}` : ''}</small></th>
              <td className="num mono">{revealed ? games ?? '—' : 'Sealed'}</td>
              <td className="num mono">{revealed ? starts ?? '—' : 'Sealed'}</td>
              <td>{revealed && row ? <span className="starter-strip" aria-label={`${row.seasons.filter(s => (s.startShare ?? 0) >= .5).length} of 5 seasons as a starter`}>
                {row.seasons.map(s => <i key={s.year} title={`${s.year}: ${s.startShare === null ? 'no record' : Math.round(s.startShare * 100) + '% of games started'}`} data-level={s.startShare === null ? 'none' : s.startShare >= .5 ? 'starter' : s.startShare > 0 ? 'part' : 'zero'} />)}
              </span> : <span className="muted">Sealed</span>}</td>
              <td className="desktop-column mono">{p?.projection ? roleLabel(p, revealed) : '—'}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>
  );
}
