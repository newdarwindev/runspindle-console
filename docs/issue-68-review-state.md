# Issue #68 SRC-010 review state

The [static checker](../tools/check_vision.py) passed on Console
`e4479e9d6403ad30326987db2ceaf61c5550500d`. It measured SHA-256
`39a546f71fce360129b06e4978c589769d79b19a05d14917066dadf0816d41e7`
for the [vision document](product/vision.html). The checker reports
`visual_keyboard_zoom` as blocked.

The [public map](product/SRC-010-lift.json) accounts for the selected
sections, the [MIT notice](product/LICENSE-SRC-010.txt), the unavailable
white paper and the excluded presentation. The source lists no diagrams
or linked rendering assets. Original rights remain with their owners.

## Retained captures

The [capture inventory](visual/vision/generated/evidence.json) records
Chrome 158.0.8127.36 on macOS arm64 build 26B123. The
[independent review](visual/vision/independent-review.md) reproduced all
21 PNGs on Chrome 158.0.8127.38 at
`f533868a1e0d7b215fce285b9c46c9d81c6e21aa`.

Run `python3 -m unittest discover -s tests -p test_vision.py -v` to compare
the 16 input digests, six viewport cases and 21 retained PNGs with the
inventory. This checks the files on disk. A fresh capture still requires
the [pinned environment](visual/vision/README.md).

## Outstanding review

Issue #68 remains open. The private source map was unavailable for rights
reconciliation. The current pinned capture, comparison with an approved
reference, owner disposition, physical keyboard and assistive technology
review are still pending. The retained captures cover static documents only.
