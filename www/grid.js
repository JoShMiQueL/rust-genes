// grid.js — scale-aware Rust container grid detector.
// Structural detection only: no fixed-resolution templates.

"use strict";

function gridBright(data, width, x, y) {
  const i = (y * width + x) * 4;
  return (data[i] + data[i + 1] + data[i + 2]) / 3;
}

function smoothProfile(arr, radius) {
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    let sum = 0, n = 0;
    for (let d = -radius; d <= radius; d++) {
      const j = i + d;
      if (j >= 0 && j < arr.length) {
        sum += arr[j];
        n++;
      }
    }
    out[i] = sum / n;
  }
  return out;
}

function profilePeaks(arr, minDistance) {
  const peaks = [];
  for (let i = 1; i < arr.length - 1; i++) {
    if (arr[i] >= arr[i - 1] && arr[i] >= arr[i + 1]) {
      peaks.push({ pos: i, score: arr[i] });
    }
  }
  peaks.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const p of peaks) {
    if (picked.every(q => Math.abs(q.pos - p.pos) >= minDistance)) picked.push(p);
  }
  picked.sort((a, b) => a.pos - b.pos);
  return picked;
}

// ---------------------------------------------------------------------------
// Selected slot: blue connected components in native pixels.
// ---------------------------------------------------------------------------

function gridSlotBlue(r, g, b) {
  return r >= 15 && r <= 80 && g >= 55 && g <= 150 && b >= 95 && b <= 205 && b > r * 1.75 && b > g * 1.15;
}

function detectBlueComponents(data, width, height) {
  const step = Math.max(1, Math.round(height / 540));
  const gw = Math.ceil(width / step), gh = Math.ceil(height / step);
  const mask = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    const y = Math.min(height - 1, gy * step);
    for (let gx = 0; gx < gw; gx++) {
      const x = Math.min(width - 1, gx * step);
      const i = (y * width + x) * 4;
      if (gridSlotBlue(data[i], data[i + 1], data[i + 2])) mask[gy * gw + gx] = 1;
    }
  }

  const seen = new Uint8Array(gw * gh);
  const comps = [];
  const qx = new Int32Array(gw * gh), qy = new Int32Array(gw * gh);
  for (let sy = 0; sy < gh; sy++) {
    for (let sx = 0; sx < gw; sx++) {
      const si = sy * gw + sx;
      if (!mask[si] || seen[si]) continue;
      let qh = 0, qt = 0;
      qx[qt] = sx; qy[qt] = sy; qt++;
      seen[si] = 1;
      let area = 0, minx = sx, maxx = sx, miny = sy, maxy = sy;
      while (qh < qt) {
        const x = qx[qh], y = qy[qh]; qh++;
        area++;
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const ni = ny * gw + nx;
          if (mask[ni] && !seen[ni]) {
            seen[ni] = 1;
            qx[qt] = nx; qy[qt] = ny; qt++;
          }
        }
      }
      const bw = (maxx - minx + 1) * step, bh = (maxy - miny + 1) * step;
      const fill = area / ((maxx - minx + 1) * (maxy - miny + 1));
      comps.push({
        x: minx * step, y: miny * step, w: bw, h: bh,
        coarseArea: area, fill,
        cx: (minx + maxx + 1) * step / 2,
        cy: (miny + maxy + 1) * step / 2,
      });
    }
  }
  return comps
    .filter(c => c.w >= height * 0.018 && c.h >= height * 0.018)
    .filter(c => c.w / c.h > 0.45 && c.w / c.h < 1.8)
    .sort((a, b) => b.coarseArea - a.coarseArea);
}

// ---------------------------------------------------------------------------
// Cell lattice: vertical edges + Hough pitch + chained peaks.
// ---------------------------------------------------------------------------

function edgeProjection(data, width, height, axis, x0, x1, y0, y1) {
  const d = Math.max(2, Math.round(height / 420));
  const step = Math.max(1, Math.round(height / 720));
  const out = new Float32Array(axis === "x" ? width : height);
  if (axis === "x") {
    for (let x = x0 + d; x < x1 - d; x++) {
      let sum = 0, n = 0;
      for (let y = y0; y < y1; y += step) {
        const diff = Math.abs(gridBright(data, width, x + d, y) - gridBright(data, width, x - d, y));
        sum += Math.min(70, diff);
        n++;
      }
      if (n) out[x] = sum / n;
    }
  } else {
    for (let y = y0 + d; y < y1 - d; y++) {
      let sum = 0, n = 0;
      for (let x = x0; x < x1; x += step) {
        const diff = Math.abs(gridBright(data, width, x, y + d) - gridBright(data, width, x, y - d));
        sum += Math.min(70, diff);
        n++;
      }
      if (n) out[y] = sum / n;
    }
  }
  return smoothProfile(out, Math.max(2, Math.round(height / 300)));
}

function usefulPeaks(profile, minDistance) {
  const all = profilePeaks(profile, minDistance).filter(p => p.score > 0);
  const max = all.reduce((m, p) => Math.max(m, p.score), 0);
  return all.filter(p => p.score >= max * 0.10).sort((a, b) => a.pos - b.pos);
}

function pitchVotes(peaks, minPitch, maxPitch) {
  const votes = new Map();
  for (let i = 0; i < peaks.length; i++) {
    for (let j = i + 1; j < peaks.length; j++) {
      const d = peaks[j].pos - peaks[i].pos;
      for (let n = 1; n <= 4; n++) {
        const p = d / n;
        if (p < minPitch || p > maxPitch) continue;
        const key = Math.round(p);
        votes.set(key, (votes.get(key) || 0) + Math.sqrt(peaks[i].score * peaks[j].score) / (n * n));
      }
    }
  }
  const smoothed = new Map();
  for (const [p, v] of votes) {
    for (let d = -2; d <= 2; d++) smoothed.set(p + d, (smoothed.get(p + d) || 0) + v / (1 + Math.abs(d)));
  }
  return [...smoothed.entries()]
    .filter(([p]) => p >= minPitch && p <= maxPitch)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([pitch]) => pitch);
}

function chainLattice(peaks, pitch, minLines, maxLines, tolerance) {
  let best = null;
  for (let si = 0; si < peaks.length; si++) {
    let chain = [peaks[si]];
    for (const dir of [1, -1]) {
      let cur = peaks[si].pos;
      const arr = [];
      for (;;) {
        let cand = null, candCost = Infinity;
        for (const q of peaks) {
          const delta = (q.pos - cur) * dir;
          if (delta <= 0) continue;
          const err = Math.abs(delta - pitch);
          if (err > tolerance) continue;
          const cost = err - q.score * 0.002;
          if (cost < candCost) {
            candCost = cost;
            cand = q;
          }
        }
        if (!cand) break;
        arr.push(cand);
        cur = cand.pos;
      }
      if (dir > 0) chain = chain.concat(arr);
      else chain = arr.reverse().concat(chain);
    }

    for (let i = 0; i < chain.length; i++) {
      let sum = 0;
      for (let len = 1; i + len <= chain.length && len <= maxLines; len++) {
        sum += chain[i + len - 1].score;
        if (len < minLines) continue;
        const positions = chain.slice(i, i + len).map(p => p.pos);
        const spacings = positions.slice(1).map((p, k) => p - positions[k]);
        const meanSpacing = spacings.reduce((a, b) => a + b, 0) / spacings.length;
        const regularity = spacings.every(v => Math.abs(v - meanSpacing) <= tolerance * 1.4) ? 1 : 0.55;
        const score = sum * Math.pow(len, 1.35) * regularity;
        if (!best || score > best.score) {
          best = { score, pitch, positions, meanSpacing };
        }
      }
    }
  }
  return best;
}

function detectPeriodicAxis(profile, regionStart, regionEnd, minPitch, maxPitch, minLines, maxLines, minDistance, forcedPitches) {
  const peaks = usefulPeaks(profile, minDistance).filter(p => p.pos >= regionStart && p.pos <= regionEnd);
  const pitches = forcedPitches || pitchVotes(peaks, minPitch, maxPitch);
  let best = null;
  for (const pitch of pitches) {
    const cand = chainLattice(peaks, pitch, minLines, maxLines, Math.max(4, pitch * 0.075));
    if (cand && (!best || cand.score > best.score)) best = cand;
  }
  return best;
}

// Vertical-edge support per scanline across known cell-edge positions. High
// inside real grid rows, low in separators and outside the grid.
function rowSupportProfile(data, width, height, xlines, y0, y1) {
  const out = new Float32Array(height);
  const d = Math.max(2, Math.round(height / 420));
  for (let y = Math.max(d, y0); y < Math.min(height - d, y1); y++) {
    let sum = 0;
    for (const x of xlines) {
      const xi = Math.max(d, Math.min(width - d - 1, Math.round(x)));
      let best = 0;
      for (let off = -2; off <= 2; off++) {
        const xx = Math.max(d, Math.min(width - d - 1, xi + off));
        const g = Math.abs(gridBright(data, width, xx + d, y) - gridBright(data, width, xx - d, y));
        if (g > best) best = g;
      }
      sum += Math.min(70, best);
    }
    out[y] = xlines.length ? sum / xlines.length : 0;
  }
  return smoothProfile(out, Math.max(2, Math.round(height / 300)));
}

// ---------------------------------------------------------------------------
// Public detector.
// ---------------------------------------------------------------------------

function detectChestGrid(data, width, height) {
  const x0 = Math.floor(width * 0.52), x1 = Math.ceil(width * 0.985);
  const y0 = Math.floor(height * 0.10), y1 = Math.ceil(height * 0.99);
  const xSearchY0 = Math.floor(height * 0.25), xSearchY1 = Math.ceil(height * 0.985);
  const minPitch = Math.max(18, Math.round(height * 0.035));
  const maxPitch = Math.max(minPitch + 1, Math.round(height * 0.15));
  const minDistance = Math.max(8, Math.round(height / 80));

  const blues = detectBlueComponents(data, width, height);
  const anchorBlue = blues.find(b =>
    b.cx > width * 0.55 && b.cy < height * 0.95 &&
    b.w > height * 0.045 && b.h > height * 0.045) || null;

  let vlat;
  if (anchorBlue) {
    const est = (anchorBlue.w + anchorBlue.h) / 2 / 0.94;
    const localY0 = Math.max(0, Math.floor(anchorBlue.y - est * 0.15));
    const localY1 = Math.min(height, Math.ceil(anchorBlue.y + anchorBlue.h + est * 0.15));
    const vxLocal = edgeProjection(data, width, height, "x", x0, x1, localY0, localY1);
    const forced = [];
    for (let d = -4; d <= 4; d++) forced.push(Math.max(minPitch, Math.round(est) + d));
    vlat = detectPeriodicAxis(vxLocal, x0, x1, minPitch, maxPitch, 4, 7, minDistance, forced);
  } else {
    const vx = edgeProjection(data, width, height, "x", x0, x1, xSearchY0, xSearchY1);
    vlat = detectPeriodicAxis(vx, x0, x1, minPitch, maxPitch, 4, 7, minDistance);
  }
  if (!vlat) return null;

  const xlines = vlat.positions;
  const cols = xlines.length - 1;
  if (cols < 2) return null;

  const pitch = vlat.meanSpacing;
  const support = rowSupportProfile(data, width, height, xlines, y0, y1);
  const maxSupport = support.reduce((m, v) => Math.max(m, v), 0);
  if (maxSupport <= 0) return null;

  const runs = [];
  let run = null;
  const threshold = maxSupport * 0.20;
  for (let y = y0; y <= y1; y++) {
    if (support[y] > threshold) {
      if (!run) run = [y, y];
      else run[1] = y;
    } else if (run) {
      runs.push(run);
      run = null;
    }
  }
  if (run) runs.push(run);

  const rowRuns = runs.filter(r => r[1] - r[0] >= pitch * 0.55);
  const mergedRuns = [];
  for (const r of rowRuns) {
    const last = mergedRuns[mergedRuns.length - 1];
    if (last && r[0] - last[1] <= pitch * 0.30) last[1] = r[1];
    else mergedRuns.push([r[0], r[1]]);
  }
  const validRuns = mergedRuns
    .map(r => ({ r, score: (r[1] - r[0]) * support[r[0] + Math.floor((r[1] - r[0]) / 2)] }))
    .sort((a, b) => b.score - a.score);
  if (!validRuns.length) return null;
  const [top, bottom] = validRuns[0].r;
  const rows = Math.max(1, Math.round((bottom - top) / pitch));
  if (rows > 10) return null;
  const ylines = [];
  for (let k = 0; k <= rows; k++) ylines.push(Math.round(top + (bottom - top) * k / rows));

  const bbox = {
    x0: xlines[0], x1: xlines[xlines.length - 1],
    y0: ylines[0], y1: ylines[ylines.length - 1],
  };
  let selected = null;
  for (const b of blues) {
    if (b.cx <= bbox.x0 || b.cx >= bbox.x1 || b.cy <= bbox.y0 || b.cy >= bbox.y1) continue;
    const col = xlines.filter(x => x < b.cx).length;
    const row = ylines.filter(y => y < b.cy).length;
    if (col >= 1 && col <= cols && row >= 1 && row <= rows) {
      selected = { row, col, blue: b };
      break;
    }
  }

  const type = rows === 1 ? "Small Stash" : rows === 3 ? "Small Wooden Box" : rows === 8 ? "Large Wooden Box" : "unknown";
  return {
    type, rows, cols, format: rows + "x" + cols,
    xlines, ylines, bbox, pitch, selected,
  };
}

window.detectChestGrid = detectChestGrid;
window.gridDebug = {
  detectChestGrid, detectBlueComponents, gridSlotBlue,
  edgeProjection, usefulPeaks, pitchVotes, chainLattice,
  detectPeriodicAxis, rowSupportProfile, smoothProfile, profilePeaks,
};
