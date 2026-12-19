import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
const source = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const sender = {
  email: "versand@example.org",
  phone: "+49305550100",
  name: "Musterhandel",
  extra: "",
  street: "Musterweg",
  number: "8",
  zip: "09111",
  city: "Chemnitz",
};
const receiver = {
  id: "10001",
  name: "Test Müller",
  extra: "Hof",
  addressReviewed: true,
  street: "Nebenweg",
  number: "2a",
  zip: "01067",
  city: "Dresden",
  region: "",
  country: "DE",
  kg: "",
};
function runtime(saved = {}) {
  let onMessage, onClose, tabId = 10;
  const updates = [];
  const browser = {
    runtime: { onMessage: { addListener: (f) => onMessage = f } },
    browserAction: { onClicked: { addListener() {} } },
    storage: {
      local: { get: async (defaults) => Object.fromEntries(Object.keys(defaults).map(key => [key, ({ ...defaults, ...sender, ...saved })[key]])) },
    },
    tabs: {
      onRemoved: { addListener: (f) => onClose = f },
      create: async () => ({ id: ++tabId }),
      update: async (id, properties) => updates.push({ id, ...properties }),
    },
  };
  const ctx = vm.createContext({
    TextEncoder,
    TextDecoder,
    URL,
    Intl,
    browser,
  });
  vm.runInContext(source("core.js") + "\n" + source("address-ai.js") + "\n" + source("background.js"), ctx);
  return {
    core: vm.runInContext("Versand", ctx),
    message: (m, s) => onMessage(m, s),
    close: (id) => onClose(id),
    updates,
  };
}
const { core } = runtime();
test("Länder und Hausnummern am Anfang und Ende", () => {
  for (
    const [v, code] of [["Deutschland", "DE"], ["Frankreich", "FR"], [
      "United Kingdom",
      "GB",
    ], [
      "Italien",
      "IT",
    ], ["Unbekannt", ""]]
  ) assert.equal(core.country(v), code);
  for (
    const [s, street, n] of [
      ["Dorfstraße 12 a", "Dorfstraße", "12 a"],
      ["39 Quainton Road", "Quainton Road", "39"],
      ["10, rue Exemple", "rue Exemple", "10"],
      ["Straße des 17. Juni 12–14", "Straße des 17. Juni", "12–14"],
      ["Nebenweg 3/5", "Nebenweg", "3/5"],
    ]
  ) {
    assert.equal(core.splitStreet(s).street, street);
    assert.equal(core.splitStreet(s).number, n);
  }
});
test("Mehrzeilige internationale Anschriften: getrennte Hausnummer, Klingel und Wohnung", () => {
  const cases = [
    { country: "IT", lines: ["Via Roma 51", "citofono ROSSI"], street: "Via Roma", number: "51", extra: "citofono ROSSI" },
    { country: "IT", lines: ["Strada Esempio", "41/c Fabbricato A"], street: "Strada Esempio", number: "41/c", extra: "Fabbricato A" },
    { country: "SE", lines: ["Exempelvägen", "11C"], street: "Exempelvägen", number: "11C", extra: "" },
    { country: "MT", lines: ["86 Flat 2", "Triq Eżempju"], street: "Triq Eżempju", number: "86", extra: "Flat 2" },
    { country: "FR", lines: ["Rue Exemple 7", "Bâtiment B", "Étage 3"], street: "Rue Exemple", number: "7", extra: "Bâtiment B, Étage 3" },
    { country: "IT", lines: ["Via Esempio", "Scala 2"], street: "Via Esempio", number: "", extra: "Scala 2" },
    { country: "GB", lines: ["39 Quainton Road", "Flat 2"], street: "Quainton Road", number: "39", extra: "Flat 2" },
    { country: "IT", lines: ["Via Roma 41/c"], street: "Via Roma", number: "41/c", extra: "" },
  ];
  for (const [i, { country, lines, street, number, extra }] of cases.entries()) {
    const actual = core.splitAddressLines(lines);
    assert.deepEqual({ ...actual }, { street, number, extra });
    const csv = new TextDecoder().decode(core.fileData("gk", [
      { ...receiver, ...actual, country, id: String(i + 1), kg: "0.200" },
    ], sender));
    const [header, line] = csv.split("\r\n").map(s => s.split(";"));
    assert.equal(line[header.indexOf("Strasse")], street);
    assert.equal(line[header.indexOf("Hausnummer")], number);
    assert.equal(line[header.indexOf("Adresszusatz")], extra);
  }
});
test("Sichtbare Etsy-Adresszeilen zwischen Name und Ort vollständig übernehmen", () => {
  for (const [locality, zip, city, region] of [
    ["SE-118 23 Beispielstadt", "SE-118 23", "Beispielstadt", ""],
    ["12345 Beispielstadt BG", "12345", "Beispielstadt", "BG"],
    ["Beispielstadt MLH2285", "MLH2285", "Beispielstadt", ""],
  ]) {
    const raw = ["Test Person", "Beispielweg", "11C", "Wohnung 2", locality, "Land", "test@example.org"].join("\n");
    assert.deepEqual(Array.from(core.visibleStreetLines(raw, "Test Person", zip, city, region)), ["Beispielweg", "11C", "Wohnung 2"]);
  }
  assert.equal(core.visibleStreetLines("Test Person\nBeispielweg", "Test Person", "12345", "Beispielstadt", ""), null);
});
test("Etsy-DOM ohne bekannte Klasse für die zweite Adresszeile", () => {
  const values = {
    ".name": "Test Person", ".country-name": "Schweden", ".zip,.postal-code": "SE-118 23",
    ".city,.locality": "Beispielstadt", ".state,.province,.administrative-area": "",
  };
  const dom = {
    innerText: "Test Person\nExempelvägen\n11C\nSE-118 23 Beispielstadt\nSchweden\ntest@example.org",
    querySelector: key => ({ textContent: values[key] || "" }),
    querySelectorAll: () => [{ innerText: "Exempelvägen" }], // actual second-line class unknown
  };
  const address = core.readAddress(dom);
  assert.equal(address.street, "Exempelvägen");
  assert.equal(address.number, "11C");
  assert.equal(address.extra, "");
  assert.equal(address.addressReview, true);
  const csv = new TextDecoder().decode(core.fileData("gk", [
    { ...receiver, ...address, kg: "0.200" },
  ], sender));
  const [header, line] = csv.split("\r\n").map(s => s.split(";"));
  assert.equal(line[header.indexOf("Hausnummer")], "11C");
  const uncertain = core.readAddress({ ...dom, innerText: "Test Person\nExempelvägen\n11C" });
  assert.equal(uncertain.addressReview, true);
});
// Each case tests the parser AND the exact CSV column values. The fixtures
// intentionally use fictitious names/streets instead of customer addresses.
const internationalCases = [
  ["Italien: Klingel", "IT", ["Via Verdi 51", "citofono ROSSI"], "Via Verdi", "51", "citofono ROSSI"],
  ["Italien: Hausnummer + Gebäudeteil in Zeile 2", "IT", ["Strada Esempio", "41/c Fabbricato A"], "Strada Esempio", "41/c", "Fabbricato A"],
  ["Italien: Firmenzusatz", "IT", ["Corso Esempio 293", "Example wine bar"], "Corso Esempio", "293", "Example wine bar"],
  ["Schweden: Hausnummer separat", "SE", ["Exempelvägen", "11C"], "Exempelvägen", "11C", ""],
  ["Malta: Hausnummer und Wohnung vor der Straße", "MT", ["86 Flat 2", "Triq Esempju"], "Triq Esempju", "86", "Flat 2"],
  ["UK: Studentenwohnheim", "GB", ["14 Example Street", "Example Residence"], "Example Street", "14", "Example Residence"],
  ["Irland: Ortsteil", "IE", ["15 Example Avenue", "Example Estate"], "Example Avenue", "15", "Example Estate"],
  ["Frankreich: Firma", "FR", ["8 Rue Exemple", "Example auction"], "Rue Exemple", "8", "Example auction"],
  ["Frankreich: bis", "FR", ["Rue Exemple 12 bis"], "Rue Exemple", "12 bis", ""],
  ["Frankreich: bis am Anfang", "FR", ["12 bis Rue Exemple"], "Rue Exemple", "12 bis", ""],
  ["Frankreich: ter", "FR", ["Rue Exemple 9 ter"], "Rue Exemple", "9 ter", ""],
  ["Frankreich: Jahreszahl im Straßennamen", "FR", ["17 rue du 8 Mai 1945"], "rue du 8 Mai 1945", "17", ""],
  ["Frankreich: Jahreszahl und separate Hausnummer", "FR", ["Rue du 8 Mai 1945", "4"], "Rue du 8 Mai 1945", "4", ""],
  ["Spanien: Straße mit Nummer im Namen", "ES", ["Calle 5", "14"], "Calle 5", "14", ""],
  ["Spanien: Stockwerk", "ES", ["Calle Mayor 21", "3º B"], "Calle Mayor", "21", "3º B"],
  ["UK: Wohnung vor Straße", "GB", ["Flat 2", "10 High Street"], "High Street", "10", "Flat 2"],
  ["UK: Gebäude und Wohnung vor Straße", "GB", ["Building A", "Unit 26", "7 High Street"], "High Street", "7", "Building A, Unit 26"],
  ["Niederlande: Buchstabenzusatz", "NL", ["Voorbeeldstraat 10 A"], "Voorbeeldstraat", "10 A", ""],
  ["Österreich: Stiege/Tür", "AT", ["Beispielstraße 5", "Stiege 2", "Tür 4"], "Beispielstraße", "5", "Stiege 2, Tür 4"],
  ["Polen: Wohnung nach Schrägstrich", "PL", ["Ulica Przykładowa 45/6"], "Ulica Przykładowa", "45/6", ""],
  ["Deutschland: Hausnummernbereich", "DE", ["Straße des 17. Juni 12–14"], "Straße des 17. Juni", "12–14", ""],
  ["Deutschland: c/o vor Straße", "DE", ["c/o Beispiel", "Musterstraße 7"], "Musterstraße", "7", "c/o Beispiel"],
  ["USA: Straße und Wohnung in derselben Zeile", "US", ["5 Main Street, Apt 2"], "Main Street", "5", "Apt 2"],
  ["USA: Bruchteil", "US", ["11 1/2 Main Street"], "Main Street", "11 1/2", ""],
  ["Australien: Hausnummer vor Straße", "AU", ["Unit 2", "39 Example Road"], "Example Road", "39", "Unit 2"],
  ["Italien: Komma vor Klingel", "IT", ["Via Verdi 51, citofono ROSSI"], "Via Verdi", "51", "citofono ROSSI"],
  ["Kroatien: Hausnummer vor Straßenzeile", "HR", ["12", "Ulica Primjera"], "Ulica Primjera", "12", ""],
  ["Frankreich: Hausnummer zwischen Straße und Zusatz", "FR", ["Rue Exemple", "2", "Bâtiment B"], "Rue Exemple", "2", "Bâtiment B"],
  ["Malta: Straße ohne erkannte Nummer", "MT", ["Flat 5", "Triq Esempju"], "Triq Esempju", "", "Flat 5"],
  ["UK: Postfach nicht als Straßenhausnummer interpretieren", "GB", ["P.O. Box 123"], "P.O. Box 123", "", ""],
  ["Japan: komplexe Nummerierung vollständig erhalten", "JP", ["1-2-3 Shibuya"], "1-2-3 Shibuya", "", ""],
  ["Schweiz: Firma und Straße", "CH", ["Beispiel AG", "Musterweg 31"], "Musterweg", "31", "Beispiel AG"],
];
function parseCSVLine(line) {
  const values = [];
  let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (char === ";" && !quoted) { values.push(value); value = ""; }
    else value += char;
  }
  assert.equal(quoted, false, "CSV unbalanced quotes");
  return [...values, value];
}
for (const [label, countryCode, lines, street, number, extra] of internationalCases) {
  test("Adressszenario: " + label, () => {
    const result = core.splitAddressLines(lines);
    assert.deepEqual({ ...result }, { street, number, extra });
    const [header, data] = new TextDecoder().decode(core.fileData("gk", [
      { ...receiver, ...result, country: countryCode, kg: "0.200", name: 'Łucja "Test"; 李' },
    ], sender)).split("\r\n").map(parseCSVLine);
    const csv = Object.fromEntries(header.map((h, i) => [h, data[i]]));
    assert.equal(header.length, data.length);
    assert.equal(csv.Strasse, street);
    assert.equal(csv.Hausnummer, number);
    assert.equal(csv.Adresszusatz, extra);
    assert.equal(csv.Name, 'Łucja "Test"; 李');
    assert.equal(csv.LandISO2, countryCode);
    assert.equal(csv.Produktkennung, "V66WPI.V66PREM");
  });
}
test("340+ Kombinationen: keine Adresstokens beim Umordnen verlieren oder vervielfachen", () => {
  const firsts = ["Via Verdi 51", "Strada Esempio", "Flat 2", "86 Flat 2", "P.O. Box 123", "12", "Calle 5", "Rue du 8 Mai 1945", "7 High Street", "Building A", "Musterweg 12–14", "Łąkowa 1/3", "12 bis Rue Exemple", "15 Main St", "Via Verdi 51, citofono ROSSI"];
  const seconds = ["", "11C", "41/c Fabbricato A", "Flat 4", "Triq Esempju", "Unit 26", "7 High Street", "Bâtiment B", "2", "Ruellan example", "Co. Example", "Klingel Test"];
  const thirds = ["", "Wohnung 2"];
  const words = s => (s.normalize("NFC").match(/[\p{L}\p{N}]+/gu) || []).sort();
  for (const first of firsts) for (const second of seconds) for (const third of thirds) {
    const input = [first, second, third];
    const actual = core.splitAddressLines(input);
    assert.deepEqual(words(Object.values(actual).join(" ")), words(input.join(" ")), JSON.stringify(input));
  }
});
function mockAddress({ raw, streetLines, name = "Test Person", zip = "12345", city = "Beispielstadt", region = "", countryName = "Frankreich" }) {
  const values = { ".name": name, ".country-name": countryName, ".zip,.postal-code": zip,
    ".city,.locality": city, ".state,.province,.administrative-area": region };
  return {
    innerText: raw,
    querySelector: key => ({ textContent: values[key] || "" }),
    querySelectorAll: () => streetLines.map(line => ({ innerText: line })),
  };
}
test("DOM: neue Klassen, getrennte PLZ/Ort/Provinz, Kommas und unbekannte Zusätze", () => {
  const cases = [
    { locality: ["12345", "Beispielstadt", "BG"], zip: "12345", region: "BG" },
    { locality: ["Beispielstadt, BG 12345"], zip: "12345", region: "BG" },
    { locality: ["MLH2285 Beispielstadt"], zip: "MLH 2285" },
    { locality: ["Beispielstadt, 12345"], zip: "12345" },
  ];
  for (const { locality, zip, region = "" } of cases) {
    const raw = ["Test Person", "Via Esempio", "41/c Fabbricato A", "citofono ROSSI", ...locality, "Italien"].join("\n");
    const a = core.readAddress(mockAddress({ raw, streetLines: ["Via Esempio"], zip, region, countryName: "Italien" }));
    assert.equal(a.street, "Via Esempio");
    assert.equal(a.number, "41/c");
    assert.equal(a.extra, "Fabbricato A, citofono ROSSI");
    assert.equal(a.addressReview, true);
  }
  const raw = "Test Person\nVia Esempio 11C\n12345 Beispielstadt\nItalien";
  const changed = core.readAddress(mockAddress({ raw, streetLines: [], countryName: "Italien" }));
  assert.equal(changed.number, "11C");
  assert.equal(changed.addressReview, true);
  const conflict = core.readAddress(mockAddress({ raw, streetLines: ["Via Esempio 12D"], countryName: "Italien" }));
  assert.equal(conflict.number, "11C");
  assert.match(conflict.extra, /12D/);
  assert.equal(core.needsAddressReview(conflict), true);
  assert.match(core.addressApprovalIssue(conflict, "gk"), /prüfen und bestätigen/);
  const incomplete = core.readAddress(mockAddress({ raw: "Test Person\nVia Esempio", streetLines: ["Via Esempio"] }));
  assert.equal(incomplete.addressReview, true);
});
test("Eindeutige Ein-Zeilen-Adresse kann weiter automatisch versendet werden", () => {
  for (const [name, zip, city, countryName, line] of [
    ["Test Person", "75015", "Paris", "Frankreich", "Rue Exemple 5"],
    ["Test Person", "12345", "Beispielstadt", "Deutschland", "Musterweg 7"],
  ]) {
    const raw = [name, line, zip + " " + city, countryName].join("\n");
    const a = core.readAddress(mockAddress({ raw, streetLines: [line], name, zip, city, countryName }));
    assert.equal(a.addressReview, false);
    assert.equal(core.needsAddressReview(a), false);
    assert.equal(core.addressApprovalIssue(a, "gk"), "");
  }
});
test("Hintergrund blockiert unbestätigte Mehrzeilenadresse, fehlende Hausnummer und fehlende PLZ", async () => {
  const r = runtime({ billingNumber: "012345678966AB" });
  const etsy = { url: "https://www.etsy.com/de/your/orders/sold", tab: { id: 2 }, frameId: 0 };
  const order = { ...receiver, country: "FR", zip: "75015", kg: "0.200", extra: "", addressReviewed: false };
  const launch = a => r.message({type: "start", kind: "gk", orders: [a]}, etsy);
  await assert.rejects(launch({ ...order, extra: "Klingel 2" }), /prüfen und bestätigen/);
  await assert.rejects(launch({ ...order, addressReview: true }), /prüfen und bestätigen/);
  await assert.rejects(launch({ ...order, number: "", addressReviewed: true }), /Hausnummer/);
  await assert.rejects(launch({ ...order, zip: "", addressReviewed: true }), /Postleitzahl/);
  await assert.rejects(launch({ ...order, zip: "123", addressReviewed: false }), /prüfen und bestätigen/);
  await assert.rejects(r.message({ type: "start", kind: "gk", orders: [
    { ...order, id: "10003" }, { ...order, id: "10004", extra: "Flat 2" },
  ] }, etsy), /prüfen und bestätigen/);
  assert.equal(r.updates.length, 0, "No invalid address may open a shipping job");
  assert.equal(await launch({ ...order, extra: "Klingel 2", addressReviewed: true }), true);
  r.close(11);
  assert.equal(await launch({ ...order, number: "", addressReviewed: true, noNumberConfirmed: true }), true);
  r.close(12);
  assert.equal(await launch({ ...order, zip: "", addressReviewed: true, noZipConfirmed: true }), true);
  r.close(13);
  assert.equal(await launch(order), true);
});
test("Produktgrenzen und gemischte Zielländer", () => {
  assert.equal(core.issue(receiver, "post"), "");
  assert.ok(core.issue({ ...receiver, country: "FR" }, "dhl"));
  assert.ok(core.issue(receiver, "gk"));
  for (const kg of ["0", "0.000", "1.001", "-0.1", ""]) {
    assert.ok(core.issue({ ...receiver, country: "FR", kg }, "gk"));
  }
  assert.equal(
    core.issue({ ...receiver, country: "FR", kg: "0.110", email: "empfang@example.org" }, "gk"),
    "",
  );
});
test("CSV erhält Null, Umlaute, Anführungszeichen und Versandprodukt", () => {
  const bytes = core.fileData(
    "dhl",
    [{ ...receiver, extra: 'Hof; "B"', email: "empfang@example.org" }],
    sender,
  );
  const csv = new TextDecoder("windows-1252").decode(bytes);
  assert.ok(csv.includes('Test Müller;"Hof; ""B"""'));
  assert.ok(csv.includes("01067;Dresden;DEU;PAECKS.DEU;;versand@example.org;empfang@example.org"));
  assert.ok(csv.startsWith("SEND_NAME1;") && csv.split("\r\n")[0].endsWith("SEND_EMAIL;RECV_EMAIL"));
  assert.equal(csv.trim().split("\r\n").length, 2);
  assert.throws(() => core.fileData("dhl", [{ ...receiver, name: "李" }], sender));
  const gk = new TextDecoder().decode(
    core.fileData("gk", [{ ...receiver, country: "FR", kg: "0.110", email: "empfang@example.org" }], sender),
  );
    const [header, line] = gk.split("\r\n");
  const data = Object.fromEntries(header.split(";").map((name, i) => [name, line.split(";")[i]]));
  assert.equal(data.EtsyReferenz, receiver.id);
  assert.equal(data.EmpfaengerEmail, "empfang@example.org");
  assert.equal(data.AbsenderEmail, sender.email);
  assert.equal(data.AbsenderTelefon, sender.phone);
  assert.equal(data.AbsenderName, sender.name);
  assert.equal(data.AbsenderStrasse, sender.street);
  assert.equal(data.AbsenderHausnummer, sender.number);
  assert.equal(data.AbsenderPLZ, sender.zip);
  assert.equal(data.AbsenderOrt, sender.city);
  assert.equal(data.AbsenderLandISO2, "DE");
  assert.equal(data.Produktkennung, "V66WPI.V66PREM");
  assert.equal(data.Abrechnungsnummer, "");
  assert.match(core.senderIssue(sender, "gk"), /Abrechnungsnummer/);
  assert.match(core.senderIssue({ ...sender, billingNumber: "01234567890101" }, "gk"), /Abrechnungsnummer/);
  assert.equal(core.senderIssue({ ...sender, billingNumber: "012345678966AB" }, "gk"), "");
  assert.equal(core.senderIssue({ ...sender, billingSource: "template" }, "gk"), "");
  const batch = new TextDecoder().decode(core.fileData("gk", [
    { ...receiver, id: "001", name: 'Élodie; "B"', country: "FR", kg: "0.110" },
    { ...receiver, id: "002", name: "Zoë", country: "BE", kg: "0.245" },
  ], { ...sender, billingNumber: "012345678966AB" })).trimEnd().split("\r\n");
  assert.equal(batch.length, 3);
  assert.ok(batch[1].startsWith('001;"Élodie; ""B"""'));
  assert.ok(batch[2].startsWith("002;Zoë;"));
  assert.ok(batch[1].includes(";FR;0.110;"));
  assert.ok(batch[2].includes(";BE;0.245;"));
  assert.ok(batch.slice(1).every(line => line.includes(";V66WPI.V66PREM;012345678966AB;")));
  assert.match(core.senderIssue({ ...sender, phone: "" }, "gk"), /Telefon/);
  assert.equal(gk.split("\r\n")[0], core.gkHeader.join(";"));
});
test("Warenpost International: Premium standardmäßig aktiv, explizit abschaltbar", async () => {
  assert.equal(core.settings.gkPremium, true);
  const order = { ...receiver, country: "FR", kg: "0.110" };
  const etsy = { url: "https://www.etsy.com/your/orders/sold", tab: { id: 2 }, frameId: 0 };
  const product = (bytes) => {
    const [header, ...rows] = new TextDecoder().decode(bytes).trimEnd().split("\r\n");
    const index = header.split(";").indexOf("Produktkennung");
    return rows.map(row => row.split(";")[index]);
  };
  for (const [saved, expected] of [
    [{}, "V66WPI.V66PREM"],
    [{ gkPremium: true }, "V66WPI.V66PREM"],
    [{ gkPremium: false }, "V66WPI"],
  ]) {
    const r = runtime({ billingNumber: "012345678966AB", ...saved });
    const orders = [order, { ...order, id: "10002", country: "IT" }];
    assert.equal(await r.message({ type: "start", kind: "gk", orders }, etsy), true);
    const job = await r.message({ type: "job" }, { url: core.targets.gk.url, tab: { id: 11 }, frameId: 0 });
    assert.deepEqual(product(core.fileData(job.kind, job.orders, job.s)), [expected, expected]);
    assert.deepEqual(product(core.fileData("gk", [order], { ...sender, billingSource: "template", ...saved })), [expected]);
  }
});
test("Zollangaben für Großbritannien und leere Zollspalten für Frankreich", () => {
  const gb = {
    ...receiver, country: "GB", kg: "0.110",
    ZollSendungsart: "COMMERCIAL_GOODS", ZollWaehrung: "EUR", ZollVersandkosten: "0,00",
    ZollBeschreibung1: "Plastic figurine", ZollMenge1: "2", ZollGewichtKg1: "0,080",
    ZollWarenwert1: "10,00", ZollUrsprungsland1: "DE", ZollTarifnummer1: "392640",
  };
  assert.equal(core.customsIssue(gb), "");
  assert.match(core.customsIssue({ ...gb, ZollVersandkosten: "" }), /Versandkosten/);
  assert.match(core.customsIssue({ ...gb, ZollGewichtKg1: "0,120" }), /Versandgewicht/);
  const fr = { ...receiver, country: "FR", kg: "0.200" };
  assert.equal(core.customsIssue(fr), "");
  const [header, rowGB, rowFR] = new TextDecoder().decode(core.fileData("gk", [gb, fr], sender))
    .split("\r\n").map(line => line.split(";"));
  assert.equal(rowGB.length, header.length);
  assert.equal(rowFR.length, header.length);
  assert.equal(rowGB[header.indexOf("ZollVersandkosten")], "0.00");
  assert.equal(rowGB[header.indexOf("ZollGewichtKg1")], "0.080");
  assert.equal(rowGB[header.indexOf("ZollWarenwert1")], "10.00");
  assert.ok(core.customsFields.every(key => rowFR[header.indexOf(key)] === ""));
});
test("Ein Auftrag je Bestellung, keine fremden Tabs, kein doppeltes Absenden", async () => {
  const r = runtime(),
    etsy = {
      url: "https://www.etsy.com/your/orders/sold",
      tab: { id: 3 },
      frameId: 0,
    };
  const request = { type: "start", kind: "dhl", orders: [receiver] };
  const launched = await Promise.allSettled([
    r.message(request, etsy),
    r.message(request, etsy),
  ]);
  assert.equal(launched.filter((x) => x.status === "fulfilled").length, 1);
  const tab = { url: core.targets.dhl.url, tab: { id: 11 }, frameId: 0 };
  assert.equal(
    await r.message({ type: "job" }, { ...tab, url: "https://example.com" }),
    null,
  );
  assert.equal(await r.message({ type: "job" }, { ...tab, frameId: 1 }), null);
  const step = { type: "advance", from: "ready", to: "attached", index: 0 };
  assert.equal(await r.message(step, tab), true);
  assert.equal(await r.message(step, tab), false);
  await assert.rejects(
    r.message({ ...request, orders: [receiver, receiver] }, etsy),
  );
  r.close(11);
  assert.equal(await r.message({ type: "job" }, tab), null);
  assert.equal(await r.message(request, etsy), true);
});
test("Postshop-CSV: Absender zuerst, DEU/HOUSE, führende Null und Windows-1252", async () => {
  const r = runtime();
  const etsy = { url: "https://www.etsy.com/your/orders/sold", tab: { id: 2 }, frameId: 0 };
  const orders = [
    { ...receiver, name: "Jörg Müller", extra: "c/o Muster", zip: "01234" },
    { ...receiver, id: "10002", name: "Erika Weiß" },
  ];
  assert.equal(await r.message({type: "start", kind: "post", orders}, etsy), true);
  const tab = { url: core.targets.post.url, tab: { id: 11 }, frameId: 0 };
  const j = await r.message({ type: "job" }, tab);
  const bytes = core.fileData(j.kind, j.orders, j.s);
  const [header, from, to1, to2, last] = new TextDecoder("windows-1252").decode(bytes).split("\r\n");
  assert.equal(header, "NAME;ZUSATZ;STRASSE;NUMMER;PLZ;STADT;LAND;ADRESS_TYP");
  assert.equal(from, [sender.name, sender.extra ?? "", sender.street, sender.number, sender.zip, sender.city, "DEU", "HOUSE"].join(";"));
  assert.match(to1, /^Jörg Müller;c\/o Muster;.*;01234;.*;DEU;HOUSE$/);
  assert.match(to2, /^Erika Weiß;.*;DEU;HOUSE$/);
  assert.equal(last, "");
  assert.ok(bytes.includes(0xF6) && bytes.includes(0xFC));
  assert.equal(r.updates[0].url, core.targets.post.shop);
  assert.equal(j.stage, "postLogin");
  const move = (from, to) => r.message({ type: "advance", from, to, index: 0 }, tab);
  assert.equal(await move("postLogin", "uploaded"), false);
  assert.equal(await move("postLogin", "postProduct"), true);
  assert.equal(await move("postProduct", "postImport"), true);
  assert.equal(await move("postImport", "uploaded"), true);
  assert.equal(await move("postImport", "uploaded"), false);
  assert.equal(await move("uploaded", "cartSent"), false);
  assert.equal(await move("uploaded", "done"), true);
});
test("Postshop-CSV meldet unzulässige Adressen statt Daten zu verändern", () => {
  for (const [changes, error] of [
    [{name: "Test 🙂"}, /Postshop-CSV/],
    [{extra: "Haus\nHof"}, /Zeilenumbruch/],
    [{street: "A".repeat(36)}, /Straße.*zu lang/],
    [{country: "FR"}, /Deutschland/],
  ]) {
    assert.throws(() => core.fileData("post", [{ ...receiver, ...changes }], sender), error);
  }
});

test("KI-Konfiguration bleibt privat; Fremdseiten und Frames sind abgewiesen", async () => {
  const r = runtime({ billingNumber: "012345678966AB", aiEnabled: true, aiConsent: true,
    aiMode: "all", aiApiKey: "test-secret", aiBaseUrl: "https://api.example.test" });
  const etsy = { url: "https://www.etsy.com/your/orders/sold", tab: { id: 2 }, frameId: 0 };
  const ai = await r.message({type: "aiStatus"}, etsy);
  assert.equal(ai.enabled, true);
  assert.equal(ai.mode, "all");
  assert.equal(ai.aiApiKey, undefined);
  assert.equal(await r.message({type: "aiStatus"}, {...etsy, frameId: 1}), null);
  assert.equal(await r.message({type: "aiCheck", order: {}}, {...etsy, url: "https://evil.example/your/orders/sold"}), null);
  const order = { ...receiver, country: "FR", kg: "0.110" };
  assert.equal(await r.message({ type: "start", kind: "gk", orders: [order] }, etsy), true);
  const job = await r.message({ type: "job" }, { url: core.targets.gk.url, tab: { id: 11 }, frameId: 0 });
  assert.equal(job.s.aiApiKey, undefined);
  assert.equal(job.s.aiBaseUrl, undefined);
});
