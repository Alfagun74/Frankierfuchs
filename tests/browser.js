"use strict";
(async () => {
  const mode = new URLSearchParams(location.search).get("case");
  const result = document.querySelector("#result");
  const expect = (condition, msg) => {
    if (!condition) throw Error(msg);
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(f, msg) {
    for (let i = 0; i < 100; i++) {
      if (f()) return;
      await wait(100);
    }
    throw Error(msg);
  }
  const script = (name) =>
    new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "../" + name;
      s.onload = resolve;
      s.onerror = reject;
      document.body.append(s);
    });
  const sender = {
    email: "versand@example.org",
    name: "Musterhaus",
    extra: "",
    street: "Dorfstraße",
    number: "2",
    zip: "01067",
    city: "Dresden",
  };
  const order = {
    id: "1234",
    name: "Probe Test",
    extra: "",
    street: "Nebenweg",
    number: "3",
    zip: "07743",
    city: "Jena",
    country: "DE",
    region: "",
    kg: "0.110",
  };
  try {
    if (!mode) {
      for (const sub of ["etsy", "post", "dhl", "gk"]) {
        const f = document.createElement("iframe");
        if (sub === "gk") { f.width = "900"; f.height = "600"; }
        f.src = "?case=" + sub;
        document.body.append(f);
        await until(
          () => f.contentDocument?.querySelector("#result")?.dataset.end,
          sub + " Zeitüberschreitung",
        );
        const status = f.contentDocument.querySelector("#result");
        expect(status.dataset.end === "pass", sub + ": " + status.textContent);
      }
    } else if (mode === "etsy") {
      document.body.insertAdjacentHTML(
        "beforeend",
        '<section class="order-group-list"></section>',
      );
      customElements.define(
        "clg-checkbox",
        class extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({ mode: "open" }).innerHTML = "<input type=checkbox>";
          }
        },
      );
      for (let i = 1; i <= 2; i++) {
        const row = document.createElement("div");
        row.className = "panel-body-row";
        row.innerHTML = '<clg-checkbox></clg-checkbox><a href="?order_id=' + i +
          '">#' + i +
          '</a><span hidden><a href="mailto:test' + i +
          '@example.org">E-Mail</a></span><button aria-controls="adresse' + i +
          '" aria-expanded="false">Versand an</button><div id="adresse' + i +
          '" hidden><div class="address"><span class="name">Empfänger ' + i +
          '</span><br><span class="first-line">Testweg 1</span><br><span class="zip">01234</span> <span class="city">Teststadt</span><br><span class="country-name">Deutschland</span></div></div>';
        const b = row.querySelector("button");
        b.onclick = () => {
          b.setAttribute("aria-expanded", "true");
          document.getElementById(b.getAttribute("aria-controls")).hidden = false;
        };
        const ship = document.createElement("button");
        ship.textContent = "Als verschickt markieren";
        row.append(ship);
        document.querySelector("section").append(row);
      }
      window.browser = {
        storage: {
          local: { get: async () => ({ ...Versand.settings, ...sender }) },
        },
        runtime: {
          sendMessage: async (m) => {
            window.lastMessage = m;
          },
        },
      };
      const secondToggle = document.querySelectorAll("button[aria-expanded]")[1];
      const secondHandler = secondToggle.onclick;
      let firstAttempt = false;
      secondToggle.onclick = () => { firstAttempt = true; };
      await script("etsy.js");
      await wait(850);
      expect(!document.querySelector("[data-alkan-versand]"), "PortoPilot ist außerhalb der Bestellungen aktiv");
      expect(!firstAttempt, "PortoPilot hat außerhalb der Bestellungen geklickt");
      history.replaceState(null, "", "/your/shops/me/dashboard");
      history.pushState(null, "", "/your/orders/sold/all");
      await until(() => firstAttempt, "PortoPilot startet nicht nach SPA-Wechsel");
      // Simulate hydration adding Etsy's handler without a DOM mutation.
      secondToggle.onclick = secondHandler;
      await until(() => secondToggle.getAttribute("aria-expanded") === "true", "Adressschalter wird nach Hydrierung nicht erneut versucht");
      await until(
        () => document.querySelectorAll("[data-alkan-versand=row]").length === 2,
        "Adressleisten fehlen",
      );
      const rows = [...document.querySelectorAll(".panel-body-row")];
      rows.forEach((row, i) => {
        expect(
          row.querySelector("[aria-expanded]").getAttribute("aria-expanded") ===
            "true",
          "Adresse zugeklappt",
        );
        expect(
          row.querySelector(".address [data-alkan-versand=email]")
            .textContent === "test" + (i + 1) + "@example.org",
          "Falsche E-Mail",
        );
      });
      const toolbarSelector = "[data-alkan-versand=toolbar]";
      expect(!document.querySelector(toolbarSelector), "Sammelleiste ohne Auswahl sichtbar");
      const checkboxes = rows.map(row =>
        row.querySelector("clg-checkbox").shadowRoot.querySelector("input")
      );
      checkboxes[1].click();
      await until(() => document.querySelector(toolbarSelector), "Sammelleiste fehlt nach Auswahl");
      checkboxes[0].click();
      checkboxes[1].click();
      await wait(120);
      expect(document.querySelector(toolbarSelector), "Sammelleiste fehlt bei verbleibender Auswahl");
      checkboxes[0].click();
      await until(() => !document.querySelector(toolbarSelector), "Sammelleiste fehlt nicht nach Abwahl");
      checkboxes[1].click();
      await until(() => document.querySelector(toolbarSelector), "Sammelleiste fehlt nach erneuter Auswahl");
      rows[0].querySelector("[aria-expanded]").setAttribute(
        "aria-expanded",
        "false",
      );
      await until(
        () =>
          rows[0].querySelector("[aria-expanded]").getAttribute(
            "aria-expanded",
          ) === "true",
        "Adresse nach Neuzeichnung geschlossen",
      );
      const toolbar = document.querySelector("[data-alkan-versand=toolbar]");
      toolbar.after(toolbar.cloneNode(true), toolbar.cloneNode(true));
      await until(() => document.querySelectorAll("[data-alkan-versand=toolbar]").length === 1, "Sammelleiste doppelt");
      rows[1].lastElementChild.remove();
      await until(() => !rows[1].querySelector("[data-alkan-versand=row]"), "Versandknöpfe bei erledigter Bestellung");
      expect(!document.querySelector(toolbarSelector), "Sammelleiste bei ausschließlich erledigter Auswahl sichtbar");
      const completed = document.createElement("a");
      completed.href = "/your/orders/sold/completed";
      completed.setAttribute("aria-current", "page");
      document.body.append(completed);
      history.pushState(null, "", completed.pathname);
      await until(() => !document.querySelector("[data-alkan-versand=toolbar],[data-alkan-versand=row]"), "Versandknöpfe unter Abgeschlossen");
      expect(rows[1].querySelector("[data-alkan-versand=email]"), "E-Mail unter Abgeschlossen fehlt");
      completed.remove();
      history.back();
      await until(() => document.querySelectorAll("[data-alkan-versand=row]").length === 1, "Versandknöpfe unter Alle fehlen");
      expect(document.querySelectorAll("[data-alkan-versand=row]").length === 1, "Falsche Versandknöpfe unter Alle");
      history.pushState(null, "", "/your/shops/me/dashboard");
      await until(() => !document.querySelector("[data-alkan-versand]"), "PortoPilot bleibt außerhalb der Bestellungen sichtbar");
      history.pushState(null, "", "/de/your/orders/sold/new");
      await until(() => document.querySelectorAll("[data-alkan-versand=row]").length === 2, "PortoPilot fehlt nach Rückkehr über die lokalisierte URL");
    } else {
      let importReachable = false;
      const job = {
        kind: mode,
        index: 0,
        stage: mode === "post" ? "postProduct" : "ready",
        orders: mode === "post" ? [order, { ...order, id: "1235" }] : [order],
        s: { ...Versand.settings, ...sender },
        url: location.href,
      };
      window.browser = {
        runtime: {
          sendMessage: async (m) => {
            if (m.type === "job") return structuredClone(job);
            if (job.stage !== m.from) return false;
            job.stage = m.to;
            return true;
          },
        },
      };
      if (mode === "post") {
        const account = document.createElement("button");
        account.id = "mainnav__item-login";
        account.setAttribute("aria-label", "Anmelden");
        account.onclick = () => account.setAttribute("aria-expanded", "true");
        const main = document.createElement("main");
        const product = document.createElement("h2");
        product.textContent = "Internetmarke Maxibrief bis 1000 g";
        const address = document.createElement("button");
        address.textContent = "Absender und Empfänger hinzufügen";
        const tab = document.createElement("button");
        tab.id = "tab-csv";
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", "false");
        tab.textContent = "CSV Import";
        const pane = document.createElement("div");
        pane.id = "tabpane-csv";
        const input = document.createElement("input");
        input.type = "file";
        input.id = "csv-upload";
        const upload = document.createElement("input");
        upload.type = "submit";
        upload.value = "Datei hochladen";
        upload.disabled = true;
        const cart = document.createElement("button");
        cart.textContent = "In den Warenkorb";
        let uploadCount = 0, cartCount = 0;
        cart.onclick = () => cartCount++;
        address.onclick = () => main.append(tab);
        tab.onclick = () => {
          tab.setAttribute("aria-selected", "true");
          main.append(pane);
        };
        pane.append(input, upload);
        upload.onclick = async () => {
          uploadCount++;
          const bytes = await input.files[0].arrayBuffer();
          const expected = new TextDecoder("windows-1252").decode(Versand.fileData("post", job.orders, job.s));
          expect(new TextDecoder("windows-1252").decode(bytes) === expected, "Falsche CSV im Postshop");
          pane.insertAdjacentHTML("beforeend",
            '<table><tbody><tr><td><input type="checkbox"></td></tr></tbody></table>' +
            '<table><tbody><tr><td><input type="checkbox"></td></tr>' +
            '<tr><td><input type="checkbox"></td></tr></tbody></table>');
        };
        main.append(product, address, cart);
        document.body.append(account, main);
        await script("carrier.js");
        await until(() => account.getAttribute("aria-expanded") === "true", "Login öffnet nicht");
        expect(job.stage === "postProduct", "Produktauswahl wurde ohne Login geöffnet");
        account.id = "mainnav__item-account";
        account.setAttribute("aria-label", "Mein Konto");
        await wait(1100);
        expect(!tab.isConnected, "Import für das falsche Produkt geöffnet");
        product.textContent = "2,70 € Internetmarke Warensendung bis 1.000 g";
        await until(() => job.stage === "postImport", "CSV-Adressdialog fehlt");
        account.id = "mainnav__item-login";
        account.setAttribute("aria-label", "Anmelden");
        upload.disabled = false;
        await wait(1100);
        expect(uploadCount === 0, "CSV ohne aktive Sitzung hochgeladen");
        account.id = "mainnav__item-account";
        account.setAttribute("aria-label", "Mein Konto");
        await until(() => job.stage === "done", "Postshop-Import hängt bei " + job.stage);
        expect(uploadCount === 1 && cartCount === 0, "Upload muss genau einmal und ohne Warenkorb erfolgen");

      } else {
        const file = document.createElement("input");
        file.type = "file";
        file.id = "csv-file";
        document.body.append(file);
        if (mode === "gk") {
          const h = document.createElement("h2");
          h.textContent = "Sendungsdaten importieren";
          document.body.append(h);
          const picker = document.createElement("button");
          picker.style.width = "220px";
          picker.setAttribute("role", "combobox");
          picker.setAttribute("aria-label", "Importvorlage");
          picker.setAttribute("aria-controls", "templates");
          picker.setAttribute("aria-expanded", "false");
          picker.textContent = "Bitte auswählen";
          const menu = document.createElement("div");
          menu.id = "templates";
          menu.hidden = true;
          const option = document.createElement("button");
          option.setAttribute("role", "option");
          option.textContent = job.s.template;
          picker.onclick = () => { menu.hidden = false; picker.setAttribute("aria-expanded", "true"); };
          option.onclick = () => {
            picker.textContent = option.textContent;
            picker.setAttribute("aria-expanded", "false");
            menu.hidden = true;
          };
          menu.append(option);
          document.body.append(picker, menu);
        }
        const b = document.createElement("button");
        b.textContent = mode === "dhl" ? "Meine CSV-Datei hochladen" : "Import speichern";
        document.body.append(b);
        const before = b.getBoundingClientRect();
        b.onclick = () => {
          expect(file.files.length === 1, "CSV fehlt");
          b.disabled = true;
          if (mode === "gk") {
            const rect = b.getBoundingClientRect();
            importReachable = rect.top === before.top && rect.left === before.left &&
              document.elementFromPoint(before.left + before.width / 2, before.top + before.height / 2) === b;
            b.after(document.createTextNode("Import erfolgreich"));
            const next = document.createElement("button");
            next.textContent = "Weiter";
            next.id = "gk-continue";
            next.style.cssText = "position:fixed;right:16px;bottom:16px";
            document.body.append(next);
            return;
          }
          b.after(
            document.createTextNode(
              "Datenimport erfolgreich. 1 Eintrag gelesen.",
            ),
          );
          const cart = document.createElement("button");
          cart.textContent = "Weiter zum Warenkorb";
          document.body.append(cart);
          cart.onclick = () => {
            const h = document.createElement("h1");
            h.textContent = "Warenkorb";
            document.body.prepend(h);
          };
        };
      }
      if (mode !== "post") await script("carrier.js");
      await until(
        () => job.stage === "done",
        "Übertragung stockt bei " + job.stage,
      );
      if (mode === "gk") {
        expect(importReachable, "Import speichern verschoben oder verdeckt");
        const next = document.getElementById("gk-continue");
        const bounds = next.getBoundingClientRect();
        expect(document.elementFromPoint(bounds.left + 4, bounds.top + 4) === next, "Weiter-Button im GK-Import verdeckt");
      }
    }
    result.textContent = "BESTANDEN";
    result.dataset.end = "pass";
  } catch (e) {
    result.textContent = e.message;
    result.dataset.end = "fail";
  }
})();
