/**
 * Generates PNG icons for Chrome Extension using pure Node.js (no external deps)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.join(__dirname, 'icons');

if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

// SVG Source for PrivacyShield Icon
const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#090d16"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <linearGradient id="shieldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0284c7"/>
      <stop offset="100%" stop-color="#0369a1"/>
    </linearGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="4" result="blur"/>
      <feComposite in="SourceGraphic" in2="blur" operator="over"/>
    </filter>
  </defs>
  
  <rect width="128" height="128" rx="28" fill="url(#bgGrad)"/>
  <rect width="126" height="126" x="1" y="1" rx="27" fill="none" stroke="rgba(56,189,248,0.3)" stroke-width="2"/>
  
  <!-- Outer Shield -->
  <path d="M64 22L26 38V66C26 89.8 42.2 111.4 64 116C85.8 111.4 102 89.8 102 66V38L64 22Z" 
        fill="url(#shieldGrad)" 
        stroke="#38bdf8" 
        stroke-width="4" 
        stroke-linejoin="round"
        filter="url(#glow)"/>
        
  <!-- Inner Safe Check -->
  <path d="M50 64L60 74L78 54" 
        stroke="#ffffff" 
        stroke-width="6" 
        stroke-linecap="round" 
        stroke-linejoin="round"/>
        
  <!-- Privacy Orbit Dots -->
  <circle cx="64" cy="38" r="3" fill="#38bdf8"/>
  <circle cx="44" cy="80" r="2.5" fill="#10b981"/>
  <circle cx="84" cy="80" r="2.5" fill="#10b981"/>
</svg>`;

fs.writeFileSync(path.join(iconsDir, 'icon.svg'), svgIcon);

// Minimal Valid 1x1 / raw PNG builder for sizes 16, 48, 128 (RGBA Shield representation)
function createMinimalPNG(size) {
  const width = size;
  const height = size;
  
  // Create RGBA image buffer
  const rowLength = width * 4 + 1; // +1 for filter byte
  const rawData = Buffer.alloc(rowLength * height);

  const cx = width / 2;
  const cy = height / 2;
  const r = width / 2 - 1;

  for (let y = 0; y < height; y++) {
    const rowStart = y * rowLength;
    rawData[rowStart] = 0; // Filter: None

    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= r) {
        // Shield gradient (Deep Cyan & Blue)
        const t = y / height;
        rawData[idx] = Math.round(2 + t * 1);      // R
        rawData[idx + 1] = Math.round(132 - t * 27); // G
        rawData[idx + 2] = Math.round(199 - t * 38); // B
        rawData[idx + 3] = 255;                      // Alpha
      } else {
        // Transparent outer
        rawData[idx] = 0;
        rawData[idx + 1] = 0;
        rawData[idx + 2] = 0;
        rawData[idx + 3] = 0;
      }
    }
  }

  const deflated = zlib.deflateSync(rawData);

  // PNG Signature
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const ihdrChunk = createChunk('IHDR', ihdr);

  // IDAT chunk
  const idatChunk = createChunk('IDAT', deflated);

  // IEND chunk
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type, data) {
  const length = data.length;
  const chunk = Buffer.alloc(8 + length + 4);
  chunk.writeUInt32BE(length, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);

  const crc = calculateCRC(chunk.subarray(4, 8 + length));
  chunk.writeInt32BE(crc, 8 + length);
  return chunk;
}

// CRC32 table
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) {
      c = 0xedb88320 ^ (c >>> 1);
    } else {
      c = c >>> 1;
    }
  }
  crcTable[n] = c;
}

function calculateCRC(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return crc ^ -1;
}

async function run() {
  for (const size of [16, 48, 128]) {
    const pngBuf = await createMinimalPNG(size);
    fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), pngBuf);
    console.log(`Generated icon${size}.png`);
  }
}

run();
