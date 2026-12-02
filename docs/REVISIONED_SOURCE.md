# Authenticated revisioned source candidate for Console #9

`createRevisionedSource` is a production-side subscription seam over the normal
`createStreamProjection` entrypoint. The trusted composition root must supply a
descriptor with an Ed25519 public key, permitted evidence class, exact source
name, task, host, workspace, native session, browser and lease epoch. It must
also supply a transport with `open`, `snapshot` and `range`. There is no default descriptor or transport;
construction fails when either is missing. This PR installs no producer, key,
network service, account, or control endpoint.

The transport contract is version 1. `open` receives the selected identity, a
fresh 32-byte random challenge in hex, the last revision accepted by the Console
projection, an abort signal and callbacks. It returns a synchronous `close` and
an Ed25519 authorization over the JSON payload
`{version:1,kind:"admission",source,identity,challenge,afterRevision,headRevision,headDigest}`.
The head digest is SHA-256 of the exact signed record payload bytes. The
snapshot must match both fields; an older valid signed head cannot be paired
with a newer admission. Both
`snapshot` and `range` return records signed over
`{version:1,kind:"record",source,identity,revision,projection}`. Signatures are
base64 of the exact UTF-8 `JSON.stringify` payload bytes. A real producer must
commit immutable revisions and retain a contiguous range. The descriptor and
transport need separate owner review and upstream source qualification before
they can be installed in a deployment.

On reconnect, the adapter authenticates a new challenge response and asks for
every revision from the last projection record through the admitted signed
head, inclusive. It compares the retained starting record with the previously
accepted record digest. Missing,
reordered, conflicting or unauthenticated records fail closed; no latest-only
head is treated as proof that intervening transitions were seen. The gap is
bounded to 256 revisions, pending callbacks to `maxBuffered` (1–256), and Stream's
own buffer and cleanup rules remain in force. Live sequence gaps, source
revocation and ambiguous subscription cleanup stop ready state. Projection
freshness comes from the signed `observedAt`, not local arrival time.

The synthetic producer in `test/revisioned-source.test.js` generates an ephemeral
test-only key and exercises Stream itself. It proves distinct reconnect
challenges, contiguous catch-up, duplicate suppression, gap/forgery/revocation
denial, overflow, stale signed head replay, same-revision substitution,
post-callback record mutation, wrong task and lease denial, and zero execution permission.
The test producer is not a production signer or a durable upstream event log.
Runtime envelope mapping, a qualified producer, fresh-process store replay and
live acceptance remain blocked/not run for Console #9.

Reproduce the focused test without network access:

```sh
sandbox-exec -p '(version 1)(allow default)(deny network*)' node --test test/revisioned-source.test.js test/stream.test.js
```

On the local macOS arm64 checkout, the focused source, Stream and navigation
suite passed 50/50 under total network denial. The full Node suite passed
192/192 with `RUNSPINDLE_RETAINED_TETHER` set to the clean pinned Tether
`670989839a0fccbcf2014d01609778ae6e4df424`, Python 3.15.2 first on
`PATH`, and a Seatbelt profile allowing only localhost bind, inbound and
outbound traffic. The pinned static quality gate passed with zero new
diagnostics under Python 3.12.16; its Python 3.15 wheel closure was unavailable
offline. Scaffold and `git diff --check` passed. These checks exercise synthetic
source authentication, not an installed producer.

For an incomplete inclusive replay the Stream state reports status `error` with
reason `gap`. A later open resumes from the last accepted projection. The read-only
`verifiedReplay()` receipt contains task, revision and exact signed-payload digest
for each entry of the last authenticated contiguous range for this subscription.
The separate head snapshot and live events are outside this receipt.
