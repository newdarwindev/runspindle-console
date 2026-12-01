#!/usr/bin/env python3
"""Dependency-free structural checks. Passing is not product acceptance."""

import hashlib
import json
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[1]
required = [
    "README.md",
    "AGENTS.md",
    "component.json",
    "specs/README.md",
    "provenance.json",
    "STATUS.json",
]
for name in required:
    assert (root / name).is_file(), f"Missing {name}"
c = json.loads((root / "component.json").read_text())
s = json.loads((root / "STATUS.json").read_text())
assert c["stage"] == "projection_candidate"
assert s["stage"] == "projection_candidate"
assert s["implementation"] == "partial_projection_model"
assert s["desktop_integration"] == "not_implemented"
assert s["durability"] == "not_implemented"
assert s["live_acceptance"] == "not_run"
p = json.loads((root / "provenance.json").read_text())
for item in p["sources"]:
    assert re.fullmatch(r"SRC-[0-9]{3}", item["source_id"])
    assert item["status"] in [
        "adapted_spec",
        "adapted_document",
        "pending_review",
        "reference_only",
    ]
direct_workflows = {
    "validation.yml": "a8876a65b0137874561f510538355346a89cd35c14246ef1856270f6d0abeb12",
    "console-ci.yml": "d02c40a9b4b7a98bb9e0c1dd12a8d8dbf085e2868927c8550b24480e062f6ff1",
    "console-build.yml": "8aacd032e3e78cb65a8de656f13d4782ff6e09250209ae03de7f6356d806d2ba",
}
for path in (root / ".github/workflows").glob("*.yml"):
    text = path.read_text()
    lanes = re.findall(r"^\s*runs-on:\s*(.+)$", text, re.MULTILINE)
    allowed_lanes = {
        "[self-hosted, linux, x64, runspindle-isolated, strix]",
        "[self-hosted, linux, ARM64, runspindle-isolated, macbook]",
        "[self-hosted, macOS, ARM64, runspindle-isolated, macbook]",
    }
    if path.name in direct_workflows:
        assert (
            hashlib.sha256(path.read_bytes()).hexdigest() == direct_workflows[path.name]
        ), path
    else:
        assert lanes and all(lane in allowed_lanes for lane in lanes), path
    assert "pull_request_target:" not in text and "pull_request:" not in text, path
    assert "persist-credentials: false" in text, path
    assert "contents: read" in text, path
    for action in re.findall(r"uses:\s*([^\s]+)", text):
        assert re.fullmatch(r"[A-Za-z0-9_./-]+@[0-9a-f]{40}", action), (path, action)
    assert (
        "ubuntu-latest" not in text
        and "macos-latest" not in text
        and "windows-latest" not in text
    ), path
print(
    json.dumps(
        {
            "status": "passed",
            "evidence_class": "scaffold_structure",
            "repository": c["repository"],
            "product_acceptance": "not_run",
        },
        sort_keys=True,
    )
)
