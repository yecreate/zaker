export const DEFAULT_SETTINGS = { focusMinutes: 25, breakMinutes: 5, language: null, calmTom: false };

const minutes = (value, most, fallback) => (
  Number.isInteger(value) && value >= 1 && value <= most ? value : fallback
);

export function cleanSettings(data) {
  if (typeof data !== 'object' || data === null) return undefined;
  return {
    focusMinutes: minutes(data.focusMinutes, 180, DEFAULT_SETTINGS.focusMinutes),
    breakMinutes: minutes(data.breakMinutes, 60, DEFAULT_SETTINGS.breakMinutes),
    language: ['en', 'ar'].includes(data.language) ? data.language : null,
    calmTom: data.calmTom === true,
  };
}
