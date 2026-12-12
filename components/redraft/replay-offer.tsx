'use client';
import {useEffect, useRef, useState} from 'react';

type Variant = 'compact' | 'itemized';
type OfferEvent = 'shown' | 'opened' | 'confirmed';

/** Exposure diagnostics. Fire-and-forget: a failure never blocks the offer or the draft. */
function report(event: OfferEvent) {
  void fetch('/api/game', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, keepalive: true,
    body: JSON.stringify({action: 'replay-offer-event', event}),
  }).catch(() => {});
}

export function ReplayOffer() {
  const [variant, setVariant] = useState<Variant | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const section = useRef<HTMLElement>(null);
  const sent = useRef(new Set<OfferEvent>());
  const once = (event: OfferEvent) => {
    // Opening or confirming implies the offer was seen; report 'shown' first so one view counts once.
    if (event !== 'shown' && !sent.current.has('shown')) { sent.current.add('shown'); report('shown'); }
    if (!sent.current.has(event)) { sent.current.add(event); report(event); }
  };
  useEffect(() => {
    const controller = new AbortController();
    async function openOffer() {
      const response = await fetch('/api/game', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action:'replay-offer'}), signal: controller.signal,
      });
      if (!response.ok) return;
      const {variant} = await response.json() as {variant?: unknown};
      if (variant === 'compact' || variant === 'itemized') setVariant(variant);
    }
    void openOffer().catch(() => {});
    return () => controller.abort();
  }, []);
  // "Shown" means at least half of the offer was inside the viewport, once per page view.
  useEffect(() => {
    const node = section.current;
    if (!variant || !node) return;
    if (typeof IntersectionObserver === 'undefined') { once('shown'); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.intersectionRatio >= 0.5)) { once('shown'); observer.disconnect(); }
    }, {threshold: [0.5]});
    observer.observe(node);
    return () => observer.disconnect();
  }, [variant]);
  if (!variant) return null;
  return <section className="replay-ticket" aria-labelledby="replay-title" ref={section} data-variant={variant}>
    <div className="replay-heading"><div><span className="eyebrow">Historical replay</span>
      <h3 id="replay-title">Unlimited drafts</h3></div><strong>$0</strong></div>
    <p>Every replay is free during the alpha.</p>
    {variant === 'itemized' && <dl className="replay-lines">
      <div><dt>Draft access</dt><dd>Included</dd></div><div><dt>Amount due today</dt><dd>$0.00</dd></div></dl>}
    <details onToggle={event => { if ((event.currentTarget as HTMLDetailsElement).open) once('opened'); }}><summary>Preview a simulated checkout</summary>
      <p>Try the pass confirmation. No card, charge, or subscription.</p>
      <button type="button" className="btn small" disabled={confirmed} onClick={()=>{setConfirmed(true); once('confirmed');}}>Confirm $0 demo pass</button>
      <p role="status">{confirmed ? 'Demo pass confirmed. Amount charged $0.00.' : ''}</p>
    </details>
  </section>;
}
