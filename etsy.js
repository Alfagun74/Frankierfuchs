"use strict";
(() => {
  const rowSelector = ".panel-body-row";
  const ui = "data-alkan-versand";
  const toolbarSelector = '[data-alkan-versand="toolbar"]';
  const rowActionsSelector = '[data-alkan-versand="row"]';
  const owner = crypto.randomUUID();
  const ownerAttribute = "data-alkan-versand-owner";
  document.documentElement.setAttribute(ownerAttribute, owner);
  document.querySelectorAll(toolbarSelector + "," + rowActionsSelector).forEach((node) => node.remove());
  let timer, toolbar, busy = false;
  const labels = {
    name: "Empfänger",
    extra: "Adresszusatz",
    street: "Straße",
    number: "Hausnummer",
    zip: "PLZ",
    city: "Ort",
    region: "Bundesland / Provinz",
    country: "Land (ISO2)",
    email: "E-Mail des Empfängers",
    kg: "Gewicht inkl. Karton (kg)",
  };
  const make = (tag, txt) => {
    const e = document.createElement(tag);
    if (txt) e.textContent = txt;
    return e;
  };
  function btn(text, fn) {
    const b = make("button", text);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  function orderId(row) {
    const link = row.querySelector('a[href*="order_id="]');
    return link ? new URL(link.href).searchParams.get("order_id") : "";
  }
  function read(row) {
    const addr = row.querySelector(".address");
    const field = (c) => Versand.clean(addr?.querySelector(c)?.textContent);
    const rawCountry = field(".country-name");
    const street1 = field(".first-line");
    const street2 = field(".second-line");
    let street = Versand.splitStreet(street1), extra = street2;
    if (!street.number && street2 && Versand.splitStreet(street2).number) {
      street = Versand.splitStreet(street2);
      extra = street1;
    }
    return {
      id: orderId(row),
      name: field(".name"),
      ...street,
      extra,
      zip: field(".zip,.postal-code"),
      city: field(".city,.locality"),
      region: field(".state,.province,.administrative-area"),
      country: Versand.country(rawCountry),
      raw: addr?.innerText.trim() || addr?.textContent.trim() || "",
      email: buyerEmail(row),
      kg: "",
    };
  }
  function selected(row) {
    const host = row.querySelector("clg-checkbox");
    const input = host?.shadowRoot?.querySelector("input[type=checkbox]") ||
      row.querySelector("input[type=checkbox]");
    if (input) return input.checked;
    return host?.checked === true ||
      ["", "true"].includes(host?.getAttribute("checked")) ||
      host?.getAttribute("aria-checked") === "true";
  }
  function close(d) {
    d.close();
    d.remove();
  }
  function message(text) {
    const d = make("dialog");
    d.setAttribute(ui, "dialog");
    d.append(
      make("p", text),
      btn("Schließen", () => close(d)),
      btn(
        "Einstellungen",
        () => browser.runtime.sendMessage({ type: "options" }),
      ),
    );
    document.body.append(d);
    d.addEventListener("close", () => d.remove());
    d.showModal();
  }
  const send = (kind, orders) => browser.runtime.sendMessage({ type: "start", kind, orders });
  function customsInputs(group, data, order) {
    const details = make("details");
    details.open = Versand.needsCustoms(order.country);
    details.append(make("summary", "Zollangaben"));
    const add = (parent, key, text) => {
      const label = make("label", text), input = make("input");
      label.append(input);
      parent.append(label);
      data[key] = input;
    };
    add(details, "ZollWaehrung", "Währung laut Bestellung (ISO-3, z. B. EUR)");
    add(details, "ZollVersandkosten", "Berechnete Versandkosten (0,00 bei Gratisversand)");
    for (let i = 1; i <= Versand.customsPositions; i++) {
      const item = make("details");
      item.open = i === 1;
      item.append(make("summary", "Warenposition " + i));
      for (const [key, text] of Object.entries(Versand.customsItemFields)) {
        add(item, "Zoll" + key + i, text);
      }
      details.append(item);
    }
    group.append(details);
  }
  function review(kind, orders) {
    const d = make("dialog");
    d.setAttribute(ui, "dialog");
    d.append(make("h2", Versand.targets[kind].label));
    const form = make("form"), entries = [];
    for (const o of orders) {
      const group = make("fieldset");
      group.append(make("legend", "Bestellung #" + o.id), make("pre", o.raw));
      const data = {};
      for (
        const field of [...Versand.fields, ...(kind === "gk" ? ["kg", "email"] : [])]
      ) {
        const label = make("label", labels[field]), input = make("input");
        input.value = o[field];
        if (field === "kg") input.placeholder = "z. B. 0,110";
        label.append(input);
        group.append(label);
        data[field] = input;
      }
      if (kind === "gk") customsInputs(group, data, o);
      entries.push(data);
      form.append(group);
    }
    const error = make("p");
    error.setAttribute("role", "alert");
    const go = make("button", "Zum Versandportal");
    go.type = "submit";
    form.append(error, go, btn("Abbrechen", () => close(d)));
    form.onsubmit = async (e) => {
      e.preventDefault();
      go.disabled = true;
      try {
        const edited = orders.map((o, i) => {
          const a = { ...o };
          for (const [k, input] of Object.entries(entries[i])) {
            a[k] = input.value.trim();
          }
          a.country = Versand.country(a.country);
          a.kg = a.kg.replace(",", ".");
          if (kind === "gk" && (Versand.needsCustoms(a.country) || Versand.customsFields.some((key) => a[key]))) {
            a.ZollSendungsart = "COMMERCIAL_GOODS";
            a.ZollWaehrung = a.ZollWaehrung.toUpperCase();
            for (let n = 1; n <= Versand.customsPositions; n++) {
              const key = "ZollUrsprungsland" + n;
              a[key] = Versand.country(a[key]);
            }
          }
          return a;
        });
        await send(kind, edited);
        close(d);
      } catch (e) {
        error.textContent = e.message;
        go.disabled = false;
      }
    };
    d.addEventListener("close", () => d.remove());
    d.append(form);
    document.body.append(d);
    d.showModal();
  }
  async function launch(kind, rows, edit) {
    if (busy) return;
    busy = true;
    try {
      if (!rows.length) {
        throw Error("Bitte links an der Bestellung ein Etsy-Häkchen setzen.");
      }
      const orders = rows.map(read);
      const s = await browser.storage.local.get(Versand.settings);
      if (kind === "gk") { for (const order of orders) order.kg = s.kg; }
      const senderError = Versand.senderIssue(s, kind);
      if (senderError) {
        await browser.runtime.sendMessage({ type: "options" });
        message(senderError);
        return;
      }
      if (edit || orders.some((o) => Versand.issue(o, kind) ||
        (kind === "gk" && (!o.email || Versand.needsCustoms(o.country))))) {
        review(kind, orders);
      } else await send(kind, orders);
    } catch (e) {
      message(e.message);
    } finally {
      busy = false;
    }
  }
  function actions(getRows) {
    const group = make("div");
    group.className = "alkan-buttons";
    for (const [kind, target] of Object.entries(Versand.targets)) {
      const b = btn(target.label, (e) => {
        if (e.isTrusted) launch(kind, getRows(), e.shiftKey);
      });
      b.title = "An " + target.label + " übergeben · Umschalt-Klick zum Prüfen";
      group.append(b);
    }
    return group;
  }
  function buyerEmail(scope) {
    const mail = scope.querySelector(
      'a[href^="mailto:" i]:not([data-alkan-versand="email"])',
    );
    let value = mail?.getAttribute("href")?.slice(7).split("?")[0] || "";
    try {
      value = decodeURIComponent(value);
    } catch {}
    return /^[^\s@]+@[^\s@]+$/.test(value) ? value : "";
  }
  function showEmail(scope, address) {
    const value = buyerEmail(scope);
    const line = address.querySelector("[data-alkan-versand=email]");
    if (!value) {
      line?.remove();
    } else if (line?.textContent !== value) {
      const link = line || make("span");
      link.setAttribute(ui, "email");
      link.textContent = value;
      if (!line) address.append(link);
    }
  }
  function canShip(row) {
    const currentTab = document.querySelector('a[aria-current="page"][href*="/your/orders/sold/"]');
    const path = location.pathname;
    const view = /\/sold\/(new|all|completed)\/?$/.exec(path)?.[1] || currentTab?.pathname.split("/").filter(Boolean).at(-1);
    if (view === "completed") return false;
    if (view === "new") return true;
    return [...row.querySelectorAll('button, [role="button"], clg-icon-button')].some((control) => {
      const label = (control.getAttribute("aria-label") || control.getAttribute("label") ||
        control.getAttribute("title") || control.textContent).trim();
      return /^(Als verschickt markieren|Mark as shipped|Complete order)$/i.test(label) &&
        !control.matches('[disabled], [aria-disabled="true"]');
    });
  }
  function scan() {
    if (document.documentElement.getAttribute(ownerAttribute) !== owner) {
      observer.disconnect();
      return;
    }
    const rows = [...document.querySelectorAll(rowSelector)].filter(orderId);
    const openRows = rows.filter(canShip);
    const openOrders = new Set(openRows);
    for (const row of rows) {
      if (!openOrders.has(row)) row.querySelectorAll(rowActionsSelector).forEach((node) => node.remove());
      const toggle = [
        ...row.querySelectorAll("button[aria-controls][aria-expanded]"),
      ].find((b) => /^(Versand an|Ship to|Shipping address)$/i.test(b.textContent.trim()));
      if (!toggle) continue;
      if (toggle.getAttribute("aria-expanded") === "false") toggle.click();
      const address = document.getElementById(
        toggle.getAttribute("aria-controls"),
      )?.querySelector(
        ".address",
      );
      if (!address) continue;
      let block = address.parentElement.querySelector("[" + ui + "=row]");
      if (!block && openOrders.has(row)) {
        block = make("div");
        block.setAttribute(ui, "row");
        block.append(actions(() => canShip(row) && row.isConnected ? [row] : []));
        address.after(block);
      }
      showEmail(row, address);
    }
    for (const address of document.querySelectorAll('[role="tabpanel"] .address')) {
      if (!address.closest(rowSelector)) showEmail(address.closest('[role="tabpanel"]'), address);
    }
    const first = openRows[0];
    const section = first?.closest(".order-group-list") || first?.closest(".panel");
    document.querySelectorAll(toolbarSelector).forEach((node) => {
      if (node !== toolbar) node.remove();
    });
    if (!section || !openRows.some(selected)) {
      toolbar?.remove();
      return;
    }
    if (!toolbar) {
      toolbar = make("div");
      toolbar.setAttribute(ui, "toolbar");
      toolbar.append(
        make("strong", "Ausgewählte Bestellungen"),
        actions(() => [...document.querySelectorAll(rowSelector)].filter(
          (row) => orderId(row) && canShip(row) && selected(row),
        )),
        btn("Einstellungen", () => browser.runtime.sendMessage({ type: "options" })),
      );
    }
    if (section.previousElementSibling !== toolbar) section.before(toolbar);
  }
  function scheduleScan() {
    clearTimeout(timer);
    timer = setTimeout(scan, 80);
  }
  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-expanded", "href", "disabled", "aria-disabled", "aria-label", "aria-current", "checked", "aria-checked"],
  });
  // Native input events cross the shadow boundary of Etsy's checkbox component.
  document.addEventListener("input", scheduleScan, true);
  document.addEventListener("change", scheduleScan, true);
  addEventListener("popstate", scan);
  scan();
})();
