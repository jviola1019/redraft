import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_SECURITY_HEADERS, withPublicSecurityHeaders } from '../lib/security-headers';
import { guestOwnerFor } from '../app/guest-auth';

test('public Worker responses forbid framing and keep status, body and existing headers', async () => {
  const original = new Response('ok', { status: 201, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  const secured = withPublicSecurityHeaders(original);
  assert.equal(secured.status, 201);
  assert.equal(await secured.text(), 'ok');
  assert.equal(secured.headers.get('Cache-Control'), 'private, no-store');
  for (const [name, value] of Object.entries(PUBLIC_SECURITY_HEADERS)) assert.equal(secured.headers.get(name), value);
  assert.match(secured.headers.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
});

test('a route that already chose a header keeps its own value', () => {
  const secured = withPublicSecurityHeaders(new Response(null, { headers: { 'Referrer-Policy': 'no-referrer' } }));
  assert.equal(secured.headers.get('Referrer-Policy'), 'no-referrer');
});

test('immutable redirect responses can still be secured', () => {
  const secured = withPublicSecurityHeaders(Response.redirect('https://redraft.example/', 302));
  assert.equal(secured.status, 302);
  assert.equal(secured.headers.get('X-Frame-Options'), 'DENY');
});

test('the stored guest owner is a hash of the cookie, never the cookie itself', async () => {
  const id = 'a'.repeat(64);
  const owner = await guestOwnerFor(id);
  assert.match(owner, /^guest:[0-9a-f]{64}$/);
  assert.ok(!owner.includes(id));
  assert.equal(owner, await guestOwnerFor(id));
  assert.notEqual(owner, await guestOwnerFor('b'.repeat(64)));
});
