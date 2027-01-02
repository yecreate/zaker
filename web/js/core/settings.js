/** The length of everything in a set of rounds, in minutes. */
export const PRESETS = {
  classic: { focusMinutes: 25, breakMinutes: 5, longMinutes: 15, rounds: 4 },
  deep: { focusMinutes: 50, breakMinutes: 10, longMinutes: 20, rounds: 4 },
  exam: { focusMinutes: 90, breakMinutes: 20, longMinutes: 30, rounds: 2 },
};
/** The most of each. The least is 1. */
export const LIMITS = { focusMinutes: 180, breakMinutes: 60, longMinutes: 60, rounds: 12, goal: 24 };
/** How the page looks. Their colours are in css/themes.css. All are free, and Tom is the same in each. */
export const THEMES = ['garden', 'sea', 'bloom', 'sunset', 'paper', 'night'];
/** All animations, the chosen ones, or none. Tom himself always moves. */
export const ANIMATIONS = ['all', 'some', 'none'];
/** The openings that js/early.js can draw. */
export const OPENINGS = ['paws', 'drift', 'yarn', 'shutters', 'curtain', 'dial', 'name'];
/** preset can also be 'own', and own remembers those numbers while another one is in use. goal is rounds a day. */
export const DEFAULT_SETTINGS = {
  ...PRESETS.classic, preset: 'classic', own: null, goal: 8, language: null, theme: 'garden', calmTom: false, notesBox: true, purr: false, bell: false, ambience: 'none',
  animations: 'all', openings: OPENINGS, touches: true, // the last two count for 'some'. touches are the small movements
};
/** Every sound is off until someone turns it on. */
export const AMBIENCES = ['none', 'rain', 'waves', 'hum'];

const NUMBERS = Object.keys(PRESETS.classic);
const fits = (name, value) => Number.isInteger(value) && value >= 1 && value <= LIMITS[name];
const number = (data, name) => (fits(name, data[name]) ? data[name] : DEFAULT_SETTINGS[name]);
const same = (a, b) => NUMBERS.every((name) => a[name] === b[name]);
const numbersOf = (data) => Object.fromEntries(NUMBERS.map((name) => [name, number(data, name)]));

export function cleanSettings(data) {
  if (typeof data !== 'object' || data === null) return undefined;
  // Settings from before there were presets may fit one of them.
  const older = data.preset === undefined && Object.keys(PRESETS)
    .find((name) => ['focusMinutes', 'breakMinutes'].every((part) => PRESETS[name][part] === number(data, part)));
  const wanted = older || data.preset;
  const numbers = older ? { ...PRESETS[older] } : numbersOf(data);
  const preset = Object.hasOwn(PRESETS, wanted ?? '') && same(PRESETS[wanted], numbers) ? wanted : 'own';
  return {
    ...numbers,
    preset,
    own: preset === 'own' ? numbers : data.own ? numbersOf(data.own) : null,
    goal: number(data, 'goal'),
    language: ['en', 'ar'].includes(data.language) ? data.language : null,
    theme: THEMES.includes(data.theme) ? data.theme : DEFAULT_SETTINGS.theme,
    calmTom: data.calmTom === true,
    notesBox: data.notesBox !== false, // the paper under him, in the apps
    purr: data.purr === true,
    bell: data.bell === true,
    ambience: AMBIENCES.includes(data.ambience) ? data.ambience : DEFAULT_SETTINGS.ambience,
    animations: ANIMATIONS.includes(data.animations) ? data.animations : DEFAULT_SETTINGS.animations,
    openings: Array.isArray(data.openings) ? OPENINGS.filter((name) => data.openings.includes(name)) : OPENINGS,
    touches: data.touches !== false,
  };
}

/** Use a preset, or the numbers someone made before. */
export const usePreset = (settings, name) => cleanSettings({
  ...settings, ...(name === 'own' ? settings.own : PRESETS[name]), preset: name,
});
/** Change one number. Only the goal doesn't belong to a preset. */
export const changeNumber = (settings, name, value) => (fits(name, value)
  ? cleanSettings({ ...settings, [name]: value, ...(name === 'goal' ? {} : { preset: 'own' }) }) : settings);
