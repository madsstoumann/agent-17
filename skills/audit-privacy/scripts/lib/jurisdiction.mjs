// Which rules a site answers to, read from its own signals: the country-code TLD first, then the
// region in <html lang> ("en-AU"). Neither stated (a .com with lang="en") means unknown, and the
// audit keeps the GDPR standard it has always applied.
import fs from 'node:fs';

const DATA = JSON.parse(fs.readFileSync(new URL('./jurisdiction.json', import.meta.url), 'utf8'));
const GDPR = new Set(DATA.gdpr);

/** { country, source: 'tld'|'lang'|null, gdpr: true|false|null, authority, language } */
export function jurisdiction({ host = '', lang = '' } = {}) {
  const tld = String(host).toLowerCase().replace(/\.$/, '').split('.').pop() || '';
  const [language = '', region = ''] = String(lang || '').toLowerCase().split(/[-_]/);
  let country = null;
  let source = null;
  if (/^[a-z]{2}$/.test(tld)) { country = DATA.tldCountry[tld] || tld.toUpperCase(); source = 'tld'; }
  else if (/^[a-z]{2}$/.test(region)) { country = region.toUpperCase(); source = 'lang'; }
  return {
    country,
    source,
    gdpr: country ? GDPR.has(country) : null,
    authority: (country && DATA.authorities[country]) || null,
    language: language || null,
  };
}

/** The reject label in the site's language, or null when the language is not in the list. */
export function rejectLabel(language) {
  return (language && DATA.rejectLabels[language]) || null;
}

/** Sections whose rows are the GDPR/ePrivacy opt-in standard rather than a law the site answers to. */
const GDPR_SECTIONS = /^(consent|before|reject|accept|transfer)\./;

/**
 * Outside the EU/EEA/UK (a known country without an opt-in cookie rule) the consent rows are
 * measured against the GDPR standard but not owed: a fail becomes a warning, a warning a note,
 * and the title says which standard it is. Returns the rows to keep, plus one row saying so.
 */
export function rateByJurisdiction(results, j) {
  if (!j || j.gdpr !== false) return results;
  const lowered = results.map((r) => {
    if (!GDPR_SECTIONS.test(r.id) || !['fail', 'warn'].includes(r.status)) return r;
    return { ...r, status: r.status === 'fail' ? 'warn' : 'info', title: `${r.title} (GDPR standard)`, gdprStandard: r.status, ...(r.severity ? { severity: 'low' } : {}) };
  });
  const why = j.source === 'tld' ? `the .${j.country.toLowerCase()} domain` : `the page language (${j.country} region)`;
  return [
    {
      id: 'consent.jurisdiction', status: 'info', title: 'Jurisdiction',
      evidence: `${j.country} from ${why}: outside the EU/EEA/UK, so the GDPR and ePrivacy opt-in for cookies do not apply as law. Consent rows are measured against the GDPR standard and lowered one step (fail to warning, warning to note).`,
      fix: 'Check the local law (for example a privacy act with notice rather than opt-in rules) and whether the site targets EU visitors, which brings the GDPR back.',
    },
    ...lowered,
  ];
}
