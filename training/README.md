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
- `selectedQuantity`: visible selected stack quantity, or `null` when no chest cell is selected. Rust hides `x1`; annotate the inferred value `1` and explain that in `notes`.

## Detection evidence behind current tolerances

The initial 1920x1080 corpus motivated three detector constraints. First, small-stash and small-box cells are adjacent tile rectangles rather than continuous inked lattice lines, so vertical edge completion is permitted only when a blue-selection anchor supplies the measured lattice pitch and the candidate position also has direct edge-profile support plus measured pixel continuity; it is not geometric fabrication. Second, measured Rust cell pitch is effectively square in the supported captures, so horizontal lattice candidates are constrained to 0.85-1.15 times the measured vertical pitch; this rejects periodic item artwork while still covering the synthetic non-square pitch matrix. Third, corpus row-support measurements show a usable separation between real grid support and noise/background: in the selected small-box probe maximum row support is roughly 70, the grid-interior mean remains roughly 37-38 under deterministic amplitude-6 noise, and outside-grid background peaks at roughly 20-22. A 0.5 relative threshold (about 35 in that probe) therefore rejects the noise band, whereas the former 0.2 threshold (about 14) admitted it. Synthetic noise goldens at amplitudes 4 and 8 and resize goldens at 720p/1440p/4K measure these choices continuously.

Fourth, lattice lines are validated per line rather than only in aggregate, because periodic item/content edges are cell-pitch periodic and different fragment lines otherwise compensate for each other at any scanline (independent review reproduction: first-cell-only or staggered alternating one-cell horizontal edges chained into a small-stash lattice at confidence 0.996-1.000). Every conclusive horizontal line must show measured evidence across at least 65% of the grid width with no unsupported gap longer than 0.7 pitch; vertical lines must meet the same coverage but no sub-cell gap limit, because the translucent selection overlay compresses boundary-valley contrast inside the selected row without recoloring it enough to count as neutral occlusion. Corpus measurements behind these thresholds: real horizontal lines measure coverage >= 0.87 with worst gap 0.49 pitch, real vertical lines coverage >= 0.78 but worst gap 1.06 pitch inside the selected row, while staggered one-cell fragments measure coverage <= 0.5 per line with gaps >= 1.0 pitch and single-cell fragments coverage <= 1/cols. Lines occluded by the selection over more than 75% of the span are inconclusive (neutral), but at least half of the lines on each axis must be conclusive. Vertically the row count itself is derived from contiguous vertical-line support, so fragmented verticals can only ever produce grids over rows where verticals are genuinely continuous; the remaining one-row limitation (a full-cell-height vertical fragment is indistinguishable from a real line inside a single row) is accepted because the strict horizontal validation still requires continuous horizontal ink, at which point the measured structure really is a lattice.

## Negative and varied captures

Negative captures belong in `grids/failed` and need no JSON. They must not produce any detected chest lattice at all, including unsupported `unknown` grids: production scan sessions gate `unknown` kinds out of OCR separately, so a negative that still detects lattice structure is a detector false positive regardless of kind. Useful negatives include inventory without a chest, no selection, mid-animation/blur, lighting extremes, cropped UI, and non-game images.

When adding captures, prefer full-screen PNGs and record exact resolution, window state, and UI scale. Useful coverage includes 1280x720, 1920x1080, 2560x1440, 3840x2160, one 16:10 aspect ratio, one ultrawide aspect ratio, and small/default/large UI scales. Do not upscale or annotate a resized copy as if it were a native capture; synthetic resize coverage belongs in the deterministic harness.

New unverified material may be staged under `unlabeled/`, but nothing there is validated. Move it into the correct verified/failed layout only after filenames and annotations satisfy this contract, then run `bun run corpus:scanner:ocr`.
