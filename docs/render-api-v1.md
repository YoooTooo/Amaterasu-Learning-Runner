# Quiz Race Render API v1

`quiz-race.html` is a separate, deterministic video-rendering entry point. It does not initialize Solo Mode, WebRTC, co-op hearts, or the multiplayer adapter. The canvas backing size is always 1080 × 1920 and shows Amaterasu and Zora in two lanes.

## Start locally

From the repository root:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000/quiz-race.html`. For Playwright-controlled time, use `http://localhost:8000/quiz-race.html?manual=1`. A hosted scenario may be passed as `?manual=1&scenario=/examples/quiz-race-comeback.json`.

## Scenario JSON

The schema is intentionally closed at the behavior level for v1; consumers should only rely on these fields:

| Field | Type | Required | Meaning |
|---|---|---:|---|
| `version` | `1` | yes | Scenario schema version. |
| `seed` | string or uint32 | yes | Deterministic obstacle/event seed. |
| `winner` | `amaterasu` or `zora` | yes | Guaranteed winner. |
| `pattern` | `escape`, `comeback`, or `close` | yes | Lead profile: front-running, reversal, or photo finish. |
| `durationMs` | number | yes | 3,000–120,000 ms. The race finishes no later than this. |
| `title` | string | no | Header/question text. |
| `answer` | string | no | Large kana/answer text. |
| `stage` | integer | no | Visual/BGM stage number, clamped to 1–8. |

See [`examples/quiz-race-comeback.json`](../examples/quiz-race-comeback.json).

## Browser API

After navigation, `window.KamiQuizRaceRender` exposes:

```js
const api = await page.evaluateHandle(() => window.KamiQuizRaceRender);

await page.evaluate(async scenario => {
  const api = window.KamiQuizRaceRender;
  await api.loadScenario(scenario);       // object or same-origin JSON URL
  await api.whenAssetsReady();            // sprite/background decode complete
  await api.initialize();                 // resets seed, racers, events and frame 0
}, scenario);

for (let frame = 0; frame < 60 * 20; frame++) {
  const state = await page.evaluate(() => window.KamiQuizRaceRender.step(1000 / 60));
  // page.screenshot(...) or capture the #race canvas here
  if (state.finished) break;
}

const result = await page.evaluate(() => ({
  state: window.KamiQuizRaceRender.getState(),
  finished: window.KamiQuizRaceRender.isFinished(),
  audio: window.KamiQuizRaceRender.drainAudioEvents(),
}));
```

Methods:

- `loadScenario(objectOrUrl)`: validates and stores a scenario.
- `whenAssetsReady()`: resolves after the required current assets decode.
- `initialize()`: creates a fresh seeded simulation and draws frame zero.
- `step(deltaMs)`: advances only by caller-supplied time (0–1000 ms), renders, and returns state.
- `render()`: redraws without advancing time.
- `getState()`: returns a detached JSON snapshot including racers, obstacles, collisions, frame and finish state.
- `isFinished()`: returns the terminal flag.
- `drainAudioEvents()`: returns and clears logical `bgm`, `jump`, `land`, `hit`, `start`, and `finish` events. The content engine may mix actual audio separately.

The manual API does not read wall-clock time. Internally, each `step` is split into 1/60-second-or-smaller simulation ticks. With the same API version, scenario, seed, and ordered calls, state and events are reproducible. A v1 scenario never allows the non-selected racer to win.

## Shared result images and sharing

`@kami-nihongo/share-engine` defines the common contract for all three games. `createResultPng()` accepts a game name, brand, URL, and arbitrary statistics (best score, accuracy, combo, distance, etc.); `shareResult()` prefers Web Share with the PNG and falls back to copying text plus URL; `downloadPng()` and `copyGameUrl()` provide explicit fallback actions. Existing game screens can adopt this package incrementally without changing Solo behavior in this release.

## Current limitations

- Quiz Race v1 uses stage 1 imagery for the video canvas; `stage` already appears in deterministic state/audio metadata for later stage-specific asset selection.
- Audio is emitted as an event timeline rather than decoded/mixed into a video.
- Character animation shares production sprite assets, but the Solo monolith's renderer/physics has not been extracted; doing that now would put existing gameplay at unnecessary regression risk.
