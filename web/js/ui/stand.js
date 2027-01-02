// The cat in the place called My cat: as alive as in the cat maker, with his name and his level.
import { createAround } from './around.js';
import { nameInText, onLanguageChange, t, translate } from './i18n.js';
import { listen } from './input.js';
import { createTom } from './tom.js';

const STAND = `<div class="wall"></div>
  <div class="seat-edge"><div class="seat"><div class="tom"><button type="button" class="pet" data-i18n-label="pet"></button></div></div></div>
  <div class="plate"><div><h2></h2><p></p></div><button type="button" class="soft" data-open="maker" data-i18n="changeLook"></button></div>
  <p class="quiet" data-open="note" data-i18n="makerLater" hidden></p>`;

/** root is empty. onEdit opens the cat maker, and onMoment hears when he is touched in a special way. */
export function createStand({ root, look, reducedMotion, onEdit, onMoment }) {
  root.innerHTML = STAND;
  translate(root);
  const find = (selector) => root.querySelector(selector);
  const around = createAround({ wall: find('.wall'), seat: find('.seat') });
  around.show({ prop: 'none', room: 'none' });
  const tom = createTom({ place: find('.tom'), head: find('.pet'), look, reducedMotion, staysSitting: true, onMoment });
  listen({ tom, area: root, head: find('.pet'), typing: false });
  tom.rest(true);
  const edit = find('[data-open="maker"]');
  edit.addEventListener('click', onEdit);
  let cat = look;
  let level = 1;
  function show() {
    find('h2').textContent = cat.name ? nameInText(cat.name) : t('tom');
    find('.plate p').textContent = t('level', { level });
  }
  onLanguageChange(show);

  return {
    around,
    setLook(next) {
      cat = next;
      tom.setLook(next);
      show();
    },
    setLevel(next) {
      level = next;
      show();
    },
    /** He only moves while someone is there to see him. */
    setShown(shown) { tom.rest(!shown); },
    /** Another design has to wait until after the session. */
    setBusy(busy) {
      edit.disabled = busy;
      find('[data-open="note"]').hidden = !busy;
    },
  };
}
