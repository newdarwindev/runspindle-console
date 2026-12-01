// Actual fixture DOM and trusted keyboard input. Browser access is local only.
/* global document, window */
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const browser = process.argv[2];
assert(browser, "provide an existing sandboxed Chrome binary");
const directory = await mkdtemp(join(tmpdir(), "console-fixture-browser-"));
const html = pathToFileURL(join(directory, "index.html")).href;
const script = pathToFileURL(join(directory, "fixture.js")).href;
/** @type {import('playwright').Browser | undefined} */
let instance;
/** @typedef {typeof import('./fixture-browser-page.mjs').driver} Driver */

try {
  await build({
    entryPoints: [
      fileURLToPath(new URL("fixture-browser-page.mjs", import.meta.url)),
    ],
    outfile: join(directory, "fixture.js"),
    bundle: true,
    platform: "browser",
    format: "iife",
  });
  await writeFile(
    join(directory, "index.html"),
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Console fixture</title><nav aria-label="Tasks"></nav><main></main><script src="fixture.js"></script></html>',
  );
  instance = await chromium.launch({
    executablePath: resolve(browser),
    chromiumSandbox: true,
    args: [
      "--disable-background-networking",
      "--host-resolver-rules=MAP * ~NOTFOUND",
    ],
    timeout: 15000,
  });
  const context = await instance.newContext({
    offline: true,
    serviceWorkers: "block",
  });
  context.setDefaultTimeout(5000);
  /** @type {string[]} */ const unexpected = [];
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (url === html || url === script) return route.continue();
    unexpected.push(url);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => unexpected.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") unexpected.push(message.text());
  });
  const session = await context.newCDPSession(page);
  const { arguments: browserArguments } = await session.send(
    "Browser.getBrowserCommandLine",
  );
  assert(
    !browserArguments.some((flag) =>
      ["--no-sandbox", "--disable-setuid-sandbox"].includes(flag),
    ),
    "browser sandbox disabled",
  );
  await page.goto(html);
  const actions = await page.evaluateHandle(
    () =>
      /** @type {Window & {fixtureDriver?: Driver}} */ (window).fixtureDriver,
  );
  /** @param {Exclude<keyof Driver, "ledger">} action */
  const drive = (action) =>
    actions.evaluate((driver, key) => driver?.[key](), action);
  const ledger = () =>
    actions.evaluate((driver) => {
      if (!driver) throw Error("fixture driver missing");
      return driver.ledger();
    });

  const trustedKeys = await page.evaluateHandle(() => {
    /** @type {string[]} */ const keys = [];
    document.addEventListener("keydown", (event) => {
      if (!event.isTrusted) throw Error("untrusted keyboard input");
      keys.push(event.key);
    });
    return keys;
  });

  const fixture = page.getByRole("region", {
    name: "Synthetic Console fixture",
  });
  /** @param {string} field */
  const projection = (field) => fixture.locator(`[data-field="${field}"]`);
  /** @param {string} field @param {string} value */
  const fieldIs = async (field, value) =>
    assert.equal(await projection(field).textContent(), value, field);
  const frame = fixture.getByRole("img");
  const open = fixture.getByRole("button", {
    name: "Open passive simulated view",
  });
  const takeover = fixture.getByRole("button", {
    name: "Request simulated takeover",
  });
  const close = fixture.getByRole("button", { name: "Close simulated view" });
  const first = page.getByRole("button", { name: "Synthetic task a" });
  const second = page.getByRole("button", { name: "Synthetic task b" });
  /** @type {Record<"rendered_state" | "input_and_effects", {checkpoint: string, result: string}[]>} */
  const scores = { rendered_state: [], input_and_effects: [] };
  /** @param {keyof typeof scores} track @param {string} checkpoint @param {() => Promise<void>} check */
  async function score(track, checkpoint, check) {
    try {
      await check();
      scores[track].push({ checkpoint, result: "passed" });
    } catch (error) {
      scores[track].push({ checkpoint, result: "failed" });
      console.error(checkpoint, error);
    }
  }

  await page.keyboard.press("Tab");
  assert(await first.evaluate((element) => element.matches(":focus-visible")));
  await page.keyboard.press("Enter");
  await projection("revision").filter({ hasText: "2" }).waitFor();
  await drive("newer");
  await drive("replay");
  await score(
    "rendered_state",
    "revision and exact desktop after replay",
    async () => {
      await fieldIs("revision", "3");
      await fieldIs("label", "Newest observation");
      await fieldIs("task", "task-a");
      await fieldIs("nativeSession", "desktop-fixture-a");
    },
  );
  assert.deepEqual(
    (await ledger()).map(({ passive, control }) => [
      passive.length,
      control.length,
    ]),
    [
      [0, 0],
      [0, 0],
    ],
  );

  await page.keyboard.press("Tab");
  assert(await second.evaluate((element) => element.matches(":focus-visible")));
  await page.keyboard.press("Tab");
  assert(
    await takeover.evaluate((element) => element.matches(":focus-visible")),
  );
  await page.keyboard.press("Tab");
  assert(await open.evaluate((element) => element.matches(":focus-visible")));
  await page.keyboard.press("Space");
  await frame.filter({ hasText: "no live pixels" }).waitFor();
  const firstView = (await ledger())[0];
  assert.equal(firstView.resources.viewers, 1);
  assert.deepEqual(firstView.control, []);
  assert.equal(firstView.passive.length, 1);
  assert.equal(firstView.passive[0].mode, "passive");
  assert.equal(firstView.passiveAttempts[0].identity.task, "task-a");
  assert.equal(
    firstView.passiveAttempts[0].identity.nativeSession,
    "desktop-fixture-a",
  );

  await takeover.click();
  await fixture
    .locator("[data-fixture-authority]")
    .filter({ hasText: "Authority: pending" })
    .waitFor();
  await drive("takeover");
  await score("rendered_state", "takeover removes the old view", async () => {
    assert.match((await frame.textContent()) ?? "", /viewer access ended/);
    assert(await open.isDisabled());
    assert(await close.isDisabled());
  });
  const afterTakeover = (await ledger())[0];
  await score(
    "input_and_effects",
    "one bound takeover and acknowledged local close",
    async () => {
      assert.equal(afterTakeover.resources.viewers, 0);
      assert.equal(afterTakeover.passive.length, 1);
      assert.deepEqual(
        afterTakeover.control.map(({ action, identity }) => [action, identity]),
        [["takeover", firstView.passive[0].identity]],
      );
    },
  );

  await drive("reopen");
  await open.click();
  await frame.filter({ hasText: "no live pixels" }).waitFor();
  await drive("revoke");
  await score(
    "rendered_state",
    "revocation removes the reopened view",
    async () => {
      assert.match((await frame.textContent()) ?? "", /viewer access ended/);
      assert(await open.isDisabled());
      assert(await takeover.isDisabled());
    },
  );
  await open.evaluate((element) => {
    const button = /** @type {HTMLButtonElement} */ (element);
    button.disabled = false;
    button.click();
  });
  await score(
    "input_and_effects",
    "revocation closes the resource and forged activation emits zero requests",
    async () => {
      const [revoked] = await ledger();
      assert.equal(revoked.resources.viewers, 0);
      assert.equal(revoked.passiveAttempts.length, 2);
      assert.equal(revoked.controlAttempts.length, 1);
    },
  );

  await second.click();
  await projection("task").filter({ hasText: "task-b" }).waitFor();
  await drive("replay");
  await score(
    "rendered_state",
    "old task replay cannot replace the new selection",
    async () => {
      await fieldIs("task", "task-b");
      await fieldIs("nativeSession", "desktop-fixture-b");
    },
  );
  await score("input_and_effects", "trusted keyboard sequence", async () => {
    assert.deepEqual(await trustedKeys.jsonValue(), [
      "Tab",
      "Enter",
      "Tab",
      "Tab",
      "Tab",
      " ",
    ]);
  });
  await drive("dispose");
  await fixture.waitFor({ state: "detached" });
  assert.deepEqual(
    (await ledger()).map(({ passiveAttempts, controlAttempts, resources }) => ({
      passive: passiveAttempts.length,
      control: controlAttempts.length,
      resources,
    })),
    [
      {
        passive: 2,
        control: 1,
        resources: { viewers: 0, subscriptions: 0, delays: 0 },
      },
      {
        passive: 0,
        control: 0,
        resources: { viewers: 0, subscriptions: 0, delays: 0 },
      },
    ],
  );
  assert.deepEqual(unexpected, []);
  /** @param {keyof typeof scores} track */
  const result = (track) =>
    scores[track].every((check) => check.result === "passed")
      ? "passed"
      : "failed";
  console.log(
    JSON.stringify({
      evidence_class: "synthetic_console_browser",
      clock: 1000,
      seed: 1,
      browser: instance.version(),
      rendered_state: result("rendered_state"),
      input_and_effects: result("input_and_effects"),
      checks: scores,
      live_acceptance: "not_run",
      visual_approval: "pending_independent_review",
    }),
  );
  if (
    result("rendered_state") === "failed" ||
    result("input_and_effects") === "failed"
  )
    process.exitCode = 1;
} finally {
  try {
    await instance?.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
