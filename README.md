# Sanierungskosten

Web-App für die Kosten einer Haussanierung: Rechnungen und Zahlungen je Firma, Eigen- und Fremdkapital,
Auszahlungsaufträge an die Bank, Angebote, Förderung (BAFA, § 35c EStG, KfW 458), Sanierungsfahrplan (iSFP),
offene Punkte, Zeitstrahl und vorformulierte E-Mails.

## Wo liegen die Daten?
**Nur auf dem Gerät**, in der Datenbank des Browsers (IndexedDB). Dieses Repository enthält nur das Programm.
Gesichert wird über `Sanierung_Daten.zip` (alle Daten, Belege und der Gesamtausdruck als PDF),
zum Beispiel in iCloud Drive. Die App fragt beim Öffnen nach dem Datenstand.

Ausnahme: Für die automatische Erkennung wird der jeweilige Beleg an die Claude-API (Anthropic) geschickt.
Dafür ist ein eigener API-Schlüssel nötig. Er bleibt im Browser und ist nicht Teil der Sicherung.
**Den Schlüssel niemals in dieses Repository schreiben.**

## Nutzung auf iPhone und iPad
1. Die Seite in **Safari** öffnen.
2. Teilen › **Zum Home-Bildschirm**. Das schützt auch davor, dass Safari die Daten nach längerer Pause löscht.
3. Die App startet im Vollbild und funktioniert, bis auf die Erkennung, auch offline.

## Aufbau
- `logik.js` Geldfluss, Summen, offene Punkte, Zeitstrahl
- `foerderung.js` Förderregeln (Objekt `REGELN`, mit Stand und Quellen) und Jahresaufteilung
- `schaetzung.js` eigene Schätzungen mit Tags
- `onedrive.js` automatische Sicherung in OneDrive (nur App-Ordner)
- `ki.js` Belegerkennung · `pdf.js` PDF-Ausgaben · `sicherung.js` Sichern und Laden
- `app.js` Oberfläche · `core.js` Speicher und Hilfen
- `ansicht.js` Belegansicht mit allen PDF-Seiten
- `lib/` pdf-lib und JSZip (MIT-Lizenz), pdf.js (Apache-2.0)

Die Förderrechnung liefert Höchstwerte zur Orientierung und ersetzt keine Beratung.

## Vor dem Hochladen
`python3 werkzeug/version.py` ausführen, damit alle Geräte sofort eine einheitliche Version laden.
