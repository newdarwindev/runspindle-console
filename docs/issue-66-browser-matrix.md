# Issue #66 browser matrix evidence

## Reproduction and scope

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
