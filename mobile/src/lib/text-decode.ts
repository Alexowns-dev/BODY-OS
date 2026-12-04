/**
 * Bytes → Text ohne TextDecoder (nicht in jeder JS-Engine vorhanden).
 * Erkennt UTF-16 (GymBook-Export, mit oder ohne BOM) und UTF-8.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return utf16(bytes, 2, true);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return utf16(bytes, 2, false);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return utf8(bytes, 3);
  // Ohne BOM: Viele Null-Bytes an ungeraden Stellen = UTF-16 LE (ASCII-lastiger Text).
  const sample = Math.min(bytes.length, 400);
  let oddZeros = 0;
  let evenZeros = 0;
  for (let i = 0; i < sample; i++) {
    if (bytes[i] !== 0) continue;
    if (i % 2) oddZeros++;
    else evenZeros++;
  }
  if (sample >= 4 && oddZeros > sample / 4) return utf16(bytes, 0, true);
  if (sample >= 4 && evenZeros > sample / 4) return utf16(bytes, 0, false);
  return utf8(bytes, 0);
}

function utf16(b: Uint8Array, start: number, le: boolean): string {
  const units: number[] = [];
  for (let i = start; i + 1 < b.length; i += 2) units.push(le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
  return chunked(units);
}

function utf8(b: Uint8Array, start: number): string {
  const units: number[] = [];
  let i = start;
  while (i < b.length) {
    const c = b[i++];
    let cp: number;
    if (c < 0x80) cp = c;
    else if (c >= 0xc0 && c < 0xe0 && i < b.length) cp = ((c & 0x1f) << 6) | (b[i++] & 0x3f);
    else if (c >= 0xe0 && c < 0xf0 && i + 1 < b.length) cp = ((c & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
    else if (c >= 0xf0 && i + 2 < b.length) {
      cp = ((c & 0x07) << 18) | ((b[i++] & 0x3f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
    } else cp = 0xfffd;
    if (cp > 0xffff) {
      cp -= 0x10000;
      units.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else units.push(cp);
  }
  return chunked(units);
}

function chunked(units: number[]): string {
  let s = '';
  for (let i = 0; i < units.length; i += 8192) s += String.fromCharCode(...units.slice(i, i + 8192));
  return s;
}
