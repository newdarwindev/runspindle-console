import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { once } from "node:events";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createRevisionedSource } from "../src/revisioned-source.js";

const [python, worker, fixturePath, dir, ...cases] = process.argv.slice(2);
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
const { source, identity } = fixture;
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const keyPath = join(dir, "test-key.der");
writeFileSync(keyPath, privateKey.export({ type: "pkcs8", format: "der" }), {
  mode: 0o600,
  flag: "wx",
});
const descriptor = {
  source,
  identity,
  publicKey,
  evidenceClass: "synthetic_component",
};
/** @param {string|Buffer} bytes */
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
/** @param {any} payload */
const digest = (payload) => hash(JSON.stringify(payload));
/** @type {{source:string,task:string,revision:number,digest:string}[]} */
const expected = fixture.rows.map(
  (
    /** @type {{revision:number,observedAt:number,normalizedDigest:string}} */ {
      revision,
      observedAt,
      normalizedDigest,
    },
  ) => {
    const projection = {
      revision,
      observedAt,
      connection: "online",
      authority: "denied",
      evidenceClass: "synthetic_component",
      label: normalizedDigest,
      simulated: true,
      viewUrl: null,
    };
    const payload = {
      version: 1,
      kind: "record",
      source,
      identity,
      revision,
      projection,
    };
    return { source, task: identity.task, revision, digest: digest(payload) };
  },
);
/** @param {string} mode @param {string} path */
function run(mode, path) {
  return JSON.parse(
    execFileSync(python, [worker, mode, path, keyPath], {
      encoding: "utf8",
      timeout: 10000,
    }),
  );
}

/** @param {string} name */
async function scenario(name) {
  const db = join(dir, name + ".sqlite");
  let selected = db;
  /** @type {import("node:child_process").ChildProcessByStdio<import("node:stream").Writable, import("node:stream").Readable, null>} */
  let reader;
  /** @type {AsyncIterator<string>} */
  let lines;
  /** @type {Promise<any[]>} */
  let finished;
  /** @type {(number|undefined)[]} */
  const processes = [];
  /** @type {{challenge:string,afterRevision:number|null,head:number,digest:string}[]} */
  const opens = [];
  /** @type {{revision:number,digest:string}[]} */
  const snapshots = [];
  /** @type {{fromRevision:number,throughRevision:number,revisions:number[]}[]} */
  const ranges = [];
  /** @type {string[]} */
  const controls = [];
  const created = run("create", db);
  assert.deepEqual(run("observe", db), expected.slice(0, 1));
  /** @param {string} method @param {Record<string,unknown>} args */
  async function rpc(method, args) {
    reader.stdin.write(JSON.stringify({ method, args }) + "\n");
    const { value, done } = await lines.next();
    assert.equal(done, false, "unexpected producer exit");
    return JSON.parse(value);
  }
  const transport = new Proxy(
    {
      async open(/** @type {any} */ { identity, challenge, afterRevision }) {
        reader = spawn(python, [worker, "serve", selected, keyPath], {
          stdio: ["pipe", "pipe", "inherit"],
        });
        finished = once(reader, "close");
        const input = reader.stdin;
        processes.push(reader.pid);
        lines = createInterface({ input: reader.stdout })[
          Symbol.asyncIterator
        ]();
        const authorization = await rpc("open", {
          identity,
          challenge,
          afterRevision,
        });
        opens.push({
          challenge,
          afterRevision,
          head: authorization.payload.headRevision,
          digest: authorization.payload.headDigest,
        });
        return {
          authorization,
          close() {
            input.end();
          },
        };
      },
      async snapshot(/** @type {any} */ { identity }) {
        const record = await rpc("snapshot", { identity });
        snapshots.push({
          revision: record.payload.revision,
          digest: digest(record.payload),
        });
        return record;
      },
      async range(
        /** @type {any} */ { identity, fromRevision, throughRevision },
      ) {
        const entries = await rpc("range", {
          identity,
          fromRevision,
          throughRevision,
        });
        ranges.push({
          fromRevision,
          throughRevision,
          revisions: entries.map(
            (/** @type {any} */ entry) => entry.payload.revision,
          ),
        });
        return entries;
      },
    },
    {
      get(target, key) {
        if (Object.hasOwn(target, key)) return Reflect.get(target, key);
        return () => {
          controls.push(String(key));
          throw Error("unexpected transport call");
        };
      },
    },
  );
  const stream = createRevisionedSource({
    descriptor,
    transport,
    clock: () => 1900000001000,
  });
  const stopped = async () =>
    assert.deepEqual(await finished, [0, null], "producer cleanup");
  async function finishReader() {
    if (reader) {
      reader.stdin.end();
      await finished;
    }
  }
  try {
    assert.equal(await stream.connect(identity), true);
    assert.equal(stream.state().record.revision, 1);
    stream.disconnect();
    await stopped();
    const edited = run("edit", db);
    /** @type {typeof expected} */
    const rows = run("observe", db);
    assert.deepEqual(rows, expected);
    const gap = name === "gap";
    if (gap) {
      selected = join(dir, "gap-copy.sqlite");
      copyFileSync(db, selected);
      assert.deepEqual(run("omit-middle", selected), [rows[0], rows[2]]);
    }
    const connected = await stream.connect(identity);
    assert.equal(
      connected,
      !gap,
      gap ? "missing revision was accepted" : "contiguous replay refused",
    );
    assert.deepEqual(
      opens.map((o) => [o.afterRevision, o.head, o.digest]),
      [
        [null, 1, rows[0].digest],
        [1, 3, rows[2].digest],
      ],
    );
    assert.notEqual(opens[0].challenge, opens[1].challenge);
    assert.deepEqual(
      snapshots,
      [rows[0], rows[2]].map(({ revision, digest }) => ({ revision, digest })),
    );
    assert.deepEqual(ranges, [
      {
        fromRevision: 1,
        throughRevision: 3,
        revisions: gap ? [1, 3] : [1, 2, 3],
      },
    ]);
    let gapReason = null,
      retryCheckpoint = null;
    if (gap) {
      gapReason = stream.state().reason;
      assert.equal(gapReason, "gap");
      assert.deepEqual(stream.verifiedReplay(), []);
      await stopped();
      selected = db;
      assert.equal(await stream.connect(identity), true);
      retryCheckpoint = opens[2].afterRevision;
      assert.equal(retryCheckpoint, 1);
    }
    const trace = stream.verifiedReplay();
    assert.deepEqual(
      trace,
      rows.map(({ task, revision, digest }) => ({ task, revision, digest })),
    );
    const state = stream.state();
    assert.equal(state.status, "ready");
    assert.equal(state.record.revision, 3);
    assert.equal(state.record.observedAt, fixture.rows[2].observedAt);
    assert.equal(state.record.label, fixture.rows[2].normalizedDigest);
    assert.equal(state.canExecute, false);
    assert.deepEqual(controls, []);
    stream.dispose();
    await stopped();
    const pids = [created.pid, edited.pid, ...processes];
    assert.equal(new Set(pids).size, pids.length);
    return {
      name,
      writers: [created, edited],
      readers: processes,
      rows,
      opens,
      snapshots,
      ranges,
      verifiedReplay: trace,
      gapReason,
      retryCheckpoint,
      controlCalls: controls.length,
      observedAt: state.record.observedAt,
      readerCleanup: "confirmed",
    };
  } finally {
    stream.dispose();
    await finishReader();
  }
}
const results = [];
for (const name of cases) results.push(await scenario(name));
console.log(
  JSON.stringify({
    publicKeySha256: hash(publicKey.export({ format: "der", type: "spki" })),
    results,
  }),
);
