# Quran Khadija

Quran Khadija (قرآن خديجة) is an Arabic web app for memorizing and reviewing the Quran with a parent. The home page opens the daily assignments from the 51-month برنامج بالقرآن نحيا plan. Each day of practice earns one piece of a gift puzzle.

![Arabic home screen with the daily assignments, gift puzzle and first month](docs/quran-khadija.png)

## Quick start

Use Node.js 22.12 or later, or Node.js 20.19+ in the 20.x series.

```sh
npm ci
npm run dev
```

Open the localhost address Vite prints. You can read the ayat, navigate lessons, and save your progress without a Quran Lab key.

To enable the recorder, copy [`.env.example`](.env.example) to `.env.development.local`, set `VITE_QURANLAB_KEY` to your development web key, and restart Vite. Use a key that allows your localhost origin. Keep the key in the Git-ignored file. First-time recorder setup needs an internet connection to obtain the model. [Quran Lab web SDK](https://sdk.quranlab.ai/go/npm-tajweedformer)

## Daily practice

1. Choose **ابدئي الحفظ** or tap an assignment. The reader opens with the specified ayat. The daily card also shows any connecting passage (**الربط**) and review (**المراجعة**). Tap a review that spans multiple surahs to choose one.
2. After practicing, choose **أتممتُ الحفظ**, **أتممتُ الربط** or **أتممتُ المراجعة**. Each passage saves separately on this device. A day counts toward the month once every passage is complete. Reopening on the same date keeps the completed day visible. After a break, the app resumes at the next unfinished assignment. Rest days have no required work.
3. The first passage marked as practiced each local calendar day earns one piece, including practice from **المصحف**. Drag the piece into place or choose **ضعي القطعة**. Open **هديّتي** to place saved pieces and see past gifts. Seven pieces reveal a gift. Days off retain earned pieces.
4. Choose **خطة الحفظ** to browse months and tap any day. **الرئيسية** returns to the saved position. **المصحف** opens free reading by juz and retains the original surah links. Previous practice dates, puzzle pieces and streaks carry over. The new plan starts with fresh assignment checkmarks because older saves only identify a surah.

### Plan source and corrections

[The monthly assignments](src/data/memorization-plan.json) follow the 51 tables in the supplied برنامج بالقرآن نحيا PDF. Each range lists the surah, first ayah and last ayah, inclusive. The first 50 months have 26 practice days each. Month 51 ends on day 15. The 1,313 assignments for new memorization cover surahs 114 through 2. Al-Fatiha is reviewed on the first day.

Three adjustments keep the readings in bounds and cover all 6,236 ayat with the opening review.

| Month and day | Printed memorization | App |
| --- | --- | --- |
| 9, day 3 | As-Saff 10–13 | 10–14, including the final ayah before Al-Mumtahana |
| 11, day 8 | Ar-Rahman 86–78 | 68–78, continuing after 67 |
| 40, day 16 | Al-A‘raf 117–126 | 117–133, filling the gap before 134 |

The schedule retains overlapping passages. A named surah with no range means the whole surah. A lone number means one ayah. A connection on the first day of a new surah refers to the preceding surah in the plan (At-Takathur on month 1 day 20 and Al-An‘am on month 43 day 6). Weekly blank rows are rest days. Multiple surahs in the review columns follow the plan’s descending order.

### Recording and feedback

Choose **جهّزي المسجّل** on first use, then **ابدئي التلاوة** and grant microphone access. The live highlight follows your position. Choose **أنهي التلاوة** to review eligible ayat or **إلغاء** to discard the take. Reading and saving practice work without recording.

Tajweed feedback assumes **حفص عن عاصم** for every recording. The feedback panel explains flagged sounds, and wavy underlines mark words to revisit. **لم يحدّد المسجّل أصواتًا للمراجعة** means the checks found nothing to flag. Automatic feedback can be wrong. A qualified teacher can help interpret the results.

Review requires a complete ayah with reliable boundaries. The tracker can follow joined ayat, partial ayat, and ayat with mid-ayah stops during a take. The app skips them during review. If one check times out, review continues with the next eligible ayah.

### Audio and sharing

The app replays eligible audio on-device and clears temporary audio storage after review. Long takes may use temporary browser storage. If that storage is unavailable, review is limited to audio held in memory.

**إعدادات مشاركة التسجيلات** lets you manage your Quran Lab sharing choice and previously shared recordings. When sharing is enabled, the app skips post-recording replay to avoid sharing the same audio again. The SDK's anonymous usage counts can include replay sessions.

## Develop and verify

- `npm test` runs the Node test suite, including the feedback engine vectors and the verbatim Quran text check.
- `npm run build` produces the static site and service worker in `dist/`. `npm run preview` serves that build locally.
- On the Vite dev server, open `/?quranlab-sample` to run a sample clip without a microphone. Open `/?quranlab-engine-check` to compare the served model's sample results with the vectors for the bundled calibration.

| Area | Entry points |
| --- | --- |
| Interface and lessons | [`src/main.js`](src/main.js), [`src/learning-path.js`](src/learning-path.js), [`src/course.js`](src/course.js) |
| Plan and puzzle | [Schedule](src/plan.js), [calendar and assignments](src/plan-view.js), [gift puzzle](src/gift-puzzle.js) |
| Recitation and review | [`src/recitation.js`](src/recitation.js), [`src/practice-session.js`](src/practice-session.js), [`src/feedback/`](src/feedback/) |
| Quran text and metadata | [`src/data/`](src/data/) |
| Static assets and offline cache | [`public/`](public/), [`src/service-worker.js`](src/service-worker.js), [`vite.config.js`](vite.config.js) |

### Deploy and install

Serve `dist/` over HTTPS. For recorder access, register the deployed origin in Quran Lab and set its production web key as `VITE_QURANLAB_KEY` at build time. For a local build that uses `.env.development.local`, run `npm run build -- --mode development` followed by `npm run preview`.

Use your browser's install action. On iPhone, open Quran Khadija in Safari, choose **Share** → **Add to Home Screen**, enable **Open as Web App**, and tap **Add**. [Apple's installation guide](https://support.apple.com/guide/iphone/iphea86e5236/ios)

After a successful online load of the built app, the service worker caches the interface and Quran text for offline reading. Recording and feedback also require the model to be available on the device.

## Credits and terms

- **Quran text.** The complete Uthmani text from the [Tanzil Project](https://tanzil.net/) is bundled verbatim with its copyright notice. Juz boundaries, surah names, and transliterations are from Tanzil Quran Metadata, © 2008–2009 Tanzil.info, CC BY. [Tanzil Uthmani text license](https://tanzil.net/docs/text_license) · [Tanzil Quran Metadata](https://tanzil.net/docs/quran_metadata)
- **Fonts.** Alexandria and Amiri Quran are distributed under the SIL Open Font License 1.1. [Alexandria license](public/fonts/alexandria-OFL.txt) · [Amiri Quran license](public/fonts/amiri-quran-OFL.txt) · [Hanken Grotesk license](public/fonts/hanken-grotesk-OFL.txt) · [Inter license](public/fonts/inter-OFL.txt)
- **Recitation SDK.** Quran Lab's TajweedFormer runs inference on the learner's device. Its terms prohibit charging for model-powered features, presenting output as a religious ruling, and training another model on the model or its outputs. [Quran Lab SDK and terms](https://sdk.quranlab.ai/go/npm-tajweedformer)
