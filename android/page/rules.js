// What is blocked before anyone chose: games, videos, and apps for chatting and scrolling.

const DISTRACTING = /discord|telegram|whatsapp|messenger|instagram|facebook|tiktok|musically|snapchat|reddit|twitter|threads|netflix|youtube|shahid|twitch|pinterest/i;

export const startingRules = (apps) => ({
  mode: 'default',
  blocked: apps.filter(({ item, name, game, messages }) => !messages && (game || DISTRACTING.test(`${item} ${name}`))).map(({ item }) => item),
  // Text messages can be a code from the bank, or someone who needs help.
  allowed: apps.filter(({ messages }) => messages).map(({ item }) => item),
});
