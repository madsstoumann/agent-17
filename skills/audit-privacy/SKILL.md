---
name: audit-privacy
description: Use when someone wants a GDPR, ePrivacy or cookie compliance check of a website — cookies or trackers set before consent, whether "reject" is honoured, whether the consent banner offers reject on the first layer and treats both buttons equally, pre-ticked boxes, Google Consent Mode v2, embeds and Google Fonts loaded without consent, data sent to the US and other third countries, and whether the privacy policy and cookie declaration exist and name every cookie. Also "is our cookie banner legal", "what does the site track", "Datatilsynet cookie check". Drives headless Chrome as three new visitors; read-only. Not for security headers or TLS (audit-launch, audit-infra).
argument-hint: "<url> [--pages N] [--only first,reject,accept] [--lang L] [--header NAME:VALUE] [--out DIR] [--level error|warn|error,warn|all] [--console]"
allowed-tools: Bash(node:*), Read, Write, Edit, WebFetch
metadata:
  version: "2.4.0"
---

# Privacy audit

A script loads the site in headless Chrome as three new visitors, each in a fresh browser context:

1. **No choice.** Loads the start page and `--pages` more internal pages without touching the
   banner, then opens the privacy and cookie policy pages. Records every request (iframes included),
   every cookie in the browser (first- and third-party, set by headers or JavaScript), storage keys,
   the Google Consent Mode commands and the banner itself (buttons, sizes, colours, pre-ticked
   switches), and screenshots it as `banner.png`.
2. **Reject.** Clicks reject on the first layer; if there is none, opens the settings and rejects
   or saves there; as a last resort uses the consent tool's JavaScript API (and reports that a
   visitor could not). Reloads and records what still loads.
3. **Accept.** Clicks accept, reloads, records what it turns on.

It then classifies hosts and cookies (vendor, purpose, country) and writes `report.md`,
`report.json` (rows, raw requests and cookies, and task candidates for audit-all), `banner.png`
and `policy-*.txt`. Your job: run it, look at the screenshot, read the policy, and add a short
policy review to the report.

It only reads: it clicks consent buttons and follows internal links, never submits forms or logs
in. Only audit sites the user owns or is engaged on.

## Run it

```bash
node "${CLAUDE_SKILL_DIR}/scripts/scan.mjs" <url> [flags]
```

`${CLAUDE_SKILL_DIR}` is this skill's folder. Run it through Bash with `timeout: 600000`; a run takes
1–4 minutes (busy news sites take longest). It needs Chrome, Chromium or Edge (installed apps,
`CHROME_PATH`, `--chrome`, or Playwright's Chromium) and Node 20+. No npm packages.

| Flag | Use it when |
|---|---|
| `--pages N` | Extra internal pages loaded before consent (default 2, picked from different sections so other templates load). `0` for a quick run. |
| `--only reject` / `--only accept` | Only one choice scenario (the no-choice visit always runs). |
| `--lang en-GB` | The site picks the banner language from the browser; default Danish (`da-DK`). |
| `--header "Name: value"` | A WAF bypass rule (see audit-launch). Sent only to the audited host and its www/apex sibling, never to third parties. Also `AUDIT_HEADERS`. |
| `--no-policy` | Skip opening the policy pages. |
| `--out DIR` | The user names a folder, or audit-all passes its run folder. Default `<reports>/audit-privacy/<host>/runs/<YYYYMMDD-HHMM>/`, where `<reports>` is `$AUDIT_OUT_DIR`, else the Downloads folder if it exists (the XDG download folder on Linux), else `~/audit-reports/`. Quote the paths printed last. |
| `--baseline FILE` | Compare with a specific earlier `report.json`. By default the script compares with the last run for the same host. |

**Run it from the EU.** Many consent tools only show the banner to EU visitors. From a US cloud IP
the banner may be missing and everything may load at once; if `consent.banner` fails on a site that
clearly has a banner in the EU, say so and re-run from an EU network.

### Levels and the console list

`--level` sets what `report.md` and the stdout summary show: `error` (failed checks), `warn`, `info`, a comma list such as
`error,warn`, or `all` (the default: every row, passes included). Use it when the user asks for
"errors only", "only warnings", "skip the info" and the like. It never filters saved data:
`report.json` (with its `tasks`) and `last-report.json` keep every result, so the next run's "Since last run" is unaffected.

`--console` prints a compact list instead of writing `report.md`: one line per issue, errors
first, with the counts on top. The run's files go to a scratch folder in the system temp folder,
so nothing is left in the reports folder except the target folder's `last-report.json`. Use it when
the user wants "just the list", "in the terminal" or "no report". Show the list as it is, in a code
block, with a sentence of context; there is no report path to quote. `--console --report` writes
the report as well, and so does `--console --out DIR` (the run's files go to that folder).

With `--console` alone, the scratch folder is kept (its path is printed with the policy files):
read the policy text from there as usual, and give the policy review in a few lines after the list
instead of adding it to `report.md`. With a level, write the policy review at that level too.

## What it checks

| Section | Checks (`id`) |
|---|---|
| Consent banner | `consent.cmp` (which tool, by vendor: the host it loads from wins over markup, found by `lib/cmp.mjs`, shared with audit-launch; none with trackers fails), `consent.banner`, `consent.reject-first-layer` (missing is a fail), `consent.button-parity` (reject much smaller or plain text next to a filled accept), `consent.prechecked`, `consent.google-consent-mode` (v2 default with all four parameters denied, read from dataLayer or the Google tag; gcs=G100 hits alone are info) |
| Before any choice | `before.trackers` (analytics, ads, session replay, marketing hosts), `before.cookieless-pings` (Consent Mode "advanced" hits with storage denied), `before.cookies`, `before.unclassified-cookies`, `before.storage`, `before.embeds` (YouTube, Maps, reCAPTCHA), `before.fonts` (Google Fonts), `before.tag-manager` |
| After reject | `reject.works` (no tracker and no tracking cookie after reject and reload), `reject.method`, `reject.prechecked` |
| After accept | `accept.inventory`: vendors and cookies that accepting turns on |
| Transfers | `transfer.third-countries` (vendors outside the EU/EEA, warn when contacted before consent), `transfer.hosts` (every third-party host, unrecognised ones listed) |
| Policy & forms | `policy.privacy` (linked from the start page, loads; without a link the policy is looked for in the sitemap and at common paths and read, and the row still fails), `policy.thin` (under 400 words of the policy's own text warns; a selector page's policies one level down are read as `policy-1-1.txt`…), `policy.cookie-declaration` (every cookie seen after accepting is named in the policy pages or the banner's details), `policy.forms` (personal-data forms over http, to third parties, or with a pre-ticked marketing box) |

Classification is a static list of about 60 vendors and 45 cookie families. A miss is
"unclassified", never "fine": look up unrecognised hosts and cookies yourself (WebFetch the vendor's
site) before calling them harmless.

## After the script: your part

1. **Look at `banner.png`** (Read it). Confirm the banner and check what the numbers cannot: is
   reject as visible as accept (colour, contrast, wording), is the text clear about purposes, is
   there a link to the policy, are there dark patterns ("Accept and continue" with a tiny "settings")?
2. **Read the `policy-*.txt` files** (the policy's own text: banner, header, navigation and footer are left out) and check the privacy policy against GDPR Art. 13: controller
   name and contact (and CVR for Danish companies), DPO if any, purposes with legal basis, recipients
   and processors, transfers to third countries and their safeguard, retention periods, the data
   subject's rights, the right to withdraw consent, the right to complain to the site's data protection
   authority (Datatilsynet in Denmark, the CNIL in France …). Compare the vendors in `accept.inventory` and `transfer.third-countries` with
   what the policy names. A policy page built with Next.js often keeps sections in closed
   accordions whose text is only in the page's script payload; the script adds that text after the
   line `[Text from the page's Next.js payload: …]`. It is part of the policy (a visitor reads it
   after one click), so review it like the rest. Only the page's own components are read there:
   the header, menus, footer, not-found and error pages and inline scripts every page carries are
   left out.
3. **Append a `## Policy review` section** to `report.md`: one table row per Art. 13 item (✅ / ⚠️ / ❌
   with a short quote or "not found"), then the vendors the site uses but the policy does not name.
   Mark it as your reading, not legal advice.
4. Tell the user, in a few lines: what fails (before-consent trackers and cookies, reject not
   honoured, no first-layer reject are the serious ones), what to fix where (consent tool settings,
   GTM triggers, template), and the report path.

Severity, roughly: trackers or tracking cookies before consent, and reject not honoured, are
**high** (they are what Datatilsynet and other EU authorities fine for). A missing first-layer
reject is high. Consent Mode pings, embeds, Google Fonts and third-country transfers are medium.
Undeclared or unclassified cookies are low unless they turn out to be trackers.

Jurisdiction: the script reads the site's country from its country-code TLD, else from the region
in `<html lang>`. Outside the EU/EEA/UK (a `.com.au`, `lang="en-US"`) the consent rows are the GDPR
standard, not the law: they are lowered one step, titled "(GDPR standard)", and a
`consent.jurisdiction` note says so. Say that to the user, and that the GDPR applies after all if
the site targets visitors in the EU. With neither signal the GDPR rating stands.

## Not here

audit-launch checks cookie flags (Secure, HttpOnly, SameSite) on the first response and security
headers; audit-infra checks TLS and DNS. Inside audit-all, audit-launch runs with `--skip privacy`
when audit-privacy runs, so each finding appears once.

## For audit-all

`report.json` has `tasks`: every fail and warn in the tasks.json shape (`sources: ["privacy"]`,
`owner: "human"` by default). Make one an agent task when the fix is in the repo (the GTM snippet,
the CMP configuration, a hard-coded pixel, a Google Fonts `<link>`).

## State between runs

Each host has a target folder, `<reports>/audit-privacy/<host>/`, which holds `target.txt`, the last result
(`last-report.json`) and `notes.md`. Every run compares with that last result, also when audit-all
passes `--out`, and adds a "Since last run" section (fixed, new or worse). `notes.md` is
hand-written and shown as "Notes" in the report. Write the user's context into it when they give
some ("CAA is managed by the agency", "the banner is Cookiebot's default"); no script writes it.

## Files

- `scripts/scan.mjs`: CLI, the three scenarios, report.
- `scripts/lib/cdp.mjs`: finds Chrome and speaks the DevTools protocol over a pipe.
- `scripts/lib/visit.mjs`: one browser context: navigation, request log (iframes too), banner clicks.
- `scripts/lib/inpage.mjs`: code that runs in the page: banner finder (shadow DOM too), CMP APIs, page facts.
- `scripts/lib/classify.mjs`: vendors, cookie families, countries, CMP signatures, Consent Mode parsing.
- `scripts/lib/analyse.mjs`: turns the scenarios into check rows (pure; tested without a browser).
- `scripts/lib/target-state.mjs`: target folders and run folders (identical copy in every audit skill; a test compares them).
- `scripts/lib/common.mjs`: result rows, report folder, Markdown, task candidates (same file as audit-infra's; keep in step).
- `scripts/test/`: `cd scripts && node --test test/*.test.mjs`.
