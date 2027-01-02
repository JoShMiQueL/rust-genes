# Scanner training corpus

This directory is owner-local test data. Capture images are intentionally gitignored and must not be committed, copied into fixtures, or uploaded by tools. CI therefore skips the corpus goldens; owner-local validation must use required mode or the explicit CLI so skips cannot hide regressions.

## Validation commands

```sh
# Structure + metadata only; fails when the corpus is absent.
bun run corpus:scanner

# Structure + metadata + full OCR goldens; fails when the corpus is absent.
bun run corpus:scanner:ocr

# Bun golden tests. Without the corpus they skip; with this environment
# variable absence or malformed metadata is a failure.
SCANNER_CORPUS_REQUIRED=1 bun test src/features/scanner/corpus/corpus.test.ts
```

On Windows cmd.exe use `set SCANNER_CORPUS_REQUIRED=1` before the `bun test` command; in PowerShell use `$env:SCANNER_CORPUS_REQUIRED='1'`.

The structural harness reports exact pass/fail counts independently for `large-verified`, `large-ocr-review`, `grid-verified`, `grid-negative`, `resize-invariance`, and `noise-robustness`. OCR reports capture, gene, and quantity accuracy. The representative transform checks cover one large box, one selected small wooden box, and one selected small stash at 1280x720, 2560x1440, and 3840x2160 deterministic bilinear resizes, plus deterministic monochrome pixel noise at amplitudes 4 and 8. Noise amplitude is absolute 8-bit channel units; amplitude 8 is a moderate capture/compression robustness probe, not a claim that heavy sensor noise is supported.

## Layout

```text
training/
  verified/                    large wooden box positive captures
  failed/                      large wooden box OCR-review positive captures
  unlabeled/                   intake scratch space; never validated
  grids/
    verified/                  annotated positive full-screen captures
    failed/                    negative captures; no annotation files
    unlabeled/                 intake scratch space; never validated
    annotations/               one JSON annotation per verified grid image
```

`training/failed` is historical naming: those six images are positive large-box captures whose filenames remain valid expectations. They are not negative structural cases. Only `training/grids/failed` is negative capture space.

## Large-box filename contract

Large wooden box captures derive their expectations entirely from filenames:

```text
GGGGGG-xN-rRcC.png
```

- `GGGGGG`: exactly six uppercase gene letters from `G`, `Y`, `H`, `W`, `X`.
- `N`: visible stack quantity, integer 1 through 1000.
- `R`: one-based selected row, 1 through 8.
- `C`: one-based selected column, 1 through 6.

Example: `GWXWHH-x2-r1c1.png`. The capture must show a large wooden box with the matching plant selected and its genetics tooltip visible. Put captures whose OCR is currently uncertain or historically regressed in `failed/`; they remain positive expectations and the full OCR golden suite includes them.

## Grid annotation schema v1

Every PNG in `grids/verified` requires a same-basename JSON file in `grids/annotations`; for `example.png` use `example.json`. New annotations must include `"schemaVersion": 1`. The initial December 2026 owner annotations omitted the field and are accepted as legacy v1 so the existing local corpus remains valid, but do not omit it in new files.

The schema is intentionally small and strict. Unknown keys, malformed types, missing image pairs, unsupported chest kinds, impossible dimensions, and out-of-range selections are validation errors with path-specific diagnostics.

```json
{
  "schemaVersion": 1,
  "image": "example.png",
  "capture": {
    "width": 1920,
    "height": 1080,
    "uiScale": null,
    "window": "fullscreen",
    "notes": "selected cloth x60"
  },
  "grids": [
    {
      "role": "chest",
      "kind": "Small Stash",
      "x": 1257,
      "y": 823,
      "w": 551,
      "h": 92,
      "cols": 6,
      "rows": 1,
      "selectedCell": { "row": 1, "col": 6 },
      "selectedQuantity": 60
    }
  ]
}
```

Field contract:

- `image`: exact PNG filename in `grids/verified`.
- `capture.width`/`capture.height`: source screenshot dimensions in pixels; they must match the decoded PNG.
- `capture.uiScale`: positive number when known, otherwise `null`.
- `capture.window`: short capture-state string such as `fullscreen` or `windowed`.
- `capture.notes`: human context, especially hidden x1 quantities or selections outside the chest.
- exactly one `grids` entry, currently always `role: "chest"`.
- `kind` must be exactly `Small Stash` (1x6), `Small Wooden Box` (3x6), or `Large Wooden Box` (8x6).
- `x`, `y`, `w`, `h`: annotated outer chest-grid/cell-tile bounds in source pixels. Goldens compare detected bounds with 8 px position tolerance and 12 px size tolerance because the visible tile edge and annotation convention differ by a few pixels in the initial corpus.
- `rows`/`cols`: exact container format and must agree with `kind`.
- `selectedCell`: one-based row/column inside the chest, or `null` when no chest cell is selected. A blue selection in the player inventory is not a chest selection.
- `selectedQuantity`: visible selected stack quantity, or `null` when no chest cell is selected. Schema v1 requires an integer 1-1000 whenever a chest cell IS selected, so a capture whose selected chest cell is empty cannot be annotated under schema v1: such captures are invalid for `grids/verified` and belong in `grids/failed` or stay unannotated. Rust hides `x1`; annotate the inferred value `1` and explain that in `notes`.

## Detection evidence behind current tolerances

The initial 1920x1080 corpus motivated three detector constraints. First, small-stash and small-box cells are adjacent tile rectangles rather than continuous inked lattice lines, so vertical edge completion is permitted only when a blue-selection anchor supplies the measured lattice pitch and the candidate position also has direct edge-profile support plus measured pixel continuity; it is not geometric fabrication. Second, measured Rust cell pitch is effectively square in the supported captures, so horizontal lattice candidates are constrained to 0.85-1.15 times the measured vertical pitch; this rejects periodic item artwork while still covering the synthetic non-square pitch matrix. Third, corpus row-support measurements show a usable separation between real grid support and noise/background: in the selected small-box probe maximum row support is roughly 70, the grid-interior mean remains roughly 37-38 under deterministic amplitude-6 noise, and outside-grid background peaks at roughly 20-22. A 0.5 relative threshold (about 35 in that probe) therefore rejects the noise band, whereas the former 0.2 threshold (about 14) admitted it. Synthetic noise goldens at amplitudes 4 and 8 and resize goldens at 720p/1440p/4K measure these choices continuously.

Fourth, lattice lines are validated per line rather than only in aggregate, because periodic item/content edges are cell-pitch periodic and different fragment lines otherwise compensate for each other at any scanline (independent review reproduction: first-cell-only or staggered alternating one-cell horizontal edges chained into a small-stash lattice at confidence 0.996-1.000). Every conclusive line on both axes must show measured evidence across at least 65% of the grid span with no unsupported gap longer than 0.7 pitch. Corpus measurements behind these thresholds, reproduced with the detector's own measurement code over all 29 verified large-box captures, 6 OCR-review captures and 6 annotated grid captures: real horizontal lines measure coverage >= 0.87 with worst conclusive gap 0.16 pitch, real vertical lines coverage >= 0.78 with worst conclusive gap 0.13 pitch, while staggered one-cell fragments measure coverage <= 0.5 per line with gaps >= 1.0 pitch and single-cell fragments coverage <= 1/cols. (An earlier revision of this paragraph quoted 0.49/1.06 pitch worst gaps; those values conflated neutral occlusion gaps with conclusive unsupported gaps and did not reproduce under independent measurement.) Lines occluded by the selection over more than 75% of the span are inconclusive (neutral), but at least half of the lines on each axis must be conclusive.

Fifth, chest identity and completeness are geometric. Supported kinds are exactly small-stash 1x6, small-wooden-box 3x6 and large-wooden-box 8x6: `inferChestKind` requires the exact row+column combination, so a contiguous 3x2 subset of a damaged 3x6 lattice is `unknown` and never starts OCR. Two provenance validations protect completeness. Outside-bound continuation rejects candidates whose lines keep extending in the same grid rhythm beyond the inferred outer bounds — a 3x6 lattice missing the second internal horizontal must not shrink to a small-stash top row, and one missing an internal vertical must not shrink to a contiguous column subset. Endpoint/extent consistency requires every vertical line's ink extent to terminate at the outer horizontal lines within 0.03 pitch, and this invariant is enforced on that vertical-extent axis only: in real corpus captures the measured x-axis overshoot is 0.00-0.02 pitch (worst 0.0000, 0 of 41 above 0.03), while item rectangles inset inside cells leave the genuine vertical lines physically continuing past the fabricated horizontal edges at 0.04-0.14 pitch, scaling with the inset, so the 0.03 limit rejects the measured fabrication insets 4-12 on the enforced axis. The mirrored y-axis measurement does not reproduce that story: real Rust captures measure worst ~0.098 pitch overshoot of horizontal ink past the outer verticals with 30 of 41 above 0.03, so a symmetric 0.03 limit would reject the majority of real captures and is deliberately not applied. This invariant is luminance-free geometry: it rejects the dense uniform item-edge fabrication sweep (insets 4-12 on the enforced axis, noise and resize variants) that coverage/gap validation cannot express, because the measured pixels are real — they are just not lattice-line endpoints.

Known residual limitation: the vertical-fabrication mirror — real horizontal lattice lines plus uniform item rectangles whose vertical edges fabricate the vertical axis — is only partially covered, and independent reproduction shows its scope is broader than the dark-item sweep alone: it also reproduces with bright-than-panel item content (e.g. luminance ~150 vs panel ~70) at insets 2-4 and 12, with noise ±6 at inset 4, under 4K nearest-neighbor resize, and in multi-row grids detected as small-wooden-box, not only in the documented dark-fill probe. Insets whose edge spacing falls outside the pitch chaining tolerance are rejected, but insets that coincide exactly with cell pitch still produce a detection, because no genuine vertical lines exist to measure endpoint consistency against and the fabricated geometry is then pixel-identical to a real lattice with inset content. No corpus capture exhibits the required absent-vertical damage pattern (horizontal lattice lines present while vertical lattice lines are absent or undetectable) together with uniformly bright, cell-pitch-aligned item content in every cell, and scan stability plus session-scoped acceptance and corpus negative captures are the defense-in-depth layers for this idealized synthetic case; closing it fully requires evidence no current measurement provides.

## Negative and varied captures

Negative captures belong in `grids/failed` and need no JSON. They must not produce any detected chest lattice at all, including unsupported `unknown` grids: production scan sessions gate `unknown` kinds out of OCR separately, so a negative that still detects lattice structure is a detector false positive regardless of kind. Useful negatives include inventory without a chest, no selection, mid-animation/blur, lighting extremes, cropped UI, and non-game images.

When adding captures, prefer full-screen PNGs and record exact resolution, window state, and UI scale. Useful coverage includes 1280x720, 1920x1080, 2560x1440, 3840x2160, one 16:10 aspect ratio, one ultrawide aspect ratio, and small/default/large UI scales. Do not upscale or annotate a resized copy as if it were a native capture; synthetic resize coverage belongs in the deterministic harness.

New unverified material may be staged under `unlabeled/`, but nothing there is validated. Move it into the correct verified/failed layout only after filenames and annotations satisfy this contract, then run `bun run corpus:scanner:ocr`.
