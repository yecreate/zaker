// Numbers about the focus: the rounds of today, the last seven days and the streak. They are
// worked out from the history every time.
import { days } from '../core/week.js';
import { ICONS, PAW } from './art.js';
import { getLanguage, onLanguageChange, plural, t, translate } from './i18n.js';
import { safetyOf } from './timer.js';

const MINUTE = 60_000;
const WEEK = `<h3 data-i18n="weekSummary"></h3><p class="figure big" data-week="time"></p><p class="quiet" data-week="change"></p>
  <ol data-week="days"></ol><dl><div><dt data-i18n="bestDay"></dt><dd data-week="best"></dd></div><div><dt data-i18n="stepIns"></dt><dd data-week="stepIns"></dd></div></dl>`;
const STREAK = `<span>${ICONS.flame}</span><div><p class="figure big" data-streak="days"></p><p class="quiet" data-streak="safety"></p></div>`;
const TODAY = '<strong></strong><div class="paws" aria-hidden="true"></div>';

export function createProgress({ store, now = Date.now }) {
  const all = (name, content) => [...document.querySelectorAll(`[data-card="${name}"]`)].map((card) => {
    card.innerHTML = content;
    translate(card);
    return card;
  });
  const weeks = all('week', WEEK);
  const streaks = all('streak', STREAK);
  const todays = all('today', TODAY);
  let history = [];
  let progress = null;

  function length(time) {
    const minutes = Math.round(time / MINUTE);
    return minutes >= 60 ? t('timeHours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t('timeMinutes', { minutes });
  }
  const date = (day, weekday) => new Intl.DateTimeFormat(getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday, timeZone: 'UTC' }).format(new Date(day));

  function showWeek() {
    const two = days(history, now(), 14);
    const [before, week] = [two.slice(0, 7), two.slice(7)];
    const sum = (list, key) => list.reduce((total, day) => total + day[key], 0);
    const [time, old] = [sum(week, 'time'), sum(before, 'time')];
    const change = Math.round((time - old) / MINUTE) * MINUTE;
    const best = week.reduce((most, day) => (day.time > (most?.time ?? 0) ? day : most), undefined);
    const most = Math.max(60 * MINUTE, best?.time ?? 0);
    for (const card of weeks) {
      const part = (name) => card.querySelector(`[data-week="${name}"]`);
      part('time').textContent = length(time);
      part('change').textContent = old === 0 ? '' : change === 0 ? t('weekSame') : t(change > 0 ? 'weekMore' : 'weekLess', { time: length(Math.abs(change)) });
      part('best').textContent = best ? t('dayTime', { day: date(best.day, 'long'), time: length(best.time) }) : t('noBestDay');
      part('stepIns').textContent = sum(week, 'stepIns');
      part('days').replaceChildren(...week.map(({ day, time: spent }) => {
        const item = document.createElement('li');
        item.innerHTML = '<i><b></b></i><span></span>';
        item.querySelector('b').style.height = `${Math.round((100 * spent) / most)}%`;
        item.querySelector('span').textContent = date(day, 'short');
        item.title = length(spent);
        item.setAttribute('aria-label', t('dayTime', { day: date(day, 'long'), time: length(spent) }));
        return item;
      }));
    }
  }

  function showProgress() {
    if (!progress) return;
    const { streak, today, goal } = progress;
    for (const card of streaks) {
      card.querySelector('[data-streak="days"]').textContent = streak ? plural('dayCount', streak) : t('streakZero');
      card.querySelector('[data-streak="safety"]').textContent = streak ? safetyOf(progress) : t('streakStart');
    }
    for (const card of todays) {
      card.querySelector('strong').textContent = t(today >= goal ? 'dayDone' : 'goalToday', { count: today, goal });
      card.querySelector('.paws').innerHTML = Array.from({ length: goal }, (_, i) => `<svg viewBox="0 0 24 24" class="${i < today ? 'on' : ''}">${PAW}</svg>`).join('');
    }
  }

  const show = () => {
    showWeek();
    showProgress();
  };
  onLanguageChange(show);
  return {
    async load() {
      history = await store.list('history');
      showWeek();
    },
    /** What the timer knows: the streak, and the rounds and the goal of today. */
    set(next) {
      progress = next;
      showProgress();
    },
  };
}
