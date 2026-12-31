// ocr-scan.js — OCR scanner pipeline: fast structural detectors locate the
// regions (gene row, quantity, slot), then PP-OCRv6 reads the actual text.
// OCR is resolution/scale/blur tolerant by construction.

import { ocrEngine } from "./ocr.js";

// Crop a region of a canvas into an offscreen canvas, upscaled so tiny text
// becomes comfortable for the recognizer (PP-OCR reads ~10px+; gene letters
// are small and heavy badge backgrounds confuse detection, so 2-3x helps).
export function cropScaled(srcCanvas, x, y, w, h, scale) {
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const cx = c.getContext("2d");
  cx.imageSmoothingEnabled = true;
  cx.imageSmoothingQuality = "high";
  cx.drawImage(srcCanvas, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

// OCR a canvas crop; returns the raw WarpOCR result or null when the engine
// is not ready yet.
export async function ocrCrop(canvas) {
  if (ocrEngine.state !== "ready") return null;
  const bitmap = await createImageBitmap(canvas);
  return ocrEngine.recognize(bitmap, canvas.width, canvas.height);
}

// Parse a gene sequence out of OCR text: letters G/Y/H/W/X possibly mixed
// with separators, the "Genetics" label and noise. Extracts six badge letters.
export function parseGenes(text) {
  const upper = (text || "").toUpperCase();
  const separated = upper.match(/[GYHWX](?:[^A-Z0-9]+[GYHWX]){5}/);
  if (separated) {
    const letters = separated[0].replace(/[^GYHWX]/g, "");
    if (letters.length === 6) return letters;
  }
  const afterLabel = upper.replace(/.*GENET\w*/g, "");
  for (const source of [afterLabel, upper]) {
    const letters = source.replace(/[^GYHWX]/g, "");
    if (letters.length === 6) return letters;
    if (letters.length > 6) return letters.slice(0, 6);
  }
  return null;
}

// Parse quantity: first integer following an x/X in the text, or bare int.
export function parseQuantity(text) {
  const m = (text || "").match(/[xX]\s*(\d{1,3})/);
  if (m) return parseInt(m[1], 10);
  const bare = (text || "").match(/\b(\d{1,2})\b/);
  if (bare) return parseInt(bare[1], 10);
  return null;
}

// Read the gene row of a normalized frame. The wider detection crop includes
// the "Genetics" label before the letters, which tells us whether the gene
// block actually exists (a chest-only frame has no tooltip there).
export async function ocrGenes(frameCanvas) {
  const detectCrop = cropScaled(frameCanvas, 690, 286, 310, 42, 3);
  const crop = cropScaled(frameCanvas, 785, 288, 215, 38, 3);
  const res = await ocrCrop(detectCrop);
  if (!res) return null;
  const raw = res.text || "";
  const genes = parseGenes(raw);
  const labelPresent = /GENET/i.test(raw);
  const present = labelPresent || genes != null;
  return { genes, raw, regions: res.regions, crop, detectCrop, present, labelPresent };
}

// Read the quantity inside a selected slot. Crop geometry is relative to the
// detected cell so it follows resolution and UI scale.
export async function ocrQuantity(frameCanvas, cell) {
  const { x, y, w, h } = cell;
  const scale = Math.max(2, Math.min(6, 360 / Math.max(1, w)));
  const crop = cropScaled(frameCanvas, x + w * 0.42, y + h * 0.56, w * 0.56, h * 0.40, scale);
  const res = await ocrCrop(crop);
  if (!res) return null;
  let quantity = parseQuantity(res.text);
  const assumedSingle = quantity == null && cell.occupied === true;
  if (assumedSingle) quantity = 1;
  return { quantity, raw: res.text, crop, assumedSingle };
}

const api = { ocrGenes, ocrQuantity, cropScaled, parseGenes, parseQuantity };
window.ocrScan = api;
export { api as ocrScan };
