'use client';

import { useId, useState } from 'react';
import { ArrowRight, Bookmark, Eye } from 'lucide-react';
import { measurement, positionHelp, roleLabel, type ProspectView } from './types';

export const positionNames: Record<string, string> = {
  QB: 'Quarterback', RB: 'Running back', WR: 'Wide receiver', TE: 'Tight end',
  OL: 'Offensive line', DL: 'Defensive line', LB: 'Linebacker',
  DB: 'Defensive back', ST: 'Special teams',
};

type Props = {
  prospects: ProspectView[];
  board: string[];
  compareIds: string[];
  busy: boolean;
  scoutingPoints: number;
  myTurn: boolean;
  onDetail: (id: string) => void;
  onScout: (id: string) => void;
  onCompare: (id: string) => void;
  draftCounts: { position: string; count: number }[];
};

type Order = 'mixed' | 'outlook';
const PAGE = 8;

/** Interleave roles so the first screen shows one profile from each football role. */
export function mixedOrder(prospects: ProspectView[]) {
  const groups = new Map<string, ProspectView[]>();
  for (const prospect of prospects) groups.set(prospect.position, [...(groups.get(prospect.position) ?? []), prospect]);
  const queues = [...groups.values()], ordered: ProspectView[] = [];
  for (let depth = 0; ordered.length < prospects.length; depth++) for (const queue of queues) if (queue[depth]) ordered.push(queue[depth]);
  return ordered;
}
/** Scouted shared-group bands first, highest midpoint first; unscouted profiles keep mixed order. */
export function outlookOrder(prospects: ProspectView[]) {
  const mixed = mixedOrder(prospects);
  const value = (p: ProspectView) => p.scouted && p.projection?.roleProbability != null ? p.projection.roleProbability : -1;
  return mixed.map((p, i) => ({ p, i })).sort((a, b) => value(b.p) - value(a.p) || a.i - b.i).map(({ p }) => p);
}

/**
 * The prospect ledger: one dense, scannable row per blind profile.
 * Rows carry the decision evidence (role, shared measurement ranges, scouted rookie-role band)
 * next to the two actions, so a player can answer "who and why" without opening every card.
 */
export default function GuidedBoard({
  prospects, board, compareIds, busy, scoutingPoints, myTurn,
  onDetail, onScout, onCompare, draftCounts,
}: Props) {
  const [order, setOrder] = useState<Order>('mixed');
  const [count, setCount] = useState(PAGE);
  const headingId = useId(), noteId = useId(), orderId = useId();
  const sorted = order === 'outlook' ? outlookOrder(prospects) : mixedOrder(prospects);
  const visible = sorted.slice(0, count);
  const scoutedCount = prospects.filter(p => p.scouted).length;

  return (
    <section className="ledger" id="prospect-choices" aria-labelledby={headingId}>
      <div className="ledger-head">
        <div>
          <h2 id={headingId}>Available prospects <span className="ledger-count">{prospects.length}</span></h2>
          <p id={noteId}>Ranges describe a shared group of at least five players. <b>Rookie role</b> is the group’s chance of 200+ snaps as a rookie—scout once to unlock it for every matching profile.</p>
        </div>
        <div className="ledger-tools">
          <label htmlFor={orderId}>Order</label>
          <select id={orderId} className="select-control" value={order} onChange={e => { setOrder(e.target.value as Order); setCount(PAGE); }}>
            <option value="mixed">One of each role</option>
            <option value="outlook">Best scouted outlook</option>
          </select>
        </div>
      </div>
      <p className="ledger-class" aria-live="polite">
        <span>Your class</span>
        {draftCounts.length ? draftCounts.map(pick => <b key={pick.position}>{pick.count} {pick.position}</b>) : <i>No picks yet</i>}
        <span className="ledger-class-scout">{scoutedCount ? `${scoutedCount} profiles scouted` : 'Nothing scouted yet'} · {scoutingPoints} {scoutingPoints === 1 ? 'point' : 'points'} left</span>
      </p>
      <div className="ledger-columns" aria-hidden="true">
        <span>Prospect</span><span className="ledger-columns-stats"><span>Height</span><span>Weight</span><span>40 yd</span></span><span>Rookie role</span><span>Decision</span>
      </div>
      <ol className="ledger-rows" aria-describedby={noteId}>
        {visible.map((prospect, index) => {
          const studied = !!prospect.scouted;
          const emphasize = myTurn && (board.some(id => visible.some(p => p.id === id)) ? board.includes(prospect.id) : index === 0);
          const aliasId = `alias-${prospect.id}`;
          const shortlisted = board.includes(prospect.id);
          return (
            <li className={`ledger-row${studied ? ' studied' : ''}${shortlisted ? ' shortlisted' : ''}`} key={prospect.id} data-prospect-row>
              <div className="ledger-who">
                <span className="pixel-position" aria-hidden="true">{prospect.position}</span>
                <span>
                  <strong id={aliasId}>{prospect.blindName || 'Blind prospect'}</strong>
                  <small>{positionNames[prospect.position] || positionHelp[prospect.position]?.split(' — ')[0] || prospect.position}{shortlisted && <> · <Bookmark size={11} fill="currentColor" aria-hidden="true" /> shortlist</>}</small>
                </span>
              </div>
              <dl className="ledger-stats">
                <div><dt>Height</dt><dd>{measurement(prospect, 'height', false)}</dd></div>
                <div><dt>Weight</dt><dd>{measurement(prospect, 'weight', false)}</dd></div>
                <div><dt>40 yd</dt><dd>{measurement(prospect, 'forty', false)}</dd></div>
              </dl>
              <div className="ledger-outlook">
                {studied ? <>
                  <span className="ledger-scouted">Scouted</span>
                  <strong>{prospect.projection ? roleLabel(prospect) : 'Unavailable'}</strong>
                  {(prospect.projection?.fallback || prospect.projection?.supported === false) && <small>Fallback prior</small>}
                </> : (
                  <button className="btn small ledger-scout" disabled={busy || scoutingPoints < 1} aria-describedby={aliasId} onClick={() => onScout(prospect.id)}>
                    <Eye size={14} aria-hidden="true" />{scoutingPoints < 1 ? 'No points left' : 'Scout · 1 point'}
                  </button>
                )}
              </div>
              <div className="ledger-actions">
                <button className={`btn${emphasize ? ' primary' : myTurn ? ' ledger-pick' : ''}`} disabled={busy} aria-describedby={aliasId} onClick={() => onDetail(prospect.id)}>
                  {myTurn ? 'Review & pick' : 'View profile'}<ArrowRight size={14} aria-hidden="true" />
                </button>
                <label className="ledger-compare">
                  <input type="checkbox" checked={compareIds.includes(prospect.id)} disabled={compareIds.length >= 3 && !compareIds.includes(prospect.id)} onChange={() => onCompare(prospect.id)} />
                  <span aria-hidden="false">Compare</span><span className="sr-only"> {prospect.blindName || 'this profile'}</span>
                </label>
              </div>
            </li>
          );
        })}
      </ol>
      {!visible.length && <p className="draft-empty">No available profiles match. Choose another role or clear your search.</p>}
      {sorted.length > count && (
        <button className="text-button ledger-more" onClick={() => setCount(c => c + PAGE)}>
          Show {Math.min(PAGE, sorted.length - count)} more of {sorted.length - count}<ArrowRight size={14} aria-hidden="true" />
        </button>
      )}
      <details className="blind-disclosure">
        <summary>How do I read these numbers?</summary>
        <p>A lower 40-yard time means a faster sprint. Height and weight describe size. The numbers are ranges for a group of players, not one athlete. Rookie role estimates the group’s chance of 200 plays in the first NFL season; it is not a career forecast.</p>
      </details>
    </section>
  );
}
