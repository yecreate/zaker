// The invented apps and the website of the pretend desktop.

const bars = (count) => '<i class="bar"></i>'.repeat(count);
const icon = (content) => `<svg viewBox="0 0 24 24" aria-hidden="true">${content}</svg>`;

// An invented caller: a smiling grandmother with a bun and round glasses.
const CALLER = `<svg class="caller" viewBox="0 0 96 96" aria-hidden="true">
  <circle cx="48" cy="48" r="48" fill="#f0d3b0"/>
  <path fill="#3f8790" d="M12 90C14 72 30 66 48 66S82 72 84 90A48 48 0 0 1 12 90Z"/>
  <circle cx="48" cy="17" r="10" fill="#cfd0cc"/>
  <path fill="#cfd0cc" d="M22 48C20 28 32 20 48 20S76 28 74 48C72 58 66 60 48 60S24 58 22 48Z"/>
  <path fill="#d9a679" d="M40 58H56V69Q48 77 40 69Z"/>
  <path fill="#e6b98a" d="M29 43C32 33 40 32 48 32S64 33 67 43C68 57 59 66 48 66S28 57 29 43Z"/>
  <path fill="none" stroke="#5b4d44" stroke-width="2" stroke-linecap="round" d="M46 47Q48 45 50 47M41 56Q48 62 55 56M36 48Q39.500 45 43 48M53 48Q56.500 45 60 48"/>
  <g fill="none" stroke="#8c2f28" stroke-width="1.800"><circle cx="39.500" cy="47" r="6.500"/><circle cx="56.500" cy="47" r="6.500"/></g>
</svg>`;
const HANDSET = 'M7 3.500 9.500 8 7.500 10C8.500 13 11 15.500 14 16.500L16 14.500 20.500 17C20.500 19.500 18.500 21 16.500 20.500 9.500 19 5 14.500 3.500 7.500 3 5.500 4.500 3.500 7 3.500Z';
const callButton = (action, name) => `<button type="button" class="${action}" data-call="${action}">${
  icon(`<path d="${HANDSET}"/>`)}<span data-i18n="${name}"></span></button>`;

/** item is what the rules talk about. Names are in the language files. */
export const APPS = [
  {
    name: 'phone',
    item: 'app:phone',
    icon: icon(`<path d="${HANDSET}"/>`),
    content: `<div class="call">${CALLER}<div class="who"><strong data-i18n="callerName"></strong>
      <span data-i18n="calling" role="status"></span></div>
      <div class="call-buttons">${callButton('decline', 'decline')}${callButton('answer', 'answer')}</div></div>`,
    /** Answering keeps the call open. Declining or hanging up closes the window. */
    start(element, { close, translate }) {
      const [end, answer] = element.querySelectorAll('[data-call]');
      end.addEventListener('click', close);
      answer.addEventListener('click', () => {
        element.querySelector('[role="status"]').dataset.i18n = 'onCall';
        end.querySelector('span').dataset.i18n = 'hangUp';
        translate(element);
        end.focus();
        answer.remove();
      });
    },
  },
  {
    name: 'pigeon',
    item: 'app:pigeon',
    icon: icon('<path d="M4 5H20V16H12L7 20V16H4Z"/>'),
    content: `<div class="feed">${`<div class="post"><span class="face"></span><div>${bars(3)}</div></div>`.repeat(4)}</div>`,
  },
  {
    name: 'zoomies',
    item: 'app:zoomies',
    icon: icon('<path d="M7 4 20 12 7 20Z"/>'),
    content: '<div class="video"><span class="play"></span><i class="track"></i></div>',
  },
  {
    name: 'boxfort',
    item: 'app:boxfort',
    icon: icon('<path d="M4 13H11V20H4ZM13 13H20V20H13ZM8.500 4H15.500V11H8.500Z"/>'),
    content: `<div class="boxes">${'<i></i>'.repeat(12)}</div>`,
  },
  {
    name: 'nibble',
    item: 'site:nibble.example',
    address: 'nibble.example',
    icon: icon('<path d="M12 3A9 9 0 1 0 21 12A5 5 0 0 1 15.500 8.500A5 5 0 0 1 12 3Z"/>'),
    content: `<div class="article"><i class="picture"></i>${bars(4)}</div>`,
  },
  {
    name: 'music',
    item: 'app:music',
    icon: icon('<path d="M9 5 19 3V15.500A3 3 0 1 1 17 12.700V7L11 8.200V17.500A3 3 0 1 1 9 14.700Z"/>'),
    content: `<div class="player"><i class="picture"></i>${bars(2)}<i class="track"></i></div>`,
  },
];

export const STARTING_RULES = {
  mode: 'default',
  blocked: ['app:pigeon', 'app:zoomies', 'app:boxfort', 'site:nibble.example'],
  allowed: ['app:notes'],
};
