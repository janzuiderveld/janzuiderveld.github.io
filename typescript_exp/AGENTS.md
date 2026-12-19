# Repository Guidelines

## Core Experience
- This site is ASCII-first. Keep the primary UI on a monospaced character grid: titles, navigation, tables, illustrations, frames, and overlays should read as text art, not standard web widgets.
- Photorealistic media is a secondary layer. Current project pages expose it through `[[VISUALS]]` and `#/slug?photo=1`. Do not replace ASCII navigation or layout with conventional DOM UI unless explicitly asked.
- Support Chrome, Safari, Edge, Firefox and mobile browsers without a user-agent compatibility warning. The old `supportsPrimaryExperienceBrowser` allowlist excluded all Android browsers and Firefox; its warning was present even in the current bundle, so it was not evidence of stale deployment.
- Photo mode now depends on a transparent input shield inside `src/components/photorealistic/PhotorealisticLayer.tsx` to forward wheel/touch scrolling and click/tap exit while leaving video wrappers above it interactive. Keep that layering intact when changing photo mode.
- Forward complete photo touch gestures with `forwardTouchToScroll`; converting moves into wheels discards release velocity. `useScrolling` integrates velocity in pixels/ms with time-based decay, samples recent motion, cancels on multi-touch/cancel/blur/outside media touches, and reads current bounds/callbacks without restarting an active gesture. Native wheel events already contain trackpad inertia; do not add a second fling. Normalize wheel line/page units.
- When a photo-mode hero image looks missing below a video because the source PNG has large transparent margins, crop the rendered image content with `contentInsets` on the photo item. Do not move the saved `align` offsets or the wrapper bounds just to compensate for transparent padding in the asset.
- Transitions matter. The app uses white-in / white-out effects and route-entry animations; let the page settle before judging layout or capturing screenshots.
- Load white-in coordination now goes through `src/components/ascii-art2/autoWhiteIn.ts`. If you add another automatic white-in entry point, mark the current page as already handled before any async delay or remount boundary, or the intro can replay twice on dev remounts and other fast reload paths.
- `src/components/ascii-art2/hooks/useAnimation.ts` writes frames through `innerHTML` so link/span markup can stay active. Always HTML-escape plain generated characters before serialization; raw `&` sequences can parse as entities and make the visible ASCII field flicker or change length.
- Zoomed-out browser views make the ASCII grid much larger. Do not reparse the full frame HTML on every animation tick; reuse the `<pre>` text/link/span nodes and update their text values so the in-app browser does not flicker under zoom.
- At Chrome zoom levels below 100%, the link/text style map can briefly report empty while the visible frame is otherwise unchanged. Preserve the existing styled `<pre>` node structure only when the current frame still has the same text characters at those styled cells; otherwise stale link wrappers can display animated background glyphs such as `rjrjr` instead of `ABOUT`.
- `useAnimation` effects can restart while an already-queued animation frame is too late to cancel. Keep an effect-local active flag plus the per-`<pre>` writer token check before rendering or scheduling the next frame, or stale loops can keep writing older plain/styled frame structures into the current `<pre>`.
- Preserve the fractional 60 Hz render deadline with timestamp tolerance. Comparing rounded deltas directly to `1000 / 60`, or deliberately dropping every third scrolling frame, causes visible stutter. Test 60 Hz and high-refresh displays; skip hidden-tab work and retain existing glyph/DOM output.
- Same-size `resize` / `visualViewport.resize` events must be a no-op for `AsciiArtGenerator` size state. Creating a fresh `{ width, height }` object for unchanged dimensions invalidates text positioning, restarts animation, and can reintroduce low-zoom flicker.
- Keep `viewport-fit=cover` in `index.html`. Without it, iOS insets the whole viewport on notched phones in landscape and fills both side areas with the page's white background, where the ASCII animation cannot draw. Do not add safe-area padding to the full-screen ASCII layer; any future edge controls should handle their own safe-area insets. `npm run check:viewport` checks the opt-in plus actual edge animation and rotation in three engines; physical iOS browser chrome is not simulated by headless WebKit.
- Keep the frame DOM cache associated with the actual `<pre>` element, not only one hook effect ref. A restarted writer can otherwise lose the styled node structure and replace the same element with plain text before the next styled frame.
- Use one scroll-offset snapshot for link placement and character lookup inside a frame. Reading `scrollOffsetRef.current` again from the character calculator can wrap links around a different scroll row during inertia/layout correction.
- Keep link wrapping and text restoration tied to the same `textPositionCache` snapshot. Do not read live `linkPositionsRef.current` while rendering against an older text grid.
- The skip-copy fast path may copy neighboring animated background cells, but never across visible text/link cells. Recalculate exact characters for text/style cells and restore cached text characters before writing the frame when no white-in/whiteout overlay is active.
- Preserve the historical frame-cell stringification behavior. If the background character map returns `undefined`, the visible ASCII output should show the literal text `undefined`; do not serialize frame rows with `Array.join('')` or `?? ''` because those collapse undefined cells to empty space.

- The ASCII renderer counts trailing spaces when centering text. Give table rows equal widths to keep their columns aligned, and cap the last column at its longest displayed value so blank cells do not shift the visible table.

## Readable edition
- Check `git worktree list` and the current remote tree before editing the generator. A local checkout may predate `scripts/build-readable.mjs` even when its ASCII site looks current. Preserve work in other checkouts.
- The production website is built in `typescript_exp`. Use `npm run build` (includes the post-Vite text generation) and serve `dist` with `npm run preview`. Running Vite build alone omits the public text pages, homepage fallback, crawler files and sitemap. Test generated pages with `npm run test:readable` as well as Vitest.
- Vite’s default SPA fallback in both development and preview returns the ASCII app with a misleading 200 for missing text paths and PDFs. Use multipage routing at the server. Hash routes still reach `/`. Check that slashless reading URLs redirect to their canonical directory before resolving relative Markdown links. Serve the reading routes from the same generator in dev and production. Check the actual essay body and MIME type, and keep unknown /read/ routes as 404s. The text sources and work lists live in src/assets/essays, works.json, work-routes.json and references.json.
- The English index and its translations are the only parallel language editions. Keep `src/assets/index-translations.json` in sync by full public slug (including `essays/`). A missing or retired summary fails the build. Preserve the active-language label, explicit English destinations and reciprocal alternates. Test the switch and reading links without JavaScript at narrow widths. New index labels can wrap even when the page itself has no horizontal overflow.
- Run development tests with Node 22.13+ (22.x) or 24 LTS. The Pages job still builds with Node 18. Keep `npm run test:readable` and generation compatible with that runtime. The pinned Vitest and jsdom 29 require newer Node versions (`ERR_REQUIRE_ESM` on 18). DOM assertions belong in `scripts/readable.test.mjs` with `@vitest-environment node` so the generator resolves `import.meta.url` on disk, not as an HTTP asset URL.
- The Pages job publishes only `typescript_exp/dist`. A file tracked in the parent directory (e.g. `../docs/Jan_Thesis_MMu.pdf`) or in the Vite source root is not necessarily served. Check links against the actual build, and only copy individually approved public files. Never copy a parent directory or the entire repository into `dist`.
- Both About pages and external links use `/docs/jzuiderveld_CV.pdf`. Replace only `src/assets/Jan-Zuiderveld-CV.pdf` for a CV update. The build and dev server map that file to the stable address. The older parent docs copy is outside the deployment. Keep `public/BingSiteAuth.xml` at the site root for continuing Bing verification. The Pages workflow copies ../404.html after build, so that fallback must work without the hashed JS or CSS of a previous deployment.
- In the macOS Playwright WebKit build, use Option+Tab (`Alt+Tab`) for link focus. Chromium and Firefox use Tab. Revisited pages can report HTTP 304 in Firefox/WebKit, so assert 200 on an uncached request and verify the actual document on back/forward navigation. Use a project-local npm cache under ignored `tmp/browser-verification/` if the default cache reports root-owned files.
- Preserve the original ASCII menu, project controls and tab behaviour. Keep the public text edition discoverable through the normal HTML fallback, alternate links, sitemap and linked reading pages. Do not add Index, Essays, Read or focus-only shortcuts to the animated site. Serve the same HTML to every user agent.
- In About, keep the studio introduction and Approach together. Jan’s separate biography, between Approach and Selected Presentations, shares `src/assets/artist-bio.txt` with the text edition and feeds. With `centered: true`, the grid overrides the horizontal anchor and subtracts half the glyph width. A long microAscii heading can clip on a phone even where a shorter heading fits. Align to the preceding paragraph with `bottomLeft` and compensate for `BLOB_PADDING`. Check the scrolled frame at 320 and 390 px.
- Keep the artist’s public identity links in `src/assets/artist-profiles.json`. The old ASCII Scholar target used a placeholder. The verified URL in the original `../index_old.html` is shared by the ASCII contact, readable profile and Person metadata. Verify the destination as well as the visible label. For close contact links, tap the actual rendered glyphs using a DOM Range. Their expanded overlays overlap. On mobile WebKit the overlay offset can put an estimated tap for CV over Scholar.
- In `src/assets/references.json`, `presentations` and `awards` match the exact year and title in the corresponding public CSV after whitespace trimming. Use `sourceTitle` for the older CSV spelling when a source corrects the name. Keep one primary URL for each year/title pair. Duplicate event names span years with different works (e.g. PublicSpaces), and an award can share an exhibition title. The calendar uses `subtitle` and the presentation year or first dated year. Keep these records aligned when renaming entries.
- Keep stable public `/read/…/` routes separate from the visual hash routes. Some outside venues still link to legacy hashes such as `#coffee`. Personal Audio Guide intentionally uses a bare `#guide` hash even when reached as `#/guide`. Preserve the original hash for the ASCII and photo modes. Verify both links from each work in the text edition and browser Back. Never gate public copy on user agent or export private writing notes, unlisted projects or working files into discovery feeds.

## Local Serving And Verification
- Design regression tests before implementation changes, then run the relevant suite and the real browser path. Unit tests alone do not verify touch scrolling, photo-layer event forwarding, rendering cadence or deployment caching. Use the project-root `.venv` for any Python commands.
- The app is served locally at `http://localhost:3000/`. Do not assume Vite defaults to `5173`; `vite.config.ts` pins the dev server to `3000`.
- If port 3000 is occupied, Vite can start on 3001 while 3000 continues serving another worktree. Check the startup URL and verify the served CSV against this checkout before browser validation. Leave the other worktree's server running; use this server's actual port. The fixed HMR port 5176 can also collide across worktrees, so reload explicitly if HMR is unavailable.
- On Node 25 in the current Codex environment, Node exposes a broken built-in `localStorage` unless `--localstorage-file` receives a valid path. A plain full `npm test` can therefore fail every `PhotoModeScene` test with `window.localStorage.getItem is not a function`. Run the full suite with a fresh explicit file, for example `task_storage_path=$(mktemp -t codex-node-localstorage.XXXXXX) && NODE_OPTIONS="--localstorage-file=$task_storage_path" npm test`.
- Routing uses `HashRouter`, so test routes as `http://localhost:3000/#/…`.
- For phone testing over Tailscale, keep the preview on `127.0.0.1`, allow only the current tailnet DNS hostname through `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS`, and proxy it with Tailscale Serve. Inspect existing Serve configuration before changing it. On this Mac, HTTPS Serve on port 443 timed out while 8443 worked; verify the manifest and rendered page through the actual HTTPS URL before sharing it. Use Serve, not public Funnel, for a private phone preview.
- Always verify changes with Chrome DevTools MCP. When using the bundled MCP SDK from a standalone verification script, current versions register roots with `client.setRequestHandler("roots/list", handler)` rather than a schema object; register workspace roots so screenshot writes are permitted.
- Chrome DevTools MCP 1.12 requires an explicit `pageId` for navigation, evaluation, resizing, and screenshots. Read `list_pages` first and use its returned ID; do not assume the selected page is an implicit target.
- A fresh Chrome DevTools MCP process started with `--workspace` restricts screenshot output to that workspace root. Save captures under the project's `tmp/` directory; `/private/tmp` is rejected even when shell tools can write there.
- For repeatable animation/performance work, there is now a local harness at `npm run profile:animation`. It uses `puppeteer-core` against the system Chrome binary and writes screenshots to `tmp/animation-profiles/`.
- Safari-family automation helpers now exist:
  - `npm run safari:webkit` for Playwright WebKit
  - `npm run safari:real` for real Safari through `safaridriver`
  - `npm run safari:stp` for Safari Technology Preview through `safaridriver`
- Use `npm run check:browsers` to measure actual `<pre>` mutations in Chromium, Firefox and WebKit. Raw page rAF counts and the legacy `safari:webkit` innerHTML-only probe do not measure the renderer's cached text-node updates. See README for production-build, touch, cache-recovery and visual-parity checks.
- Picture peek follows a mouse/pen or a single finger in ASCII mode. Touch observers stay passive so scrolling/fling and quick-tap photo entry keep working; clear the peek on release, cancel, multi-touch, blur and hidden tabs. Prefer pointer types for mouse input and retain a guarded mouse fallback for older Safari to avoid synthetic mouse events leaving a stuck mobile peek.
- Finger peeks use the same fixed 680 px radius for activation and their final size, independent of finger distance or artwork bounds. Animate growth and release with a damped spring, retaining the last image until the clip closes; stop scheduling frames once closed. Keep spring state across reversals, avoid per-frame DOM measurements, and preserve the original mouse size. Track input and gesture start time in refs so finger movement does not restart growth.
- Photo entry is limited to the raw bounds of `asciiClickTargets` and the explicit VISUALS links. Never reuse the large peek radius or photo alignment offsets for tap-to-open, and do not pad the artwork click overlays into adjacent text/background.
- `textPositionCache.gridCols` includes horizontal overflow storage and is twice the visible grid width. Use character metrics for artwork hit overlays; dividing viewport width by that storage width halves and shifts the click area.
- During photo entry/exit, both layers use the same whole-row scroll offset; smooth pixel scrolling applies in full photo mode. Settle entry-centering commands before revealing the photo, then start both opacity fades in the same React commit. When low/high image URLs are identical, keep one unfiltered image mounted rather than swapping a blurred, enlarged copy on first entry. Warm the primary artwork with guarded `img.decode()` on load, avoiding eager decode of the whole offscreen gallery. Defer offscreen video startup until the entry fade finishes to keep provider and media setup out of that animation. `npm run check:transition` checks first/repeat entry, alignment, image reuse and artwork/VISUALS click boundaries in three browser engines.
- Browsers synthesize a click after a stationary hold. Suppress that one compatibility click when releasing a peek held at least 350 ms, while allowing fresh quick taps, keyboard activation and real mouse clicks. Verify stationary hold/release with trusted input, not only drags.
- Before measuring a peek in browser tests, wait for its first polygon frame. An active peek initially mounts with a zero-radius circle until its animation frame runs.
- `npm run check:peek` verifies that gesture lifecycle with trusted Chrome input and synthetic Firefox/WebKit touches. Offscreen ASCII hit overlays are culled, so use the aligned photo wrapper to locate a hero before scrolling it into view. Playwright mobile WebKit has no native wheel dispatch; use a synthetic wheel only for positioning during that test.
- In trusted-touch benchmarks, capture the release position inside `touchend`. A separate CDP evaluation between the last move and finger release can add over 80 ms at 4x CPU slowdown and falsely suppress momentum. For ASCII scroll measurements, use `data-scroll-y` rather than the first link's `top`: visible links are culled and the first link can change.
- Real Safari automation still needs one manual macOS step: `safaridriver --enable` (password prompt) and possibly `Develop > Allow Remote Automation` inside Safari.
- `xctrace` is present on the machine but not usable until full Xcode is selected; Command Line Tools alone are not enough.
- Minimum verification pass:
  - Desktop viewport around `1280x720`.
  - Tall/mobile viewport around `900x1600`.
  - When `?photo=1` centers on a supplemental video, also spot-check a shorter desktop height around `1280x600`; a frame that fits `720` headless can still feel clipped in a real browser window.
  - Wait about 1-2 seconds after navigation or reload so the renderer and intro effects finish.
- Prefer screenshots over accessibility text snapshots when validating visuals. The renderer collapses most of the experience into a giant ASCII field, so snapshots are often noisy while screenshots show the real result.
- The home page triggers a one-time intro ripple keyed by `sessionStorage.homeIntroRippleSeen`. For deterministic automation or screenshots, seed that key to `true` before loading `#/` or the synthetic center click can interfere with navigation and capture timing.
- At zoomed-out/tall homepage sizes, `HomePage` layout correction must run at most once per viewport/content generation. Repeatedly updating `initialScrollOffset` or `narrowShiftRows` from successive layout reports can make the page jump between title/about/project-stack positions even while the animation renderer itself is stable.
- Vimeo embeds can show a Chrome security restriction screen in headless verification runs. When that happens, still capture screenshots, but also verify wrapper behavior through DOM state such as `pointer-events`, scroll response, and route state.
- Project-page PDF exports use the `?pdf=1` query on a project route to hide the back / `[[VISUALS]]` controls and remove the hero ASCII block from the captured page. The PDF renderer keeps one full-page ASCII background/title/text capture, then overlays only the main image underneath it. It strips edge-connected white or transparent image backgrounds, derives a padded silhouette from the remaining subject, and erases the ASCII field behind that silhouette before drawing the cleaned image. Keep that erase pass cell-aligned to the character grid; blurred alpha masks look wrong next to the live site. The exporter evaluates wider capture viewports, but once the image clears a comfortable minimum size it should keep the smallest qualifying viewport so the exported letters stay as large as the website allows. For final image placement, do not measure the photo gap from the full padded text-blob tail alone; cap how much padded text clearance can push the image down, or tiny `gap` values will appear to do nothing. If a page has extra title-blob rows such as `title-callout` or `inline-photo-link`, place the injected `[link to web page]` below the lowest occupied title-area row instead of below `title` alone, or the export will overlap those lines. After the viewport-selection loop, reopen the route on a fresh page before taking the final capture; reusing the selection page can produce broken final frames on `#guide` / Personal Audio Guide. Do not run the image cleanup / silhouette extraction on the same page you plan to screenshot. Use the lightweight same-origin `public/pdf-processing-host.html` page for that work, and keep the real capture page in the foreground or use interval-based `waitForFunction` polling, because background-tab `requestAnimationFrame` polling can stall even when the ASCII DOM is already populated. `?pdf=1&pdfbg=1` still exists for background-only ASCII debugging. Generate single-page exports with `npm run render:project-pdf -- <slug>` and the fixed seven-page aggregate with `npm run render:project-pdf-collection`. The scripts write intermediates to `tmp/pdfs/` and final PDFs to `output/pdf/`.

## Chrome DevTools MCP Reset
1. Kill only the MCP server and the Chrome it launched:
   - `pkill -f chrome-devtools-mcp`
   - `pkill -f '/chrome-devtools-mcp/chrome-profile'`
   - if this Codex app session is using the persistent browser profile instead, also kill `pkill -f 'chrome-devtools-persistent'`
2. Clear stale locks:
   - `rm -f ~/.cache/chrome-devtools-mcp/chrome-profile/Singleton* 2>/dev/null || true`
   - for the persistent Codex Chrome profile, clear `rm -f ~/.codex/browser_profiles/chrome-devtools-persistent/Singleton* 2>/dev/null || true`
   - when running those cleanup commands from `zsh`, quote the glob or enable `nonomatch`; otherwise a missing `Singleton*` file aborts the command before `rm -f` runs
3. Start a fresh isolated session:
   - `npx chrome-devtools-mcp@latest --headless --isolated --viewport 1280x720 --logFile /tmp/mcp-devtools.log`
4. Also run a tall/mobile session when needed:
   - `npx chrome-devtools-mcp@latest --headless --isolated --viewport 900x1600 --logFile /tmp/mcp-devtools-mobile.log`
5. Load pages through hash routes:
   - Home: `http://localhost:3000/#/`
   - About: `http://localhost:3000/#/about`
   - Example project: `http://localhost:3000/#/coffee`
6. Wait briefly before taking screenshots so client rendering finishes.

### If MCP Says `Transport closed`
- Re-run the reset steps above first.
- A standalone Chrome DevTools MCP process must receive `--workspace=<absolute project root>` to save screenshots in the project; otherwise current versions reject file paths because no permitted workspace roots are configured.
- Use Node `>= 20.19.0`.
- Check `/tmp/mcp-devtools.log`.
- Confirm Chrome exists at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.

## Architecture And Route Map
- `src/main.tsx` is the real entry point. It initializes session white-in state and mounts `App` inside `HashRouter`.
- `src/index.tsx` is a legacy troubleshooting entry point, not the normal bootstrap. Do not update it instead of `src/main.tsx` by accident.
- `src/App.tsx` is the route registry. Current routes are:
  - `#/`
  - `#/up` (hidden route showing only the upcoming/ongoing blob)
  - `#/about`
  - `#/camera`
  - `#/biodiesellm`
  - `#/coffee`
  - `#/microwave`
  - `#/copy`
  - `#/fish`
  - `#/touching`
  - `#/lasers`
  - `#/shedrick`
  - `#/conversations-beyond-the-ordinary`
  - `#/presentations`
  - `#/vending`
  - `#/vending-demo`
  - `#guide` (the guide page is intentionally using a bare hash instead of `#/guide`)
  - `#/construction`
  - any unknown route redirects to `#/construction`
- `Touching Distance` and `Lasers` currently have direct route components and asset folders, but the homepage still links their labels to `#/construction` and their text files are placeholder copy. Treat them as incomplete public project pages unless the homepage/text has been updated.
- `src/components/ascii-art2/*` is the active renderer, layout engine, link-overlay system, and animation stack. Prefer extending it instead of reviving code from `src/components/.ascii-art` or any `*.bak` file.
- `src/components/ProjectPage.tsx` is the shared shell for most project pages. It handles the title, back link, `[[VISUALS]]` control, `?photo=1` media mode, and optional media blocks anchored around the hero art.
- Shared project titles use 88% of the character-grid width on narrow screens and coarse-pointer devices (including iPads), leaving side margins and wrapping at word boundaries. Mouse-driven desktop layouts and PDF exports retain their original width. Watch the media query for orientation/input changes; older Safari needs MediaQueryList.addListener.
- Supplemental image entry targets use `hero-video-image-<index>` (for example `hero-video-image-0`), while videos use `hero-video-<index>`. A nonexistent initial target can prevent photo mode from opening.
- `ProjectPage` can now stack supplemental photo-mode media above or below the main hero anchor through `photoImages` and `photoVideos`. Supplemental media can size itself relative to the hero anchor or to the full page width, so use that instead of hard-coding standalone DOM media for project pages.
- `ProjectPage` also supports `extraPhotoItems` plus `photoLayoutAugmenter` for pages that need custom photo-mode galleries while still using the shared route shell. Extend those hooks before rebuilding a page-local photo-mode implementation.
- Treat saved photo alignment data as a stable artwork-to-ASCII contract. Do not tweak a page's main `align` offsets just to rebalance supplemental videos or galleries; solve that with supplemental bounds, scroll targets, or media sizing instead.
- If photo mode needs a different hero-image centering on narrow/mobile viewports but the ASCII-page mapping is already correct, keep the saved `align` data unchanged and use `photoModeTransformResolver` for the photo-only override. Pair it with `photoLayoutAugmenter` when supplemental media also needs viewport-centered bounds.
- When a user provides corrected alignment coordinates for a project image, save them in `src/assets/<project>/align.ts` and freeze them in the page test immediately. Do not casually retune those saved mappings later while working on unrelated video/layout adjustments.
- If a photo-mode video only feels too high or too low on entry while its raw spacing relative to the image is already correct, fix that with `photoInitialScrollTargetId`, `photoInitialScrollAlignment`, and `photoInitialScrollPaddingRows` instead of moving the artwork or changing the raw media gap.
- `photoVideos` / `photoImages` are positioned from the hero's ASCII anchor bounds before the main photo alignment offsets and scaling are applied. If a page's aligned hero image extends far above or below that anchor, override the supplemental bounds with `photoLayoutAugmenter` and consider a custom `photoInitialScrollTargetId` so `?photo=1` opens on the intended media stack.
- `ProjectPage` / `PhotoModeScene` also support top-aligned supplemental-media entry through `photoInitialScrollAlignment='start'` plus `photoInitialScrollPaddingRows`. Use that for smaller video blocks that should open near the top of the viewport instead of being centered like a hero image.
- When centering `?photo=1` on a stack that puts video above the hero image, point `photoInitialScrollTargetId` at a synthetic entry bound that spans the video and only the top slice of the image. Centering on the full hero height can still leave the above-video frame just off-screen.
- If a page should enter photo mode focused on the video itself rather than the whole media stack, target the generated supplemental video anchor directly, for example `hero-video-0`, instead of centering on the hero image.
- When a `ProjectPage` stack puts a video above the hero image and does not need a custom focus bound, explicitly set `photoInitialScrollTargetId='hero-video-0'`, `photoInitialScrollAlignment='start'`, `photoInitialScrollPaddingRows={5}`, and `photoCenterOnEnter={true}`. Default hero-centering will often hide the lead video off-screen on entry.
- Photo-mode video playback is coordinated centrally in `src/components/photorealistic/PhotoModeScene.tsx`, `src/components/photorealistic/InteractiveEmbedFrame.tsx`, and `src/components/photorealistic/videoPlayback.ts`. Keep autoplay / mute behavior there instead of reintroducing page-local iframe hacks.
- File-backed photo-mode videos should still opt into `autoplay`, but the shared scene now forces restart, unmutes, and restores volume when photo mode becomes visible.
- Vimeo photo-mode embeds should use normal Vimeo player URLs and let the shared embed helper normalize autoplay query params while preserving any explicit `muted=` choice from the page config.
- The ASCII renderer floors scrolling to whole character rows. `PhotoModeScene` must use that same floored offset for ASCII-side photo reveals, alignment mode, and hover/click hit testing; full photo mode retains smooth pixel scrolling. Otherwise an apparently correct saved alignment drifts by up to one row after scrolling.
- Shared photorealistic peek geometry lives in `src/components/photorealistic/photoHitTest.ts`; photo entry uses the raw ASCII artwork bounds separately.
- `src/pages/CameraPage.tsx` now uses `ProjectPage` with custom supplemental photo items and layout augmentation. Keep camera-specific gallery behavior inside that shared-page config unless the shared photo-mode scene becomes insufficient.
- `src/components/photorealistic/*` powers the media layer used by project photo mode.
- `src/components/photorealistic/PhotoModeScene.tsx` has an ASCII-side alignment mode for the main hero image: press `A` on the ASCII page, use arrows to move, `=` / `-` to scale, `[` / `]` and `,` / `.` to stretch, `S` to save locally, `Shift+S` to copy the JSON, and `R` / `Esc` to reset or exit.

## Content And Assets
- BiodieseLLM is linked on the homepage immediately below Personal Audio Guide and above Vending Machine Organoid, and is served at `#/biodiesellm`. Its published Ars Electronica title is `B10d13$3L-LLM`; use `titleFontName="ascii"` because `blockAsciiDouble` drops digits and punctuation. Describe output through the printer. In the continuing question/output loop, a human selects previous outputs to inspire new questions that the little language models discuss; do not imply the human authors every question. Use “created in collaboration” in the website credit. The text asset contains the September 16, 2026 website revision, followed by the collaboration credit and the Creative Industries Fund NL / Grounding the Cloud funding acknowledgement. The original Ars Electronica wording and source URL are preserved in `src/assets/biodiesellm/sources.md`; do not label the revised site copy as verbatim festival text. Credits: Gökay Atabek, developed with Jan Zuiderveld and Ritsert Mans. The photo gallery uses Tom Mesic’s September 9, 2026 festival photographs; preserve the visible credits, source/license links and uncropped rendering. Photo provenance and library terms are in `src/assets/biodiesellm/sources.md`. The older prototype photo remains as an unused asset. BiodieseLLM’s ASCII hover uses a separately labeled AI-edited white-background image; `?photo=1` restores the documentary overview. Its 84-column raster-derived ASCII and hover contentInsets share the same crop, so keep them aligned when regenerating. Adaptation/publication rights are distinct from the originals’ licence; see sources.md.
- Most project pages are built from a bundle under `src/assets/<project>/`:
  - `<project>_ascii.txt`
  - `<project>_text.txt`
  - `align.ts`
  - `pictures/`
- Structured content is fetched from `public/*.csv`:
  - `upcoming_exhibitions.csv` for the homepage and hidden `#/up` upcoming-only page
  - `selected_presentations.csv`, `selected_awards.csv`, `selected_publications.csv` for `#/about`
  - `all_presentations.csv` for `#/presentations`
- When page media starts outside the repo, move or copy it into `src/assets/<project>/pictures/` or another project-owned path before embedding it. Do not wire website content directly to `Downloads`, absolute local filesystem paths, or other off-repo locations.
- The Vending Machine Organoid description comes from the sent Conflux email of 31 August 2026 (subject: `Invitation to participate at Conflux festival 2026: Tactics for Cultural Resistance`). Its two photos by Gaia D'Arrigo (Gaiadrr) are the installation and visitor images selected for the Mondriaan application, stored as `conflux_installation_Gaiadrr.jpg` and `conflux_visitor_Gaiadrr.jpg`. Keep photographer and collaborator credits with this content.
- Vending uses the approved GPT Image 2.5 white-background cutout (`vending-white-max.png`, 2304×3600) as its hero. Its 56×42 ASCII grid was sampled from the cabinet rectangle (x=118, y=472, width=2068, height=2579); bright flat tones are suppressed and dark details enhanced for contrast; matching `contentInsets` remove the source margins at render time, with identity alignment. Keep the hero bounds unchanged in the page layout augmenter so the ASCII reveal stays registered. Center/size only the supplemental video and the two original Gaia D'Arrigo gallery photos, preserving their natural aspect ratios and gaps. The shelf and collection/change tray outlines are traced in the ASCII after tonal conversion, since their low-contrast metal edges disappear under the contrast threshold. Use the asset-specific `photoAlignmentKey` (`vending-white-max`) to keep saved mappings for older photos from overriding this one. Generation prompt/settings are in `output/imagegen/vending-white-max.json`.
- If you change CSV schema or columns, update the matching parsers/formatters in `src/utils/*.ts` and keep fallback data in sync.
- Home and About both have fallback content in TypeScript so the pages still render if CSV fetches fail. Preserve that resilience unless the task explicitly removes it.
- Interactive controls are usually authored inside ASCII text with markdown-like link syntax. Prefer adding links inside rendered text instead of introducing standalone buttons.
- The default `blockAsciiDouble` title font does not contain digits or punctuation. Titles such as `B10d13$3LLM` must choose a font that supports those glyphs, such as `ascii`, or the unsupported characters disappear.

## Build, Preview, And Deployment
- `public/whatsapp-privacy.html` is an intentionally unlisted, standalone privacy/deletion notice for Codex Messaging Gateway. Keep it readable without JavaScript, authentication or hash routing so Meta can crawl the actual text. Do not add it to portfolio navigation unless requested. It uses system monospace styling, not the animated artwork renderer. Its deletion anchor is `#delete-data`. Keep disclosures aligned with the real plugin implementation; draft expiry is not file deletion, and local storage does not exclude OpenAI or webhook-network processing. The source-of-truth integration guide is `/Users/janzuiderveld/plugins/whatsapp-business/README.md` on Jan's Mac.
- Cloudflare rewrites public HTML email links and injects a decoding script. For crawler-readable privacy contacts, wrap each complete mailto anchor in `<!--email_off-->…<!--/email_off-->` and verify the deployed response contains literal mailto links. Cloudflare strips the `email_off` comments on delivery. For a live comparison, normalise only those comments in build HTML and still verify the literal mailto and link label. Compare Markdown verbatim and the fingerprinted entry script against the actual `gh-pages` build. Local build tests alone cannot detect edge rewriting.
- Keep the public WhatsApp privacy notice free of OpenAI/Codex names and AI-service terminology, as requested by Jan. Preserve the fuller notice and accurately describe external software processing, conversation retention and contact/deletion rights in plain terms; removing product names must not imply that all processing is local.
- `npm run dev` starts Vite on `http://localhost:3000/`.
- `npm run build` runs `tsc -b && vite build`.
- `npm run sync:presentations` adds missing rows from `public/upcoming_exhibitions.csv` to the matching year groups in `public/all_presentations.csv`. The sync is idempotent and `deploy.sh` runs it before every build; keep the upcoming location format as `Venue (City, country code)` so venue and location columns are derived correctly. Date ranges normally supply the presentation year; permanent or otherwise undated entries must set the optional `presentation_year` CSV column to a four-digit year.
- `tsconfig.app.json` should exclude `src/**/*.test.*` and `src/**/*.spec.*` so colocated Vitest files do not get compiled as production app source during `npm run build`.
- `npm run preview` serves the built app on port `8000`.
- `npm run render:project-pdf -- <slug>` opens `#/slug?pdf=1` in headless Chrome, captures a single frozen page frame with the live ASCII background plus title/text, cleans the main image down to its detected subject silhouette, erases a padded blob from the captured ASCII field behind that silhouette on character-cell boundaries, and prints the one-page PDF composition. Re-render the PDF to PNG with `pdftoppm -png` when checking final output.
- `vite.config.ts` uses `base: '/'` because deployment copies the build output into the parent repository root.
- GitHub Pages should serve the `gh-pages` branch at `/`. The `Build and Deploy` workflow builds `typescript_exp/dist` and publishes that compact output to `gh-pages` with `clean: true`; do not point Pages back at `main /`, because the tracked source repo is too large for the Pages artifact and the legacy Pages deployment can fail above the 1 GB limit.
- If `warana.xyz` still serves an old bundle after a push, check `gh run list`, `gh api repos/janzuiderveld/janzuiderveld.github.io/pages --jq '.source'`, and `gh api repos/janzuiderveld/janzuiderveld.github.io/pages/builds/latest`. If Pages is already pointed at `gh-pages`, trigger a rebuild with `gh api --method POST repos/janzuiderveld/janzuiderveld.github.io/pages/builds` and verify the public `index.html` references the current `assets/index-*.js`.
- Mutable CSVs use `fetch(..., { cache: 'no-cache' })` to revalidate; leave fingerprinted images/scripts cacheable. Pages HTML has a ten-minute cache lifetime in the October 2026 live check. The build emits `site-version.json`; production checks it without cache on entry and return to the tab, preserves the hash route when refreshing, and guards against reload loops. Keep that manifest and entry bundle from the same build. There is no service worker.
- Test removed lazy-chunk recovery with two actual builds, as `check:updates` does. WebKit may retain a failed module URL across reloads; returning 404 once and then re-serving the identical script URL does not model a deployment with new content hashes. Use a new route that has not already been imported so the failed network request is actually exercised.
- Project routes load lazily while Home remains eager. Vite targets Chrome 64, Edge 79, Firefox 67 and Safari 12 syntax; this is a compilation target, not certification on those historical engines. Avoid unguarded ES2019 APIs (`Object.fromEntries`, `Array.flatMap`) in the startup path. Vite's generated lazy-chunk preloader uses `Promise.allSettled` despite an older syntax target, so `main.tsx` imports its core-js polyfill before the app. `check:older-browsers` removes those APIs and ResizeObserver in a real Chromium session, but does not substitute for a physical old phone.
- `deploy.sh` publishes from the parent repo, not from `typescript_exp` alone. It:
  1. builds inside `typescript_exp`
  2. changes to the parent repo
  3. copies `typescript_exp/dist/*` into the parent repo root
  4. runs `git add .`
  5. creates a commit with the fixed message `auto-commit`
  6. pushes
- Because `deploy.sh` mutates the parent repo root, inspect `git status` carefully before running it. Do not assume it only touches this subdirectory.

## Editing Conventions
- Use TypeScript + functional React components with hooks.
- Keep route-visible changes registered in `src/App.tsx`.
- Preserve the monochrome, light-background ASCII aesthetic unless the task is explicitly about changing the visual system.
- Prefer adding new project pages through `ProjectPage`, including custom photo-mode compositions via `extraPhotoItems` and `photoLayoutAugmenter`, unless the shared scene genuinely cannot support the experience.
- Keep homepage scatter offsets deterministic. Re-randomizing the anchored work positions during render/layout recalculation can destabilize tall-viewport layout correction and leave the route stuck on its white loading layer.
- When you add or change a project page, verify both `#/slug` and `#/slug?photo=1`.
- ASCII layout is fragile. After edits, check:
  - link overlays still line up with visible text
  - anchored text blobs do not collide on desktop
  - mobile/tall views retain their intended layout without browser-name compatibility warnings
  - photorealistic mode enters and exits cleanly

ALWAYS UPDATE THIS FILE WHEN PROJECT GUIDELINES CHANGE, OR YOU LEARN NEW THINGS THAT SHOULD BE DOCUMENTED FOR FUTURE CONTRIBUTORS.

- Vending's existing `conflux_visitor_Gaiadrr.jpg` is the same original as the AI Magazine selection `02-visitor-monitor-Gaia-D-Arrigo.jpg` (gaia-03). Compare image hashes before adding selected photos to avoid duplicate gallery entries.
