#!/usr/bin/env node
'use strict';

/**
 * Zero-dependency PNG icon generator for Chrome/Edge extension icons
 * (16x16, 32x32, 48x48, 128x128). Draws a rounded indigo-to-violet gradient
 * badge with a crisp white "A" / antigravity orbit mark.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT_DIR = path.resolve(__dirname, '..', 'icons');
const SIZES = [16, 32, 48, 128];

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      // Rounded rect signed distance
      const cx = Math.max(radius, Math.min(size - radius, x + 0.5));
      const cy = Math.max(radius, Math.min(size - radius, y + 0.5));
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - radius;
      if (dist > 0.7) {
        rgba[idx + 3] = 0;
        continue;
      }

      const bgAlpha = dist < -0.7 ? 1 : Math.max(0, Math.min(1, 0.5 - dist / 1.4));

      // Diagonal indigo -> violet gradient
      const t = (nx + ny) * 0.5;
      let r = Math.round(37 + (124 - 37) * t);
      let g = Math.round(99 + (58 - 99) * t);
      let b = Math.round(235 + (237 - 235) * t);

      // Stylized white "A" chevron + crossbar (antigravity emblem)
      const inLeftLeg =
        ny >= 0.24 && ny <= 0.78 &&
        Math.abs((nx - 0.5) + (ny - 0.24) * 0.48) <= 0.068;
      const inRightLeg =
        ny >= 0.24 && ny <= 0.78 &&
        Math.abs((nx - 0.5) - (ny - 0.24) * 0.48) <= 0.068;
      const inCrossbar =
        ny >= 0.56 && ny <= 0.65 &&
        Math.abs(nx - 0.5) <= 0.16;

      if (inLeftLeg || inRightLeg || inCrossbar) {
        r = 255;
        g = 255;
        b = 255;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = Math.round(bgAlpha * 255);
    }
  }

  return encodePng(size, size, rgba);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const size of SIZES) {
    const outPath = path.join(OUT_DIR, `icon${size}.png`);
    fs.writeFileSync(outPath, drawIcon(size));
    console.log(`[ok] Generated ${path.relative(process.cwd(), outPath)}`);
  }
}

main();
