# Zaker / ذاكر

[![Tests](https://github.com/yecreate/zaker/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/yecreate/zaker/actions/workflows/tests.yml)

[العربية](#بالعربي)

![Tom, a white cartoon cat on top of a notes window, taps his keyboard while a note is typed, glares when a chat app opens, closes it with a long paw, then enjoys being petted.](docs/tom.gif)

A focus timer with a cartoon cat called Tom. He sits on your window, taps along when you type, watches the mouse, and closes your distractions with a long paw.

**[Try the live preview](https://yecreate.github.io/zaker/)**

> **This is a preview, and blocking is simulated.** Everything happens on a pretend desktop inside the page. Zaker can't see, block or close your real apps, sites or tabs yet.

## What you can try

- Start a focus session, then open one of the pretend apps in the dock.
- Study in rounds: breaks start by themselves, with a long one at the end. Choose 25/5, 50/10, 90/20 or your own numbers, and write what you are studying.
- Pet Tom, poke him, or bother him until he turns his back.
- Make your own cat, with colours from a photo if you like, and share it as a short code.
- Leave early: hold for 10 seconds, wait 60, and lose your streak. The emergency exit always works at once.
- Switch between English and Egyptian Arabic.

## Privacy

- No ads or analytics. An account is optional: it syncs your devices and lets you focus with friends. Without one, the page connects to nothing else, unless you send a report about a problem.
- Your sessions, subjects, settings and cat are saved only in this browser.
- Tom knows that a key was pressed, never which one. Notes aren't saved.
- A photo used for colours stays in memory until you close the cat maker.

## Run it

There is nothing to install or build. How it works, and why: [docs/how-it-works.md](docs/how-it-works.md).

The page needs a local web server, for example with Python:

```
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
```

Then open http://127.0.0.1:8000/. The tests need Node.js 20 or newer: `npm test`.

## Credits

Tom is an original drawing. The fonts are [Inter](web/fonts/OFL-Inter.txt) and [Cairo](web/fonts/OFL-Cairo.txt), both under the SIL Open Font License.

## Licence

- **Code:** [MIT](LICENSE).
- **Tom:** his character, name, drawings and poses are not covered by MIT. All rights reserved, see [LICENSE-ART.md](LICENSE-ART.md).
- **Fonts:** SIL Open Font License.

by JoeLabs

<div dir="rtl" lang="ar">

## بالعربي

![توم، قط كرتون أبيض قاعد فوق شباك الملاحظات، بيدق على الكيبورد مع الكتابة، وبيبص بضيق لما برنامج دردشة يتفتح، وبيقفله بإيده الطويلة، وبعدها بيتبسط بالطبطبة.](docs/tom.gif)

مؤقت تركيز معاه قط كرتون اسمه توم. بيقعد فوق الشباك، وبيدق على الكيبورد مع كل كتابة، وبيتابع الماوس، وبيقفل المشتتات بإيده الطويلة.

**[تجربة ذاكر على المتصفح](https://yecreate.github.io/zaker/)**

> **دي نسخة تجريبية، والقفل فيها تمثيل مش حقيقي.** كل حاجة بتحصل على سطح مكتب وهمي جوه الصفحة. ذاكر لسه مش بيشوف ولا بيمنع ولا بيقفل أي برامج أو مواقع أو تابات حقيقية.

### إيه اللي ممكن يتجرّب

- بدء جلسة تركيز، وبعدها فتح برنامج من البرامج الوهمية اللي تحت.
- الطبطبة على توم، أو مضايقته لحد ما يدّي ضهره.
- تصميم قط جديد، وممكن بألوان من صورة، ومشاركته بكود قصير.
- الخروج بدري: ضغطة 10 ثواني، وبعدها انتظار 60 ثانية، والأيام المتتالية بتضيع. خروج الطوارئ شغال فورًا دايمًا.
- التبديل بين الإنجليزي والمصري.

### الخصوصية

- من غير إعلانات ولا تتبّع. الحساب اختياري: بيربط أجهزتك ببعض ويخلّيك تركّز مع أصحابك. ومن غيره الصفحة مش بتتصل بأي موقع تاني، إلا لو بعتّ تقرير عن مشكلة.
- الجلسات والإعدادات والقط بيتحفظوا في المتصفح ده بس.
- توم بيعرف إن فيه زرار اتداس، ومش بيعرف أنهي زرار. والملاحظات مش بتتحفظ.
- صورة الألوان بتفضل في الذاكرة لحد قفل صفحة تصميم القط.

### التشغيل

مفيش حاجة محتاجة تتسطّب. الأوامر موجودة فوق في [Run it](#run-it).

شرح طريقة الشغل وأسبابها (بالإنجليزي): [docs/how-it-works.md](docs/how-it-works.md).

### الترخيص

- **الكود:** برخصة [MIT](LICENSE).
- **توم:** شخصيته واسمه ورسوماته وأوضاعه مش داخلين في رخصة MIT، وكل الحقوق محفوظة. التفاصيل في [LICENSE-ART.md](LICENSE-ART.md).
- **الخطوط:** برخصة SIL Open Font License.

بواسطة JoeLabs

</div>
