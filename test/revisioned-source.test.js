import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { createRevisionedSource } from "../src/revisioned-source.js";

const identity = Object.freeze({
  task: "task-1",
  host: "host-1",
  workspace: "workspace-1",
  nativeSession: "session-1",
  browser: "browser-1",
  leaseEpoch: 7,
});
/** @param {number} revision */
const projection = (revision) => ({
  revision,
  observedAt: 100,
  connection: "online",
  authority: "denied",
  evidenceClass: "synthetic_component",
  label: `revision-${revision}`,
  simulated: true,
  viewUrl: null,
});

function fixture() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  /** @param {any} payload */
  const signed = (payload) => ({
    payload,
    signature: sign(
      null,
      Buffer.from(JSON.stringify(payload)),
      privateKey,
    ).toString("base64"),
  });
  /** @param {any} value */
  const digest = (value) =>
    createHash("sha256").update(JSON.stringify(value.payload)).digest("hex");
  const records = new Map();
  /** @param {number} revision */
  const entry = (revision) =>
    signed({
      version: 1,
      kind: "record",
      source: "synthetic-producer-1",
      identity,
      revision,
      projection: projection(revision),
    });
  records.set(1, entry(1));
  /** @type {any} */
  let active = null,
    opens = 0,
    closes = 0,
    ranges = 0,
    snapshots = 0;
  let revoked = false,
    wrongAdmission = false;
  /** @type {string[]} */
  const challenges = [];
  const transport = {
    /** @param {any} options */
    async open({ challenge, afterRevision, onRecord, onDisconnect, onError }) {
      opens++;
      challenges.push(challenge);
      active = { onRecord, onDisconnect, onError };
      const head = records.get(Math.max(...records.keys()));
      return {
        authorization: signed({
          version: 1,
          kind: "admission",
          source: "synthetic-producer-1",
          identity,
          challenge: wrongAdmission ? "wrong" : challenge,
          afterRevision,
          headRevision: head.payload.revision,
          headDigest: digest(head),
        }),
        close() {
          closes++;
          active = null;
        },
      };
    },
    async snapshot() {
      snapshots++;
      if (revoked) throw new Error("revoked");
      return records.get(Math.max(...records.keys()));
    },
    /** @param {{fromRevision:number,throughRevision:number}} bounds */
    async range({ fromRevision, throughRevision }) {
      ranges++;
      return Array.from(
        { length: throughRevision - fromRevision + 1 },
        (_, i) => records.get(fromRevision + i),
      ).filter(Boolean);
    },
  };
  const stream = createRevisionedSource({
    descriptor: {
      source: "synthetic-producer-1",
      identity,
      publicKey,
      evidenceClass: "synthetic_component",
    },
    transport,
    clock: () => 100,
  });
  return {
    stream,
    signed,
    digest,
    entry,
    records,
    transport,
    publicKey,
    send: (/** @type {any} */ value) => active?.onRecord(value),
    disconnect: () => active?.onDisconnect(),
    error: () => active?.onError(),
    revoke: () => {
      revoked = true;
    },
    badAdmission: () => {
      wrongAdmission = true;
    },
    challenges: () => [...challenges],
    counts: () => ({ opens, closes, ranges, snapshots }),
  };
}

test("signed source enters normal Stream subscription and reconciles every missed revision", async () => {
  const f = fixture();
  assert.equal(await f.stream.connect(identity), true);
  assert.equal(f.stream.state().record.revision, 1);
  f.records.set(2, f.entry(2));
  f.send(f.entry(2));
  assert.equal(f.stream.state().record.revision, 2);
  f.disconnect();
  f.records.set(3, f.entry(3));
  f.records.set(4, f.entry(4));
  assert.equal(await f.stream.connect(identity), true);
  assert.equal(f.stream.state().record.revision, 4);
  assert.equal(f.stream.state().record.gap, false);
  assert.deepEqual(f.counts(), {
    opens: 2,
    closes: 1,
    ranges: 1,
    snapshots: 2,
  });
  assert.notEqual(f.challenges()[0], f.challenges()[1]);
  assert.equal(f.stream.state().canExecute, false);
  f.stream.dispose();
  assert.equal(f.counts().closes, 2);
});

test("missing retained transition and live gap fail closed on reconnect", async () => {
  const f = fixture();
  assert.equal(await f.stream.connect(identity), true);
  f.disconnect();
  f.records.set(3, f.entry(3));
  assert.equal(await f.stream.connect(identity), false);
  assert.notEqual(f.stream.state().status, "ready");
  assert.equal(f.stream.state().reason, "gap");
  assert.deepEqual(f.stream.verifiedReplay(), []);
  assert.equal(f.counts().ranges, 1);
  f.stream.dispose();
  const live = fixture();
  assert.equal(await live.stream.connect(identity), true);
  live.send(live.entry(3));
  assert.notEqual(live.stream.state().status, "ready");
  live.stream.dispose();
});

test("wrong source, lease, evidence class, signature and fresh admission are rejected", async () => {
  for (const field of ["source", "identity", "evidenceClass", "signature"]) {
    const f = fixture();
    assert.equal(await f.stream.connect(identity), true);
    const forged = f.entry(2);
    if (field === "source") forged.payload.source = "other-source";
    if (field === "identity")
      forged.payload.identity = { ...identity, leaseEpoch: 8 };
    if (field === "evidenceClass")
      forged.payload.projection.evidenceClass = "live_acceptance";
    if (field === "signature")
      forged.signature = Buffer.alloc(64).toString("base64");
    f.send(forged);
    assert.notEqual(f.stream.state().status, "ready", field);
    f.stream.dispose();
  }
  const f = fixture();
  f.badAdmission();
  assert.equal(await f.stream.connect(identity), false);
  assert.equal(f.counts().opens, 1);
  assert.notEqual(f.stream.state().status, "ready");
  f.stream.dispose();
});

test("reconnect reauthorizes, rejects stale proof, and never promotes a forged head", async () => {
  const f = fixture();
  assert.equal(await f.stream.connect(identity), true);
  f.disconnect();
  f.badAdmission();
  assert.equal(await f.stream.connect(identity), false);
  assert.equal(f.counts().snapshots, 1);
  assert.notEqual(f.stream.state().status, "ready");
  assert.notEqual(f.challenges()[0], f.challenges()[1]);
  f.stream.dispose();
  const forged = fixture();
  assert.equal(await forged.stream.connect(identity), true);
  forged.disconnect();
  const bad = forged.entry(2);
  bad.payload.projection.label = "tampered";
  forged.records.set(2, bad);
  assert.equal(await forged.stream.connect(identity), false);
  assert.notEqual(forged.stream.state().status, "ready");
  forged.stream.dispose();
});

test("fresh admission cannot promote a reusable older signed head", async () => {
  const f = fixture();
  f.records.set(2, f.entry(2));
  const old = f.records.get(1);
  f.transport.snapshot = async () => old;
  assert.equal(await f.stream.connect(identity), false);
  assert.notEqual(f.stream.state().status, "ready");
  assert.equal(f.counts().ranges, 0);
  f.stream.dispose();
});

test("same revision with different valid signed bytes fails live and across reconnect", async () => {
  /** @param {ReturnType<typeof fixture>} f */
  const altered = (f) =>
    f.signed({
      ...f.entry(1).payload,
      projection: { ...projection(1), label: "replacement" },
    });
  const live = fixture();
  assert.equal(await live.stream.connect(identity), true);
  live.send(altered(live));
  assert.notEqual(live.stream.state().status, "ready");
  live.stream.dispose();
  const replay = fixture();
  assert.equal(await replay.stream.connect(identity), true);
  replay.disconnect();
  replay.records.set(1, altered(replay));
  assert.equal(await replay.stream.connect(identity), false);
  assert.equal(replay.counts().ranges, 1);
  assert.notEqual(replay.stream.state().status, "ready");
  replay.stream.dispose();
});

test("a transport cannot mutate a verified event while snapshot is pending", async () => {
  const f = fixture();
  /** @type {((value:any)=>void)|undefined} */
  let release;
  f.transport.snapshot = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const connecting = f.stream.connect(identity);
  await setImmediate();
  const event = f.entry(2);
  f.send(event);
  event.payload.projection.label = "mutated-after-callback";
  release?.(f.entry(1));
  assert.equal(await connecting, true);
  assert.equal(f.stream.state().record.revision, 2);
  assert.equal(f.stream.state().record.label, "revision-2");
  f.stream.dispose();
});

test("duplicate delivery is inert; bounded pending records reject overflow", async () => {
  const f = fixture();
  assert.equal(await f.stream.connect(identity), true);
  f.send(f.entry(1));
  assert.equal(f.stream.state().record.revision, 1);
  f.send(f.entry(2));
  f.send(f.entry(2));
  assert.equal(f.stream.state().record.revision, 2);
  f.stream.dispose();
  const pending = fixture();
  /** @type {((value:any)=>void)|undefined} */
  let release;
  pending.transport.snapshot = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const stream = createRevisionedSource({
    descriptor: {
      source: "synthetic-producer-1",
      identity,
      publicKey: pending.publicKey,
      evidenceClass: "synthetic_component",
    },
    transport: pending.transport,
    clock: () => 100,
    maxBuffered: 1,
  });
  const connecting = stream.connect(identity);
  await setImmediate();
  assert.equal(typeof release, "function");
  pending.send(pending.entry(2));
  pending.send(pending.entry(3));
  release?.(pending.entry(1));
  assert.equal(await connecting, false);
  assert.notEqual(stream.state().status, "ready");
  stream.dispose();
});

test("no descriptor, revoked source and wrong task make no control effects", async () => {
  const f = fixture();
  assert.throws(
    () => createRevisionedSource({ transport: f.transport, clock: () => 100 }),
    /unavailable/,
  );
  assert.equal(await f.stream.connect({ ...identity, task: "other" }), false);
  assert.equal(f.counts().opens, 0);
  f.stream.dispose();
  const revoked = fixture();
  assert.equal(await revoked.stream.connect(identity), true);
  revoked.disconnect();
  revoked.revoke();
  assert.equal(await revoked.stream.connect(identity), false);
  assert.notEqual(revoked.stream.state().status, "ready");
  revoked.stream.dispose();
});
