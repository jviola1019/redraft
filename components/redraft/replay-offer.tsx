'use client';
import {useEffect, useState} from 'react';

type Variant = 'compact' | 'itemized';

export function ReplayOffer() {
  const [variant, setVariant] = useState<Variant | null>(null);
  const [confirmed, setConfirmed] = useState(false);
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
  if (!variant) return null;
  return <section className="replay-ticket" aria-labelledby="replay-title">
    <div className="replay-heading"><div><span className="eyebrow">Historical replay</span>
      <h3 id="replay-title">Unlimited drafts</h3></div><strong>$0</strong></div>
    <p>Every replay is free during the alpha.</p>
    {variant === 'itemized' && <dl className="replay-lines">
      <div><dt>Draft access</dt><dd>Included</dd></div><div><dt>Amount due today</dt><dd>$0.00</dd></div></dl>}
    <details><summary>Preview a simulated checkout</summary>
      <p>Try the pass confirmation. No card, charge, or subscription.</p>
      <button type="button" className="btn small" disabled={confirmed} onClick={()=>setConfirmed(true)}>Confirm $0 demo pass</button>
      <p role="status">{confirmed ? 'Demo pass confirmed. Amount charged $0.00.' : ''}</p>
    </details>
  </section>;
}
