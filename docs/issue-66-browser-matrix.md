# Issue #66 browser matrix evidence

## Current task status and keyboard navigation

On the synthetic task page in `62b7d90952bdcbf44cbb144feca0489740eb149a`,
Back and Forward moved focus to the correct button. Orca omitted the ready
or stale status in all three original trials, two using Alt+Arrow and one
using dedicated history key events. The accessibility tree contained the
correct status in each case.

The current button now references the projection's polite status through
`aria-describedby`. Task changes clear the previous observation before moving
focus. Only the selected button has a status description. An unknown route
clears both descriptions. The visible task label and the distinction between
reported acceptance and delivery stay intact.

Use the browser commands below with fresh output and run
`node --test test/navigation*.test.js`. The 23 navigation tests include
two negative controls that share the description with an inactive task or
expose an old ready state at focus. Both changes failed their intended
assertions. All five browser layouts passed, including the existing clipping
and host substitution controls.

| Current input | SHA-256 |
| --- | --- |
| `src/navigation.js` | `4ac71ffe1ba80fa47ea3bfbcc597ee9a412ae11c83c67d6a89c9239c9e82c12e` |
| `ui/check-task-browser.cjs` | `91871005f8bece235f50f63f68279ad8fb924b5f0a3b5c863d437618361eb69f` |
| generated `tasks.js` | `26930245ed11ebd7bb4ae3b0f6c2898cc2e202d6d54882525796a81c9feb9159` |

The lockfile, task HTML and stylesheet have the same hashes as the original
matrix below. The intermediate focus check at `62b7d909` had SHA-256
`bb330d019d58bdfc5db07e65618224b718ba8444d95c6eff6ab697be9f4d36c0`.

### Separate screen-reader observation

A private X11 display and accessibility bus ran Orca 51.1, AT-SPI2 2.62.1,
Chromium 156.0.8078.47 and Speech Dispatcher 0.12.1 with only the dummy
output module. The session had private process, network and mount namespaces.
Host input, sound devices, display and audio sockets were absent. The test
recorded speech output requests and accessibility state without playing audio.

From the Observation scenarios link, Tab reached A and then B. Shift+Tab
returned to A. Tab and Space selected B. Repeated Enter left B selected.
Back announced A, its button role, current page and ready status. Forward
announced B, its button role, current page and stale status. All four
patched trials produced these status announcements. Both dedicated-key
trials were clear. One of two Alt+Arrow trials also produced a trailing
“U” during character navigation in Orca browse mode. The extra character
remains a review item. These observations cover a desktop synthetic
fixture only. They do not establish perceived speech quality.

A separate synthetic transport test delayed B's reply until Back selected A.
All five layouts kept A pending until its own reply. Ten candidate viewport
captures remain outside Git for review. The browser command below does not
run Orca, inject delayed replies or approve captures. Independent accessibility
review, visual baseline approval and authenticated replay remain open under
#66, #69 and #65.

## Original keyboard matrix

Based on Console `origin/main` at `e4479e9d6403ad30326987db2ceaf61c5550500d`.
With Node `v24.21.0`, UI lockfile Playwright `1.58.2`, and Debian Chromium
`156.0.8078.47`, run:

```sh
npm ci --prefix ui --ignore-scripts --no-audit --no-fund --cache /srv/builds/cargo/npm-runspindle-console-issue66-cache
node --test ui/shell.test.mjs
node ui/build.mjs /srv/builds/cargo/runspindle-console-issue66-build-20261207
node ui/check-task-browser.cjs /srv/builds/cargo/runspindle-console-issue66-build-20261207 /usr/bin/chromium
```

The run passed at 1440, 768, 390 and 320 CSS pixels and at native 200% desktop
zoom. The measured 200% case retained 1440 outer pixels, used 720 CSS pixels,
and reported DPR 2. The native mobile window measured 500 outer pixels (Chromium
minimum) while the CSS viewport measured 390 and 320 as requested. The check
verified keyboard focus on both task buttons, selected-task identity through
Back/Forward, unknown-route clearing, literal hostile text, and zero attempted
non-file requests or page errors. Both deliberate mutations failed at their
intended assertions: forced horizontal clipping and substituted host identity.
The UI shell suite passed 3 tests.

This is local browser evidence for the synthetic projection. It does not qualify
the live runtime or make a screen-reader claim. The harness does not capture
screenshots or compare against an approved visual baseline. Independent visual
baseline disposition, screen-reader review, and the independent keyboard/a11y
review requested by #66 remain pending; this issue stays open.

## Source and build digests

| Input | SHA-256 |
| --- | --- |
| `ui/check-task-browser.cjs` | `626f0e7c9fa8f6b71e8f60874112e4ad0615e3c1e90b3dc210b1f57ca379954c` |
| `ui/package-lock.json` | `f36b50ed68610fcf49f1363569acc468cd9d1f88d4d3c068dd6fdcc29914aa51` |
| generated `tasks.js` | `8fae124f3f5cdf408effe78ac5df6134af045af4e4ca44b4be6e2092c8080a24` |
| generated `tasks.html` | `142af07384afe99de568f893c794fa78284944e2804a9f1c242e0fa8920957fb` |
| generated `style.css` | `7989a6321b71e47b99db6303a89d853f09f5b6365b43cd59825441b40df790c2` |
