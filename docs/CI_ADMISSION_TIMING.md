# Console CI admission timing

In the [ordinary main validation run](https://github.com/newdarwindev/runspindle-console/actions/runs/47530440276)
at `e4479e9d6403ad30326987db2ceaf61c5550500d`, all four disposable Strix jobs
passed on attempt 1. The run took **89m29s** from creation to last job
completion; summed job time was **2m33s**. The quality job's offline npm
install took **2s**. This sample points to investigating pre-start delays
rather than adding a dependency cache.

| Job | Created (UTC, Dec 5 2026) | Started (UTC) | Created → start | Job duration |
| --- | --- | --- | ---: | ---: |
| [Quality](https://github.com/newdarwindev/runspindle-console/actions/runs/47530440276/job/145706168688) | 14:25:21 | 15:52:51 | 87m30s | 40s |
| [Mutation](https://github.com/newdarwindev/runspindle-console/actions/runs/47530440276/job/145706168947) | 14:25:21 | 15:30:13 | 64m52s | 26s |
| [Component](https://github.com/newdarwindev/runspindle-console/actions/runs/47530440276/job/145706169031) | 14:25:21 | 15:32:16 | 66m55s | 74s |
| [Required aggregate](https://github.com/newdarwindev/runspindle-console/actions/runs/47530440276/job/145732172941) | 15:53:31 | 15:54:37 | 1m06s | 13s |

Quality, mutation and component were created together; the aggregate was
created after its prerequisites. Measure each job from its own creation.
Time without a running job in this workflow does not establish Strix
idleness. GitHub timestamps alone neither explain admission decisions nor
separate queue polling, eligibility, guest boot and runner registration.

## Read-only correlation for the next ordinary run

1. Record exact repository, workflow event, source SHA, run ID, attempt,
   numeric job ID, expected runner label, and job creation/start/finish UTC.
2. Match that tuple to already-retained dispatcher observations, recording
   first seen, explicit deferrals or reservation, guest boot, runner
   registration, and teardown. A timestamp or similar label is not a match
   on its own. An exact run/job match is needed before attributing a delay.
3. Report created-to-observed, observed-to-reserved, and
   reserved-to-GitHub-start separately when both ends exist. A missing host
   receipt means the phase and cause are unknown, not zero. Use an exact
   teardown receipt rather than inferring cleanup from green GitHub jobs.
4. Keep host receipts and raw logs private. Report durations, coarse reason
   categories, and GitHub evidence links only. Do not modify runner
   admission, restart services, or launch a job solely to collect timings.

This historical sample has no confirmed matching host receipt. It supports
prioritizing admission diagnosis, not changing capacity or eligibility.
