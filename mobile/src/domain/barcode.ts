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
