// Decides what is blocked. Rules are written as "app:notes", "site:example.com", or
// "site:example.com/shorts" for one part of a site.

/** These always work, whatever the rules say. */
export const ALWAYS_ALLOWED = ['app:phone', 'app:zaker'];

const NO_RULES = { mode: 'default', blocked: [], allowed: [] };

/** Turn what someone typed, such as a full address, into a rule. */
export function siteRule(text) {
  try {
    const { hostname } = new URL(`http://${text.trim().replace(/^[a-z]+:\/\//i, '')}`);
    const host = hostname.replace(/^www\./, '').replace(/\.$/, '');
    return host.includes('.') ? `site:${host}` : undefined;
  } catch {
    return undefined;
  }
}

const isRule = (rule) => typeof rule === 'string' && /^(?:app|site):\S+$/.test(rule);
const cleanList = (list) => [...new Set((Array.isArray(list) ? list : []).filter(isRule))];

export function cleanRules(data) {
  if (typeof data !== 'object' || data === null) return undefined;
  return {
    mode: data.mode === 'strict' ? 'strict' : NO_RULES.mode,
    blocked: cleanList(data.blocked),
    allowed: cleanList(data.allowed),
  };
}

/** A site rule also covers everything under it, like m.example.com and example.com/page. */
function covers(rule, item) {
  if (rule === item) return true;
  if (!rule.startsWith('site:') || !item.startsWith('site:')) return false;
  const [[host, ...path], [itemHost, ...itemPath]] = [rule, item].map((text) => text.slice(5).split('/'));
  return (itemHost === host || itemHost.endsWith(`.${host}`)) && path.every((part, i) => part === itemPath[i]);
}

export function isBlocked(item, rules, session) {
  if (session?.kind !== 'focus' || ALWAYS_ALLOWED.includes(item)) return false;
  const { mode, blocked, allowed } = rules ?? NO_RULES;
  return mode === 'strict'
    ? !allowed.some((rule) => covers(rule, item))
    : blocked.some((rule) => covers(rule, item));
}

/** During a session rules can get stricter, never looser. */
export function canChangeRules(before, after, session) {
  if (session?.kind !== 'focus') return true;
  const stillCovered = (rules, list) => rules.every((item) => list.some((rule) => covers(rule, item)));
  if (before.mode === 'strict') {
    return after.mode === 'strict' && stillCovered(after.allowed, before.allowed);
  }
  if (after.mode === 'strict') {
    // Switching to strict must not open something that is blocked now.
    const overlaps = (a, b) => covers(a, b) || covers(b, a);
    return !after.allowed.some((rule) => before.blocked.some((blocked) => overlaps(rule, blocked)))
      && stillCovered(before.blocked, after.blocked);
  }
  return stillCovered(before.blocked, after.blocked);
}
