// The optional sounds: purring, a soft bell when a session ends, and something to study
// with. All of it is made by code while it plays, so there is nothing to download.
// Every sound is off until someone turns it on.

const PURR = { volume: 0.5, breath: 1.5 }; // seconds in, and the same out
const VOLUME = { rain: 0.16, waves: 0.3, hum: 0.3 };
const FADE = 0.4; // seconds, so nothing starts or stops with a click
const LATE = 2000; // milliseconds the planned bell may be wrong, after sleep or a changed clock

/** One noise that can go round without a seam: white, or brown, which is deeper. */
function noise(context, brown) {
  const { sampleRate } = context;
  const length = sampleRate * 4;
  const overlap = sampleRate / 2;
  const raw = new Float32Array(length + overlap);
  let last = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    raw[i] = brown ? last * 3.5 : white;
  }
  const buffer = context.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const mixed = i < overlap ? i / overlap : 1;
    data[i] = raw[i] * Math.sqrt(mixed) + (i < overlap ? raw[length + i] * Math.sqrt(1 - mixed) : 0);
  }
  return buffer;
}

export function createSound({ Context = globalThis.AudioContext, page = document, locks = globalThis.navigator?.locks, now = Date.now } = {}) {
  let wants = { purr: false, bell: false, ambience: 'none' };
  let session = null;
  let context;
  let only = !locks; // with several tabs open, only one plays the bell and the background
  let playing = null; // { name, volume, stop }
  let purring = null;
  let bell = null; // { at, id, stop }

  /** Browsers only allow sound after someone touched the page, so this may have to wait for that. */
  function ready() {
    if (!Context) return undefined;
    context ??= new Context();
    if (context.state === 'suspended') context.resume().catch(() => {});
    return context;
  }
  const gain = (value, to = context.destination) => {
    const node = context.createGain();
    node.gain.value = value;
    node.connect(to);
    return node;
  };
  const filter = (type, frequency, to, q = 0.7) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  };
  const loop = (brown, to) => {
    const source = context.createBufferSource();
    source.buffer = noise(context, brown);
    source.loop = true;
    source.connect(to);
    source.start();
    return source;
  };
  /** Something that goes up and down around the value of a parameter. */
  const sway = (parameter, frequency, much, type = 'sine') => {
    const source = context.createOscillator();
    source.type = type;
    source.frequency.value = frequency;
    source.connect(gain(much, parameter));
    source.start();
    return source;
  };
  const fadeTo = (volume, value, seconds = FADE) => volume.gain.setTargetAtTime(value, context.currentTime, seconds / 3);
  /** volume fades in now, and the sources stop once it has faded out. */
  function start(volume, loudness, sources) {
    fadeTo(volume, loudness);
    return () => {
      fadeTo(volume, 0);
      for (const source of sources) source.stop(context.currentTime + FADE * 2);
      setTimeout(() => volume.disconnect(), FADE * 3000);
    };
  }

  const AMBIENCES = {
    rain: (out) => [loop(false, filter('highpass', 900, filter('lowpass', 6500, out))), loop(true, out)],
    waves(out) {
      const swell = gain(0.55, out);
      return [loop(true, filter('lowpass', 900, swell)), sway(swell.gain, 0.11, 0.4)];
    },
    hum: (out) => [loop(true, filter('lowpass', 500, out))],
  };

  function background() {
    const name = only && session?.kind === 'focus' ? wants.ambience : 'none';
    if (name === (playing?.name ?? 'none')) return;
    playing?.stop();
    playing = null;
    if (name === 'none' || !ready()) return;
    const out = gain(0);
    playing = { name, stop: start(out, VOLUME[name], AMBIENCES[name](out)) };
  }

  /** Two soft notes that fade away, at this moment of the context's own clock. */
  function ring(at) {
    const sources = [[659.3, 0], [987.8, 0.22]].flatMap(([frequency, later]) => [[1, 0.16], [2.76, 0.03]].map(([times, loudness]) => {
      const volume = gain(0);
      volume.gain.setValueAtTime(0, at + later);
      volume.gain.linearRampToValueAtTime(loudness, at + later + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + later + 2.2);
      const source = context.createOscillator();
      source.frequency.value = frequency * times;
      source.connect(volume);
      source.start(at + later);
      source.stop(at + later + 2.3);
      return source;
    }));
    return () => { for (const source of sources) source.stop(); };
  }

  /**
   * The bell is planned as soon as a session starts. Browsers slow down the timers of a
   * page in the background, and this way it still rings on time.
   */
  function planBell() {
    const wanted = only && wants.bell && session;
    if (bell && (!wanted || bell.id !== session.id || Math.abs(bell.rings() - session.endsAt) > LATE)) {
      bell.stop();
      bell = null;
    }
    if (!wanted || bell || !ready() || context.state !== 'running') return;
    const at = context.currentTime + Math.max(0, session.endsAt - now()) / 1000;
    // By the context's clock, which stands still while the computer sleeps.
    bell = { id: session.id, at, rings: () => now() + (at - context.currentTime) * 1000, stop: ring(at) };
  }

  const all = () => {
    background();
    planBell();
  };
  for (const name of ['pointerdown', 'keydown']) {
    page.addEventListener(name, () => {
      if (context?.state === 'suspended') context.resume().then(all, () => {});
    }, { passive: true });
  }
  // Whoever has this lock is the one that plays. It is free again when that tab closes.
  locks?.request('zaker-sound', () => {
    only = true;
    all();
    return new Promise(() => {});
  }).catch(() => {
    only = true;
    all();
  });

  return {
    setWants(next) {
      wants = { purr: next.purr, bell: next.bell, ambience: next.ambience };
      if (!wants.purr) this.setPurr(0);
      all();
    },
    /** Call it with every change, and now and then while a session runs. */
    setSession(next) {
      const before = session;
      session = next;
      if (before && before.id !== next?.id && bell?.id === before.id && now() >= before.endsAt) {
        // It ended by itself, maybe with a break right after it. Ring now if the planned bell is late, or let it finish.
        if (bell.at > context.currentTime + 0.3) {
          bell.stop();
          ring(context.currentTime);
        }
        bell = null;
      }
      all();
    },
    /** How strongly he purrs, from 0 to 1. */
    setPurr(strength) {
      const loud = wants.purr ? strength : 0;
      if (loud < 0.05) {
        purring?.stop();
        purring = null;
        return;
      }
      if (!purring) {
        if (!ready()) return;
        const out = gain(0);
        // A cat's purr is a low rattle, about 25 times a second, that goes on while it breathes.
        const breath = gain(0.75, out);
        const rattle = gain(0.5, breath);
        const sources = [
          loop(true, filter('lowpass', 420, rattle)), sway(rattle.gain, 25, 0.5, 'sawtooth'), sway(breath.gain, 1 / (2 * PURR.breath), 0.25),
        ];
        purring = { out, stop: start(out, 0, sources) };
      }
      fadeTo(purring.out, loud * PURR.volume);
    },
    /** A short taste, when someone chooses a sound. */
    try(name) {
      if (!ready()) return;
      if (name === 'bell') ring(context.currentTime + 0.05);
      else if (name === 'purr') {
        this.setPurr(1);
        setTimeout(() => this.setPurr(0), 2500);
      } else if (!playing && AMBIENCES[name]) {
        const out = gain(0);
        setTimeout(start(out, VOLUME[name], AMBIENCES[name](out)), 3000);
      }
    },
  };
}
