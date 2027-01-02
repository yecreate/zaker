// The only script that runs before the page is drawn, so a dark theme never starts with a bright flash.
// It only looks at the saved theme. Everything else about what is saved is in core/store.js.
try {
  const { theme } = JSON.parse(localStorage.getItem('zaker:settings')).data;
  if (theme) document.documentElement.dataset.theme = theme;
} catch {
  // Nothing is saved yet, or the browser doesn't allow it. Then it starts with the normal look.
}
