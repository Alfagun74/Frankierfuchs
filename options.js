"use strict";
(async () => {
  const form = document.querySelector("form"), output = document.getElementById("status");
  const settings = await browser.storage.local.get(Versand.settings);
  for (const [key, value] of Object.entries(settings)) form.elements.namedItem(key).value = value;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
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
      street: "Rue Exemple",
      number: "12",
      zip: "75001",
      city: "Paris",
      region: "",
      country: "FR",
      kg: "0.110", email: "empfang@example.org",
    }], { name: "Beispielhandel", street: "Musterweg", number: "12", zip: "10115", city: "Berlin", email: "versand@example.org", phone: "+49305550100" });
    const url = URL.createObjectURL(new Blob([bytes], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "PortoPilot-GK-Beispiel.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
})();
