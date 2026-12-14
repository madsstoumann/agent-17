#!/usr/bin/env node
// audit-privacy: loads a site in headless Chrome as three new visitors (no choice, reject,
// accept), records every request, cookie and storage key, reads the privacy policy, and writes
// report.md, report.json, banner.png and the policy text. Read-only: it clicks the consent
// banner and follows a few internal links, nothing else.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLevel, shows, levelNote, consoleList, scratchDir, removeScratch } from './lib/levels.mjs';
import { launch } from './lib/cdp.mjs';
import { openContext, choose } from './lib/visit.mjs';
import { analyse, SECTIONS, THIN_POLICY_WORDS } from './lib/analyse.mjs';
import { hiddenBlocks, blocksMarkdown } from './lib/rsc.mjs';
import { countStatuses, prepareRun, finishRun, consoleItems, diffRows, carryOverSections, sectionTables, fixFirst, resultLine, taskCandidates, writeJson, log, GLYPH, result } from './lib/common.mjs';

export const VERSION = '2.4.0';

const USAGE = `audit-privacy ${VERSION}: GDPR / ePrivacy check of cookies, trackers and the consent banner

Usage: node scan.mjs <url> [options]

  --out DIR              Run folder (default <reports>/audit-privacy/<host>/runs/<YYYYMMDD-HHMM>/)
  --baseline FILE        Compare with this report.json (default: the last run for this host)
  --pages N              Extra internal pages loaded before consent (default 2)
  --only S,...           Scenarios: first,reject,accept (default all three)
  --lang L               Browser language (default da-DK,da,en)
  --chrome PATH          Chrome, Chromium or Edge binary (also CHROME_PATH)
  --header "Name: value" Sent to the audited host only (WAF bypass rule); also AUDIT_HEADERS
  --no-policy            Do not open the privacy and cookie policy pages
  --level LIST           What report.md and the summary show: error, warn, info, a comma list
                         (error,warn), or all (default). report.json always keeps every result.
  --console              Print a compact list of issues instead of writing report.md; the run folder is
                         not kept in the reports folder (last-report.json is). Add --report to get both.
  -h, --help
`;

export function parseArgs(argv, env = process.env) {
  const a = { url: null, out: null, pages: 2, only: ['first', 'reject', 'accept'], lang: 'da-DK,da,en', chrome: null, headers: {}, policy: true };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const next = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${k} needs a value`); return v; };
    if (k === '-h' || k === '--help') a.help = true;
    else if (k === '--out') a.out = next();
    else if (k === '--baseline') a.baseline = next();
    else if (k === '--pages') a.pages = Math.max(0, Math.min(10, Number(next()) || 0));
    else if (k === '--only') a.only = next().split(',').map((s) => s.trim()).filter(Boolean);
    else if (k === '--lang') a.lang = next();
    else if (k === '--chrome') a.chrome = next();
    else if (k === '--header') addHeader(a.headers, next());
    else if (k === '--no-policy') a.policy = false;
    else if (k === '--level') a.levels = parseLevel(next());
    else if (k === '--console') a.console = true;
    else if (k === '--report') a.report = true;
    else if (k.startsWith('-')) throw new Error(`Unknown option ${k}`);
    else if (!a.url) a.url = normaliseUrl(k);
    else throw new Error(`Unexpected argument ${k}`);
  }
  a.levels ||= parseLevel('all');
  for (const line of String(env.AUDIT_HEADERS || '').split('\n')) if (line.trim()) addHeader(a.headers, line);
  if (!a.only.includes('first')) a.only.unshift('first');
  return a;
}

function addHeader(headers, line) {
  const i = line.indexOf(':');
  if (i < 1) throw new Error(`--header needs "Name: value", got "${line}"`);
  headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}

export const normaliseUrl = (s) => new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`).href;

/** Up to n internal pages with different first path segments, so different templates load. */
export function pickPages(links, startUrl, n) {
  const seen = new Set([new URL(startUrl).pathname.split('/')[1] || '']);
  const out = [];
  for (const href of links) {
    if (out.length >= n) break;
    let u;
    try { u = new URL(href); } catch { continue; }
    if (/\b(login|logout|signin|cart|kurv|checkout|basket|account|konto|admin|wp-admin|umbraco)\b/i.test(u.pathname)) continue;
    const seg = u.pathname.split('/')[1] || '';
    if (seen.has(seg)) continue;
    seen.add(seg);
    out.push(u.href);
  }
  return out;
}

/**
 * A policy page's text, including what sits behind closed accordions and tabs: <details> are
 * opened first (no side effects), and on a Next.js page the text that is only in the React
 * Server Components payload (content a closed accordion has not mounted yet) is added under a
 * marker line. Nothing on the page is clicked. The consent banner, the site header, navigation
 * and footer are left out (page.content()); `out.links` gets the content's links to more policy
 * text, for a selector page.
 */
export async function policyText(p, out = {}) {
  await p.openDetails().catch(() => 0);
  const html = await p.html().catch(() => '');
  const own = p.content ? await p.content().catch(() => null) : null;
  const text = (own && own.text ? own.text : await p.text()).trim();
  out.links = own?.links || [];
  const hidden = hiddenBlocks(html, text);
  return hidden.length ? `${text}\n\n${HIDDEN_MARKER}\n\n${blocksMarkdown(hidden)}` : text;
}
export const HIDDEN_MARKER = '[Text from the page\'s Next.js payload: behind accordions or tabs that were closed when the page was read]';

/**
 * The privacy policy first, then a cookie policy, by link text and URL. Links on the site's own
 * domain win: a consent banner also links to Google's and other vendors' policies.
 */
export function pickPolicies(links, siteHost = '', pageUrl = '') {
  const norm = (u) => { try { const x = new URL(u); return `${x.origin}${x.pathname.replace(/\/$/, '')}${x.search}`; } catch { return ''; } };
  const self = norm(pageUrl);
  const apex = siteHost.split('.').slice(-2).join('.');
  const own = (l) => { try { const h = new URL(l.href).hostname; return h === apex || h.endsWith(`.${apex}`); } catch { return false; } };
  const isCookie = (l) => { let last = ''; try { last = new URL(l.href).pathname.split('/').filter(Boolean).pop() || ''; } catch { /* keep '' */ } return /cookie/i.test(l.text) || /cookie/i.test(last); };
  const all = [...new Map(links.filter((l) => /^https?:/.test(l.href) && !(self && norm(l.href) === self)).map((l) => [l.href.split('#')[0], l])).values()];
  const pool = all.some(own) ? all.filter(own) : all;
  return [pool.find((l) => !isCookie(l)), pool.find(isCookie)].filter(Boolean);
}

const words = (t) => (String(t).match(/\S+/g) || []).length;

/**
 * Which of a thin policy page's links to read as well: pages under it first (a selector page's
 * per-product policies), then other links named like a policy. One level, at most three.
 */
export function subPolicies(links = [], read = new Set()) {
  const fresh = links.filter((l) => !read.has(l.href.split('#')[0]));
  return [...fresh.filter((l) => l.child), ...fresh.filter((l) => !l.child)].slice(0, 3);
}

export async function run(args, { dir, browser: given } = {}) {
  const url = args.url;
  const host = new URL(url).hostname.toLowerCase();
  const siteHosts = [host, host.startsWith('www.') ? host.slice(4) : `www.${host}`];
  const b = given || await launch({ chromePath: args.chrome, lang: args.lang });
  log(`audit-privacy ${VERSION}: ${b.version}`);
  const data = { url, host, policies: [] };
  const files = {};
  const errors = [];
  try {
    // 1. A new visitor who does nothing.
    log('first visit: no choice');
    const p = await openContext(b, { headers: args.headers, siteHosts });
    try {
      await p.goto(url);
      const [facts, banner, cookies, html] = await Promise.all([p.facts(), p.banner(), p.cookies(), p.html().catch(() => '')]);
      data.first = { requests: p.requests.filter((r) => r.phase === 'load'), cookies, facts, banner, html, pages: [] };
      if (dir) { try { fs.writeFileSync(path.join(dir, 'banner.png'), await p.screenshot()); files.screenshot = 'banner.png'; } catch (e) { errors.push(`screenshot: ${e.message}`); } }
      for (const page of pickPages(facts.internal || [], url, args.pages)) {
        log(`  before consent: ${page}`);
        p.mark(`page:${page}`);
        try { await p.goto(page, { extraWait: 1500 }); data.first.pages.push({ url: page, requests: p.requests.filter((r) => r.phase === `page:${page}`) }); } catch (e) { errors.push(`page ${page}: ${e.message}`); }
      }
      if (args.policy) {
        let picked = pickPolicies(facts.policyLinks || [], host, url);
        if (!picked.length) {
          // No link on the start page: look in the sitemap, then at common paths.
          p.mark('policy:find');
          const found = await p.findPolicies();
          picked = pickPolicies(found, host).map((l) => ({ ...l, via: found.find((f) => f.href === l.href)?.via }));
          if (found.length) log(`  no policy link on the start page; found ${found.map((f) => f.href).join(', ')} (${found[0].via})`);
        }
        const read = new Set();
        const load = async (l, file, extra = {}) => {
          log(`  policy: ${l.href}`);
          read.add(l.href.split('#')[0]);
          const out = {};
          try {
            await p.goto(l.href, { extraWait: 2500 });
            const text = await policyText(p, out);
            if (dir) fs.writeFileSync(path.join(dir, file), `${l.href}\n\n${text}\n`);
            const more = (out.links || []).filter((x) => x.child).map((x) => x.href).slice(0, 5);
            data.policies.push({ url: l.href, ok: text.length > 200 || (out.links || []).length > 0, text, words: words(text), file: dir ? file : null, ...(more.length ? { links: more } : {}), ...(l.via ? { via: l.via } : {}), ...extra });
          } catch (e) { data.policies.push({ url: l.href, ok: false, error: e.message, ...(l.via ? { via: l.via } : {}), ...extra }); }
          return out.links || [];
        };
        for (const [i, l] of picked.entries()) {
          p.mark(`policy:${i}`);
          const links = await load(l, `policy-${i + 1}.txt`);
          const got = data.policies[data.policies.length - 1];
          if (got.ok && got.words < THIN_POLICY_WORDS) {
            // A thin page is often a selector: read what it links to, one level down.
            for (const [j, s] of subPolicies(links, read).entries()) await load(s, `policy-${i + 1}-${j + 1}.txt`, { parent: l.href });
          }
        }
      }
      data.first.cookies = await p.cookies(); // everything set while browsing without a choice
    } finally { await p.close(); }

    // 2 and 3. A new visitor who rejects, and one who accepts. Each reloads after choosing,
    // because many tags only fire on the next page view.
    for (const choice of ['reject', 'accept'].filter((c) => args.only.includes(c))) {
      if (!data.first.banner?.found && !data.first.facts?.globals?.length) { data[choice] = null; continue; }
      log(`new visitor: ${choice}`);
      const q = await openContext(b, { headers: args.headers, siteHosts });
      try {
        await q.goto(url);
        const ch = await choose(q, choice);
        if (ch.method) { await q.settle(); await q.reload(); }
        const phase = `after-${choice}`;
        data[choice] = { choice: ch, requests: q.requests.filter((r) => r.phase === phase), cookies: await q.cookies(), facts: await q.facts().catch(() => null) };
      } catch (e) {
        errors.push(`${choice}: ${e.message}`);
        data[choice] = { choice: { method: null, steps: [e.message] }, requests: [], cookies: [] };
      } finally { await q.close(); }
    }
  } finally {
    if (!given) await b.close();
  }
  const results = analyse(data);
  for (const e of errors) results.push(result('consent.error', 'skip', 'Part of the run failed', e));
  return {
    tool: 'audit-privacy', version: VERSION, generatedAt: new Date().toISOString(), browser: b.version,
    target: { url, host }, counts: countStatuses(results), results, files,
    raw: { first: summariseRequests(data.first?.requests), reject: summariseRequests(data.reject?.requests), accept: summariseRequests(data.accept?.requests), cookies: { first: data.first?.cookies?.map(cookieRow), reject: data.reject?.cookies?.map(cookieRow), accept: data.accept?.cookies?.map(cookieRow) }, banner: data.first?.banner && { ...data.first.banner, sid: undefined, declaration: data.first.banner.declaration ? `${data.first.banner.declaration.length} characters` : null }, consentCommands: data.first?.facts?.consent, policies: data.policies.map(({ text, ...rest }) => rest) },
  };
}

const cookieRow = (c) => ({ name: c.name, domain: c.domain, path: c.path, expires: c.expires > 0 ? new Date(c.expires * 1000).toISOString().slice(0, 10) : 'session', secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite || null });
const summariseRequests = (reqs) => (reqs ? reqs.map((r) => ({ url: r.url.slice(0, 300), type: r.type, frame: r.frame })) : null);

export function renderMarkdown(report, { levels } = {}) {
  const { target: t, counts } = report;
  const filtered = Boolean(levels && !levels.all);
  // --level: only rows at the chosen levels; the counts and report.json keep everything.
  const results = report.results.filter((r) => shows(levels, r));
  const out = [`# Privacy audit — ${t.host}`, ''];
  out.push(`**Site:** ${t.url}  ·  **Date:** ${report.generatedAt.slice(0, 16).replace('T', ' ')} UTC  ·  **Tool:** audit-privacy ${report.version} · ${report.browser}`, '');
  out.push(resultLine(counts), '');
  if (filtered) out.push(levelNote(levels, { hidden: report.results.length - results.length }), '');
  out.push('Three new visitors in headless Chrome: one makes no choice (plus a few more pages), one rejects, one accepts; both of the latter reload after choosing. Nothing is submitted.', '');
  out.push(...fixFirst(results));
  const warns = results.filter((r) => r.status === 'warn');
  if (warns.length) {
    out.push('## Should fix', '');
    for (const r of warns) out.push(`- ⚠️ **${r.title}** — ${r.evidence}${r.fix ? ` → ${r.fix}` : ''}`);
    out.push('');
  }
  out.push(...carryOverSections(report));
  out.push(...sectionTables(results, SECTIONS, { hideEmpty: filtered }));
  const ck = report.raw?.cookies || {};
  for (const [k, label] of [['first', 'before any choice'], ['accept', 'after accepting']]) {
    if (!ck[k]?.length) continue;
    out.push(`<details>`, `<summary>Cookies ${label} (${ck[k].length})</summary>`, '', '| Name | Domain | Expires | Secure | HttpOnly | SameSite |', '|---|---|---|---|---|---|');
    for (const c of ck[k]) out.push(`| ${c.name} | ${c.domain} | ${c.expires} | ${c.secure ? 'yes' : 'no'} | ${c.httpOnly ? 'yes' : 'no'} | ${c.sameSite || ''} |`);
    out.push('', '</details>', '');
  }
  out.push('## Not checked here', '', 'Security headers, cookie flags on the first response and TLS are in audit-launch and audit-infra. This is a technical check, not legal advice: whether a cookie is "strictly necessary" and whether the policy text is complete are judgement calls; the policy review below is Claude\'s reading, not a lawyer\'s.', '');
  return out.join('\n');
}

export function renderStdout(report, paths, { levels } = {}) {
  report = { ...report, results: report.results.filter((r) => shows(levels, r)) };
  const lines = [`audit-privacy ${report.target.host}`, resultLine(report.counts).replace(/\*/g, '')];
  for (const s of ['fail', 'warn']) for (const r of report.results.filter((x) => x.status === s)) lines.push(`${GLYPH[s]} ${r.id} ${r.title}: ${r.evidence.slice(0, 240)}`);
  for (const r of report.results.filter((x) => x.status === 'skip')) lines.push(`${GLYPH.skip} ${r.id}: ${r.evidence.slice(0, 200)}`);
  for (const r of report.results.filter((x) => x.status === 'info' && (x.id === 'accept.inventory' || x.id === 'consent.cmp'))) lines.push(`${GLYPH.info} ${r.id}: ${r.evidence.slice(0, 240)}`);
  lines.push('', `report:     ${paths.md}`, `json:       ${paths.json}`);
  if (report.files.screenshot) lines.push(`screenshot: ${path.join(paths.dir, report.files.screenshot)}`);
  for (const p of report.raw.policies || []) if (p.file) lines.push(`policy:     ${path.join(paths.dir, p.file)} (${p.url})`);
  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.url) { process.stdout.write(USAGE); process.exit(args.help ? 0 : 2); }
  const host = new URL(args.url).hostname;
  // --console alone (no --report, no --out): the run's files go to a scratch folder outside the reports folder. It is kept
  // for the policy text Claude reads; the system's temp cleanup removes it.
  const scratch = args.console && !args.report && !args.out ? scratchDir('audit-privacy') : null;
  const { state, dir, baselineFile, notes } = prepareRun({ skill: 'audit-privacy', host, out: scratch || args.out, baseline: args.baseline });
  log(`output: ${dir}`);
  const report = await run(args, { dir });
  report.tasks = taskCandidates(report.results, { source: 'privacy', ref: `${path.basename(dir)}/report.md` });
  const paths = { dir, md: path.join(dir, 'report.md'), json: path.join(dir, 'report.json') };
  if (notes) report.notes = notes;
  if (baselineFile) {
    try {
      const prev = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
      report.diff = { from: baselineFile, date: prev.generatedAt, ...diffRows(prev.results, report.results) };
    } catch (e) {
      report.diff = { from: baselineFile, error: e.message, fixed: [], regressed: [], changed: [] };
    }
  }
  fs.writeFileSync(paths.md, renderMarkdown(report, { levels: args.levels }));
  writeJson(paths.json, report);
  finishRun(state, report);
  const policies = (report.raw.policies || []).filter((p) => p.file).map((p) => `\npolicy:     ${path.join(paths.dir, p.file)} (${p.url})`).join('');
  const head = args.console
    ? `${consoleList({ title: `audit-privacy ${report.target.host}`, items: consoleItems(report.results), levels: args.levels })}${(args.report || args.out) ? `\nreport:     ${paths.md}` : ''}${policies}`
    : renderStdout(report, paths, { levels: args.levels });
  process.stdout.write(`${head}\nstate:      ${state}\ncompared:   ${baselineFile || 'nothing (first run for this host)'}${notes ? '\nnotes:      notes.md included in the report' : ''}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { log(`audit-privacy: ${e.message}`); process.exit(1); });
}
