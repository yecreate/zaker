// Hands Google's answer to Zaker, and takes it out of the address and the history.
const answer = location.hash.slice(1);
history.replaceState(null, '', '/');
const show = (name) => { document.body.dataset.now = name; };
if (answer) {
  fetch('/', { method: 'POST', body: answer }).then(({ ok }) => show(ok ? 'done' : 'not'), () => show('not'));
} else show('not');
