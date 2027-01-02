# Cat maker

The approved plan. Tom is the default, and his look never changes: a test compares every one of his poses with the approved drawing.

## Options

| Part | Choices |
|---|---|
| Name, he/she | Up to 20 characters, counted as people do: an emoji is one. Texts that depend on he/she have both forms, mostly in Arabic (قفل / قفلت). |
| Build | Slim, regular (Tom's) or chunky. Changes the body, hips and legs, never the head. |
| Face | Full (Tom's) or slim, with smaller cheeks and a narrower jaw. The eyes stay in the same place. |
| Fur | Short, or fluffy: fuller cheeks, chest and tail with soft, rounded tufts, no spikes. |
| Pattern | Solid, tabby, patches, tuxedo, points or calico. Patches, tuxedo and calico have 3 layouts each and can be mirrored. |
| White markings | Socks, chest and tail tip, each on or off, with any pattern. |
| Fur colours | Main, second and, for calico, third. |
| Eyes | Round or almond, any colour, and optionally one colour each. |
| Nose, inner ears | Any colour. |
| Ears | Pointed, rounded or folded. |
| Tail | Thick (Tom's), slim or short. |
| Accessory | None, bell collar, scarf, headphones or beanie, in any colour. One at a time. Bow tie, glasses, tarboosh, graduation cap and crown are unlocked by levels. Until then they can be tried on in the preview, but not saved. |

- Markings are drawn for the front, the back and lying down. On the legs, the tail and the long paw they bend along. When he turns, body and head markings go around him, and front and back meet at his side.
- **Dark fur:** the outline, mouth, closed eyes and whiskers get lighter by themselves, based on the fur right behind them. Pure black becomes a very dark grey. Tests check the contrast on light and dark backgrounds.

## Using it

- A "Make your cat" button opens it. Laptops show the cat beside the options. On phones the cat stays at the top while the options scroll.
- **Preview:** large and live. The cat blinks, reacts to petting and can be turned around. The cat on the desktop pauses meanwhile.
- **Ready-made cats:** Tom, orange tabby, black, tuxedo, calico, grey, Siamese-style. They change the look but keep the name and he/she. "Tom" and "Back to Tom" reset everything.
- **Random cat** keeps the name and he/she.
- **Undo** covers every change since opening, including random cats and pasted codes.
- Changes apply only after Save. Closing with unsaved changes asks first.
- Closed during a focus session, open during breaks. If focus starts on another tab, it closes, and unsaved changes are still there the next time.

## Names

- The text direction of a name is isolated, so an Arabic name in English text and an English name in Arabic text both read correctly.
- One name for both languages, shown as typed. Only Tom / توم is translated.
- Test long names, emoji and mixed names.

## Colours from a photo

- Choose fur, second fur, eyes or nose, then tap the photo. The average colour around that spot is used.
- The photo stays in memory, is dropped on closing, and is never saved or sent.

## Sharing codes

- Text to copy and paste, about 60 characters for a typical cat. It holds only the design, the name and he/she, and works without a server.
- It has a version number, a typo check and room for new options, so today's codes still work in later versions. The numbers in `core/cat-share.js` are never changed or reused, and tests keep three codes from the first version.
- Pasted codes are untrusted. Every value is checked, nothing is inserted as HTML, and overlong codes are refused.
- A code with an outfit that is still locked gives the cat without it.
- A pasted code only fills the preview until Save. A bad code changes nothing and shows a short message.

## Simplified on purpose

1. No painting or moving patches.
2. No separate shadow or outline colour.
3. No suggested colours from the photo.
4. One accessory at a time.
5. One name for both languages.
6. Closed during a focus session.

## Build order

1. Still drawings of every option and ready-made cat on `dev/cats.html`. Stop for approval.
2. The maker itself: preview, photo, codes, saving and texts. Test, then stop.

## Checks

- Every option in every pose, the turn, the touch areas and the reactions. Combinations that overlap, and hundreds of random cats.
- Damaged, oversized and hostile codes and names.
- The same screen sizes as the touch reactions, in EN and AR.
- Smoothness of the heaviest cat compared with Tom.
- Only on real devices: picking a photo on a phone and a tablet. Only by a reader: how the feminine Arabic sounds.
