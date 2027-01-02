// Review page for the cat maker's drawings. Not part of the published site.
// ?group=Fur,Tail shows only those options.
// ?only=ready|real|options shows one part, and ?cat=orange,black only those cats.
import { drawCat } from '../web/js/cat/rig.js';
import { TOM } from '../web/js/core/cat-config.js';
import { READY_MADE } from '../web/js/core/ready-made.js';
import { unlocksOf } from '../web/js/core/rewards.js';

const VIEWS = { sitting: 'Front', away: 'Back', sleeping: 'Lying down' };
const NAMES = {
  tom: 'Tom', orange: 'Orange tabby', black: 'Black', tuxedo: 'Tuxedo', calico: 'Calico', grey: 'Grey', siamese: 'Siamese-style',
};
const wanted = new URLSearchParams(location.search);

const box = (tag, className, ...children) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
};
const text = (tag, content) => box(tag, '', content);
const figure = (look, view, label) => box('figure', view === 'sleeping' ? 'lying' : '', drawCat(view, { look, label }), text('figcaption', label));

const only = wanted.get('only');
for (const section of document.querySelectorAll('section')) section.hidden = Boolean(only) && section.id !== only;
const cats = Object.entries(READY_MADE).filter(([name]) => (wanted.get('cat') ?? name).split(',').includes(name));

/* ---------- Ready-made cats ---------- */

if (!only || only === 'ready') {
  for (const [name, look] of cats) {
    if (name === 'tom') continue; // he is next to every other cat
    document.querySelector('#ready').append(text('h3', NAMES[name]), ...['light', 'dark'].map((background) => box('div', 'row large', ...[
      figure(TOM, 'sitting', 'Tom'), ...Object.entries(VIEWS).map(([view, label]) => figure(look, view, `${NAMES[name]}: ${label.toLowerCase()}`)),
    ].map((picture) => box('div', `panel ${background}`, picture)))));
  }
}

/* ---------- Real size ---------- */

if (!only || only === 'real') {
  for (const [view, label] of Object.entries({ ...VIEWS, glare: 'Glare', petted: 'Being petted', licking: 'Washing', hanging: 'Paws hanging', longPaw: 'Long paw', typing: 'Typing', tapStare: 'Tap stare' })) {
    document.querySelector('#real').append(text('h3', label), box('div', 'pair', ...['light', 'dark'].map((background) => (
      box('div', `strip ${background}`, ...cats.map(([name, look]) => figure(look, view, NAMES[name])))))));
  }
}

/* ---------- Single options ---------- */

// Some options only show on a coloured cat.
const GINGER = { ...TOM, colours: { fur: '#eda55c', second: '#c8702c' } };
const DARK = { ...TOM, colours: { fur: '#35343b' } };
const layouts = (pattern, base = TOM) => [1, 2, 3].flatMap((layout) => [false, true].map((mirrored) => [
  `Layout ${layout}${mirrored ? ', mirrored' : ''}`, { ...base, pattern, layout, mirrored }]));
const each = (part, names, base = TOM) => Object.entries(names).map(([value, label]) => [label, { ...base, [part]: value }]);
const GROUPS = {
  Build: each('build', { slim: 'Slim', regular: 'Regular (Tom)', chunky: 'Chunky' }),
  Face: each('face', { full: 'Full (Tom)', slim: 'Slim' }),
  Fur: each('fur', { short: 'Short (Tom)', fluffy: 'Fluffy' }),
  Ears: each('ears', { pointed: 'Pointed (Tom)', rounded: 'Rounded', folded: 'Folded' }),
  Eyes: [...each('eyes', { round: 'Round (Tom)', almond: 'Almond' }), ['Two colours', { ...TOM, colours: { eye: '#5b9fd0', otherEye: '#d9a03a' } }]],
  Tail: each('tail', { thick: 'Thick (Tom)', slim: 'Slim', short: 'Short' }),
  'Solid and tabby': [...each('pattern', { solid: 'Solid', tabby: 'Tabby' }, GINGER), ['Points', READY_MADE.siamese]],
  'White markings': [['Socks', { ...DARK, socks: true }], ['Chest', { ...DARK, chest: true }], ['Tail tip', { ...DARK, tailTip: true }], ['All three', { ...DARK, socks: true, chest: true, tailTip: true }]],
  Patches: layouts('patches'),
  Tuxedo: layouts('tuxedo', DARK),
  Calico: layouts('calico', { ...TOM, colours: { second: '#e2934a' } }),
  Accessories: each('accessory', { collar: 'Bell collar', scarf: 'Scarf', headphones: 'Headphones', beanie: 'Beanie' }),
  Rewards: unlocksOf('outfit').map(({ name, colour }) => [name, { ...TOM, accessory: name, colours: { accessory: colour } }]),
};
if (!only || only === 'options') {
  for (const [title, looks] of Object.entries(GROUPS)) {
    if (!(wanted.get('group') ?? title).split(',').includes(title)) continue;
    document.querySelector('#options').append(text('h3', title), box('div', 'pair', ...['light', 'dark'].map((background) => (
      box('div', `strip ${background}`, ...looks.flatMap(([label, look]) => Object.entries(VIEWS).map(([view, side]) => figure(look, view, `${label}: ${side.toLowerCase()}`))))))));
  }
}
document.body.dataset.ready = '';
