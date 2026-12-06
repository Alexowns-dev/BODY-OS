"""
Erzeugt src/domain/bls-data.ts aus dem Bundeslebensmittelschlüssel (BLS) 4.0.

Quelle: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 – Deutsche Nährstoffdatenbank.
Karlsruhe. DOI: 10.25826/Data20251217-134202-0 · Lizenz: CC BY 4.0 · Download: https://blsdb.de/download

Aufruf (aus dem Ordner mobile):  python -I scripts/bls-import.py <Pfad zu BLS_4_0_Daten_2025_DE.xlsx>
Liest nur die Tabelle (ohne Zusatzpakete) und übernimmt pro Lebensmittel: Code, Name, kcal, Protein,
Kohlenhydrate, Fett, Ballaststoffe – jeweils pro 100 g.
"""
import json, re, sys, zipfile
import xml.etree.ElementTree as ET

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
OUT = 'src/domain/bls-data.ts'
COLS = {'kcal': 'ENERCC', 'protein': 'PROT625', 'carbs': 'CHO', 'fat': 'FAT', 'fiber': 'FIBT'}


def col_idx(ref):
    n = 0
    for ch in re.match(r'([A-Z]+)', ref).group(1):
        n = n * 26 + ord(ch) - 64
    return n - 1


def rows(path):
    z = zipfile.ZipFile(path)
    strings = []
    for _, el in ET.iterparse(z.open('xl/sharedStrings.xml')):
        if el.tag == NS + 'si':
            strings.append(''.join(t.text or '' for t in el.iter(NS + 't')))
            el.clear()
    for _, el in ET.iterparse(z.open('xl/worksheets/sheet1.xml')):
        if el.tag != NS + 'row':
            continue
        cells = {}
        for c in el.findall(NS + 'c'):
            v = c.find(NS + 'v')
            if c.get('t') == 'inlineStr':
                cells[col_idx(c.get('r'))] = ''.join(x.text or '' for x in c.iter(NS + 't'))
            elif v is not None:
                cells[col_idx(c.get('r'))] = strings[int(v.text)] if c.get('t') == 's' else v.text
        el.clear()
        yield cells


def number(v):
    if v in (None, '', '-'):
        return None
    s = str(v).strip()
    # „TR“ (Spuren) und Werte unter der Nachweisgrenze zählen als 0.
    if s == 'TR' or s.startswith('<'):
        return 0.0
    return float(s.replace(',', '.'))


def fmt(x, digits):
    s = f'{round(x, digits):.{digits}f}'.rstrip('0').rstrip('.') if digits else str(round(x))
    return s or '0'


# Getränke in ml: Getränkegruppen N (alkoholfrei) und P (alkoholisch) außer Pulver, dazu Trinkmilch & Co.
DRINK_NAME = re.compile(r'^(H-|Roh|Ziegen|Schaf|Butter|Voll)?milch\b|^Kefir\b|^Trinkjoghurt\b|^\w*drink\b', re.I)
# Säfte & Co. stehen bei Obst/Gemüse: nur wenn der Name mit einem Wort auf -saft, -nektar, -schorle beginnt
# (nicht „Hähnchenbrustfilet im eigenen Saft“).
DRINK_HEAD = re.compile(r'^\S*(saft|nektar|schorle|smoothie)(\s|$)', re.I)
NOT_DRINK = re.compile(r'pulver|kondens', re.I)
# Säuglings- und Beikost passt nicht in eine Fitness-App.
SKIP = re.compile(r'Beikost|Säugling', re.I)


def main(path):
    it = rows(path)
    header = next(it)
    idx = {}
    for i, h in header.items():
        code = str(h).split(' ')[0]
        for key, c in COLS.items():
            if code == c and '[' in str(h):
                idx[key] = i
    assert set(idx) == set(COLS), idx
    lines, skipped = [], 0
    for r in it:
        code, name = r.get(0), (r.get(1) or '').strip()
        vals = {k: number(r.get(i)) for k, i in idx.items()}
        if not code or not name or SKIP.search(name) or any(vals[k] is None for k in ('kcal', 'protein', 'carbs', 'fat')):
            skipped += 1
            continue
        if '|' in name or '\n' in name:
            raise SystemExit(f'Unerwartetes Zeichen in {code}')
        head = name.split(',')[0].strip()
        drink = (code[0] in 'NP' or DRINK_NAME.search(name) or DRINK_HEAD.search(head)) and not NOT_DRINK.search(name)
        lines.append('|'.join([
            code, name, fmt(vals['kcal'], 0), fmt(vals['protein'], 1), fmt(vals['carbs'], 1), fmt(vals['fat'], 1),
            '' if vals['fiber'] is None else fmt(vals['fiber'], 1), 'ml' if drink else 'g',
        ]))
    body = '\n'.join(lines)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write('/**\n')
        f.write(' * Bundeslebensmittelschlüssel (BLS) 4.0 – automatisch erzeugt mit scripts/bls-import.py, nicht von Hand ändern.\n')
        f.write(' * Quelle: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 – Deutsche Nährstoffdatenbank.\n')
        f.write(' * Karlsruhe. DOI: 10.25826/Data20251217-134202-0 · Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n')
        f.write(' * Geändert: nur Kernwerte übernommen, gerundet, Säuglings-/Beikost ausgelassen, Getränke in ml.\n')
        f.write(' * Zeile: Code|Name|kcal|Protein|Kohlenhydrate|Fett|Ballaststoffe|Einheit (pro 100 g bzw. ml)\n')
        f.write(' */\n')
        f.write(f'export const BLS_DATA = {json.dumps(body, ensure_ascii=False)};\n')
    print(f'{len(lines)} Lebensmittel, {skipped} übersprungen -> {OUT}')


if __name__ == '__main__':
    main(sys.argv[1])
