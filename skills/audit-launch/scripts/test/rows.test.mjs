// Row builders from the check groups, tested without a network. Every host is a placeholder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { charsetRow } from '../lib/groups/01-crawlability.mjs';
import { brokenInternalRows } from '../lib/groups/11-links.mjs';
import { fieldDisplay } from '../lib/lighthouse.mjs';

test('fieldDisplay: field CLS is shown as the score fieldOf() made of it, not divided again', () => {
  assert.equal(fieldDisplay('CLS', 0.17), '0.17');
  assert.equal(fieldDisplay('CLS', 0.17000000000000001), '0.17');
  assert.equal(fieldDisplay('LCP', 2400), '2400 ms');
});

test('charsetRow: a charset in the Content-Type header is a valid declaration', () => {
  assert.equal(charsetRow('utf-8', 'text/html').status, 'pass');
  const header = charsetRow(null, 'text/html; charset=utf-8');
  assert.equal(header.status, 'pass');
  assert.match(header.evidence, /Content-Type header/);
  assert.equal(charsetRow(null, 'text/html').status, 'warn');
});

test('brokenInternalRows: a 404 only the sitemap lists is a sitemap row, not a broken href', () => {
  const links = new Map([['https://example.dk/old', new Set(['https://example.dk/'])]]);
  const rows = brokenInternalRows([
    { url: 'https://example.dk/old', status: 404 },
    { url: 'https://example.dk/contest/', status: 404 },
  ], links, ['https://example.dk/contest']);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by['links.internal-broken'].status, 'warn');
  assert.match(by['links.internal-broken'].evidence, /^1: 404 https:\/\/example\.dk\/old/);
  assert.equal(by['links.sitemap-broken'].status, 'warn');
  assert.match(by['links.sitemap-broken'].evidence, /contest/);
  const only = brokenInternalRows([{ url: 'https://example.dk/contest', status: 404 }], new Map(), ['https://example.dk/contest']);
  assert.equal(only.find((r) => r.id === 'links.internal-broken').status, 'pass');
});
