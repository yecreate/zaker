// What is blocked before anyone chose: games, and apps for chatting and scrolling.

const DISTRACTING = /steam|lutris|heroic|discord|telegram|whatsapp|messenger|instagram|facebook|tiktok|snapchat|reddit|twitter|netflix|youtube/i;

export const startingRules = (apps) => ({
  mode: 'default',
  blocked: apps.filter(({ item, name, game }) => game || DISTRACTING.test(`${item} ${name}`)).map(({ item }) => item),
  allowed: [],
});
