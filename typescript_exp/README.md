# warana.xyz — ASCII portfolio

React/TypeScript artwork website. Source is in `src/`; Vite builds `dist/`. The parent repository deploys `dist/` to GitHub Pages on `gh-pages`. Start with [AGENTS.md](AGENTS.md) for artwork/layout invariants and deployment conventions.

## Development and verification

Use Node 22.13+ in the 22.x series or Node 24 for local tests. Run `npm ci`, then `npm run dev` (port 3000). Pages have normal addresses, for example `/coffee` and `/coffee?photo=1`; old `/#/coffee` links forward to them. Use the project-root `.venv` for any Python work.

Design tests before changes. Run `npm test` and `npm run build`. On Node 25, supply an explicit local-storage file as described in AGENTS.md. For production browser checks, run `npm run preview -- --port 8000 --strictPort` and install the test engines once with `npx playwright install chromium firefox webkit`.

| Command | What it verifies |
| --- | --- |
| `npm run check:browsers` | Chromium, Firefox, WebKit; 1280×720 and 390×844; home, coffee ASCII/photo, camera photo; actual ASCII redraw cadence, gestures, warnings, errors and media/link geometry. |
| `npm run check:addresses` | Every page answers at its own address with its own share preview; old `#` links, page links, Back, reload, photo mode and new tabs work in three browser engines. `PREVIEW_URL` selects the preview or live site. |
| `npm run check:alignment` | Films and extra photos share the edges of the object in the main picture, or of the text where that is wider, read from screenshots at four widths in three browser engines. |
| `npm run check:viewport` | Chrome, Firefox and WebKit; landscape/portrait rotation, desktop width, animated characters at both side edges, no blank bar below the last row under pinch zoom or Safari page zoom, and the viewport opt-in required on notched iPhones. `PREVIEW_URL` selects the preview or live site. Headless engines do not reproduce physical iOS safe-area letterboxing. |
| `npm run check:touch` | System Chrome's trusted touch input, normal and 4× CPU slowdown; fling, touch-to-stop, video controls and photo exit. |
| `npm run check:peek` | Finger tracking, release/cancel/multi-touch cleanup, tap photo entry and desktop mouse peek. Uses trusted touch in Chrome and synthetic touch in Firefox/WebKit; `PREVIEW_URL` selects a local or deployed build. Captures are in `tmp/browser-verification/picture-peek/`. |
| `npm run check:updates` | Stale entry recovery, address/query preservation, reload-loop guard, unavailable-manifest fallback and recovery from removed lazy chunks in all three engines. |
| `npm run check:older-browsers` | Four routes with Object.fromEntries, Array.flatMap, Promise.allSettled and ResizeObserver absent. This is a synthetic API check, not physical legacy-device certification. |
| `npm run check:visuals` | Frozen, pixel-for-pixel before/after captures of seven routes at desktop, phone and tall widths. Requires an original production preview on port 8001 and the current one on 8000. |
| `npm run check:frames` | Every frame of ten scripted visits (fades, mouse, clicks, wheel, flings, links) in all three engines: characters, styling and link overlays must equal the reference build on 8001. A virtual clock gives both builds the same time and input. `PARITY_ENGINES`, `PARITY_ONLY`, `PARITY_BEFORE` and `PARITY_AFTER` narrow or redirect it. |
| `npm run profile:frames` | Frame rate and milliseconds per frame for script, layout, paint and raster at 6× CPU slowdown. `PROFILE_URL`, `PROFILE_THROTTLE` and `PROFILE_ONLY` select the build and scenarios. |
| `npm run profile:browsers` | Drawn frames per second and processor time per frame, painting included, in Chromium, WebKit and Firefox: the build on 8001 against the one on 8000. `PROFILE_ENGINES`, `PROFILE_ONLY`, `PROFILE_URLS` and `PROFILE_SECONDS` narrow or redirect it. |
| `npm run photos:resize -- [name]` | Not a check: makes the published `-web` WebP and PNG/JPEG versions of the project photos from the originals beside them. Needs macOS `sips` and `cwebp`. |
| `npm run videos:compress -- [name]` | Not a check: makes the published `-web` MP4 versions of the large project videos from the originals beside them. Needs `ffmpeg`. |

Browser results are written under ignored `tmp/browser-performance/`. `CHECK_URL`, `CHECK_LABEL` and `CHECK_ENGINES` configure `check:browsers`; its resume cache is tied to the build manifest. Keep the before build in `tmp/performance-before/` and serve it with `npm run preview -- --outDir tmp/performance-before --port 8001 --strictPort`. The older `profile:animation` CPU profiler remains useful; its page rAF count is not the renderer's actual redraw rate. The `safari:webkit` legacy innerHTML probe misses cached text-node updates.

Real Safari requires WebDriver remote automation to be enabled. WebKit tests cover the engine but do not establish physical iPhone or installed Safari behavior. Edge shares Chromium's engine; test installed Edge separately when available. Screenshots and geometry checks must accompany performance measurements: this site's appearance is part of the artwork.

## Scrolling and rendering

The fixed ASCII canvas uses virtual scrolling, so the browser cannot supply native document inertia. `useScrolling` tracks recent finger movement, computes release speed in pixels/ms and integrates an exponential decay over elapsed time. The same gesture travels the same distance at 30/60/120 Hz. Holds, cancellation, multi-touch, focus loss and touches on media controls stop momentum. Photo mode forwards all touch phases through the shared scroll controller, retaining the transparent shield and interactive video layering.

Wheel events already contain trackpad/OS inertia. Normalize their pixel/line/page units, but do not add another fling to each event. The renderer maintains a fractional 60 Hz deadline with a small clock tolerance, and pauses work when hidden. Do not change fonts, glyph maps, saved alignment, image assets or grid sizes as a performance shortcut.

The static generator and `npm run test:readable` also work on Node 18, the Pages build runtime. Run `npm test` locally on a supported Node version for the additional DOM, content, and navigation checks.

## Build compatibility and caching

Vite targets Chrome 64, Edge 79, Firefox 67 and Safari 12 syntax. This is the compilation baseline, not a claim that those old engines or every phone have been tested. Avoid APIs missing from that baseline in startup code. Project pages load lazily; Home stays eager. The generated Vite preloader uses Promise.allSettled independently of the syntax target; main.tsx loads its core-js polyfill before the application.

There is no service worker. The former browser-name allowlist classified all Android browsers and Firefox as unsupported and displayed a warning even from a fresh, current bundle. The application does not mount that warning.

GitHub Pages controls HTTP response headers; an HTML meta tag or `_headers` file cannot replace its cache policy. The October 2026 live homepage response had `Cache-Control: max-age=600`. Mutable CSVs explicitly revalidate with `cache: 'no-cache'`; fingerprinted scripts and artwork remain cacheable.

Each build emits `site-version.json` and embeds the same build ID into the client. Production checks freshness on entry/return to a visible tab (at most once per minute, no polling timer). A different version triggers a guarded refresh with a new query value, preserving the hash route. An old lazy route chunk removed by deployment triggers the same recovery. Missing manifests, offline requests and blocked session storage do not force repeated reloads. This mechanism takes effect after a visitor has loaded a build containing it; it cannot retroactively execute inside a previously downloaded older application.

## References

- [MDN: animation timestamps and refresh rates](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
- [MDN: touch-action and custom gesture ownership](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action)
- [Chrome: touch listeners and scrolling responsiveness](https://developer.chrome.com/blog/scrolling-intervention)
- [MDN: wheel delta units](https://developer.mozilla.org/en-US/docs/Web/API/WheelEvent/deltaMode)
- [Vite 6: production browser targets and API polyfills](https://v6.vite.dev/guide/build)
- [MDN: HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching) and [request cache modes](https://developer.mozilla.org/en-US/docs/Web/API/Request/cache)

### Text edition and agent access

The visual site's menu and controls remain unchanged. The original Warana
introduction and Approach lead into a separate Jan Zuiderveld section on
About. Both versions use `src/assets/artist-bio.txt` for Jan’s biography
and `src/assets/artist-profiles.json` for verified profile addresses.

The homepage contains a plain HTML fallback, with links and summaries for
all ten public works and ten essays. The document head points to the text
edition, Markdown index, author profile and guide. Each `/read/…/` page has a canonical
address, a Markdown copy and links back to the visual site. The same
public documents are served to people and crawlers.

- `src/assets/work-routes.json` maps visual routes to titles, slugs and public
  originals. `src/assets/works.json` holds short descriptions, credits, media
  paths relative to `src/assets`, subjects and alternative titles. Add new
  public works to the thematic index in `scripts/build-readable.mjs`.
- `src/assets/essays/index.json` sets reading order, descriptions, summaries
  and subjects. Store each essay beside it as `slug.txt`. Separate paragraphs
  with blank lines. Use `[[Coffee Machine]](/read/coffee-machine/)` for a work
  and `[[source title]](https://…)` for a reference. Work links generate the
  reverse links. Keep the generation credit with these essays.
- `src/assets/index-translations.json` contains the Dutch, German, French
  and Simplified Chinese introductions. Each index has its own URL, language
  switch and Markdown. Maintain one summary per work and essay, keyed by
  its full slug. Keep titles consistent with the exhibition records. The
  linked works and essays are in English. Only the indexes share `hreflang`.
- `src/assets/references.json` holds selected exhibition records, interviews,
  criticism and research. A `works` array links a record to one or more works.
  Use `presentations` or `awards` with `{ "year": "2024", "title": "Respirare" }`
  rows to link exact titles in the CSV tables to the same source. Where
  a title differs in the original table, supply `sourceTitle` and keep
  the verified title for the text edition. Use `additionalPresentations`
  on a work for a documented presentation outside the studio table.
  Include an `event` only with verified dates and a venue.
- `npm run dev` serves the same generated pages in memory. Refresh to see
  edits. `npm run build` writes the complete publication to `dist`, including
  `/read/catalog.json`, `/llms.txt`, `/llms-full.txt`, the sitemap and the
  public CV and thesis at their established addresses. Supply any crawler
  directives separately in `public/robots.txt`.
- Run `npm run test:readable` for dev and build checks. Use `npm run preview`
  and `npm run check:reading` for keyboard, pointer, touch and no-script tests
  with Playwright. Set `PREVIEW_URL` if the server is outside port 8000.
  Generated files, local reports, trace data and unpublished notes do not
  belong in the tracked public inputs.
