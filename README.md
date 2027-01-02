# Zaker / ذاكر

[![Tests](https://github.com/yecreate/zaker/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/yecreate/zaker/actions/workflows/tests.yml)

[بالعربي](#بالعربي)

**A focus timer with a cartoon cat called Tom.** He sits on your window, taps along when you type, and sends your distractions away with a long paw.

**[Try it in your browser](https://yecreate.github.io/zaker/)**: nothing to install, no account needed.

![The website: a 25-minute timer on the left, and Tom, a white cartoon cat, sitting on a notes window in front of a big round window.](docs/website.png)

## Where it works

| | What gets blocked | State |
|---|---|---|
| [Website](https://yecreate.github.io/zaker/) | Pretend apps on a pretend desktop. **It can't see or close your real ones** | Preview, ready to try |
| [Windows 10 and 11](docs/windows.md) | Real apps, by minimising them | Test version |
| [Linux Mint](desktop/README.md) | Real apps, by minimising them | Test version |
| [Android 8 and newer](android/README.md) | Real apps, by covering them | Test version |
| [Chrome and Firefox](extension/README.md) | Real websites, by closing the tab | Test version |

The test versions aren't released yet, so there is no download for them. When there is one, it will be under [Releases](https://github.com/yecreate/zaker/releases).

## What it does

- **Rounds:** focus and breaks follow each other, with a long break at the end. Choose 25/5, 50/10, 90/20 or your own numbers, and write what you are studying.
- **A cat who means it:** pet Tom, poke him, or bother him until he turns his back. You can also make your own cat, and share it as a short code.
- **Leaving early is hard on purpose:** hold for 10 seconds, wait 60, and lose your streak. The emergency exit always works at once.
- **Reasons to come back:** a streak, levels, outfits, achievements and a daily goal.
- **Notes and reminders:** a note that is always there, and reminders to study.
- **Together (optional account):** one timer on all your devices, and groups with invite links, a chat and shared files.
- **Yours:** six themes, in English and Egyptian Arabic.

[CHANGELOG.md](CHANGELOG.md) lists everything, by version.

![Tom taps his keyboard while a note is typed, glares when a chat app opens, closes it with a long paw, then enjoys being petted.](docs/tom.gif)

## Privacy

- No ads, no tracking, no analytics.
- Without an account, your sessions, notes, settings and cat stay on your device. Nothing is sent, unless you send a report about a problem.
- Tom knows that a key was pressed, never which one.

The details: [website, accounts and groups](https://yecreate.github.io/zaker/privacy.html), and [the apps for computers](docs/privacy.md).

## For developers

The website needs no build, only a local web server. For example with Python:

```
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
```

Then open http://127.0.0.1:8000/. The tests need Node.js 20 or newer: `npm test`.

| Folder | What is in it |
|---|---|
| `web/` | The website, and what every version shares: Tom, the timer and the cat maker |
| [`desktop/`](desktop/README.md) | The app for Windows and Linux |
| [`android/`](android/README.md) | The app for Android |
| [`extension/`](extension/README.md) | The browser extension |
| [`cloud/`](cloud/README.md) | Accounts, syncing and groups |
| `docs/` | [How it works, and why](docs/how-it-works.md), [the cat maker](docs/cat-maker.md), [where Tom can be touched](docs/touch-areas.md) |
| `tests/` | The tests |

## Licence

- **Code:** [MIT](LICENSE).
- **Tom:** an original drawing. His character, name, drawings and poses are not covered by MIT. All rights reserved, see [LICENSE-ART.md](LICENSE-ART.md).
- **Fonts:** [Inter](web/fonts/OFL-Inter.txt) and [Cairo](web/fonts/OFL-Cairo.txt), both under the SIL Open Font License.

by JoeLabs

<div dir="rtl" lang="ar">

## بالعربي

**مؤقت تركيز معاه قط كرتون اسمه توم.** بيقعد فوق الشباك، وبيدق على الكيبورد مع كل كتابة، وبيبعد المشتتات بإيده الطويلة.

**[تجربة ذاكر على المتصفح](https://yecreate.github.io/zaker/)**: من غير تسطيب ومن غير حساب.

### شغال على إيه؟

| | بيمنع إيه | الحالة |
|---|---|---|
| [الموقع](https://yecreate.github.io/zaker/) | برامج وهمية على سطح مكتب وهمي. **مش بيشوف ولا بيقفل البرامج الحقيقية** | تجربة جاهزة |
| [ويندوز 10 و11](docs/windows.md) | برامج حقيقية، وبيصغّرها | نسخة اختبار |
| [لينكس منت](desktop/README.md) | برامج حقيقية، وبيصغّرها | نسخة اختبار |
| [أندرويد 8 والأحدث](android/README.md) | برامج حقيقية، وبيغطيها | نسخة اختبار |
| [كروم وفايرفوكس](extension/README.md) | مواقع حقيقية، وبيقفل التاب | نسخة اختبار |

نسخ الاختبار لسه ما نزلتش، فمفيش تحميل ليها دلوقتي. أول ما تنزل هتبقى في [صفحة الإصدارات](https://github.com/yecreate/zaker/releases).

### بيعمل إيه؟

- **جولات:** تركيز وراحة ورا بعض، وراحة طويلة في الآخر. 25/5 أو 50/10 أو 90/20 أو أي أرقام تانية، مع اسم المادة.
- **قط بجد:** الطبطبة على توم، أو مضايقته لحد ما يدّي ضهره. وممكن تصميم قط جديد ومشاركته بكود قصير.
- **الخروج بدري صعب بالقصد:** ضغطة 10 ثواني، وبعدها انتظار 60 ثانية، والأيام المتتالية بتضيع. وخروج الطوارئ شغال فورًا دايمًا.
- **أسباب للرجوع كل يوم:** أيام متتالية، ومستويات، ولبس، وإنجازات، وهدف يومي.
- **ملاحظات وتذكيرات:** ملاحظة موجودة دايمًا، وتذكيرات بمواعيد المذاكرة.
- **مع بعض (بحساب اختياري):** مؤقت واحد على كل الأجهزة، وجروبات بلينك دعوة وشات وملفات.
- **على الذوق:** 6 أشكال، بالإنجليزي والمصري.

### الخصوصية

- من غير إعلانات ولا تتبّع ولا إحصائيات.
- من غير حساب، الجلسات والملاحظات والإعدادات والقط بيفضلوا على الجهاز. مفيش حاجة بتتبعت، إلا تقرير عن مشكلة بيتبعت بالاختيار.
- توم بيعرف إن فيه زرار اتداس، ومش بيعرف أنهي زرار.

التفاصيل: [صفحة الخصوصية](https://yecreate.github.io/zaker/privacy.html#ar).

### التشغيل والترخيص

أوامر التشغيل فوق في [For developers](#for-developers). الكود برخصة [MIT](LICENSE). وتوم (شخصيته واسمه ورسوماته وأوضاعه) مش داخل فيها، وكل حقوقه محفوظة: [LICENSE-ART.md](LICENSE-ART.md).

بواسطة JoeLabs

</div>
