// A still picture of the cat, glaring, for the cover over a page. Websites can forbid style sheets, so
// every colour is written into the drawing itself.
import { drawCat } from '../../web/js/cat/rig.js';
import { api } from './records.js';

const STYLES = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'];

export async function keepPicture(look) {
  const svg = drawCat('glare', { look });
  svg.style.position = 'fixed';
  svg.style.left = '-9999px';
  document.body.append(svg); // so the browser works out its colours
  for (const element of svg.querySelectorAll('[data-hidden]')) element.remove();
  for (const element of svg.querySelectorAll('*')) {
    const styles = getComputedStyle(element);
    for (const name of STYLES) element.setAttribute(name, styles.getPropertyValue(name));
  }
  for (const element of [svg, ...svg.querySelectorAll('*')]) {
    for (const { name } of [...element.attributes]) if (/^(?:style|class|data-)/.test(name)) element.removeAttribute(name);
  }
  svg.remove();
  const picture = new XMLSerializer().serializeToString(svg);
  const { picture: old } = await api.storage.local.get('picture');
  if (picture !== old) await api.storage.local.set({ picture });
}
