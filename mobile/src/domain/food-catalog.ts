/**
 * Grundnahrungsmittel mit typischen Richtwerten pro 100 g (gerundete Durchschnittswerte
 * aus gängigen Nährwerttabellen). Für Markenprodukte gibt es Barcode und Online-Suche.
 * Portionen: typische Mengen, damit ein Tap reicht („1 Ei“ statt 60 g eintippen).
 */

type P = { label: string; grams: number };
export type BasicFood = {
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Ballaststoffe pro 100 g (gerundete Tabellenwerte; 0 = praktisch keine). */
  fiber: number;
  portions: P[];
  unit?: 'ml';
};

/**
 * Ballaststoffe pro 100 g. Fehlt ein Name hier, hat das Lebensmittel praktisch keine (Fleisch, Fisch,
 * Milchprodukte, Öl, Zucker, Getränke).
 */
const FIBER: Record<string, number> = {
  Haferflocken: 10,
  'Reis, ungekocht': 1.4,
  'Reis, gekocht': 0.4,
  'Nudeln, ungekocht': 3,
  'Nudeln, gekocht': 1.8,
  'Kartoffeln, gekocht': 1.7,
  'Süßkartoffel, gekocht': 3,
  Vollkornbrot: 8,
  Toastbrot: 3,
  'Brötchen (Weizen)': 3,
  'Wrap / Tortilla (Weizen)': 3,
  Reiswaffel: 3,
  Banane: 2,
  Apfel: 2.4,
  'Beeren, gemischt (TK)': 4,
  Brokkoli: 3,
  Paprika: 2,
  Gurke: 0.5,
  Tomate: 1.2,
  'Salat, gemischt': 1.5,
  Avocado: 7,
  Erdnussbutter: 6,
  Mandeln: 12,
  'Linsen, gekocht': 8,
  'Kidneybohnen, abgetropft': 6,
  'Tofu natur': 2,
};

/** Getränke: Menge in ml, Nährwerte pro 100 ml. */
const ml = (b: BasicFood): BasicFood => ({ ...b, unit: 'ml' });

const f = (name: string, kcal: number, protein: number, carbs: number, fat: number, portions: P[] = []): BasicFood => ({
  name,
  kcal,
  protein,
  carbs,
  fat,
  fiber: FIBER[name] ?? 0,
  portions,
});

export const BASIC_FOODS: readonly BasicFood[] = [
  // Fleisch & Fisch (roh, wenn nicht anders angegeben)
  f('Hähnchenbrust, roh', 110, 23.5, 0, 1.5, [{ label: '1 Filet', grams: 180 }]),
  f('Putenbrust, roh', 105, 24, 0, 1, [{ label: '1 Filet', grams: 180 }]),
  f('Rinderhack 5 % Fett, roh', 125, 21, 0, 5, [{ label: '1 Packung', grams: 400 }]),
  f('Rinderhack gemischt, roh', 250, 18, 0, 20, [{ label: '1 Packung', grams: 400 }]),
  f('Rindersteak (Hüfte), roh', 120, 22, 0, 3.5, [{ label: '1 Steak', grams: 200 }]),
  f('Lachs, roh', 205, 20, 0, 14, [{ label: '1 Filet', grams: 125 }]),
  f('Thunfisch im eigenen Saft, abgetropft', 110, 25, 0, 1, [{ label: '1 Dose', grams: 150 }]),
  f('Garnelen, roh', 85, 19, 0, 1, [{ label: '1 Packung', grams: 200 }]),
  f('Kochschinken', 115, 20, 1, 3.5, [{ label: '1 Scheibe', grams: 20 }]),

  // Eier & Milchprodukte
  f('Ei (Hühnerei)', 155, 13, 1, 11, [{ label: '1 Ei (M)', grams: 60 }]),
  f('Eiklar', 50, 11, 0.7, 0.2, [{ label: '1 Eiklar', grams: 35 }]),
  f('Magerquark', 67, 12, 4, 0.3, [{ label: '1 Becher', grams: 250 }, { label: '1 Esslöffel', grams: 30 }]),
  f('Skyr natur', 63, 11, 4, 0.2, [{ label: '1 Becher', grams: 450 }, { label: '1 Schale', grams: 150 }]),
  f('Griechischer Joghurt 10 %', 120, 4, 4, 10, [{ label: '1 Schale', grams: 150 }]),
  f('Joghurt 1,5 %', 47, 3.5, 4.5, 1.5, [{ label: '1 Schale', grams: 150 }]),
  f('Hüttenkäse', 98, 12.5, 3, 4.3, [{ label: '1 Becher', grams: 200 }]),
  ml(f('Milch 1,5 %', 47, 3.4, 4.9, 1.5, [{ label: '1 Glas', grams: 250 }])),
  ml(f('Milch 3,5 %', 64, 3.3, 4.8, 3.5, [{ label: '1 Glas', grams: 250 }])),
  f('Gouda 45 % i. Tr.', 360, 25, 0, 29, [{ label: '1 Scheibe', grams: 25 }]),
  f('Mozzarella', 250, 18, 1, 19, [{ label: '1 Kugel', grams: 125 }]),
  f('Proteinpulver (Whey)', 380, 78, 6, 5, [{ label: '1 Messlöffel', grams: 30 }]),

  // Getreide, Brot, Beilagen
  f('Haferflocken', 370, 13.5, 59, 7, [{ label: '1 Portion', grams: 60 }, { label: '1 Esslöffel', grams: 10 }]),
  f('Reis, ungekocht', 350, 7, 78, 0.6, [{ label: '1 Portion', grams: 80 }]),
  f('Reis, gekocht', 130, 2.7, 28, 0.3, [{ label: '1 Portion', grams: 200 }]),
  f('Nudeln, ungekocht', 355, 12.5, 71, 1.5, [{ label: '1 Portion', grams: 100 }]),
  f('Nudeln, gekocht', 150, 5, 30, 0.9, [{ label: '1 Portion', grams: 250 }]),
  f('Kartoffeln, gekocht', 72, 2, 15, 0.1, [{ label: '1 Kartoffel', grams: 100 }]),
  f('Süßkartoffel, gekocht', 86, 1.6, 20, 0.1, [{ label: '1 Süßkartoffel', grams: 200 }]),
  f('Vollkornbrot', 220, 7.5, 40, 1.5, [{ label: '1 Scheibe', grams: 50 }]),
  f('Toastbrot', 265, 8, 48, 3.5, [{ label: '1 Scheibe', grams: 25 }]),
  f('Brötchen (Weizen)', 270, 9, 53, 1.5, [{ label: '1 Brötchen', grams: 55 }]),
  f('Wrap / Tortilla (Weizen)', 300, 8.5, 50, 7, [{ label: '1 Wrap', grams: 62 }]),
  f('Reiswaffel', 385, 8, 81, 3, [{ label: '1 Waffel', grams: 8 }]),

  // Obst & Gemüse
  f('Banane', 93, 1.1, 20, 0.2, [{ label: '1 Banane', grams: 120 }]),
  f('Apfel', 54, 0.3, 12, 0.4, [{ label: '1 Apfel', grams: 150 }]),
  f('Beeren, gemischt (TK)', 45, 1, 8, 0.5, [{ label: '1 Handvoll', grams: 80 }]),
  f('Brokkoli', 35, 3, 4, 0.4, [{ label: '1 Portion', grams: 200 }]),
  f('Paprika', 30, 1, 5, 0.4, [{ label: '1 Paprika', grams: 150 }]),
  f('Gurke', 12, 0.6, 1.8, 0.2, [{ label: '1/2 Gurke', grams: 200 }]),
  f('Tomate', 18, 0.9, 2.6, 0.2, [{ label: '1 Tomate', grams: 100 }]),
  f('Salat, gemischt', 15, 1.2, 1.5, 0.2, [{ label: '1 Schüssel', grams: 100 }]),
  f('Avocado', 160, 2, 2, 15, [{ label: '1/2 Avocado', grams: 70 }]),

  // Fette, Nüsse, Sonstiges
  f('Olivenöl', 884, 0, 0, 100, [{ label: '1 Esslöffel', grams: 10 }]),
  f('Butter', 741, 0.7, 0.6, 83, [{ label: '1 Teelöffel', grams: 5 }, { label: 'für 1 Brot', grams: 10 }]),
  f('Erdnussbutter', 610, 25, 13, 50, [{ label: '1 Esslöffel', grams: 15 }]),
  f('Mandeln', 610, 21, 6, 53, [{ label: '1 Handvoll', grams: 30 }]),
  f('Linsen, gekocht', 115, 9, 17, 0.4, [{ label: '1 Portion', grams: 200 }]),
  f('Kidneybohnen, abgetropft', 100, 7, 14, 0.5, [{ label: '1 Dose', grams: 250 }]),
  f('Tofu natur', 125, 13, 2, 7, [{ label: '1 Packung', grams: 200 }]),
  f('Honig', 305, 0.4, 76, 0, [{ label: '1 Teelöffel', grams: 10 }]),
  f('Zucker', 400, 0, 100, 0, [{ label: '1 Teelöffel', grams: 5 }]),
  ml(f('Cola', 42, 0, 10.6, 0, [{ label: '1 Glas', grams: 250 }, { label: '1 Flasche', grams: 500 }])),
  ml(f('Bier (Pils)', 42, 0.5, 3, 0, [{ label: '1 Flasche', grams: 500 }])),
];
