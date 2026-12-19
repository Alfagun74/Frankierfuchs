"use strict";
(async () => {
  const form = document.querySelector("form"), output = document.getElementById("status");
  const field = key => form.elements.namedItem(key);
  const defaults = { ...Versand.settings, ...AddressAI.defaults };
  const settings = await browser.storage.local.get(defaults);
  for (const key of Object.keys(defaults)) {
    const input = field(key);
    const value = settings[key];
    if (input.type === "checkbox") input.checked = value === true;
    else input.value = value;
  }
  const aiPanel = document.getElementById("aiConfig"), aiStatus = document.getElementById("aiStatus");
  const report = (node, text, error = false) => { node.textContent = text; node.dataset.error = String(error); };
  const toggle = () => {
    aiPanel.hidden = !field("aiEnabled").checked;
    for (const input of aiPanel.querySelectorAll("input,select")) input.disabled = aiPanel.hidden;
  };
  field("aiEnabled").addEventListener("change", toggle);
  field("aiBaseUrl").addEventListener("input", () => { field("aiConsent").checked = false; });
  toggle();
  function preset(url, model) {
    field("aiBaseUrl").value = url;
    field("aiModel").value = model;
    field("aiApiKey").value = "";
    field("aiConsent").checked = false;
    report(aiStatus, "");
  }
  document.getElementById("deepseek").onclick = () => preset("https://api.deepseek.com", "deepseek-chat");
  document.getElementById("ollama").onclick = () => preset("http://localhost:11434/v1", "llama3.2");
  function valuesFor(keys) {
    return Object.fromEntries(Object.keys(keys).map(key => {
      const input = field(key);
      return [key, input.type === "checkbox" ? input.checked : input.value.trim()];
    }));
  }
  // Request the selected origin only, directly from the user's click handler.
  async function allow(ai) {
    if (!ai.aiConsent) throw Error("Bitte zuerst der Datenübermittlung an den Anbieter zustimmen.");
    const { origin } = AddressAI.config(ai);
    if (!await browser.permissions.request({ origins: [origin] })) throw Error("API-Zugriff wurde nicht freigegeben.");
  }
  const test = document.getElementById("testAi");
  test.onclick = async () => {
    test.disabled = true;
    try {
      const ai = valuesFor(AddressAI.defaults);
      await allow(ai);
      report(aiStatus, "Verbindung wird geprüft …");
      const result = await AddressAI.check(ai, AddressAI.testOrder);
      report(aiStatus, result.status === "unavailable" ? result.reason :
        "Verbindung erfolgreich. Der Anbieter hat geantwortet.", result.status === "unavailable");
    } catch (e) { report(aiStatus, e.message, true); }
    finally { test.disabled = false; }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const save = form.querySelector('button[type="submit"]');
    save.disabled = true;
    try {
      const values = valuesFor(Versand.settings);
      const ai = valuesFor(AddressAI.defaults);
      values.kg = values.kg.replace(",", ".");
      if (values.kg && Versand.issue({ name: "x", street: "x", city: "x", country: "FR", kg: values.kg }, "gk")) {
        throw Error("Bitte 0,001 bis 1 kg eintragen oder das Gewichtsfeld leeren.");
      }
      if (values.gkUrl && new URL(values.gkUrl).origin !== "https://geschaeftskunden.dhl.de") {
        throw Error("Der Direktlink muss zu https://geschaeftskunden.dhl.de gehören.");
      }
      if (ai.aiEnabled) await allow(ai);
      else ai.aiConsent = false;
      await browser.storage.local.set({ ...values, ...ai });
      report(output, "Einstellungen gespeichert.");
    } catch (e) { report(output, e.message, true); }
    finally { save.disabled = false; }
  };
  document.getElementById("sample").onclick = () => {
    const bytes = Versand.fileData("gk", [{
      id: "123456",
      name: "Exemple SARL",
      extra: "Bâtiment B",
      street: "Example Street",
      number: "12",
      country: "GB",
      zip: "SW1A 1AA",
      city: "London",
      region: "",
      ZollSendungsart: "COMMERCIAL_GOODS",
      ZollWaehrung: "EUR",
      ZollVersandkosten: "0.00",
      ...Object.fromEntries(Array.from({ length: Versand.customsPositions }, (_, index) => {
        const n = index + 1;
        return [
          ["ZollBeschreibung" + n, "Plastic figurine"],
          ["ZollMenge" + n, "1"],
          ["ZollGewichtKg" + n, "0.020"],
          ["ZollWarenwert" + n, "10.00"],
          ["ZollUrsprungsland" + n, "DE"],
          ["ZollTarifnummer" + n, "392640"],
        ];
      }).flat()),
      kg: "0.110", email: "empfang@example.org",
    }], { name: "Beispielhandel", extra: "Abteilung Versand", street: "Musterweg", number: "12", zip: "10115", city: "Berlin", email: "versand@example.org", phone: "+49305550100", billingNumber: "22222222226601", gkPremium: form.elements.namedItem("gkPremium").checked });
    const url = URL.createObjectURL(new Blob([bytes], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "Frankierfuchs-GK-Beispiel.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
})();
