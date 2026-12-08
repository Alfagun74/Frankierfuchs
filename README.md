# PortoPilot für Etsy

Firefox-Erweiterung für die Bestellübersicht im Etsy-Shop-Manager. Sie klappt „Versand an“ auf, zeigt die Käufer-E-Mail direkt neben der Lieferanschrift und übernimmt einzelne oder ausgewählte Bestellungen ins Versandportal.

## In Firefox laden

1. Öffne `about:debugging#/runtime/this-firefox`.
2. Wähle **Temporäres Add-on laden** und öffne `manifest.json` aus dem Projekt oder das fertige Add-on-ZIP.
3. Öffne über das Erweiterungssymbol die Einstellungen und speichere die Absenderadresse. Lade einen bereits offenen Etsy-Tab einmal neu.

Eine temporäre Installation endet beim Neustart von Firefox. Für eine dauerhafte Installation im regulären Firefox ist eine Signatur von Mozilla erforderlich.

## Versand vorbereiten

- Klicke in der Bestellkarte auf die gewünschte Versandart. Für mehrere Bestellungen nutze die Etsy-Häkchen und die Leiste **Ausgewählte Bestellungen**.
- Mit Umschalt-Klick öffnest du die Adressprüfung. Dort siehst du das Etsy-Original und kannst die Übernahme für diese Sendung korrigieren.
- **Warensendung** verwendet die nationale Internetmarke bis 1.000 g. Melde dich zuerst im geöffneten Postshop an. PortoPilot kann eine Internetmarke-Adress-CSV mit dem gespeicherten Absender und den ausgewählten deutschen Empfängeradressen speichern. Verwende sie für den klassischen Internetmarke-CSV-Import, sofern er in deinem Konto angezeigt wird, oder für das E-Porto Add-In in Word. Der neue DHL-Datenimport für Pakete und Päckchen ist ein anderes Format. Falls du die bisherige Einzelerfassung brauchst, kannst du sie nach der Anmeldung bewusst starten. Kontrolliere vor der Zahlung die Marken und Adressen im Warenkorb.
- **Päckchen S** übergibt bis zu 100 deutsche Hausanschriften als Sammelimport an die DHL-Onlinefrankierung. Der Produktcode ist `PAECKS.DEU`.
- **Warenpost International** öffnet das Geschäftskundenportal und verwendet dessen Sendungsdatenimport. Richte einmal die Importvorlage ein. Anleitung und Muster-CSV findest du in den Einstellungen. Für die Abrechnung über die CSV dort deine 14-stellige Warenpost-Abrechnungsnummer hinterlegen. PortoPilot exportiert sie zusammen mit der Produktkennung V66WPI. Gewicht pro Sendung angeben oder für gleich schwere Sendungen einen Standardwert setzen. Importierte Aufträge in der Sendungsübersicht prüfen. Bei Bestellungen für Länder außerhalb der EU öffnet PortoPilot die Vorschau zur Eingabe von Zollangaben. Die CSV unterstützt bis zu vier Zollpositionen. Die Spalten in der DHL-Vorlage anhand der Muster-CSV zuordnen.
- Käufer-E-Mail und Liefername stammen aus derselben Etsy-Bestellkarte. Der DHL-Export enthält die Empfänger-E-Mail. Beim Geschäftskundenimport werden zusätzlich die Etsy-Referenz und Absenderdaten einschließlich E-Mail und Telefon übergeben. Die Zuordnung läuft über die Importvorlage im Portal. Ein Adresszusatz bleibt erhalten. Preiszahlung, Etikettendruck und Versandbestätigung in Etsy liegen bei dir.
- Bei einer abweichenden Portalansicht bleiben DHL- und GK-Dateien über **CSV speichern** verfügbar. Vor einem erneuten Import die bereits übernommenen Positionen kontrollieren.

## Daten und Berechtigungen

Absender und Vorlageneinstellungen liegen lokal in Firefox. Die aktive Übergabe liegt im Speicher der Erweiterung und ist an den geöffneten Versandtab gebunden. Das Schließen des Versandtabs verwirft diese Übergabe. Beim erneuten Öffnen eines Auftrags prüfe zuerst, ob er im Warenkorb oder in der Sendungsübersicht vorhanden ist. Der Adressparser läuft lokal. Zugangsdaten und API-Schlüssel werden nicht benötigt.

## Entwicklung und Tests

Die Erweiterung läuft ohne Build-Schritt oder Paketinstallation. Mit Node.js ab Version 20:

```sh
node --test tests/versand.test.mjs
```

Alternativ mit Deno:

```sh
deno test --allow-read tests/versand.test.mjs
```

Die Seite `tests/browser.html` führt lokale DOM-Tests für die Etsy-Ansicht und die drei Versandwege mit Beispieldaten durch. Dazu das Projekt über einen lokalen Webserver öffnen. Die Browsertests verwenden nachgebildete Portaloberflächen.

## Referenzen

- [DHL-Onlinefrankierung mit CSV-Import](https://www.dhl.de/de/privatkunden/pakete-versenden/online-frankieren.html?type=ShoppingCartImport)
- [Internetmarke Warensendung](https://shop.deutschepost.de/warensendung-bis-1000g-internetmarke)
- [Post & DHL Geschäftskundenportal](https://geschaeftskunden.dhl.de/)
- [Temporäre Installation in Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)
