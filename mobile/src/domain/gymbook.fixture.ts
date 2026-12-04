// Erfundene Beispielzeilen im GymBook-Format – keine echten Trainingsdaten.
const HEAD =
  'Datum,Training,Zeit,Übung,Bereich,Muskelgruppen (Primäre),Muskelgruppen (Sekundäre),Satz / Aufwärmsatz / Abkühlungssatz,Wiederholungen / Zeit,Gewicht / Strecke,Notizen,Ausgelassen';
export const SAMPLE = [
  HEAD,
  '02.01.25,"Oberkörper",18:05,"Rudern am Kabel Sitzend",Rücken,"Rückenmuskeln","Armbeuger",Satz,"10 Wiederholungen","50,00 kg",,Nein',
  '02.01.25,"Oberkörper",18:00,"Bankdrücken mit Langhantel",Brust,"Brustmuskeln","Armstrecker",Aufwärmsatz,"12 Wiederholungen","20,00 kg",,Nein',
  '02.01.25,"Oberkörper",18:02,"Bankdrücken mit Langhantel",Brust,"Brustmuskeln","Armstrecker",Satz,"8 Wiederholungen","40,50 kg","schwer, aber ""sauber""",Ja',
  '01.01.25,,10:00,"Laufband Test",Kardio,"","",Satz,"6 Minuten","1,00 km",,Nein',
  '01.01.25,,10:10,"Unterarmstütz",Bauch,"","",Satz,"45 Sekunden","",,Nein',
].join('\n');
