"use strict";
(() => {
  const rowSelector = ".panel-body-row";
  const ui = "data-alkan-versand";
  const toolbarSelector = '[data-alkan-versand="toolbar"]';
  const rowActionsSelector = '[data-alkan-versand="row"]';
  const owner = crypto.randomUUID();
  const ownerAttribute = "data-alkan-versand-owner";
  document.documentElement.setAttribute(ownerAttribute, owner);
  const ordersRoute = /^\/(?:[^/]+\/)?your\/orders\/sold(?:\/|$)/;
  let timer, routeTimer, toolbar, active = false, previousPath, busy = false;
  let toggleAttempts = new WeakMap();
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
    return {
      id: orderId(row),
      ...Versand.readAddress(addr),
      email: addr ? buyerEmail(addr) || buyerEmail(row) : buyerEmail(row),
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
      make("h2", "Versand prüfen"),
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
    return details;
  }
  function review(kind, orders, ai) {
    const d = make("dialog");
    d.setAttribute(ui, "dialog");
    d.setAttribute("aria-labelledby", "ff-review-title");
    const header = make("header");
    const brand = make("div", "Frankierfuchs · " + Versand.targets[kind].label);
    brand.className = "ff-brand";
    const title = make("h2", "Versand vorbereiten");
    title.id = "ff-review-title";
    const subtitle = make("p", "Vergleiche die Etsy-Anschrift mit den Daten für das Versandetikett.");
    const dismiss = btn("×", () => close(d));
    dismiss.className = "ff-close";
    dismiss.setAttribute("aria-label", "Schließen");
    header.append(brand, title, subtitle, dismiss);
    const form = make("form"), entries = [], checks = [];
    const body = make("div");
    body.className = "ff-body";
    const counter = make("span");
    counter.setAttribute("role", "status");
    const updateCount = () => {
      const remaining = entries.filter(({reviewed, noNumber, noZip, notice}) =>
        (reviewed.required && !reviewed.checked) || (noNumber.required && !noNumber.checked) ||
        (noZip.required && !noZip.checked) || notice.dataset.invalid === "true").length;
      counter.textContent = remaining ? remaining + " von " + orders.length + " noch zu prüfen" :
        orders.length + (orders.length === 1 ? " Bestellung bereit" : " Bestellungen bereit");
      counter.className = remaining ? "ff-pending" : "ff-ready";
    };
    for (const o of orders) {
      const group = make("fieldset");
      group.className = "ff-order";
      group.append(make("legend", "Bestellung #" + o.id));
      const layout = make("div"), original = make("div"), editable = make("div");
      layout.className = "ff-compare";
      original.className = "ff-original";
      editable.className = "ff-fields";
      original.append(make("h3", "Original bei Etsy"), make("pre", o.raw || "Keine Anschrift gefunden."));
      const heading = make("h3", "Daten für das Etikett");
      heading.className = "ff-wide";
      editable.append(heading);
      const data = {};
      for (const field of [...Versand.fields, ...(kind === "gk" ? ["kg", "email"] : [])]) {
        const label = make("label", labels[field]), input = make("input");
        input.value = o[field] || "";
        if (field === "kg") { input.placeholder = "z. B. 0,110"; input.inputMode = "decimal"; }
        if (["name", "extra", "email"].includes(field)) label.className = "ff-wide";
        input.autocomplete = "off";
        label.append(input);
        editable.append(label);
        data[field] = input;
      }
      layout.append(original, editable);
      group.append(layout);
      const notice = make("p");
      notice.className = "ff-notice";
      notice.setAttribute("role", "status");
      group.append(notice);
      const approval = make("label"), reviewed = make("input");
      approval.className = "ff-check";
      reviewed.type = "checkbox";
      approval.append(reviewed, document.createTextNode(" Ich habe Straße, Hausnummer, Adresszusatz, PLZ, Ort und Land mit dem Etsy-Original verglichen."));
      group.append(approval);
      const noNumber = make("input"), noZip = make("input");
      let customs;
      if (kind === "gk") {
        for (const [checkbox, field, text] of [
          [noNumber, "number", " Diese Anschrift hat tatsächlich keine Hausnummer."],
          [noZip, "zip", " Diese Anschrift hat tatsächlich keine Postleitzahl."],
        ]) {
          const label = make("label");
          label.className = "ff-check";
          checkbox.type = "checkbox";
          label.append(checkbox, document.createTextNode(text));
          const update = () => {
            const missing = !data[field].value.trim();
            label.hidden = !missing;
            checkbox.required = missing;
            if (!missing) checkbox.checked = false;
          };
          data[field].addEventListener("input", update);
          group.append(label);
          update();
        }
        customs = customsInputs(group, data, o);
      }
      const entry = { data, reviewed, noNumber, noZip, notice, forceReview: ai.enabled && ai.mode === "all" };
      entries.push(entry);
      const current = () => {
        const a = { ...o };
        for (const [key, input] of Object.entries(data)) a[key] = input.value.trim();
        a.country = Versand.country(a.country);
        a.kg = a.kg.replace(",", ".");
        if (kind === "gk" && (Versand.needsCustoms(a.country) || Versand.customsFields.some(key => a[key]))) {
          a.ZollSendungsart = "COMMERCIAL_GOODS";
          a.ZollWaehrung = a.ZollWaehrung.toUpperCase();
          for (let n = 1; n <= Versand.customsPositions; n++) {
            const key = "ZollUrsprungsland" + n;
            a[key] = Versand.country(a[key]);
          }
        }
        return a;
      };
      const updateApproval = (reset = true) => {
        const a = current();
        const required = entry.forceReview || Versand.needsAddressReview(o) || Versand.needsAddressReview(a);
        approval.hidden = !required;
        reviewed.required = required;
        if (reset) reviewed.checked = false;
        const problem = Versand.issue(a, kind) || (kind === "gk" && Versand.customsIssue(a));
        notice.dataset.invalid = String(!!problem);
        notice.hidden = !problem && !required;
        notice.textContent = problem || "Anschrift genau vergleichen. Kein Adresszusatz und keine Hausnummer darf verloren gehen.";
        updateCount();
      };
      for (const key of Versand.fields) data[key].addEventListener("input", () => updateApproval());
      for (const key of ["kg", "email", ...Versand.customsFields]) data[key]?.addEventListener("input", () => updateApproval(false));
      data.country.addEventListener("input", () => {
        if (customs && Versand.needsCustoms(Versand.country(data.country.value))) customs.open = true;
      });
      group.addEventListener("change", updateCount);
      updateApproval();

      if (ai.enabled) {
        const section = make("section"), aiTitle = make("h3", "KI-Adresscheck");
        section.className = "ff-ai";
        const status = make("p", "Optionale Strukturprüfung; kein Zustellbarkeitsnachweis.");
        status.setAttribute("role", "status");
        const proposal = make("div"), check = btn("KI prüfen", e => { if (e.isTrusted) run(); });
        check.className = "ff-secondary";
        let revision = 0;
        for (const f of Versand.fields) data[f].addEventListener("input", () => { revision++; proposal.replaceChildren(); });
        async function run() {
          if (check.disabled || !d.open) return;
          check.disabled = true;
          proposal.replaceChildren();
          status.textContent = "Adresse wird geprüft …";
          const snapshot = current(), before = revision;
          try {
            const { name, street, number, extra, zip, city, region, country, streetLines } = snapshot;
            const result = await browser.runtime.sendMessage({ type: "aiCheck",
              order: { name, street, number, extra, zip, city, region, country, streetLines } });
            if (!d.open) return;
            if (!result || !["ok", "review", "unavailable"].includes(result.status)) throw Error();
            status.textContent = (result.status === "ok" ? "Keine strukturelle Auffälligkeit: " :
              result.status === "review" ? "Bitte prüfen: " : "KI nicht verfügbar: ") + result.reason;
            if (result.status === "review") {
              entry.forceReview = true;
              updateApproval();
            }
            if (result.suggestion && before === revision) {
              const suggestion = result.suggestion;
              proposal.className = "ff-proposal";
              proposal.append(make("strong", "Vorschlag – noch nicht übernommen"));
              for (const f of ["street", "number", "extra"]) {
                proposal.append(make("p", labels[f] + ": " + (suggestion[f] || "—")));
              }
              const apply = btn("Vorschlag übernehmen", e => {
                if (!e.isTrusted || before !== revision) return;
                entry.forceReview = true;
                for (const f of ["street", "number", "extra"]) data[f].value = suggestion[f];
                for (const f of ["street", "number", "extra"]) data[f].dispatchEvent(new Event("input", { bubbles: true }));
                status.textContent = "Vorschlag übernommen. Bitte die Anschrift erneut mit Etsy vergleichen.";
                proposal.replaceChildren();
              });
              apply.className = "ff-primary";
              proposal.append(apply);
            }
          } catch { status.textContent = "KI nicht erreichbar. Bitte manuell prüfen."; }
          finally { check.disabled = false; check.textContent = "Erneut prüfen"; }
        }
        section.append(aiTitle, status, proposal, check);
        original.append(section);
        if (ai.mode === "all" || Versand.needsAddressReview(o)) checks.push(run);
      }
      body.append(group);
    }
    const error = make("p");
    error.className = "ff-error";
    error.setAttribute("role", "alert");
    error.hidden = true;
    const footer = make("footer"), actions = make("div");
    const go = make("button", "Zum Versandportal");
    go.type = "submit";
    go.className = "ff-primary";
    actions.className = "ff-footer-actions";
    actions.append(btn("Abbrechen", () => close(d)), go);
    footer.append(error, counter, actions);
    form.append(body, footer);
    form.onsubmit = async (e) => {
      e.preventDefault();
      go.disabled = true;
      error.hidden = true;
      try {
        const edited = orders.map((o, i) => {
          const a = { ...o };
          const { data, reviewed, noNumber, noZip, forceReview } = entries[i];
          for (const [k, input] of Object.entries(data)) a[k] = input.value.trim();
          a.country = Versand.country(a.country);
          a.kg = a.kg.replace(",", ".");
          a.addressReviewed = reviewed.checked;
          a.addressReview = forceReview || Versand.needsAddressReview(o) || Versand.needsAddressReview(a);
          a.noNumberConfirmed = noNumber.checked;
          a.noZipConfirmed = noZip.checked;
          const approvalError = Versand.issue(a, kind) || Versand.addressApprovalIssue(a, kind);
          if (approvalError) throw Error("#" + a.id + " · " + approvalError);
          if (kind === "gk" && (Versand.needsCustoms(a.country) || Versand.customsFields.some((key) => a[key]))) {
            a.ZollSendungsart = "COMMERCIAL_GOODS";
            a.ZollWaehrung = a.ZollWaehrung.toUpperCase();
            for (let n = 1; n <= Versand.customsPositions; n++) {
              const key = "ZollUrsprungsland" + n;
              a[key] = Versand.country(a[key]);
            }
            const customsError = Versand.customsIssue(a);
            if (customsError) throw Error("#" + a.id + " · " + customsError);
          }
          return a;
        });
        await send(kind, edited);
        close(d);
      } catch (e) {
        error.textContent = e.message;
        error.hidden = false;
        go.disabled = false;
      }
    };
    d.addEventListener("close", () => d.remove());
    d.append(header, form);
    document.body.append(d);
    updateCount();
    d.showModal();
    // Sequential checks avoid overwhelming a local model or cloud quota.
    (async () => { for (const run of checks) { if (!d.open) break; await run(); } })();
  }
  async function launch(kind, rows, edit) {
    if (busy || document.querySelector('dialog[data-alkan-versand][open]') || !ordersRoute.test(location.pathname)) return;
    busy = true;
    try {
      if (!rows.length) throw Error("Bitte links an der Bestellung ein Etsy-Häkchen setzen.");
      if (rows.length > 100) throw Error("Bitte maximal 100 Bestellungen auswählen.");
      const orders = rows.map(read);
      const s = await browser.storage.local.get(Versand.settings);
      if (kind === "gk") { for (const order of orders) order.kg = s.kg; }
      const senderError = Versand.senderIssue(s, kind);
      if (senderError) {
        await browser.runtime.sendMessage({ type: "options" });
        message(senderError);
        return;
      }
      let ai = {};
      try { ai = await browser.runtime.sendMessage({ type: "aiStatus" }) || {}; } catch {}
      if (edit || (ai.enabled && ai.mode === "all") || orders.some((o) => Versand.issue(o, kind) || Versand.needsAddressReview(o) ||
        (kind === "gk" && (!o.email || Versand.needsCustoms(o.country))))) {
        review(kind, orders, ai);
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
    checkRoute();
    if (!active) return;
    const rows = [...document.querySelectorAll(rowSelector)].filter(orderId);
    const openRows = rows.filter(canShip);
    const openOrders = new Set(openRows);
    for (const row of rows) {
      if (!openOrders.has(row)) row.querySelectorAll(rowActionsSelector).forEach((node) => node.remove());
      const toggle = [
        ...row.querySelectorAll("button[aria-controls][aria-expanded]"),
      ].find((b) => /^(Versand an|Ship to|Shipping address)$/i.test(b.textContent.trim()));
      if (!toggle) continue;
      if (toggle.getAttribute("aria-expanded") === "false") {
        // Etsy may render this before installing the click handler.
        const now = performance.now();
        const previous = toggleAttempts.get(toggle);
        if (!previous || (previous.count < 4 && now - previous.time >= 500)) {
          toggleAttempts.set(toggle, { count: (previous?.count || 0) + 1, time: now });
          toggle.click();
        }
      } else {
        toggleAttempts.delete(toggle);
      }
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
    if (!timer) {
      // Throttle instead of restarting the timeout on every Etsy mutation.
      timer = setTimeout(() => {
        timer = undefined;
        scan();
      }, 80);
    }
  }
  const observer = new MutationObserver(scheduleScan);
  function deactivate() {
    active = false;
    observer.disconnect();
    clearTimeout(timer);
    timer = undefined;
    document.querySelectorAll("[" + ui + "]").forEach((node) => node.remove());
    toolbar = undefined;
    toggleAttempts = new WeakMap();
  }
  function checkRoute() {
    if (document.documentElement.getAttribute(ownerAttribute) !== owner) {
      // A newer injection now owns the UI; do not remove its elements.
      active = false;
      observer.disconnect();
      clearTimeout(timer);
      clearInterval(routeTimer);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      removeEventListener("popstate", checkRoute);
      removeEventListener("pageshow", checkRoute);
      return;
    }
    const path = location.pathname;
    if (path === previousPath) return;
    previousPath = path;
    if (!ordersRoute.test(path)) {
      if (active) deactivate();
      return;
    }
    if (!active) {
      // Clear any DOM left by a previous version before binding handlers.
      deactivate();
      active = true;
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["aria-expanded", "aria-controls", "href", "disabled",
          "aria-disabled", "aria-label", "aria-current", "checked", "aria-checked",
          "class", "role", "title", "label"],
      });
    }
    scheduleScan();
  }
  function onInput() {
    if (active) scheduleScan();
  }
  // Input events from Etsy's checkbox cross its shadow boundary.
  document.addEventListener("input", onInput, true);
  document.addEventListener("change", onInput, true);
  addEventListener("popstate", checkRoute);
  addEventListener("pageshow", checkRoute);
  // Firefox content scripts do not observe pushState from the page directly.
  // Read only the URL off the orders route. On orders, also catch hydration
  // or checkbox property changes that do not produce a DOM mutation.
  routeTimer = setInterval(() => {
    checkRoute();
    if (active) scheduleScan();
  }, 750);
  checkRoute();
})();
