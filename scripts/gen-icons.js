const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function lerp(a, b, t) { return a + (b - a) * t; }

function crc32(buf) {
  let c;
  const table = crc32.table || (crc32.table = (() => {
    const t = [];
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })());
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawIcon(N) {
  const px = new Uint8Array(N * N * 4);
  const set = (x, y, r, g, b, a) => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = (y * N + x) * 4;
    // simple alpha-over compositing against existing pixel
    const srcA = a / 255;
    const dstA = px[i + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;
    px[i] = (r * srcA + px[i] * dstA * (1 - srcA)) / outA;
    px[i + 1] = (g * srcA + px[i + 1] * dstA * (1 - srcA)) / outA;
    px[i + 2] = (b * srcA + px[i + 2] * dstA * (1 - srcA)) / outA;
    px[i + 3] = outA * 255;
  };

  const cornerR = N * 0.22;
  const bg1 = [67, 56, 202]; // indigo-700
  const bg2 = [126, 34, 206]; // purple-700

  const inRoundedSquare = (x, y) => {
    const cx = Math.min(Math.max(x, cornerR), N - cornerR);
    const cy = Math.min(Math.max(y, cornerR), N - cornerR);
    const dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy <= cornerR * cornerR + 0.5;
  };

  // background with diagonal gradient + antialiased rounded-corner edge
  const AA = 2; // supersample factor for edge smoothing
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let coverage = 0;
      for (let sy = 0; sy < AA; sy++) {
        for (let sx = 0; sx < AA; sx++) {
          const px_ = x + (sx + 0.5) / AA;
          const py_ = y + (sy + 0.5) / AA;
          if (inRoundedSquare(px_, py_)) coverage++;
        }
      }
      if (coverage === 0) continue;
      const t = (x + y) / (2 * N);
      const r = lerp(bg1[0], bg2[0], t);
      const g = lerp(bg1[1], bg2[1], t);
      const b = lerp(bg1[2], bg2[2], t);
      set(x, y, r, g, b, 255 * (coverage / (AA * AA)));
    }
  }

  // "D" monogram: vertical bar + right bowl (solid, no counter) in white
  const barLeft = N * 0.27, barRight = N * 0.42;
  const barTop = N * 0.24, barBottom = N * 0.76;
  const bowlCx = N * 0.42, bowlCy = N * 0.5;
  const bowlRx = N * 0.23, bowlRy = N * 0.26;

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let coverage = 0;
      for (let sy = 0; sy < AA; sy++) {
        for (let sx = 0; sx < AA; sx++) {
          const px_ = x + (sx + 0.5) / AA;
          const py_ = y + (sy + 0.5) / AA;
          const inBar = px_ >= barLeft && px_ <= barRight && py_ >= barTop && py_ <= barBottom;
          const dx = (px_ - bowlCx) / bowlRx;
          const dy = (py_ - bowlCy) / bowlRy;
          const inBowl = px_ >= bowlCx && (dx * dx + dy * dy) <= 1;
          if (inBar || inBowl) coverage++;
        }
      }
      if (coverage > 0) set(x, y, 255, 255, 255, 255 * (coverage / (AA * AA)));
    }
  }

  // small downward export-arrow accent, bottom-right, amber
  const ax = N * 0.685, ay = N * 0.685, asz = N * 0.19;
  const amber = [245, 158, 11];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let coverage = 0;
      for (let sy = 0; sy < AA; sy++) {
        for (let sx = 0; sx < AA; sx++) {
          const px_ = x + (sx + 0.5) / AA - ax;
          const py_ = y + (sy + 0.5) / AA - ay;
          // downward chevron/arrow made of a triangle + stem, normalized to asz
          const nx = px_ / asz, ny = py_ / asz;
          const inStem = nx >= -0.18 && nx <= 0.18 && ny >= -0.6 && ny <= 0.05;
          const inHead = ny >= -0.05 && ny <= 0.55 && Math.abs(nx) <= (0.55 - ny) * 0.85;
          if (inStem || inHead) coverage++;
        }
      }
      if (coverage > 0) set(x, y, amber[0], amber[1], amber[2], 255 * (coverage / (AA * AA)));
    }
  }

  return Buffer.from(px);
}

const sizes = [16, 32, 48, 128];
const outDir = path.join(__dirname, '..', 'icons');
for (const size of sizes) {
  const rgba = drawIcon(size);
  const png = encodePNG(size, size, rgba);
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), png);
  console.log(`wrote icon-${size}.png`);
}
