"use strict";
const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { firefox } = require("playwright");
const root = path.join(__dirname, "..");
const code = name => readFileSync(path.join(root, name), "utf8");
const escape = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
let browser;
before(async () => { browser = await firefox.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function etsyPage(rows, ai = null) {
  const page = await browser.newPage();
  const url = "https://www.etsy.com/de/your/orders/sold/new";
  const markup = rows.map((row, i) => {
    const lines = row.lines.map((line, n) => '<span class="' + (n === 0 ? "first-line" : "different-etsy-class") + '">' + escape(line) + '</span>').join("<br>");
    return '<div class="panel-body-row"><input type="checkbox"><a href="?order_id=' + (10001 + i) + '">Test</a>' +
      '<a href="mailto:test@example.org">E-Mail</a><button aria-controls="a' + i + '" aria-expanded="true">Versand an</button>' +
      '<div id="a' + i + '"><div class="address"><span class="name">Test Person</span><br>' + lines +
      '<br><span class="zip">' + escape(row.zip ?? "75015") + '</span> <span class="city">Teststadt</span>' +
      '<br><span class="country-name">' + escape(row.country ?? "Frankreich") + '</span></div></div></div>';
  }).join("");
  await page.route("https://www.etsy.com/**", route => route.fulfill({ contentType: "text/html; charset=utf-8", body: '<section class="order-group-list">' + markup + '</section>' }));
  await page.goto(url);
  await page.addScriptTag({ content: code("core.js") });
  await page.evaluate(ai => {
    window.messages = [];
    window.browser = {
      storage: { local: { get: async defaults => ({
        ...defaults, name: "Test Handel", street: "Musterweg", number: "1",
        zip: "12345", city: "Berlin", email: "test@example.org", phone: "+49123456789",
        kg: "0.200", billingNumber: "01234567896601",
      }) } },
      runtime: { sendMessage: async msg => { window.messages.push(msg); if (msg.type === "aiStatus") return ai?.config || {}; if (msg.type === "aiCheck") return ai?.result || null; return true; } },
    };
  }, ai);
  await page.addStyleTag({ content: code("etsy.css") });
  await page.addScriptTag({ content: code("etsy.js") });
  await page.locator('[data-alkan-versand="row"]').first().waitFor();
  return page;
}
const addressApproval = dialog => dialog.getByRole("checkbox", { name: /Ich habe Straße/ });
const submit = dialog => dialog.getByRole("button", { name: "Zum Versandportal" });
const open = async page => {
  await page.locator('[data-alkan-versand="row"]').first().getByRole("button", {name: "Warenpost International", exact: true}).click();
};
async function sent(page) {
  await page.waitForFunction(() => window.messages.some(m => m.type === "start"));
  return page.evaluate(() => window.messages.find(m => m.type === "start"));
}
async function notSent(page) {
  assert.equal(await page.evaluate(() => window.messages.filter(m => m.type === "start").length), 0);
}

test("Eindeutige Adresse: automatischer Versand bleibt möglich", async () => {
  const page = await etsyPage([{ lines: ["Rue Exemple 7"] }]);
  try {
    await open(page);
    const msg = await sent(page);
    assert.equal(msg.orders[0].number, "7");
    assert.equal(msg.orders[0].street, "Rue Exemple");
    assert.equal(await page.locator("dialog[open]").count(), 0);
  } finally { await page.close(); }
});
test("Separate Hausnummer und unbekannte Etsy-Klasse: Prüfung zwingend, Änderungen setzen Häkchen zurück", async () => {
  const page = await etsyPage([{ lines: ["Exempelvägen", "11C"], zip: "SE-118 23", country: "Schweden" }]);
  try {
    await open(page);
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor();
    assert.equal(await dialog.getByLabel("Hausnummer", {exact: true}).inputValue(), "11C");
    assert.equal(await dialog.getByLabel("Straße", {exact: true}).inputValue(), "Exempelvägen");
    await submit(dialog).click();
    await notSent(page);
    await addressApproval(dialog).check();
    await dialog.getByLabel("Adresszusatz", {exact: true}).fill("Klingel 2");
    assert.equal(await addressApproval(dialog).isChecked(), false);
    await submit(dialog).click();
    await notSent(page);
    await addressApproval(dialog).check();
    await submit(dialog).click();
    const msg = await sent(page);
    assert.equal(msg.orders[0].addressReviewed, true);
    assert.equal(msg.orders[0].number, "11C");
    assert.equal(msg.orders[0].extra, "Klingel 2");
  } finally { await page.close(); }
});
test("Fehlende Hausnummer und PLZ müssen einzeln bestätigt werden", async () => {
  const page = await etsyPage([{ lines: ["Via Esempio", "Scala A"], zip: "", country: "Italien" }]);
  try {
    await open(page);
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor();
    await addressApproval(dialog).check();
    await submit(dialog).click();
    await notSent(page);
    await dialog.getByRole("checkbox", {name: /tatsächlich keine Hausnummer/}).check();
    await submit(dialog).click();
    await notSent(page);
    await dialog.getByRole("checkbox", {name: /tatsächlich keine Postleitzahl/}).check();
    await submit(dialog).click();
    const msg = await sent(page);
    assert.equal(msg.orders[0].noNumberConfirmed, true);
    assert.equal(msg.orders[0].noZipConfirmed, true);
    assert.equal(msg.orders[0].extra, "Scala A");
  } finally { await page.close(); }
});
test("Sammelimport: jede einzelne komplexe Bestellung muss bestätigt werden", async () => {
  const page = await etsyPage([{ lines: ["Via Verdi 51", "citofono ROSSI"], zip: "41013", country: "Italien" },
    { lines: ["86 Flat 2", "Triq Esempju"], zip: "MLH2285", country: "Malta" }]);
  try {
    for (const checkbox of await page.locator(".panel-body-row > input[type=checkbox]").all()) await checkbox.check();
    await page.locator('[data-alkan-versand="toolbar"]').getByRole("button", {name: "Warenpost International", exact: true}).click();
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor();
    const approvals = addressApproval(dialog);
    assert.equal(await approvals.count(), 2);
    await approvals.first().check();
    await submit(dialog).click();
    await notSent(page);
    await approvals.last().check();
    await submit(dialog).click();
    const msg = await sent(page);
    assert.equal(msg.orders.length, 2);
    assert.equal(msg.orders[0].extra, "citofono ROSSI");
    assert.equal(msg.orders[1].street, "Triq Esempju");
    assert.equal(msg.orders[1].number, "86");
    assert.equal(msg.orders[1].extra, "Flat 2");
  } finally { await page.close(); }
});
test("Premium-Einstellungen: alte Installation erhält ON, OFF wird als Boolean gespeichert", async () => {
  const page = await browser.newPage();
  try {
    await page.route("https://www.etsy.com/**", route => route.fulfill({ contentType: "text/html; charset=utf-8",
      body: code("options.html").replace(/<script[^>]*><\/script>/g, "") }));
    await page.goto("https://www.etsy.com/test-settings");
    await page.addScriptTag({ content: code("core.js") });
    await page.evaluate(() => {
      window.saved = {};
      window.browser = { storage: { local: {
        get: async defaults => ({...defaults, ...window.saved}),
        set: async values => { window.saved = values; },
      } } };
    });
    await page.addScriptTag({ content: code("address-ai.js") });
    await page.addScriptTag({ content: code("options.js") });
    const checkbox = page.locator('input[name="gkPremium"]');
    await page.locator('input[name="template"]').waitFor();
    assert.equal(await checkbox.isChecked(), true);
    assert.equal(await page.locator('input[name="aiEnabled"]').isChecked(), false);
    await checkbox.uncheck();
    await page.getByRole("button", {name: "Speichern", exact: true}).click();
    await page.waitForFunction(() => window.saved.gkPremium === false);
    assert.equal(await page.evaluate(() => typeof window.saved.gkPremium), "boolean");
  } finally { await page.close(); }
});

test("KI-Vorschlag wird nicht automatisch übernommen und verlangt neue Bestätigung", async () => {
  const page = await etsyPage([{ lines: ["Via Esempio 12", "Scala A"] }], {
    config: { enabled: true, mode: "suspicious" },
    result: { status: "review", reason: "Aufteilung prüfen", suggestion: {street: "Via Esempio", number: "12", extra: "A Scala"} },
  });
  try {
    await open(page);
    const dialog = page.locator("dialog[open]");
    const apply = dialog.getByRole("button", { name: "Vorschlag übernehmen" });
    await apply.waitFor();
    assert.equal(await dialog.getByLabel("Adresszusatz", {exact: true}).inputValue(), "Scala A");
    await addressApproval(dialog).check();
    await apply.click();
    assert.equal(await dialog.getByLabel("Adresszusatz", {exact: true}).inputValue(), "A Scala");
    assert.equal(await addressApproval(dialog).isChecked(), false);
    await submit(dialog).click();
    await notSent(page);
    await addressApproval(dialog).check();
    await submit(dialog).click();
    assert.equal((await sent(page)).orders[0].addressReviewed, true);
    const request = await page.evaluate(() => window.messages.find(m => m.type === "aiCheck"));
    assert.equal(request.order.raw, undefined);
    assert.equal(request.order.email, undefined);
    assert.equal(request.order.id, undefined);
  } finally { await page.close(); }
});
test("KI-Ausfall im Alle-Modus: eindeutige Anschrift bleibt manuell versendbar", async () => {
  const page = await etsyPage([{ lines: ["Rue Exemple 7"] }], {
    config: { enabled: true, mode: "all" }, result: {status: "unavailable", reason: "Zeitlimit"},
  });
  try {
    await open(page);
    const dialog = page.locator("dialog[open]");
    await dialog.getByText(/KI nicht verfügbar: Zeitlimit/).waitFor();
    await submit(dialog).click();
    await notSent(page);
    await addressApproval(dialog).check();
    await submit(dialog).click();
    assert.equal((await sent(page)).orders[0].number, "7");
  } finally { await page.close(); }
});
