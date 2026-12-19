<p align="center"><img src="docs/frankierfuchs-logo.png" alt="Frankierfuchs" width="240"></p>

# Frankierfuchs für Etsy

Firefox-Erweiterung für die Bestellübersicht im Etsy-Shop-Manager. Sie klappt „Versand an“ auf, zeigt die Käufer-E-Mail direkt neben der Lieferanschrift und übernimmt einzelne oder ausgewählte Bestellungen ins Versandportal.

## In Firefox laden

1. Öffne `about:debugging#/runtime/this-firefox`.
2. Wähle **Temporäres Add-on laden** und öffne `manifest.json` aus dem Projekt oder das fertige Add-on-ZIP.
3. Öffne über das Erweiterungssymbol die Einstellungen und speichere die Absenderadresse. Lade einen bereits offenen Etsy-Tab einmal neu.

Eine temporäre Installation endet beim Neustart von Firefox. Für eine dauerhafte Installation im regulären Firefox ist eine Signatur von Mozilla erforderlich.

## Versand vorbereiten

- Klicke in der Bestellkarte auf die gewünschte Versandart. Für mehrere Bestellungen nutze die Etsy-Häkchen und die Leiste **Ausgewählte Bestellungen**.
- Mit Umschalt-Klick öffnest du die Adressprüfung. Dort siehst du das Etsy-Original und kannst die Übernahme für diese Sendung korrigieren. Die Prüfung erscheint automatisch bei mehrzeiligen oder mehrdeutigen Adressen, Adresszusätzen, fehlender Hausnummer/PLZ, ungewöhnlicher Postleitzahl oder widersprüchlicher Etsy-Darstellung. Solche Anschriften müssen ausdrücklich mit dem Etsy-Original abgeglichen und bestätigt werden; Änderungen danach setzen die Bestätigung zurück. Fehlt bei Warenpost International tatsächlich eine Hausnummer oder Postleitzahl, bestätige das separat. Der Hintergrundprozess blockiert unbestätigte Importe. Eindeutige Ein-Zeilen-Adressen bleiben per Klick versendbar.
- **Warensendung** öffnet den Post-Shop. Melde dich dort an, falls noch keine Sitzung besteht. Frankierfuchs öffnet danach die Warensendung bis 1.000 g und lädt die Internetmarke-Adress-CSV im Adressdialog hoch. Der Absender stammt aus den Frankierfuchs-Einstellungen. Prüfe die Adressen in der Importvorschau. Über **CSV speichern** kannst du die Datei auch separat herunterladen.
- **Päckchen S** übergibt bis zu 100 deutsche Hausanschriften als Sammelimport an die DHL-Onlinefrankierung. Der Produktcode ist `PAECKS.DEU`.
- **Warenpost International** öffnet das Geschäftskundenportal und verwendet dessen Sendungsdatenimport. Richte einmal die Importvorlage ein. Anleitung und Muster-CSV findest du in den Einstellungen. Für die Abrechnung über die CSV dort deine 14-stellige Warenpost-Abrechnungsnummer hinterlegen. Frankierfuchs exportiert sie zusammen mit der Produkt- und Servicekennung `V66WPI.V66PREM` (Premium ist standardmäßig aktiviert, auch nach einem Update). In den Einstellungen lässt sich Premium deaktivieren; dann wird `V66WPI` exportiert. Ordne `Produktkennung` als Produkt- und Servicekennzeichnung zu und hinterlege keinen festen Premium-Service in der DHL-Vorlage. Gewicht pro Sendung angeben oder für gleich schwere Sendungen einen Standardwert setzen. Importierte Aufträge in der Sendungsübersicht prüfen. Bei Bestellungen für Länder außerhalb der EU öffnet Frankierfuchs die Vorschau zur Eingabe von Zollangaben. Die CSV unterstützt bis zu vier Zollpositionen. Die Spalten in der DHL-Vorlage anhand der Muster-CSV zuordnen.
- Käufer-E-Mail und Liefername stammen aus derselben Etsy-Bestellkarte. Der DHL-Export enthält die Empfänger-E-Mail. Beim Geschäftskundenimport werden zusätzlich die Etsy-Referenz und Absenderdaten einschließlich E-Mail und Telefon übergeben. Die Zuordnung läuft über die Importvorlage im Portal. Ein Adresszusatz bleibt erhalten. Preiszahlung, Etikettendruck und Versandbestätigung in Etsy liegen bei dir.
- Bei einer abweichenden Portalansicht bleiben die Dateien über **CSV speichern** verfügbar. Vor einem erneuten Import die bereits übernommenen Positionen kontrollieren.
- Im Geschäftskundenportal schwebt der Bericht oben rechts, damit die DHL-Schaltflächen unten frei bleiben. In allen Portalen lässt sich das Frankierfuchs-Fenster am Griff **⠿** verschieben. Über **–** klappst du den Bericht ein.

## Daten und Berechtigungen

Absender und Vorlageneinstellungen liegen lokal in Firefox. Die aktive Übergabe liegt im Speicher der Erweiterung und ist an den geöffneten Versandtab gebunden. Das Schließen des Versandtabs verwirft diese Übergabe. Beim erneuten Öffnen eines Auftrags prüfe zuerst, ob er im Warenkorb oder in der Sendungsübersicht vorhanden ist. Der Adressparser läuft lokal. Für den Versand selbst werden keine API-Schlüssel benötigt.

## Optionaler KI-Adresscheck (ab 1.2.0)

Der KI-Adresscheck ist standardmäßig **aus**. Er wird in den Einstellungen mit einem OpenAI-kompatiblen Chat-Completions-Endpunkt, Modell und gegebenenfalls API-Schlüssel eingerichtet. Beispiel: DeepSeek (`https://api.deepseek.com`, `deepseek-chat`) oder Ollama (`http://localhost:11434/v1`, ein tatsächlich installiertes Modell). Für einen lokalen Server im LAN kann die lokale Adresse verwendet werden; unverschlüsselte HTTP-Endpunkte akzeptieren keine API-Schlüssel. Externe Anbieter benötigen HTTPS. Firefox fragt beim Speichern oder Verbindungstest nach der Berechtigung für den konkreten Anbieter. Der Verbindungstest verwendet fiktive Adressdaten.

Im Modus **Nur auffällige Anschriften** wird die KI bei der automatisch erforderlichen Adressprüfung gestartet. Im Modus **Alle Anschriften** öffnet sich die Prüfung auch bei eindeutigen Adressen. KI-Ergebnisse sind Hinweise, keine Zustellbarkeitsbestätigung. Eine vorgeschlagene Aufteilung von Straße, Hausnummer und Adresszusatz muss alle ursprünglichen Adressbestandteile unverändert erhalten. Übernahme und anschließende Bestätigung erfolgen manuell. Bei einem Fehler, abgelehntem API-Zugriff, Limit oder Timeout bleibt die manuelle Prüfung nutzbar.

Nur die ursprünglichen Straßen-/Zusatzzeilen und strukturierten Adressfelder werden an den ausdrücklich gewählten Anbieter geschickt. Es werden keine separaten Empfängernamen, E-Mails, Telefonnummern, Bestellnummern oder Absender- und Versanddaten übermittelt; Adresszeilen selbst können dennoch personenbezogene Angaben enthalten. Prüfe die Datenschutzbedingungen des Anbieters, bevor du Kundendaten übermittelst. API-Schlüssel liegen ausschließlich im lokalen, nicht verschlüsselten Firefox-Erweiterungsspeicher und werden nicht an Versandportale weitergegeben. Mit deaktiviertem Check entstehen keine KI-Anfragen.

## Entwicklung und Tests

Die Erweiterung läuft ohne Build-Schritt oder Paketinstallation. Mit Node.js ab Version 20:

```sh
node --test tests/versand.test.mjs tests/address-ai.test.mjs
```

Alternativ mit Deno:

```sh
deno test --allow-read tests/versand.test.mjs
```

Die Veröffentlichung führt zusätzlich Firefox-Browsertests mit nachgebildeten Etsy-Adressen und einem simulierten Versandsystem aus (`npm install --no-save playwright@1.62.1`, `npx playwright install firefox`, `node --test tests/etsy-browser.test.cjs`).

Die Seite `tests/browser.html` führt lokale DOM-Tests für die Etsy-Ansicht und die drei Versandwege mit Beispieldaten durch. Dazu das Projekt über einen lokalen Webserver öffnen. Die Browsertests verwenden nachgebildete Portaloberflächen.

## Referenzen

- [DHL-Onlinefrankierung mit CSV-Import](https://www.dhl.de/de/privatkunden/pakete-versenden/online-frankieren.html?type=ShoppingCartImport)
- [Internetmarke Warensendung](https://shop.deutschepost.de/warensendung-bis-1000g-internetmarke)
- [Post & DHL Geschäftskundenportal](https://geschaeftskunden.dhl.de/)
- [Temporäre Installation in Firefox](https://extensionworkshop.com/documentation/firefox/temporary-installation-in-firefox/)
