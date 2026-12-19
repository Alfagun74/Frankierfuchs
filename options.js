"use strict";
(async () => {
  const form = document.querySelector("form"), output = document.getElementById("status");
  const settings = await browser.storage.local.get(Versand.settings);
  for (const [key, value] of Object.entries(settings)) {
    const field = form.elements.namedItem(key);
    if (field.type === "checkbox") field.checked = value === true;
    else field.value = value;
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
    values.gkPremium = form.elements.namedItem("gkPremium").checked;
    values.kg = values.kg.replace(",", ".");
    if (
      values.kg && Versand.issue({ name: "x", street: "x", city: "x", country: "FR", kg: values.kg }, "gk")
    ) {
      output.textContent = "Bitte 0,001 bis 1 kg eintragen oder das Gewichtsfeld leeren.";
      return;
    }
    if (values.gkUrl && new URL(values.gkUrl).origin !== "https://geschaeftskunden.dhl.de") {
      output.textContent = "Der Direktlink muss zu https://geschaeftskunden.dhl.de gehören.";
      return;
    }
    await browser.storage.local.set(values);
    output.textContent = "Einstellungen gespeichert.";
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
