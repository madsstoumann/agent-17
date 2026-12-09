# To do

Open points from the sanity check of every skill on main (2026-11-10, after #47, #48 and #49). None of them is broken; each needs a decision.

- [ ] **audit-seo archive mode: ai.txt and llms-full.txt follow llms.txt.** Whether the `seo.llms-full` and `seo.ai-txt` rows are skipped depends only on whether llms.txt was archived. An archive that holds ai.txt but not llms.txt skips the ai.txt row, and one with llms.txt but no ai.txt runs it. Decide whether each row should check for its own file (`skills/audit-seo/scripts/lib/offline.mjs`, `seo.mjs`).
- [ ] **audit-launch tuning flags missing from SKILL.md.** `--max-pages`, `--max-external`, `--lighthouse`, `--timeout`, `--concurrency`, `--from`, `--json` and `--quiet` are in `--help` and the root README Parameters, but not in `skills/audit-launch/SKILL.md`. The same applies to `--timeout`/`--quiet` in audit-eco, audit-seo and check-tech-stack, and `--max-tabs`/`--timeout` in audit-a11y. Add them, or decide that SKILL.md lists only what Claude needs.
- [ ] **Plugin install line in the root README.** `claude plugin install skills --marketplace madsstoumann/agent-17` should be checked against the current CLI syntax (`claude plugin install skills@agent-17`).
- [ ] **target-state.mjs count.** skills/README.md ("Report folders") says 9 skills carry `target-state.mjs`. The memory plugin (`memory/enable-memory-management`) is a 10th copy, which its own test checks. Mention it, or leave the README about skills/ only.
- [ ] **audit-solution-health step scripts ignore `--help`.** `discover.mjs`, `packages.mjs`, `runtimes.mjs`, `apis.mjs`, `check.mjs` and `finalize.mjs` run against the current folder when given `--help`. Add a usage line, or leave them as internal steps that only SKILL.md calls.
- [ ] **Old run-folder fallback** (from the docs PR #47): audit-launch SKILL.md and skills/README "Report folders" still describe the fallback for older `<host>-<stamp>/` folders. Remove the docs and code, or keep them.

Open points from the six-site re-audit fixes (2026-11-10). Each needs a decision.

- [ ] **Visible text for every page in `--save-html`.** audit-seo writes `<slug>.txt.gz` only for the pages it renders in Chrome. Writing it for every page would mean rendering every page (minutes per site) or writing the served HTML's text, which duplicates `.html.gz` and would let plan-geo take served text for rendered text ("served HTML + archived text"). Left as it is; decide whether a `--save-html --render-all` is worth the time.
- [ ] **audit-privacy: a policy found only through the sitemap still fails `policy.privacy`.** The policy is now read (sitemap, then common paths), but the row keeps its fail because the start page has no link to it. Decide whether that should be a warning instead.
- [ ] **audit-privacy: thin policy threshold and depth.** `policy.thin` warns under 400 words of the policy's own text and follows a selector page one level down (at most three pages). A site whose policies sit two levels down (product, then language) gets a warning naming the pages further down rather than their text. Decide whether to follow a second level when the first is a selector too.
- [ ] **audit-seo "Text without JavaScript": served text can exceed the rendered text.** The rendered count now leaves out consent banners and hidden text, but the served HTML's count cannot tell what CSS hides (mobile menus, closed panels), so many pages read "100% in the HTML". Decide whether the served count should drop `hidden`/`aria-hidden` and menu markup too.
- [ ] **plan-geo bylines and page dates are heuristics.** A name followed by a department ("Jane Doe Wealth Management") can keep the department; a press release dateline ("City, 3 May 2026 –") counts as the page date. Decide whether either needs a stricter rule.
- [ ] **plan-geo example pages on other sites.** The new rules (canonical URL; legal pages and listings last) pick a different example page for some templates than before. Check one or two client plans before the next delivery.
- [ ] **audit-launch `tls.interception`** is now a degraded run (skipped) too, as in audit-infra, though only audit-infra was reported. It has no unit test of its own (the group needs a live handshake through a re-signing proxy); the cloud runs exercise it.

Open points from the re-audits on ef7f1c1 (2026-11-10), sorted by CONTRIBUTING.md. None changes a verdict; each needs a decision.

- [ ] **audit-security: includeSubDomains said twice?** Reported as an HSTS warning plus a separate `headers.hsts-subdomains` info note. On current code the note only appears when HSTS is a year or more, and audit-launch's warning only below a year, so both can fire only when the two requests see different HSTS headers (a CDN edge). Not reproduced on the archived run. Decide whether the note should be dropped whenever the HSTS row warns.
- [ ] **audit-launch: validator.schema.org rate limit reads "HTTP 405".** Google answers a burst with a 302 to its `/sorry` page; the row is already a skip, only its reason is wrong. Options: say "rate limited" and mark it degraded; skip the call when the start page has no JSON-LD, microdata or RDFa. A patch is ready (shared `lib/schema.mjs` in audit-launch, audit-seo and plan-geo).
- [ ] **audit-all: a long cover deck is cut in the PDF.** The printed cover is one fixed-height page with `overflow: hidden`. Measured in Chrome: a 270-character deck under a short title overflows it by about 25 px and the colophon (tool versions) is cut. Option ready: dense cover over 160 characters, smaller deck over 220, a combine warning over 320.
- [ ] **plan-geo check: the recommended list repeats per node.** A draft with three Events prints `Event.image, Event.offers, …` three times. Name each type.property once.
- [ ] **plan-geo example page: directory-like pages.** A long staff directory (many emails) was picked as a template's example. Which page is the example is a preference: use `--urls` for that site. A "directory" penalty would be the third example-page rule after the hub-page one that was dropped for changing other plans.

Open points from the comparison with an outside SEO plugin (2026-11-13, PR adding audit-seo 2.8.0). Sorted by CONTRIBUTING.md: these are wording or new checks, not wrong verdicts.

- [ ] **audit-seo: Google-Extended wording.** `seo.ai-crawlers` calls Google-Extended a training crawler whose block "costs no visibility". Google-Extended also controls grounding in Gemini apps (Search, AI Overviews and AI Mode are unaffected). Decide whether the fix text should say so.
- [ ] **audit-seo: agent-discovery info rows.** Markdown versions of pages (`Accept: text/markdown` with `Vary: Accept`, `<link rel="alternate" type="text/markdown">`), `/.well-known/ai-catalog.json`, other `.well-known` agent documents and WebMCP are drafts or proposals. At most info rows in the GEO area; decide whether they are worth a request each.
- [ ] **plan-geo: answer-first briefs.** Content briefs could ask for the direct answer in the first 40 to 60 words under a question heading, a "X is …" definition per term and a table for any comparison, and for `sameAs` only to profiles the site itself links to.

Open points from the 2026-11-26 batch (PR fixing tag parsing, hyphenated dates, change dates, day names, bylines, unparsed JSON-LD and X-Frame-Options sent twice).

- [ ] **plan-geo check: day ranges in opening hours.** `dayOfWeek` now matches a day named in the page's language, but a range ("mandag–fredag 9–17", "Mon–Fri") does not back the days inside it, so Tuesday to Thursday read "day not named on the page". Decide whether a range of two day names should count for the days between.
- [ ] **audit-infra: crt.sh answers HTTP 502 now and then.** The Cert Spotter fallback covers it and the row says which source answered; nothing to change unless the fallback starts failing too.

Open points from the 2026-12-09 recheck of the 2026-11-26 batch, sorted by CONTRIBUTING.md (the eight wrong verdicts are fixed in the PR that adds this list).

- [ ] **audit-privacy: match cookies set before consent against the consent tool's own declaration.** `before.unclassified-cookies` warns "check each against the cookie declaration". Cookie Information (`latest/<domain>/<lang>.js`) and Cookiebot (`cc.js`) publish that declaration; reading it could split declared necessary (pass), declared non-necessary (fail) and undeclared (warn). A new check, one request per site.
- [ ] **audit-seo: llms.txt wording.** A file with bare `https://… : description` lines reads "lists no links". Say "N URLs, none in the spec's `- [name](url)` list format" instead; the warning itself is right.
- [ ] **audit-seo: articles whose JSON-LD does not parse.** "Authors on articles" and "Dates on articles" count only pages read as articles, so blog posts with a broken BlogPosting block are left out (`seo.jsonld-parse` already fails them). Also, audit-seo's `visibleDate()` does not read dd-mm-yyyy, which plan-geo has read since 1.7.0. Decide whether to count the broken blocks by their `"@type"` text and to share the date reader.

