/* global document, window */
import { createFakeConsoleServer } from "../fixtures/console-ui/fake-server.js";
import { consoleTaskCatalog } from "../fixtures/console-ui/scenarios.js";
import { createFixtureConsole } from "../src/fixture-console.js";

const clock = () => 1000;
const root = document.querySelector("main");
const tasks = document.querySelector("nav");
if (!root || !tasks) throw Error("missing fixture workspace");
const consoleUi = createFixtureConsole(root, { clock });
const [first, second] = consoleTaskCatalog.map(({ identity, label, key }) => {
  const server = createFakeConsoleServer({
    clock,
    identity: { ...identity, nativeSession: `desktop-fixture-${key}` },
  });
  /** @type {Parameters<typeof server.openPassive>[0][]} */ const passiveAttempts =
    [];
  /** @type {Parameters<typeof server.control>[0][]} */ const controlAttempts =
    [];
  /** @type {typeof server} */
  const adapter = {
    ...server,
    openPassive(request, options) {
      passiveAttempts.push(request);
      return server.openPassive(request, options);
    },
    control(request, options) {
      controlAttempts.push(request);
      return server.control(request, options);
    },
  };
  const button = document.createElement("button");
  button.textContent = label;
  button.addEventListener("click", () => void consoleUi.select(adapter));
  tasks.append(button);
  return { server, passiveAttempts, controlAttempts };
});

const earlier = first.server.emit({ label: "Earlier observation" });
const driver = {
  newer() {
    first.server.emit({ label: "Newest observation" });
  },
  replay() {
    first.server.replay(earlier);
  },
  takeover() {
    first.server.decide("human");
    first.server.setViewer("unauthorized");
    first.server.emit({ authority: "human", viewUrl: null });
  },
  reopen() {
    first.server.decide("agent");
    first.server.setViewer("simulated");
    first.server.emit({
      authority: "agent",
      viewUrl: "https://viewer.invalid/passive",
    });
  },
  revoke() {
    first.server.decide("unknown");
    first.server.setViewer("unauthorized");
    first.server.emit({ authority: "unknown", viewUrl: null });
  },
  ledger() {
    return [first, second].map(
      ({ server, passiveAttempts, controlAttempts }) => ({
        passive: server.passiveCalls,
        control: server.calls,
        passiveAttempts,
        controlAttempts,
        resources: server.resources,
      }),
    );
  },
  dispose() {
    consoleUi.dispose();
    first.server.dispose();
    second.server.dispose();
  },
};
Object.defineProperty(window, "fixtureDriver", { value: driver });
export { driver };
