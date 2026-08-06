import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

// Bold, solid (counter-free) block-letter silhouettes, evaluated in a cell-local
// coordinate space (0,0)-(cw,ch). Simple shapes read cleanly even at 16px.
function letterD(lx, ly, cw, ch, st) {
  if (lx <= st) return true;
  const bcx = st, bcy = ch / 2, brx = cw - st, bry = ch / 2;
  if (lx < bcx) return false;
  const dx = (lx - bcx) / brx, dy = (ly - bcy) / bry;
  return dx * dx + dy * dy <= 1;
}

function letterB(lx, ly, cw, ch, st) {
  if (lx <= st) return true;
  const brx = (cw - st) * 0.95;
  const topCy = ch * 0.27, topRy = ch * 0.29;
  const botCy = ch * 0.73, botRy = ch * 0.29;
  const inTop = ((lx - st) / brx) ** 2 + ((ly - topCy) / topRy) ** 2 <= 1;
  const inBot = ((lx - st) / brx) ** 2 + ((ly - botCy) / botRy) ** 2 <= 1;
  return lx >= st && (inTop || inBot);
}

function letterM(lx, ly, cw, ch, st) {
  if (lx <= st || lx >= cw - st) return true;
  const vBottom = ch * 0.58;
  if (ly > vBottom) return false;
  const t = ly / vBottom;
  const xLine1 = st + (cw / 2 - st) * t;
  const xLine2 = cw - xLine1;
  const half = st * 0.52;
  return Math.abs(lx - xLine1) <= half || Math.abs(lx - xLine2) <= half;
}

function letterE(lx, ly, cw, ch, st) {
  if (lx <= st) return true;
  const armLen = cw * 0.88;
  if (lx > armLen) return false;
  if (ly <= st) return true;
  if (ly >= ch - st) return true;
  return Math.abs(ly - ch / 2) <= st * 0.5;
}

function downloadIcon(lx, ly, cw, ch) {
  const cx = cw / 2, cy = ch * 0.44;
  const nx = (lx - cx) / (cw * 0.5);
  const ny = (ly - cy) / (ch * 0.5);
  const inStem = Math.abs(nx) <= 0.16 && ny >= -0.62 && ny <= 0.05;
  const inHead = ny >= -0.05 && ny <= 0.5 && Math.abs(nx) <= (0.55 - ny) * 0.8;
  const inTray = ny >= 0.68 && ny <= 0.86 && Math.abs(nx) <= 0.7;
  return inStem || inHead || inTray;
}

const LETTERS = { D: letterD, B: letterB, M: letterM, E: letterE };

function drawIcon(N) {
  const px = new Uint8Array(N * N * 4);
  const set = (x, y, r, g, b, a) => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = (y * N + x) * 4;
    const srcA = a / 255;
    const dstA = px[i + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;
    px[i] = (r * srcA + px[i] * dstA * (1 - srcA)) / outA;
    px[i + 1] = (g * srcA + px[i + 1] * dstA * (1 - srcA)) / outA;
    px[i + 2] = (b * srcA + px[i + 2] * dstA * (1 - srcA)) / outA;
    px[i + 3] = outA * 255;
  };

  const AA = 4; // supersample factor for edge smoothing
  const cornerR = N * 0.22;
  const bg1 = [10, 10, 10]; // near-black
  const bg2 = [90, 10, 14]; // deep red

  const inRoundedSquare = (x, y) => {
    const cx = Math.min(Math.max(x, cornerR), N - cornerR);
    const cy = Math.min(Math.max(y, cornerR), N - cornerR);
    const dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy <= cornerR * cornerR + 0.5;
  };

  // background: black-to-red diagonal gradient, rounded-corner square, antialiased edge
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

  // thin red ring accent just inside the rounded edge
  const ringInset = N * 0.035;
  const inRing = (x, y) => {
    const cx = Math.min(Math.max(x, cornerR), N - cornerR);
    const cy = Math.min(Math.max(y, cornerR), N - cornerR);
    const dx = x - cx, dy = y - cy;
    const d2 = dx * dx + dy * dy;
    const outer = cornerR * cornerR + 0.5;
    const inner = (cornerR - N * 0.018) * (cornerR - N * 0.018);
    return d2 <= outer && d2 >= inner;
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const nearEdge = x < ringInset || x > N - ringInset || y < ringInset || y > N - ringInset;
      if (!nearEdge) continue;
      let coverage = 0;
      for (let sy = 0; sy < AA; sy++) {
        for (let sx = 0; sx < AA; sx++) {
          const px_ = x + (sx + 0.5) / AA;
          const py_ = y + (sy + 0.5) / AA;
          if (inRing(px_, py_)) coverage++;
        }
      }
      if (coverage > 0) set(x, y, 220, 38, 38, 90 * (coverage / (AA * AA)));
    }
  }

  // 3-column x 2-row grid: D D B / M E [download]
  const grid = [
    ['D', 'D', 'B'],
    ['M', 'E', null],
  ];
  const pad = N * 0.14;
  const gutter = N * 0.05;
  const gridW = N - 2 * pad;
  const gridH = N - 2 * pad;
  const cellW = (gridW - 2 * gutter) / 3;
  const cellH = (gridH - gutter) / 2;
  const st = Math.min(cellW, cellH) * 0.3;

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const cell = grid[row][col];
      const ox = pad + col * (cellW + gutter);
      const oy = pad + row * (cellH + gutter);
      const isIcon = cell === null;
      const pred = isIcon ? downloadIcon : LETTERS[cell];
      const x0 = Math.floor(ox), x1 = Math.ceil(ox + cellW);
      const y0 = Math.floor(oy), y1 = Math.ceil(oy + cellH);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          let coverage = 0;
          for (let sy = 0; sy < AA; sy++) {
            for (let sx = 0; sx < AA; sx++) {
              const sxp = x + (sx + 0.5) / AA - ox;
              const syp = y + (sy + 0.5) / AA - oy;
              if (sxp < 0 || syp < 0 || sxp > cellW || syp > cellH) continue;
              const hit = isIcon ? pred(sxp, syp, cellW, cellH) : pred(sxp, syp, cellW, cellH, st);
              if (hit) coverage++;
            }
          }
          if (coverage > 0) set(x, y, 255, 255, 255, 255 * (coverage / (AA * AA)));
        }
      }
    }
  }

  return Buffer.from(px);
}

const sizes = [16, 32, 48, 128];
const outDir = path.join(__dirname, '..', 'public', 'icons');
for (const size of sizes) {
  const rgba = drawIcon(size);
  const png = encodePNG(size, size, rgba);
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), png);
  console.log(`wrote icon-${size}.png`);
}
