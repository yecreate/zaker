// Addresses of websites, as the rules in web/js/core/blocker.js want them.
import { siteRule } from '../../web/js/core/blocker.js';

/**
 * What the rules call this address, such as "site:example.com/shorts". Nothing for pages of the browser
 * itself, files, and devices at home: those are never blocked.
 */
export function siteItem(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  const host = url.hostname.replace(/^www\./, '').replace(/\.$/, '');
  if (!/^https?:$/.test(url.protocol) || !host.includes('.') || /^[\d.]+$/.test(host) || host.endsWith('.local')) return undefined;
  return `site:${host}${url.pathname.toLowerCase().replace(/\/+$/, '')}`;
}

/** Only the website, without the page on it. */
export const wholeSite = (item) => item.split('/')[0];

/** For people to read: example.com/shorts. */
export const nameOf = (item) => item.slice(5);

/**
 * What someone typed, as a rule. A full address that was pasted means the whole website. Typed by
 * hand, example.com/shorts means only that part.
 */
export function typedRule(text) {
  const typed = text.trim();
  const site = siteRule(typed);
  if (!site || /^[a-z]+:\/\//i.test(typed)) return site;
  const path = typed.replace(/[?#].*/, '').split('/').slice(1).filter(Boolean).join('/').toLowerCase();
  return path && !/\s/.test(path) ? `${site}/${path}` : site;
}

/** Websites to choose from. One line can stand for several addresses. */
export const READY = [
  { name: 'YouTube Shorts', items: ['site:youtube.com/shorts'] },
  { name: 'YouTube', items: ['site:youtube.com', 'site:youtu.be'] },
  { name: 'Instagram', items: ['site:instagram.com'] },
  { name: 'Facebook', items: ['site:facebook.com'] },
  { name: 'Facebook Reels', items: ['site:facebook.com/reel', 'site:facebook.com/reels', 'site:facebook.com/watch'] },
  { name: 'TikTok', items: ['site:tiktok.com'] },
  { name: 'X (Twitter)', items: ['site:x.com', 'site:twitter.com'] },
  { name: 'Snapchat', items: ['site:snapchat.com'] },
  { name: 'Reddit', items: ['site:reddit.com'] },
  { name: 'Netflix', items: ['site:netflix.com'] },
  { name: 'Twitch', items: ['site:twitch.tv'] },
  { name: 'Discord', items: ['site:discord.com'] },
  { name: 'WhatsApp Web', items: ['site:web.whatsapp.com'] },
  { name: 'Telegram Web', items: ['site:web.telegram.org'] },
];
const NOT_AT_FIRST = ['YouTube', 'Facebook Reels', 'WhatsApp Web', 'Telegram Web'];

/** Before anyone chose. Lessons on YouTube stay, and strict mode starts with what studying needs. */
export const STARTING_RULES = {
  mode: 'default',
  blocked: READY.filter(({ name }) => !NOT_AT_FIRST.includes(name)).flatMap(({ items }) => items),
  allowed: [
    'site:accounts.google.com', 'site:classroom.google.com', 'site:docs.google.com', 'site:drive.google.com',
    'site:login.microsoftonline.com', 'site:wikipedia.org',
  ],
};
