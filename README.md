# Tajweed

Tajweed is a web app for practicing Quran recitation across Juz 28–30. It follows your place as you recite. After you stop, it can mark sounds to review in eligible ayat. Lessons, practice progress, and streaks are available on the learning path.

![Tajweed practice screen showing the first ayah of Al-Mulk, with ayah navigation and recorder controls](docs/tajweed-practice.png)

## Quick start

Use Node.js 22.12 or later, or Node.js 20.19+ in the 20.x series.

```sh
npm ci
npm run dev
```

Open the localhost address Vite prints. You can read the ayat, navigate lessons, and save your progress without a Quran Lab key.

To enable the recorder, copy [`.env.example`](.env.example) to `.env.development.local`, set `VITE_QURANLAB_KEY` to your development web key, and restart Vite. Use a key that allows your localhost origin. Keep the key in the Git-ignored file. First-time recorder setup needs an internet connection to obtain the model. [Quran Lab web SDK](https://sdk.quranlab.ai/go/npm-tajweedformer)

## Practice and feedback

1. Open a lesson and choose a starting ayah. The reading controls let you move through the surah at your own pace.
2. Choose **Set up recorder** on first use, then **Start reciting** and grant microphone access. The live highlight follows your position and advances when it recognizes the next ayah.
3. Choose **Stop reciting** to review eligible ayat, or **Cancel** to discard the local take. Choose **Mark as practiced** to save the lesson to your progress on this device.

Select **Hafs ‘an ‘Asim** to receive Tajweed feedback. You can practice with other readings. The feedback panel explains flagged sounds, and wavy underlines mark words to revisit. **No sounds marked for review** means the checks found nothing to flag. Automatic feedback can be wrong. A qualified teacher can help you interpret the results.

Review requires a complete ayah with reliable boundaries. The tracker can follow joined ayat, partial ayat, and ayat with mid-ayah stops during a take. The app skips them during review. If one check times out, review continues with the next eligible ayah.

### Audio and sharing

The app replays eligible audio on-device and clears temporary audio storage after review. Long takes may use temporary browser storage. If that storage is unavailable, review is limited to audio held in memory.

**Recording sharing settings** lets you manage your Quran Lab sharing choice and previously shared recordings. When sharing is enabled, the app skips post-recording replay to avoid sharing the same audio again. The SDK's anonymous usage counts can include replay sessions.

## Develop and verify

- `npm test` runs the Node test suite, including the feedback engine vectors and the verbatim Quran text check.
- `npm run build` produces the static site and service worker in `dist/`. `npm run preview` serves that build locally.
- On the Vite dev server, open `/?quranlab-sample` to run a sample clip without a microphone. Open `/?quranlab-engine-check` to compare the served model's sample results with the vectors for the bundled calibration.

| Area | Entry points |
| --- | --- |
| Interface and lessons | [`src/main.js`](src/main.js), [`src/learning-path.js`](src/learning-path.js), [`src/course.js`](src/course.js) |
| Recitation and review | [`src/recitation.js`](src/recitation.js), [`src/practice-session.js`](src/practice-session.js), [`src/feedback/`](src/feedback/) |
| Quran text and metadata | [`src/data/`](src/data/) |
| Static assets and offline cache | [`public/`](public/), [`src/service-worker.js`](src/service-worker.js), [`vite.config.js`](vite.config.js) |

### Deploy and install

Serve `dist/` over HTTPS. For recorder access, register the deployed origin in Quran Lab and set its production web key as `VITE_QURANLAB_KEY` at build time. For a local build that uses `.env.development.local`, run `npm run build -- --mode development` followed by `npm run preview`.

Use your browser's install action. On iPhone, open Tajweed in Safari, choose **Share** → **Add to Home Screen**, enable **Open as Web App**, and tap **Add**. [Apple's installation guide](https://support.apple.com/guide/iphone/iphea86e5236/ios)

After a successful online load of the built app, the service worker caches the interface and Quran text for offline reading. Recording and feedback also require the model to be available on the device.

## Credits and terms

- **Quran text.** The Juz 28–30 subset is reproduced verbatim with its copyright notice. The complete source is included for verification. Surah names and transliterations are from Tanzil Quran Metadata, © 2008–2009 Tanzil.info, CC BY. [Tanzil Uthmani text license](https://tanzil.net/docs/text_license) · [Tanzil Quran Metadata](https://tanzil.net/docs/quran_metadata)
- **Fonts.** Hanken Grotesk and Inter are distributed under the SIL Open Font License 1.1. [Hanken Grotesk license](public/fonts/hanken-grotesk-OFL.txt) · [Inter license](public/fonts/inter-OFL.txt)
- **Recitation SDK.** Quran Lab's TajweedFormer runs inference on the learner's device. Its terms prohibit charging for model-powered features, presenting output as a religious ruling, and training another model on the model or its outputs. [Quran Lab SDK and terms](https://sdk.quranlab.ai/go/npm-tajweedformer)
