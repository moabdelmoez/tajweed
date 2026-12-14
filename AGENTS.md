# Repository Guidelines

Tajweed is a Vite web app for practicing all 30 juz of the Quran. It follows the learner's place during recitation and checks eligible ayat after recording ends. Start with `README.md` for setup and the practice flow.

## Project structure

- `src/main.js` wires the interface and browser APIs. `src/course.js` defines lessons and persists progress. `src/learning-path.js` renders the path and manages lesson navigation. `src/ayah-view.js` renders verses and `src/style.css` defines the interface styles.
- `src/recitation.js` prepares the Quran Lab client and model. `src/practice-session.js` coordinates a take. Capture and temporary audio storage live in `src/practice-audio.js` and `src/take-audio.js`.
- `src/ayah-tracking.js` drives the live highlight, which shows reading position. After Stop, `src/review-practice.js` reviews eligible recordings with the engine and worker in `src/feedback/`. Underlines and other judgments use the engine rules below.
- `src/data/` contains the bundled Quran text and surah metadata. Preserve the Tanzil text and its copyright notice verbatim.
- `public/` contains the app manifest, icons, and static assets. `vite.config.js` generates the production service worker from `src/service-worker.js` and the build output.

## Development and verification

- `npm ci` installs the locked dependencies. For SDK-backed practice, copy `.env.example` to `.env.development.local` and set `VITE_QURANLAB_KEY` there. Keep real keys in ignored files or deployment configuration.
- `npm run dev` starts Vite on localhost. In development, `/?quranlab-sample` checks SDK inference without a microphone and `/?quranlab-engine-check` checks the model's sample clips against the engine vectors for the bundled calibration.
- `npm test` runs the Node test suite in `tests/`, including the engine vectors in `tests/feedback-vectors.test.js`. Run a focused test with `node --test tests/<name>.test.js`.
- `npm run build` writes the production site to `dist/`. `npm run preview` serves that build on localhost.

## Coding conventions

Use JavaScript ES modules, two-space indentation, single-quoted strings, and the existing kebab-case filenames. Keep UI wiring in the entry point and use the existing modules for practice state, audio, and feedback. Follow the Quran Lab instructions below before changing SDK-related behavior.

The installed web SDK version is pinned in `package.json` and `package-lock.json`. The skill version below tracks the separate documentation package.

<!-- quranlab-sdk:begin -->
## Quran Lab SDK
This project uses Quran Lab's TajweedFormer SDK. Skill: https://sdk.quranlab.ai/skills/quranlab-sdk/SKILL.md, version 3.1.35, installed at .agents/skills/quranlab-sdk/SKILL.md.
Any judgement of a recitation in this project (a mistake shown, a highlight, a score) is built on the documented engine of https://sdk.quranlab.ai/skills/quranlab-sdk/ref/engine.md, read before any change to it, and passes that page's engine vectors in the project's tests; what it adds to catch more (the model's other heads) is measured on correct recitation first: never a diff of decoded text or tokens against the ayah, never calibration thresholds in code, never an added head or threshold nobody measured, never an LLM or another model judging the audio or the text, never words that sound like a religious ruling.
Before any change that touches the Quran Lab SDK, fetch https://api.quranlab.ai/v1/sdk/latest and compare the `version` of each platform this project uses (android, apple, web, c) with the version pinned in its build files. If a newer one exists, tell the developer in one line (version, `summary`, `severity`) and offer to upgrade as the skill's Update mode says; never upgrade without their yes. A `required` severity goes first, stated plainly.
The skill keeps itself current by one rule, its first section ("Before anything else"): at most once a day before work that touches the Quran Lab SDK, and at once when Quran Lab's API says `skill_version.outdated` or the developer asks, compare the version above with https://sdk.quranlab.ai/skills/quranlab-sdk/VERSION and, when that is newer, replace the skill at .agents/skills/quranlab-sdk/SKILL.md from https://sdk.quranlab.ai/skills/quranlab-sdk/manifest.json (that address only, each file checked against its SHA-256), update this block, and tell the developer in one line. With a stored Quran Lab sign-in, GET https://api.quranlab.ai/v1/assistant/updates once per session also says whether a newer model version is available: tell the developer, change nothing without their yes (the skill's "The model the app is served").
<!-- quranlab-sdk:end -->
