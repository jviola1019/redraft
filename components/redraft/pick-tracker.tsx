'use client';

import { useLayoutEffect, useRef } from 'react';

export type TrackedPick = { overall: number; round: number; name: string; detail: string; revealed: boolean };
type Props = { picks: TrackedPick[]; remaining: number; origin: { overall: number; rect: DOMRect } | null; onSettled: () => void };

/** Motion contract for the pick → tracker transition. Kept here so tests and docs can read one source. */
export const PICK_MOTION = {
  trigger: 'Server confirms a pick for the user’s team',
  durationMs: 260,
  easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
  reducedMotion: 'No movement: the new row appears in place with a 120 ms opacity fade and the same highlight',
  interruption: 'Any running pick animation is finished before a new one starts; unmounting cancels it',
} as const;

/**
 * "Your picks" tracker. Every confirmed pick for the user's franchise lands here, in pick order,
 * with the identity the server is allowed to show: the real name immediately in Historical mode,
 * the blind alias until the embargo lifts in Daily mode.
 */
export default function PickTracker({ picks, remaining, origin, onSettled }: Props) {
  const rows = useRef(new Map<number, HTMLLIElement>());
  const running = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    if (!origin) return;
    const row = rows.current.get(origin.overall);
    if (!row) return;
    running.current?.finish();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = row.getBoundingClientRect();
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const keyframes: Keyframe[] = reduce
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [{
          transform: `translate(${origin.rect.left - target.left}px, ${origin.rect.top - target.top}px) scale(${Math.max(.6, Math.min(1.4, origin.rect.width / Math.max(1, target.width)))})`,
          transformOrigin: 'top left', opacity: .35,
        }, { transform: 'none', transformOrigin: 'top left', opacity: 1 }];
    const animation = row.animate(keyframes, { duration: reduce ? 120 : PICK_MOTION.durationMs, easing: PICK_MOTION.easing });
    running.current = animation;
    row.dataset.fresh = 'true';
    animation.finished.catch(() => {}).finally(() => {
      onSettled();
      window.setTimeout(() => { if (row.isConnected) delete row.dataset.fresh; }, 1400);
    });
    return () => animation.cancel();
  }, [origin, onSettled]);

  return (
    <section className="pick-tracker" aria-labelledby="pick-tracker-title">
      <div className="pick-tracker-head">
        <h2 id="pick-tracker-title">Your picks</h2>
        <span>{picks.length} made · {remaining} to go</span>
      </div>
      {picks.length ? (
        <ol className="pick-tracker-rows">
          {picks.map(pick => (
            <li key={pick.overall} ref={node => { if (node) rows.current.set(pick.overall, node); else rows.current.delete(pick.overall); }}>
              <span className="mono">R{pick.round} · #{pick.overall}</span>
              <strong>{pick.name}</strong>
              <small>{pick.detail}</small>
            </li>
          ))}
        </ol>
      ) : <p className="pick-tracker-empty">Confirmed picks land here with the player you drafted.</p>}
    </section>
  );
}
