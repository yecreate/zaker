// What a tab shows instead of a website that was put away. The browser itself remembers which page
// that was, so this page only goes back.
import { onLanguageChange, t } from '../../web/js/ui/i18n.js';
import { drawWindow } from '../../web/js/ui/art.js';
import { listen } from '../../web/js/ui/input.js';
import { clock } from '../../web/js/ui/timer.js';
import { createTom } from '../../web/js/ui/tom.js';
import { ask } from '../js/records.js';
import { dress, onNews, situation } from './common.js';

const part = (name) => document.querySelector(`[data-part="${name}"]`);
let now = await situation();
const head = document.querySelector('.pet');
const tom = createTom({
  place: document.querySelector('.tom'), head, look: now.cat, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
});
listen({ tom, area: document.querySelector('main'), head });

document.querySelector('.wall').innerHTML = drawWindow();

const left = () => (now.session?.kind === 'focus' ? Math.max(0, now.session.endsAt - Date.now()) : 0);
function show() {
  const focusing = left() > 0;
  const text = (name, words) => { if (part(name).textContent !== words) part(name).textContent = words; };
  text('title', t(focusing ? 'blockedTitle' : 'sessionOver'));
  text('text', focusing && now.site ? t('blockedText', { site: `\u2068${now.site}\u2069` }) : '');
  text('time', focusing ? t('blockedLeft', { time: clock(left()) }) : '');
  text('allow', now.allowsLeft > 0 ? t('allow', { count: now.allowsLeft }) : t('allowNone'));
  part('allow').disabled = now.allowsLeft <= 0;
  for (const name of ['back', 'allow', 'emergency']) part(name).hidden = !focusing;
  document.body.classList.toggle('dim', focusing);
  part('again').hidden = focusing || history.length < 2;
  tom.setSession(focusing);
  tom.setTime(clock(left()));
}
async function update() {
  const before = JSON.stringify(now.cat);
  now = await situation();
  dress(now);
  if (JSON.stringify(now.cat) !== before) tom.setLook(now.cat);
  tom.setCalm(now.settings.calmTom);
  show();
}

part('again').addEventListener('click', () => history.back());
part('back').addEventListener('click', () => ask({ do: 'back' }));
part('allow').addEventListener('click', async () => { if (await ask({ do: 'allow' })) history.back(); });
part('emergency').addEventListener('click', () => ask({ do: 'emergency' }));

onLanguageChange(show);
onNews(update);
dress(now);
await update();
setInterval(() => { if (!document.hidden) show(); }, 500);
document.documentElement.dataset.ready = '';
