// Trusted descriptor, untrusted signed records. No producer or network transport is installed.
import { createPublicKey, randomBytes, verify } from "node:crypto";
import { createStreamProjection } from "./stream.js";

/** @param {unknown} value */
const token = (value) =>
  typeof value === "string" &&
  /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
/** @param {any} left @param {any} right */
const same = (left, right) => {
  if (!left || !right || typeof left !== "object" || typeof right !== "object")
    return false;
  const keys = Object.keys(left).sort();
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) =>
        Object.hasOwn(right, key) &&
        JSON.stringify(left[key]) === JSON.stringify(right[key]),
    )
  );
};

/**
 * The trusted composition root supplies `descriptor` and `transport`. A transport
 * retains every revision for `range`; its responses and callbacks are untrusted.
 * Signatures cover the exact JSON payload bytes in this versioned local contract.
 * @param {{descriptor?:any,transport?:any,clock:()=>number,maxBuffered?:number}} options
 */
export function createRevisionedSource({
  descriptor,
  transport,
  clock,
  maxBuffered = 64,
}) {
  if (!descriptor || !transport || typeof clock !== "function")
    throw new TypeError("revisioned source unavailable");
  const { source, identity, publicKey, evidenceClass } = descriptor;
  if (
    !token(source) ||
    ![
      "synthetic_component",
      "isolated_integration",
      "live_acceptance",
    ].includes(evidenceClass) ||
    !identity ||
    !["task", "host", "workspace", "nativeSession", "browser"].every((key) =>
      token(identity[key]),
    ) ||
    !Number.isSafeInteger(identity.leaseEpoch) ||
    identity.leaseEpoch < 1 ||
    typeof transport.open !== "function" ||
    typeof transport.snapshot !== "function" ||
    typeof transport.range !== "function" ||
    !Number.isSafeInteger(maxBuffered) ||
    maxBuffered < 1 ||
    maxBuffered > 256
  )
    throw new TypeError("invalid revisioned source descriptor");
  const selected = Object.freeze({ ...identity });
  const key =
    publicKey?.type === "public" ? publicKey : createPublicKey(publicKey);
  if (key.asymmetricKeyType !== "ed25519")
    throw new TypeError("invalid source key");
  /** @type {any} */
  let current = null;
  /** @type {number|null} */
  let lastAccepted = null;
  function remember() {
    const revision = stream.state().record?.revision;
    if (
      Number.isSafeInteger(revision) &&
      (lastAccepted === null || revision > lastAccepted)
    )
      lastAccepted = revision;
  }
  /** @param {string} kind @param {Record<string,any>} fields */
  const payload = (kind, fields) => ({
    version: 1,
    kind,
    source,
    identity: selected,
    ...fields,
  });
  /** @param {any} signed @param {any} expected */
  function authenticate(signed, expected) {
    if (
      !signed ||
      typeof signed !== "object" ||
      typeof signed.signature !== "string" ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(signed.signature) ||
      !same(signed.payload, expected) ||
      !verify(
        null,
        Buffer.from(JSON.stringify(expected)),
        key,
        Buffer.from(signed.signature, "base64"),
      )
    )
      throw new Error("source authentication failed");
  }
  /** @param {any} signed */
  function record(signed) {
    const value = signed?.payload;
    if (
      !value ||
      !Number.isSafeInteger(value.revision) ||
      value.revision < 0 ||
      !value.projection ||
      typeof value.projection !== "object" ||
      Object.hasOwn(value.projection, "identity") ||
      Object.hasOwn(value.projection, "version") ||
      value.projection.revision !== value.revision ||
      value.projection.evidenceClass !== evidenceClass
    )
      throw new Error("invalid source record");
    authenticate(
      signed,
      payload("record", {
        revision: value.revision,
        projection: value.projection,
      }),
    );
    return { ...value.projection, version: 1, identity: selected };
  }
  const stream = createStreamProjection({
    clock,
    maxBuffered,
    subscribe: async (identity, callbacks) => {
      if (!same(identity, selected)) throw new Error("wrong source identity");
      const challenge = randomBytes(32).toString("hex");
      // Cursor is what the projection actually retained, never merely a
      // transport callback that could later fail projection validation.
      const afterRevision = lastAccepted;
      const session = {
        callbacks,
        pending: /** @type {any[]} */ ([]),
        ready: false,
        revision: afterRevision,
        closed: false,
      };
      current = session;
      const fail = () => {
        if (!session.closed) {
          remember();
          callbacks.onError();
        }
      };
      const admission = payload("admission", { challenge, afterRevision });
      const handle = await transport.open({
        identity: selected,
        challenge,
        afterRevision,
        signal: callbacks.signal,
        onRecord: (/** @type {any} */ signed) => {
          if (session.closed || callbacks.signal.aborted) return;
          try {
            const next = record(signed);
            if (!session.ready) {
              if (session.pending.length >= maxBuffered)
                throw new Error("source overflow");
              session.pending.push(next);
            } else {
              const revision = session.revision;
              if (revision === null)
                throw new Error("source cursor unavailable");
              if (next.revision <= revision) return;
              if (next.revision !== revision + 1) throw new Error("source gap");
              session.revision = next.revision;
              callbacks.onEvent(next);
            }
          } catch {
            fail();
          }
        },
        onDisconnect: () => {
          remember();
          callbacks.onDisconnect();
        },
        onError: fail,
      });
      try {
        if (!handle || typeof handle.close !== "function")
          throw new Error("source handle missing");
        authenticate(handle.authorization, admission);
      } catch (error) {
        try {
          handle?.close?.();
        } catch {
          /* cleanup remains uncertain to Stream */
        }
        throw error;
      }
      return {
        close() {
          session.closed = true;
          session.pending.length = 0;
          if (current === session) current = null;
          return handle.close();
        },
      };
    },
    readSnapshot: async (_identity, { signal }) => {
      const session = current;
      if (!session || session.closed) throw new Error("source unavailable");
      const head = record(
        await transport.snapshot({ identity: selected, signal }),
      );
      const from = session.revision;
      if (from !== null) {
        if (head.revision < from || head.revision - from > 256)
          throw new Error("source retention unavailable");
        const entries = await transport.range({
          identity: selected,
          afterRevision: from,
          throughRevision: head.revision,
          signal,
        });
        if (!Array.isArray(entries) || entries.length !== head.revision - from)
          throw new Error("source gap");
        let expected = from;
        for (const signed of entries) {
          const next = record(signed);
          if (next.revision !== ++expected) throw new Error("source gap");
        }
        if (entries.length && !same(record(entries.at(-1)), head))
          throw new Error("source head conflict");
      }
      if (current !== session || signal.aborted)
        throw new Error("source superseded");
      session.revision = head.revision;
      session.ready = true;
      for (const next of session.pending) {
        if (next.revision <= session.revision) continue;
        if (next.revision !== session.revision + 1)
          throw new Error("source gap");
        session.revision = next.revision;
        session.callbacks.onEvent(next);
      }
      session.pending.length = 0;
      return head;
    },
  });
  return Object.freeze({
    ...stream,
    disconnect: () => {
      remember();
      stream.disconnect();
    },
    dispose: () => {
      remember();
      stream.dispose();
    },
    source: () => source,
  });
}
