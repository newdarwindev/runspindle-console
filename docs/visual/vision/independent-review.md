# Independent SRC-010 generation review

At protected source revision `f533868a1e0d7b215fce285b9c46c9d81c6e21aa`,
the current static vision page, reference, MIT notice, navigation targets
and scenario map matched the retained generation inputs. The contact sheet
and all 20 individual PNGs reproduced byte for byte on Chrome 158.0.8127.38.
The original renderer was Chrome 158.0.8127.36. The independent run used a
disposable copy of the capture script electing the later patch version. The
canonical generator and the expected PNGs retain their original digests.
[Retained receipt](generated/evidence.json) · [Scenario map](scenarios.json)

The visual review found distinct hero and workflow layouts on the reference
and canonical page. Their text identifies proposed work, immutable feedback,
gold eligibility and serving approval. Mobile navigation wraps above the hero.
The cards remain in source order at 320 and 390 CSS px and at native 200% zoom.
The 768 and 1440 px cases retain the workflow ordering at wider widths.
The canonical document is renderable locally; a runtime fleet UI was outside
this capture.

| Check | Observation |
| --- | --- |
| Reproducibility | All 21 PNG files matched their respective originals, including the focus, hover, workflow, long-heading and 200% zoom captures. Equal PNG bytes establish zero changed pixels for those same-source pairs. |
| Contrast and reflow | Lowest sampled text contrast was 6.82 on the reference and 7.22 on the canonical page, above the retained 4.5 threshold. All six viewport/zoom cases had zero horizontal overflow. |
| Keyboard and accessibility | The generator repeated scripted forward and reverse Tab navigation, visible focus, Enter on Skip and Overview, and the accessibility-tree checks. The missing-label negative test fired on both documents. |
| Inputs | The locked Playwright 1.58.2, its core library, Node executable and local font digest inventory matched the retained receipt. All page captures used disposable offline Chrome profiles. |

The owner disposition in the retained record is `pending_owner_baseline_approval`.
The 4.5 contrast and zero-overflow assertions govern the layout checks. The
review found no approved cross-design pixel tolerance between the reference
cards and the canonical text layout. Physical keyboard and assistive-technology
operator review remain outstanding. Local static rendering and issue #2's
product acceptance have separate evidence. [Generation and baseline review states](README.md)

To repeat the comparison with the original Chrome patch, run the documented
capture command in a clean checkout and use `diff -rq` against the generated
directory. To reproduce this independent check with the installed 158.0.8127.38
patch, create a disposable copy of `capture.cjs` in the same directory,
replace its single `ELECTED_CHROME` value with `158.0.8127.38` and run that copy
with the same arguments. Compare each PNG with the retained receipt's
`output_sha256`. The fresh JSON records the elected browser and its different
binary digests. Remove the copied script and disposable output after review.
