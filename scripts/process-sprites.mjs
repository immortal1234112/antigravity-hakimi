import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const STATES = ['idle', 'wink', 'coding', 'poke', 'ban', 'sleep'];
const RAW_DIR = path.resolve('assets_raw');
const OUT_DIR = path.resolve('public/sprites');
const TARGET_SIZE = 512;
const MAX_DRAW_W = 448;
const MAX_DRAW_H = 456;
const BOTTOM_Y = 492;

function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function isPrimaryGreenBg(r, g, b) {
  const greenExcess = g - Math.max(r, b);
  if (g > 110 && greenExcess > 28) return true;
  const { h, s, v } = rgbToHsv(r, g, b);
  return h >= 72 && h <= 168 && s > 0.28 && v > 0.34 && greenExcess > 14;
}

function isInteriorNeonGreen(r, g, b) {
  const greenExcess = g - Math.max(r, b);
  return g > 165 && greenExcess > 65;
}

function processSprite(srcPng) {
  const { width, height, data } = srcPng;
  const total = width * height;
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (idx) => {
    if (bgMask[idx]) return;
    const p = idx * 4;
    if (isPrimaryGreenBg(data[p], data[p + 1], data[p + 2])) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed all 4 borders
  for (let x = 0; x < width; x++) {
    trySeed(x);
    trySeed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    trySeed(y * width);
    trySeed(y * width + (width - 1));
  }

  // Also seed strong neon-green interior holes (loops between hair/tail/sleeves)
  for (let i = 0; i < total; i++) {
    if (bgMask[i]) continue;
    const p = i * 4;
    if (isInteriorNeonGreen(data[p], data[p + 1], data[p + 2])) {
      bgMask[i] = 1;
      queue[tail++] = i;
    }
  }

  // BFS flood-fill through primary green pixels
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) trySeed(idx - 1);
    if (x + 1 < width) trySeed(idx + 1);
    if (y > 0) trySeed(idx - width);
    if (y + 1 < height) trySeed(idx + width);
  }

  // Compute distance (0..3) from cleared background pixels
  const dist = new Uint8Array(total);
  dist.fill(255);
  let dHead = 0;
  let dTail = 0;
  const dQueue = new Int32Array(total);
  for (let i = 0; i < total; i++) {
    if (bgMask[i]) {
      dist[i] = 0;
      dQueue[dTail++] = i;
    }
  }
  while (dHead < dTail) {
    const idx = dQueue[dHead++];
    const d = dist[idx];
    if (d >= 3) continue;
    const x = idx % width;
    const y = (idx - x) / width;
    const neighbors = [];
    if (x > 0) neighbors.push(idx - 1);
    if (x + 1 < width) neighbors.push(idx + 1);
    if (y > 0) neighbors.push(idx - width);
    if (y + 1 < height) neighbors.push(idx + width);
    for (const nIdx of neighbors) {
      if (dist[nIdx] > d + 1) {
        dist[nIdx] = d + 1;
        dQueue[dTail++] = nIdx;
      }
    }
  }

  // Build RGBA buffer with soft edge feathering + green despill
  const out = Buffer.alloc(total * 4);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    let r = data[p];
    let g = data[p + 1];
    let b = data[p + 2];

    if (bgMask[i]) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = 0;
      continue;
    }

    let a = 255;
    const d = dist[i];
    const maxRB = Math.max(r, b);
    const greenExcess = g - maxRB;

    if (d <= 2) {
      const { h, s } = rgbToHsv(r, g, b);
      const inGreenHue = h >= 68 && h <= 172 && s > 0.14;
      if (greenExcess > 4 || inGreenHue) {
        // Softly attenuate green-contaminated fringe pixels
        const excessFactor = Math.max(0, Math.min(1, (greenExcess - 2) / 34));
        const hueFactor = inGreenHue ? Math.max(0, Math.min(1, (s - 0.14) / 0.55)) : 0;
        const kill = Math.max(excessFactor, hueFactor * 0.85) * (d === 1 ? 1.0 : 0.65);
        a = Math.round(255 * Math.max(0, 1 - kill));
      }

      // Despill green on edge pixels
      if (g > maxRB) {
        const avgRB = Math.round((r + b) / 2);
        const cap = d === 1 ? Math.min(maxRB, avgRB + 6) : Math.min(maxRB + 4, avgRB + 14);
        g = Math.min(g, cap);
      }
    } else if (d === 3 && greenExcess > 8) {
      g = Math.min(g, maxRB + 4);
    }

    out[p] = r;
    out[p + 1] = g;
    out[p + 2] = b;
    out[p + 3] = a;
  }

  // Find bounding box of visible pixels
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = out[(y * width + x) * 4 + 3];
      if (a > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error('Empty sprite after chroma-key!');
  }

  // Pad bounding box by 2px safely
  minX = Math.max(0, minX - 2);
  minY = Math.max(0, minY - 2);
  maxX = Math.min(width - 1, maxX + 2);
  maxY = Math.min(height - 1, maxY + 2);

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const scale = Math.min(MAX_DRAW_W / cropW, MAX_DRAW_H / cropH);
  const drawW = Math.round(cropW * scale);
  const drawH = Math.round(cropH * scale);
  const offsetX = Math.round((TARGET_SIZE - drawW) / 2);
  const offsetY = Math.max(8, BOTTOM_Y - drawH);

  // Bilinear resample with premultiplied alpha to avoid dark/colored halos
  const norm = new PNG({ width: TARGET_SIZE, height: TARGET_SIZE });
  norm.data.fill(0);

  for (let dy = 0; dy < drawH; dy++) {
    const syFloat = minY + (dy + 0.5) / scale - 0.5;
    const y0 = Math.max(minY, Math.min(maxY, Math.floor(syFloat)));
    const y1 = Math.max(minY, Math.min(maxY, y0 + 1));
    const fy = Math.max(0, Math.min(1, syFloat - y0));

    for (let dx = 0; dx < drawW; dx++) {
      const sxFloat = minX + (dx + 0.5) / scale - 0.5;
      const x0 = Math.max(minX, Math.min(maxX, Math.floor(sxFloat)));
      const x1 = Math.max(minX, Math.min(maxX, x0 + 1));
      const fx = Math.max(0, Math.min(1, sxFloat - x0));

      const i00 = (y0 * width + x0) * 4;
      const i10 = (y0 * width + x1) * 4;
      const i01 = (y1 * width + x0) * 4;
      const i11 = (y1 * width + x1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const a00 = out[i00 + 3] / 255;
      const a10 = out[i10 + 3] / 255;
      const a01 = out[i01 + 3] / 255;
      const a11 = out[i11 + 3] / 255;

      const a = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
      const dstIdx = ((offsetY + dy) * TARGET_SIZE + (offsetX + dx)) * 4;

      if (a <= 0.004) {
        norm.data[dstIdx + 3] = 0;
        continue;
      }

      const pr = out[i00] * a00 * w00 + out[i10] * a10 * w10 + out[i01] * a01 * w01 + out[i11] * a11 * w11;
      const pg = out[i00 + 1] * a00 * w00 + out[i10 + 1] * a10 * w10 + out[i01 + 1] * a01 * w01 + out[i11 + 1] * a11 * w11;
      const pb = out[i00 + 2] * a00 * w00 + out[i10 + 2] * a10 * w10 + out[i01 + 2] * a01 * w01 + out[i11 + 2] * a11 * w11;

      norm.data[dstIdx] = Math.min(255, Math.max(0, Math.round(pr / a)));
      norm.data[dstIdx + 1] = Math.min(255, Math.max(0, Math.round(pg / a)));
      norm.data[dstIdx + 2] = Math.min(255, Math.max(0, Math.round(pb / a)));
      norm.data[dstIdx + 3] = Math.min(255, Math.max(0, Math.round(a * 255)));
    }
  }

  return norm;
}

function createVerifySheet(sprites) {
  const cell = 256;
  const sheetW = cell * sprites.length;
  const sheetH = cell * 2;
  const sheet = new PNG({ width: sheetW, height: sheetH });

  const darkBg = [21, 20, 38]; // #151426
  const lightBg = [243, 244, 248]; // #f3f4f8

  // Fill backgrounds
  for (let y = 0; y < sheetH; y++) {
    const bg = y < cell ? darkBg : lightBg;
    for (let x = 0; x < sheetW; x++) {
      const idx = (y * sheetW + x) * 4;
      sheet.data[idx] = bg[0];
      sheet.data[idx + 1] = bg[1];
      sheet.data[idx + 2] = bg[2];
      sheet.data[idx + 3] = 255;
    }
  }

  // Composite each 512x512 sprite downsampled 2x into both rows
  sprites.forEach((sprite, sIdx) => {
    for (let row = 0; row < 2; row++) {
      const baseX = sIdx * cell;
      const baseY = row * cell;
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const sx = x * 2;
          const sy = y * 2;
          const sp = (sy * TARGET_SIZE + sx) * 4;
          const sa = sprite.data[sp + 3] / 255;
          if (sa <= 0) continue;
          const dp = ((baseY + y) * sheetW + (baseX + x)) * 4;
          sheet.data[dp] = Math.round(sprite.data[sp] * sa + sheet.data[dp] * (1 - sa));
          sheet.data[dp + 1] = Math.round(sprite.data[sp + 1] * sa + sheet.data[dp + 1] * (1 - sa));
          sheet.data[dp + 2] = Math.round(sprite.data[sp + 2] * sa + sheet.data[dp + 2] * (1 - sa));
        }
      }
    }
  });

  return sheet;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const processed = [];

for (const state of STATES) {
  const inPath = path.join(RAW_DIR, `${state}.png`);
  if (!fs.existsSync(inPath)) {
    throw new Error(`Missing raw sprite: ${inPath}`);
  }
  const buf = fs.readFileSync(inPath);
  const src = PNG.sync.read(buf);
  const norm = processSprite(src);
  const outPath = path.join(OUT_DIR, `${state}.png`);
  fs.writeFileSync(outPath, PNG.sync.write(norm));
  processed.push(norm);
  console.log(`Processed ${state}.png (${src.width}x${src.height} -> ${TARGET_SIZE}x${TARGET_SIZE})`);
}

const verifySheet = createVerifySheet(processed);
const verifyPath = path.join(RAW_DIR, '_verify_sheet.png');
fs.writeFileSync(verifyPath, PNG.sync.write(verifySheet));
console.log(`Verification sheet written to ${verifyPath}`);
