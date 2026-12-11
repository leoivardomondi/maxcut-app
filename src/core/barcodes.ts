/**
 * Pure TypeScript SVG generators for Code 39 Barcodes (Job Codes) and
 * deterministic compact 2D Matrix / QR-style codes (Panel Notes) — zero external dependencies.
 */

const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', 'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw',
  'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn', 'F': 'nnwnwwnnn',
  'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
  'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww',
  'O': 'wnnnwnnwn', 'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn',
  'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn', 'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw',
  'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn', 'Z': 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn',
};

export function generateCode39Svg(text: string, height = 28): string {
  const clean = (text || 'JOB')
    .toUpperCase()
    .replace(/[^0-9A-Z\-.\s$/+%]/g, '')
    .slice(0, 24);
  const encoded = `*${clean || 'JOB'}*`;

  const narrow = 1.4;
  const wide = 3.4;
  const gap = 1.4;
  let x = 2;
  const rects: string[] = [];

  for (const ch of encoded) {
    const pattern = CODE39_MAP[ch] || CODE39_MAP['-'];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === 'w' ? wide : narrow;
      if (i % 2 === 0) {
        rects.push(`<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${height}" fill="#000"/>`);
      }
      x += w;
    }
    x += gap;
  }

  const totalW = Math.ceil(x + 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${height + 10}" width="100%" height="${height + 10}" preserveAspectRatio="xMidYMid meet">
    ${rects.join('')}
    <text x="${(totalW / 2).toFixed(1)}" y="${height + 8.5}" text-anchor="middle" font-family="monospace" font-size="8" fill="#000">${clean || 'JOB'}</text>
  </svg>`;
}

/**
 * Generates a compact 21x21 QR-style matrix SVG with authentic finder patterns
 * encoding the panel note/code deterministically for workshop scanning labels.
 */
export function generateQrMatrixSvg(payload: string, sizePx = 44): string {
  const n = 21;
  const grid: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const reserved: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
        reserved[rr][cc] = true;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[rr][cc] = false;
        } else {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[rr][cc] = border || center;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    reserved[6][i] = true;
    grid[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    grid[i][6] = i % 2 === 0;
  }

  // Deterministic bit stream from payload bytes + FNV hash checksum
  const text = payload || 'MAXCUT';
  const bytes: number[] = [];
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    const b = text.charCodeAt(i) & 0xff;
    bytes.push(b);
    hash ^= b;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  bytes.push((hash >>> 24) & 0xff, (hash >>> 16) & 0xff, (hash >>> 8) & 0xff, hash & 0xff);

  let bitIdx = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (reserved[r][c]) continue;
      const b = bytes[Math.floor(bitIdx / 8) % bytes.length];
      const bit = (b >> (7 - (bitIdx % 8))) & 1;
      const mask = (r + c) % 2 === 0 ? 1 : 0;
      grid[r][c] = (bit ^ mask) === 1;
      bitIdx++;
    }
  }

  const rects: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c]) {
        rects.push(`<rect x="${c + 1}" y="${r + 1}" width="1" height="1" fill="#000"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2} ${n + 2}" width="${sizePx}" height="${sizePx}">
    <rect width="${n + 2}" height="${n + 2}" fill="#fff"/>
    ${rects.join('')}
  </svg>`;
}
