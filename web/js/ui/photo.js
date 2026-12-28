// Picks colours from a photo. The photo is only drawn on this page, in memory. It is
// never saved or sent, and it is gone as soon as the cat maker closes.

const LARGEST = 1000; // pixels on its longest side
const AROUND = 1 / 80; // how much around the spot counts, as a part of the photo
const LEAST = 128; // see-through pixels don't count

/** The average colour of pixels (red, green, blue, opacity). Exported for the tests. */
export function average(pixels) {
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < LEAST) continue;
    for (const part of [0, 1, 2]) sum[part] += pixels[i + part] ** 2; // light adds up like this
    count += 1;
  }
  if (count === 0) return undefined;
  return `#${sum.map((total) => Math.round(Math.sqrt(total / count)).toString(16).padStart(2, '0')).join('')}`;
}

/** onPick gets the colour of a spot, onChange whether there is a photo and whether opening one failed. */
export function createPhoto({ file, canvas, dot, onPick, onChange }) {
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  let turn = 0; // opening a second photo, or closing, while the first one is still loading

  function drop() {
    turn += 1;
    file.value = '';
    canvas.width = 0;
    canvas.height = 0;
    dot.hidden = true;
  }
  file.addEventListener('change', async () => {
    const [chosen] = file.files;
    if (!chosen) return;
    drop();
    const mine = turn;
    try {
      const picture = await createImageBitmap(chosen);
      if (mine === turn) {
        const scale = Math.min(1, LARGEST / Math.max(picture.width, picture.height));
        canvas.width = Math.max(1, Math.round(picture.width * scale));
        canvas.height = Math.max(1, Math.round(picture.height * scale));
        pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
        onChange({ shown: true });
      }
      picture.close();
    } catch {
      if (mine === turn) onChange({ shown: false, failed: true });
    }
  });
  canvas.addEventListener('click', ({ clientX, clientY }) => {
    const box = canvas.getBoundingClientRect();
    const [x, y] = [(clientX - box.left) / box.width, (clientY - box.top) / box.height];
    const size = Math.max(3, Math.round(Math.max(canvas.width, canvas.height) * AROUND));
    const colour = average(pen.getImageData(
      Math.round(x * canvas.width - size / 2), Math.round(y * canvas.height - size / 2), size, size,
    ).data);
    if (!colour) return;
    dot.hidden = false;
    dot.style.left = `${(x * 100).toFixed(2)}%`;
    dot.style.top = `${(y * 100).toFixed(2)}%`;
    dot.style.backgroundColor = colour;
    onPick(colour);
  });
  return {
    drop() {
      drop();
      onChange({ shown: false });
    },
  };
}
