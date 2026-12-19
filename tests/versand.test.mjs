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
      local: { get: async (defaults) => ({ ...defaults, ...sender, ...saved }) },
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
  vm.runInContext(source("core.js") + "\n" + source("background.js"), ctx);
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
      ["Straße des 17. Juni 12–14", "Straße des 17. Juni 12–14", ""],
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
