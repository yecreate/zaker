# Zaker on Windows 10 and 11

[بالعربي](#بالعربي)

There are three ways to get it. They are the same app.

| | For | Good to know |
|---|---|---|
| `Zaker_…-setup.exe` | Windows 10, and Windows 11 with Smart App Control off | Installs for you only, without an administrator |
| `Zaker-portable.zip` | The same | Nothing to install. Unpack it anywhere and open `zaker.exe` |
| Microsoft Store, as **Zaker Focus** | Every PC, when it is there | Checked and signed by Microsoft |

## "Windows protected your PC"

The installer and the portable version aren't signed, because a certificate costs money every year. Windows can't say who
made them, so it shows "Unknown publisher". That doesn't mean it found something bad, and it doesn't mean the file is safe
either. So check first that the file is ours:

1. Download only from the releases of this repository.
2. Open PowerShell in the folder of the download and run `Get-FileHash .\Zaker*` .
3. Compare the long code with the one in `SHA256SUMS.txt` next to the download. If one character differs, delete the file.
4. If they are the same, open the file, then choose **More info** and **Run anyway**.

Some Windows 11 PCs have **Smart App Control**, which can block the app without a "Run anyway". Please don't switch that
protection off for Zaker. Use the Store version.

## Websites

To block websites too, add the [browser extension](../extension/README.md) to Chrome, Edge or Firefox. Open Zaker once, and
they find each other. If you move the portable version, open it once from its new place.

The Store version can't be found by browsers, because Windows keeps Store apps apart. The extension then works by itself,
with its own timer and a page with Tom instead of his paw.

## If something is wrong

- **Tom isn't there:** he hides over full-screen windows, and when you choose "Hide Tom" in the menu. The menu is the cat in the
  taskbar, maybe behind the small arrow.
- **An app isn't minimised:** programs that run as administrator don't listen to others, so Zaker leaves them alone. So does
  an app that uses the microphone, because it could be a call.
- **He doesn't type along in one program:** that one probably runs as administrator too.

## Removing it

Settings > Apps > Zaker > Uninstall. The installer offers to delete your history and settings too. The portable version
keeps them in `%APPDATA%\io.github.yecreate.zaker`, and its web engine keeps a folder with the same name in `%LOCALAPPDATA%`.
Browsers then still look for it, which does no harm.

<div dir="rtl" lang="ar">

## بالعربي

فيه 3 طرق لتشغيل ذاكر، والبرنامج هو هو:

- **ملف التسطيب** `Zaker_…-setup.exe`: لويندوز 10، وويندوز 11 لو Smart App Control مقفول.
- **النسخة المحمولة** `Zaker-portable.zip`: من غير تسطيب. فك الضغط وافتح `zaker.exe`.
- **متجر مايكروسوفت**، باسم **Zaker Focus**: لكل الأجهزة لما ينزل هناك، ومايكروسوفت هي اللي بتوقّع عليه.

### رسالة "Windows protected your PC"

الملفات مش متوقّعة لأن الشهادة بفلوس كل سنة، فويندوز بيقول "Unknown publisher". ده مش معناه إنه لقى حاجة وحشة، ومش معناه برضه إن الملف أمان. عشان كده التأكد الأول:

1. التحميل من صفحة الإصدارات بتاعة المشروع ده بس.
2. فتح PowerShell في فولدر التحميل وكتابة `Get-FileHash .\Zaker*`.
3. مقارنة الكود الطويل باللي في `SHA256SUMS.txt`. لو فيه حرف واحد مختلف، الملف يتمسح.
4. لو زي بعض: فتح الملف، وبعدها **More info** ثم **Run anyway**.

بعض أجهزة ويندوز 11 عليها **Smart App Control**، وده ممكن يمنع البرنامج خالص. بلاش قفل الحماية دي عشان ذاكر، ونسخة المتجر هي الحل.

### المواقع

لمنع المواقع كمان: [إضافة المتصفح](../extension/README.md) على كروم أو إيدج أو فايرفوكس. بعد فتح ذاكر مرة واحدة، بيلاقوا بعض لوحدهم.
نسخة المتجر ما بتوصلش للمتصفح، والإضافة ساعتها بتشتغل لوحدها.

### لو فيه مشكلة

- **توم مش ظاهر:** بيستخبى فوق أي شباك مالي الشاشة، أو لو اتخفى من القايمة. القايمة عند أيقونة القط جنب الساعة.
- **برنامج مش بيتصغّر:** البرامج اللي شغالة كمسؤول (administrator) مش بتسمع لبرامج تانية، واللي بيستخدم المايك بيفضل مفتوح عشان ممكن تكون مكالمة.

</div>
