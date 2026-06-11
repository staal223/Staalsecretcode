// Genererer PNG app-ikoner (180px + 512px) til iPhone-hjemmeskaermen
// uden eksterne afhaengigheder: haandskrevet PNG-encoder + zlib.
// Motiv: orange lyn paa moerk gradient - samme identitet som dashboardet.
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "app");

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// Lyn-polygon i normaliserede koordinater (0-1)
const BOLT = [
  [0.585, 0.10],
  [0.30, 0.56],
  [0.465, 0.56],
  [0.415, 0.90],
  [0.70, 0.44],
  [0.535, 0.44],
];

function inPoly(x, y) {
  let inside = false;
  for (let i = 0, j = BOLT.length - 1; i < BOLT.length; j = i++) {
    const [xi, yi] = BOLT[i];
    const [xj, yj] = BOLT[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function makeIcon(size, file) {
  const rows = [];
  const SS = 3; // supersampling for bloede kanter
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4); // filterbyte 0 + RGBA
    for (let x = 0; x < size; x++) {
      const t = y / size;
      // Baggrund: moerk navy-gradient
      let r = Math.round(13 + (28 - 13) * t);
      let g = Math.round(17 + (35 - 17) * t);
      let b = Math.round(23 + (51 - 23) * t);
      // Lynets daekning via supersampling
      let hits = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++)
          if (inPoly((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size)) hits++;
      const cov = hits / (SS * SS);
      if (cov > 0) {
        r = Math.round(r + (240 - r) * cov);
        g = Math.round(g + (163 - g) * cov);
        b = Math.round(b + (94 - b) * cov);
      }
      const o = 1 + x * 4;
      row[o] = r;
      row[o + 1] = g;
      row[o + 2] = b;
      row[o + 3] = 255;
    }
    rows.push(row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bitdybde
  ihdr[9] = 6; // RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, file), png);
  console.log(`Skrev ${file} (${size}x${size}, ${png.length} bytes)`);
}

makeIcon(180, "icon-180.png");
makeIcon(512, "icon-512.png");
