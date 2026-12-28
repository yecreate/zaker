// How Tom feels about being touched in every place. The approved table is in
// docs/touch-areas.md. Where each area is, and which way its fur lies, comes from
// his drawing: see cat/areas.js.

/**
 * pleases is how much gentle strokes improve his mood. act is a reaction with a
 * beginning and an end; without one he only leans, purrs and closes his eyes for
 * as long as he is touched. bothers is what every act costs his mood, and limit
 * the reaction once it happens too often. after is how strong the touch has to be
 * before a stroke starts the act. pair: left and right respond separately.
 */
export const AREAS = {
  forehead: { pleases: 1 },
  crown: { pleases: 1 }, // between the ears
  cheek: { pleases: 1, pair: true },
  chin: { pleases: 1 },
  whiskers: { act: 'whiskers', limit: 'annoyed', pair: true },
  nose: { act: 'nose', limit: 'annoyed', after: 0.92 }, // half a second: strokes often cross it
  earTip: { act: 'flick', limit: 'earsBack', pair: true },
  earBase: { pleases: 1, pair: true },
  chest: { pleases: 1 },
  belly: { pleases: 0.5, act: 'belly' },
  flank: { pleases: 1, pair: true },
  back: { pleases: 1 },
  leg: { pair: true },
  paw: { act: 'paw', limit: 'annoyed', pair: true },
  foot: { act: 'foot', limit: 'annoyed', pair: true },
  tailBase: { pleases: 1 },
  tailMiddle: { act: 'tail', bothers: 0.5 },
  tailTip: { act: 'tailTip', bothers: 0.25 },
};
