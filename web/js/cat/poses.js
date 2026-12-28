// Every pose is a list of layers, back to front, on one shared canvas.
// Tom's scale is fixed, so his head and body are the same size in all of them.
import { head, tongue } from './head.js';
import { body, chest, fur, leg, line, standingLeg, tail, wrappedTail } from './parts.js';
import { distraction, fishTimer, hearts, keyboard, tap, windowEdge } from './props.js';

export const VIEW_BOX = '-60 72 720 673';

const TAILS = {
  typing: [[380, 634], [462, 660], [556, 654], [592, 566], [566, 486], [594, 420]],
  longPaw: [[380, 634], [462, 660], [562, 658], [608, 572], [588, 490], [622, 424]],
  hanging: [[440, 610], [508, 566], [544, 490], [534, 418], [520, 352], [546, 282]],
  licking: [[220, 610], [138, 634], [44, 640], [8, 566], [34, 486], [6, 420]],
  tapStare: [[380, 634], [458, 660], [546, 654], [578, 566], [550, 486], [574, 420]],
};
export { TAILS as tailLines };

const move = (x, content) => `<g transform="translate(${x} 0)">${content}</g>`;
const resting = (look) => body(look) + standingLeg('left') + standingLeg('right') + chest(look) + wrappedTail(look);

const WASHING = { drop: 6, nod: 16, tilt: -5, eyes: 'closed' };

export const poses = {
  sitting: (look) => resting(look) + head(look),

  typing: (look) => tail(look, TAILS.typing) + body(look) + keyboard()
    + leg([[258, 440], [256, 560], [250, 676]], { inner: 'right' })
    + leg([[342, 440], [350, 540], [350, 640]], { inner: 'left' })
    + chest(look) + fishTimer() + head(look, { nod: 10, gaze: [0, 4] }),

  glare: (look) => resting(look) + head(look, { drop: 6, eyes: 'glare', ears: -13 }),

  longPaw: (look) => distraction() + move(-88, tail(look, TAILS.longPaw) + body(look) + standingLeg('left')
    + chest(look) + head(look, { drop: 6, yaw: 12, eyes: 'glare', gaze: [5, -2], ears: -13 })
    + leg([[346, 462], [450, 432], [566, 304], [676, 150]])),

  petted: (look) => resting(look) + head(look, { drop: 3, eyes: 'closed' }) + hearts(),

  hanging: (look) => tail(look, TAILS.hanging) + body(look, { thighs: false }) + windowEdge(520)
    + leg([[258, 440], [254, 540], [250, 648]], { inner: 'right' })
    + leg([[342, 440], [350, 540], [352, 684]], { inner: 'left' })
    + chest(look) + head(look, { nod: 8, gaze: [0, 4] }),

  // His own way of washing: sitting back like a person, hind legs out.
  licking: (look) => tail(look, TAILS.licking) + body(look, { thighs: false }) + standingLeg('right')
    + leg([[212, 622], [140, 646], [78, 692]], { top: 54, wrist: 34, paw: 36, sole: true })
    + leg([[388, 622], [460, 646], [522, 692]], { top: 54, wrist: 34, paw: 36, sole: true })
    + chest(look) + head(look, WASHING)
    + leg([[214, 540], [160, 456], [200, 376], [268, 334]]) + tongue(WASHING),

  sleeping: (look) => fur('M140 706C70 560 160 452 316 450C462 448 552 530 552 640C552 690 530 706 490 706Z')
    + line('M392 668C366 606 404 552 470 560')
    + head(look, { at: [-110, 388], tilt: -7, nod: 8, eyes: 'closed' })
    + move(92, wrappedTail(look)),

  tapStare: (look) => tap() + move(50, tail(look, TAILS.tapStare) + body(look)
    + standingLeg('left') + standingLeg('right') + chest(look)
    + head(look, { yaw: -21, tilt: -4, gaze: [-5, 1] })),
};
