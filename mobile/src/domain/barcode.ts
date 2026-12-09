/**
 * Produktnummer (GTIN/EAN) aus allem, was der Scanner liest: normale Strichcodes, aber auch die quadratischen
 * Codes auf Frischfleisch & Co. (GS1-Datamatrix, GS1-QR) und Web-Links nach GS1-Standard („…/01/04306528137263/…“).
 * Enthält ein Code keine gültige Produktnummer (z. B. nur eine Werbe-Webseite), kommt null zurück.
 */

/** Prüfziffer nach GS1 (gilt für EAN-8, UPC-A, EAN-13, GTIN-14). */
export function validGtin(digits: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(digits)) return false;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    // Von rechts gezählt: abwechselnd ×3 und ×1.
    sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

/** GTIN-14 mit führender 0 → EAN-13 (so steht sie in Open Food Facts). */
function normalize(gtin: string): string {
  return gtin.length === 14 && gtin.startsWith('0') ? gtin.slice(1) : gtin;
}

export function gtinFromCode(raw: string): string | null {
  // Kennungen der Scanner-Symbologie (]d2, ]Q3 …) und Steuerzeichen (FNC1) entfernen.
  const s = raw
    .trim()
    .replace(/^\][A-Za-z]\d/, '')
    .replace(/[\u0000-\u001f]/g, '|');

  // 1. Normaler Strichcode: nur Ziffern.
  const plain = s.replace(/\s/g, '');
  if (/^\d+$/.test(plain)) {
    if (validGtin(plain)) return normalize(plain);
    // GS1-Elementstring ohne Klammern: 01 + 14 Ziffern, danach evtl. Charge, Datum …
    const m = /^01(\d{14})/.exec(plain);
    return m && validGtin(m[1]) ? normalize(m[1]) : null;
  }

  const candidates = [
    /(?:^|\|)01(\d{14})/.exec(s)?.[1], // Elementstring mit Trennzeichen
    /\(01\)\s?(\d{14})/.exec(s)?.[1], // „(01)04306528137263(10)…“
    /\/(?:01|gtin)\/(\d{8,14})(?:[/?#]|$)/i.exec(s)?.[1], // GS1 Digital Link
    /[?&](?:gtin|ean)=(\d{8,14})(?:&|$)/i.exec(s)?.[1],
  ];
  const hit = candidates.find((c): c is string => !!c && validGtin(c));
  return hit ? normalize(hit) : null;
}

/** Kurzer US-Code (UPC-E, 8 Ziffern) → lange Form (UPC-A, 12 Ziffern). null, wenn es kein UPC-E ist. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const [n, d, c] = [code[0], code.slice(1, 7), code[7]];
  const last = Number(d[5]);
  const body =
    last <= 2
      ? `${d[0]}${d[1]}${d[5]}0000${d[2]}${d[3]}${d[4]}`
      : last === 3
        ? `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`
        : last === 4
          ? `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`
          : `${d.slice(0, 5)}0000${d[5]}`;
  const upcA = `${n}${body}${c}`;
  return validGtin(upcA) ? upcA : null;
}

/** Lange Form (UPC-A, auch als EAN-13 mit führender 0) → kurzer Code (UPC-E), falls sie sich so kürzen lässt. */
export function compressUpcA(code: string): string | null {
  const a = code.length === 13 && code.startsWith('0') ? code.slice(1) : code;
  if (!/^[01]\d{11}$/.test(a) || !validGtin(a)) return null;
  const [n, m, p, c] = [a[0], a.slice(1, 6), a.slice(6, 11), a[11]];
  let e: string | null = null;
  if (m.endsWith('00') && Number(m[2]) <= 2 && p.startsWith('00')) e = `${m[0]}${m[1]}${p.slice(2)}${m[2]}`;
  else if (m.endsWith('00') && p.startsWith('000')) e = `${m.slice(0, 3)}${p.slice(3)}3`;
  else if (m.endsWith('0') && p.startsWith('0000')) e = `${m.slice(0, 4)}${p[4]}4`;
  else if (p.startsWith('0000') && Number(p[4]) >= 5) e = `${m}${p[4]}`;
  if (!e) return null;
  const upcE = `${n}${e}${c}`;
  // Nur eindeutige Paare: zurück ausgerollt muss genau der lange Code herauskommen.
  return expandUpcE(upcE) === a ? upcE : null;
}

/**
 * Dieselbe Packung kann in Open Food Facts unter der kurzen und der langen US-Form stehen (z. B. 04963406 und
 * 049000006346). Führende Nullen gleicht Open Food Facts selbst an – die braucht es hier nicht.
 */
export function barcodeVariants(code: string): string[] {
  const other = code.length === 8 ? expandUpcE(code) : compressUpcA(code);
  return other ? [other] : [];
}
