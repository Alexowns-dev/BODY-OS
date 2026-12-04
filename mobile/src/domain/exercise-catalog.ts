/**
 * Start-Übungskatalog. Struktur wie GymBook (Bereich, primäre/sekundäre Muskeln).
 * Alle 37 Übungen aus deinem GymBook-Export sind mit identischem Namen enthalten,
 * damit der Import (Schritt 7) sie eindeutig zuordnen kann.
 */

export const AREAS = ['Brust', 'Rücken', 'Schultern', 'Arme', 'Beine', 'Gesäss', 'Bauch', 'Kardio', 'Dehnen'] as const;
export type Area = (typeof AREAS)[number];

export const EQUIPMENT = ['Langhantel', 'Kurzhantel', 'Kabel', 'Maschine', 'Körpergewicht', 'Kettlebell', 'Sonstiges'] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export type Tracking = 'weight_reps' | 'reps' | 'time' | 'distance_time';

export type CatalogExercise = {
  id: string;
  name: string;
  area: Area;
  primary: string[];
  secondary: string[];
  equipment: Equipment;
  tracking: Tracking;
  stepKg: number;
};

type Row = [name: string, area: Area, primary: string, secondary: string, equipment: Equipment, tracking?: Tracking];

// Muskelnamen wie in GymBook.
const rows: Row[] = [
  // Brust
  ['Bankdrücken mit Langhantel', 'Brust', 'Brustmuskeln', 'Schultermuskeln, Armstrecker', 'Langhantel'],
  ['Bankdrücken mit Kurzhanteln', 'Brust', 'Brustmuskeln', 'Schultermuskeln, Armstrecker', 'Kurzhantel'],
  ['Schrägbankdrücken mit Langhantel', 'Brust', 'Brustmuskeln', 'Schultermuskeln, Armstrecker', 'Langhantel'],
  ['Schrägbankdrücken mit Kurzhanteln', 'Brust', 'Brustmuskeln', 'Schultermuskeln, Armstrecker', 'Kurzhantel'],
  ['Bankdrücken am Gerät Sitzend', 'Brust', 'Brustmuskeln', 'Armstrecker', 'Maschine'],
  ['Schrägbankdrücken am Gerät', 'Brust', 'Brustmuskeln', 'Schultermuskeln, Armstrecker', 'Maschine'],
  ['Butterfly am Gerät', 'Brust', 'Brustmuskeln', '', 'Maschine'],
  ['Flyings am Tiefen Kabel', 'Brust', 'Brustmuskeln', '', 'Kabel'],
  ['Flyings am Kabel Stehend', 'Brust', 'Brustmuskeln', '', 'Kabel'],
  ['Flyings mit Kurzhanteln', 'Brust', 'Brustmuskeln', '', 'Kurzhantel'],
  ['Liegestützen', 'Brust', 'Brustmuskeln', 'Schultermuskeln, Armstrecker', 'Körpergewicht'],
  ['Dips', 'Brust', 'Brustmuskeln, Armstrecker', 'Schultermuskeln', 'Körpergewicht'],
  // Rücken
  ['Lat-Ziehen mit Breitem Griff', 'Rücken', 'Kapuzenmuskel, Rückenmuskeln', 'Armbeuger', 'Kabel'],
  ['Lat-Ziehen mit Engem Griff', 'Rücken', 'Rückenmuskeln', 'Kapuzenmuskel, Armbeuger', 'Kabel'],
  ['Klimmzüge', 'Rücken', 'Kapuzenmuskel, Rückenmuskeln', 'Armbeuger', 'Körpergewicht'],
  ['Rudern am Kabel Sitzend', 'Rücken', 'Rückenmuskeln', 'Schultermuskeln, Kapuzenmuskel, Lendenmuskeln, Armbeuger', 'Kabel'],
  ['Rudern am Gerät', 'Rücken', 'Rückenmuskeln, Kapuzenmuskel', 'Schultermuskeln, Armbeuger', 'Maschine'],
  ['Rudern mit Langhantel', 'Rücken', 'Kapuzenmuskel, Rückenmuskeln', 'Schultermuskeln, Lendenmuskeln, Armbeuger', 'Langhantel'],
  ['Einarmiges Rudern mit Kurzhantel', 'Rücken', 'Kapuzenmuskel, Rückenmuskeln', 'Schultermuskeln, Armbeuger', 'Kurzhantel'],
  ['T-Bar-Rudern', 'Rücken', 'Rückenmuskeln, Kapuzenmuskel', 'Schultermuskeln, Lendenmuskeln, Armbeuger', 'Langhantel'],
  ['Überzüge am Kabel', 'Rücken', 'Rückenmuskeln', 'Brustmuskeln', 'Kabel'],
  ['Kreuzheben mit Langhantel', 'Rücken', 'Kapuzenmuskel, Lendenmuskeln, Gesässmuskeln, Quadrizeps', 'Rückenmuskeln, Gerade Bauchmuskeln, Schräge Bauchmuskeln, Oberschenkelbeuger', 'Langhantel'],
  ['Oberkörperheben', 'Rücken', 'Lendenmuskeln', 'Gesässmuskeln, Oberschenkelbeuger', 'Körpergewicht'],
  ['Shrugs mit Kurzhanteln', 'Rücken', 'Kapuzenmuskel', '', 'Kurzhantel'],
  // Schultern
  ['Hochstemmen der Kurzhanteln', 'Schultern', 'Schultermuskeln', 'Armstrecker', 'Kurzhantel'],
  ['Hochstemmen am Gerät', 'Schultern', 'Schultermuskeln', 'Brustmuskeln, Armstrecker', 'Maschine'],
  ['Hochstemmen mit Langhantel Stehend', 'Schultern', 'Schultermuskeln', 'Armstrecker, Kapuzenmuskel', 'Langhantel'],
  ['Seitwärtsheben mit Kurzhanteln', 'Schultern', 'Schultermuskeln', 'Kapuzenmuskel', 'Kurzhantel'],
  ['Seitwärtsheben mit Kugelhanteln', 'Schultern', 'Schultermuskeln', 'Kapuzenmuskel', 'Kettlebell'],
  ['Seitwärtsheben am Tiefen Kabel', 'Schultern', 'Schultermuskeln', 'Kapuzenmuskel', 'Kabel'],
  ['Seitwärtsheben am Gerät', 'Schultern', 'Schultermuskeln', '', 'Maschine'],
  ['Vorwärtsheben mit Kurzhanteln', 'Schultern', 'Schultermuskeln', 'Brustmuskeln', 'Kurzhantel'],
  ['Reverse-Flyings am Hohen Kabel', 'Schultern', 'Schultermuskeln', 'Kapuzenmuskel', 'Kabel'],
  ['Reverse-Flyings am Gerät', 'Schultern', 'Schultermuskeln', 'Kapuzenmuskel', 'Maschine'],
  ['Face Pulls am Kabel', 'Schultern', 'Schultermuskeln', 'Kapuzenmuskel', 'Kabel'],
  // Arme
  ['Curls mit Langhantel', 'Arme', 'Armbeuger', '', 'Langhantel'],
  ['Curls mit Kurzhanteln', 'Arme', 'Armbeuger', '', 'Kurzhantel'],
  ['Curls mit Kurzhanteln auf Schrägbank', 'Arme', 'Armbeuger', '', 'Kurzhantel'],
  ['Curls in Hammerhaltung', 'Arme', 'Armbeuger', '', 'Kurzhantel'],
  ['Abwechselnde Curls in Hammerhaltung', 'Arme', 'Armbeuger', '', 'Kurzhantel'],
  ['Konzentrations-Curls', 'Arme', 'Armbeuger', '', 'Kurzhantel'],
  ['Preacher-Curls am Gerät', 'Arme', 'Armbeuger', '', 'Maschine'],
  ['Curls am Kabel', 'Arme', 'Armbeuger', '', 'Kabel'],
  ['Armstrecken am Kabel', 'Arme', 'Armstrecker', '', 'Kabel'],
  ['Armstrecken über Kopf am Kabel', 'Arme', 'Armstrecker', '', 'Kabel'],
  ['Trizeps-Kickbacks', 'Arme', 'Armstrecker', '', 'Kurzhantel'],
  ['French Press mit SZ-Stange', 'Arme', 'Armstrecker', '', 'Langhantel'],
  // Beine
  ['Kniebeugen mit Langhantel', 'Beine', 'Gesässmuskeln, Quadrizeps', 'Lendenmuskeln, Adduktoren, Oberschenkelbeuger', 'Langhantel'],
  ['Kniebeugen mit Langhantel Vorn', 'Beine', 'Gesässmuskeln, Quadrizeps', 'Lendenmuskeln, Gerade Bauchmuskeln, Schräge Bauchmuskeln, Adduktoren, Oberschenkelbeuger', 'Langhantel'],
  ['Goblet-Kniebeugen mit Kurzhantel', 'Beine', 'Quadrizeps, Gesässmuskeln', 'Adduktoren', 'Kurzhantel'],
  ['Hackenschmidt-Kniebeugen', 'Beine', 'Quadrizeps', 'Gesässmuskeln', 'Maschine'],
  ['Beinpressen', 'Beine', 'Quadrizeps', 'Gesässmuskeln, Adduktoren, Oberschenkelbeuger', 'Maschine'],
  ['Beinstrecken am Gerät', 'Beine', 'Quadrizeps', '', 'Maschine'],
  ['Beinbeugen am Gerät Liegend', 'Beine', 'Oberschenkelbeuger', 'Wadenmuskeln', 'Maschine'],
  ['Beinbeugen am Gerät Sitzend', 'Beine', 'Oberschenkelbeuger', '', 'Maschine'],
  ['Rumänisches Kreuzheben mit Langhantel', 'Beine', 'Oberschenkelbeuger, Gesässmuskeln', 'Lendenmuskeln', 'Langhantel'],
  ['Ausfallschritte mit Kurzhanteln', 'Beine', 'Quadrizeps, Gesässmuskeln', 'Oberschenkelbeuger, Adduktoren', 'Kurzhantel'],
  ['Bulgarische Kniebeugen mit Kurzhanteln', 'Beine', 'Quadrizeps, Gesässmuskeln', 'Adduktoren', 'Kurzhantel'],
  ['Adduktoren am Gerät', 'Beine', 'Adduktoren', '', 'Maschine'],
  ['Fersenheben mit Langhantel Stehend', 'Beine', 'Wadenmuskeln', '', 'Langhantel'],
  ['Fersenheben am Gerät Sitzend', 'Beine', 'Wadenmuskeln', '', 'Maschine'],
  ['Fersenheben an der Beinpresse', 'Beine', 'Wadenmuskeln', '', 'Maschine'],
  // Gesäss
  ['Hüftstrecken am Kabel', 'Gesäss', 'Gesässmuskeln', 'Oberschenkelbeuger', 'Kabel'],
  ['Hip Thrust mit Langhantel', 'Gesäss', 'Gesässmuskeln', 'Oberschenkelbeuger', 'Langhantel'],
  ['Abduktoren am Gerät', 'Gesäss', 'Gesässmuskeln', '', 'Maschine'],
  // Bauch
  ['Crunches', 'Bauch', 'Gerade Bauchmuskeln', 'Schräge Bauchmuskeln', 'Körpergewicht', 'reps'],
  ['Sit-Ups', 'Bauch', 'Gerade Bauchmuskeln', 'Schräge Bauchmuskeln, Quadrizeps', 'Körpergewicht', 'reps'],
  ['Crunches am Kabel Kniend', 'Bauch', 'Gerade Bauchmuskeln', 'Schräge Bauchmuskeln', 'Kabel'],
  ['Beinheben Hängend', 'Bauch', 'Gerade Bauchmuskeln', 'Schräge Bauchmuskeln', 'Körpergewicht', 'reps'],
  ['Unterarmstütz', 'Bauch', 'Gerade Bauchmuskeln', 'Schräge Bauchmuskeln, Schultermuskeln', 'Körpergewicht', 'time'],
  // Kardio
  ['Jogging', 'Kardio', 'Gesässmuskeln, Quadrizeps, Oberschenkelbeuger, Wadenmuskeln', 'Adduktoren', 'Sonstiges', 'distance_time'],
  ['Laufband', 'Kardio', 'Quadrizeps, Oberschenkelbeuger, Wadenmuskeln', 'Gesässmuskeln', 'Maschine', 'distance_time'],
  ['Fahrradergometer', 'Kardio', 'Quadrizeps', 'Oberschenkelbeuger, Wadenmuskeln', 'Maschine', 'distance_time'],
  ['Crosstrainer', 'Kardio', 'Quadrizeps, Gesässmuskeln', 'Oberschenkelbeuger, Wadenmuskeln', 'Maschine', 'time'],
  ['Stepper', 'Kardio', 'Gesässmuskeln, Quadrizeps', 'Wadenmuskeln', 'Maschine', 'time'],
  ['Rudergerät', 'Kardio', 'Rückenmuskeln, Quadrizeps', 'Armbeuger, Gesässmuskeln', 'Maschine', 'distance_time'],
  // Dehnen
  ['Fussziehen-Dehnung Hinten Stehend', 'Dehnen', 'Quadrizeps', '', 'Körpergewicht', 'time'],
];

const split = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** Stabile ID aus dem Namen: „Lat-Ziehen mit Breitem Griff“ → „ex_lat_ziehen_mit_breitem_griff“. */
export function exerciseSlug(name: string): string {
  return (
    'ex_' +
    name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
  );
}

function stepFor(equipment: Equipment): number {
  return equipment === 'Kurzhantel' || equipment === 'Kettlebell' ? 2 : 2.5;
}

export const EXERCISE_CATALOG: readonly CatalogExercise[] = rows.map(
  ([name, area, primary, secondary, equipment, tracking = 'weight_reps']) => ({
    id: exerciseSlug(name),
    name,
    area,
    primary: split(primary),
    secondary: split(secondary),
    equipment,
    tracking,
    stepKg: stepFor(equipment),
  }),
);
