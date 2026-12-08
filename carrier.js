"use strict";
(async () => {
  const api = (type, data = {}) => browser.runtime.sendMessage({ type, ...data });
  let job = await api("job");
  if (!job || job.stage === "done") return;
  if (job.kind === "gk" && location.pathname === "/content/vls/vc/ShipmentImport") return;
  const title = Versand.targets[job.kind].label;
  const inline = job.kind === "gk";
  const box = document.createElement("aside"), root = box.attachShadow({ mode: "open" });
  box.style.cssText = inline
    ? "display:block;position:static;margin:12px"
    : "position:fixed;right:12px;bottom:12px;z-index:2147483646";
  const css = document.createElement("style");
  css.textContent =
    "section{background:#fff;color:#211e18;box-shadow:0 2px 18px #0003;border:1px solid #aaa;border-radius:10px;padding:12px 14px;max-width:330px;font:14px/1.4 system-ui}p{margin:4px 0}button{margin:4px 6px 0 0;padding:4px 8px;cursor:pointer}" +
    ".head{display:flex;align-items:start;gap:6px;cursor:move;touch-action:none;user-select:none}" +
    ".head strong{font-weight:600;flex:1}" +
    ".head .grip{color:#8a8578;user-select:none}" +
    ".head button{margin:0;padding:0 6px;font:inherit;line-height:1.4}" +
    ".collapsed p,.collapsed .actions{display:none}";
  const panel = document.createElement("section"),
    head = document.createElement("div"),
    grip = document.createElement("span"),
    heading = document.createElement("strong"),
    collapse = document.createElement("button"),
    status = document.createElement("p"),
    actions = document.createElement("div");
  head.className = "head";
  if (inline) head.style.cursor = "default";
  actions.className = "actions";
  grip.className = "grip";
  grip.hidden = inline;
  grip.textContent = "⠿";
  grip.setAttribute("aria-hidden", "true");
  heading.textContent = "Frankierfuchs · " + title;
  collapse.type = "button";
  collapse.textContent = "–";
  collapse.title = "Bericht einklappen";
  collapse.setAttribute("aria-expanded", "true");
  status.setAttribute("aria-live", "polite");
  head.append(grip, heading, collapse);
  panel.append(head, status, actions);
  root.append(css, panel);
  if (inline) document.body.prepend(box);
  else document.body.append(box);
  let dragged = false;
  function toggle() {
    const collapsed = panel.classList.toggle("collapsed");
    collapse.textContent = collapsed ? "+" : "–";
    collapse.title = collapsed ? "Bericht ausklappen" : "Bericht einklappen";
    collapse.setAttribute("aria-expanded", String(!collapsed));
    keepVisible();
  }
  function keepVisible() {
    if (!dragged) return;
    const rect = box.getBoundingClientRect();
    box.style.left = Math.max(0, Math.min(rect.left, innerWidth - rect.width)) + "px";
    box.style.top = Math.max(0, Math.min(rect.top, innerHeight - rect.height)) + "px";
  }
  function savePosition() {
    const rect = box.getBoundingClientRect();
    try {
      localStorage.setItem(
        "frankierfuchs.panel",
        JSON.stringify({
          dragged,
          left: Math.round(rect.left),
          top: Math.round(rect.top),
          collapsed: panel.classList.contains("collapsed"),
        }),
      );
    } catch {}
  }
  collapse.addEventListener("click", () => {
    toggle();
    savePosition();
  });
  head.addEventListener("pointerdown", (e) => {
    if (inline || e.button !== 0 || e.target === collapse) return;
    const rect = box.getBoundingClientRect(), offsetX = e.clientX - rect.left, offsetY = e.clientY - rect.top;
    let moved = false;
    box.style.right = box.style.bottom = "auto";
    box.style.left = rect.left + "px";
    box.style.top = rect.top + "px";
    head.setPointerCapture(e.pointerId);
    const move = (ev) => {
      if (!moved && Math.abs(ev.clientX - e.clientX) + Math.abs(ev.clientY - e.clientY) < 3) return;
      moved = dragged = true;
      box.style.left = Math.max(0, Math.min(ev.clientX - offsetX, innerWidth - box.offsetWidth)) + "px";
      box.style.top = Math.max(0, Math.min(ev.clientY - offsetY, innerHeight - box.offsetHeight)) + "px";
    };
    const stop = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", stop);
      head.removeEventListener("pointercancel", stop);
      if (moved) savePosition();
      else if (!dragged) {
        box.style.left = box.style.top = "";
        box.style.right = box.style.bottom = "12px";
      }
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", stop);
    head.addEventListener("pointercancel", stop);
  });
  addEventListener("resize", keepVisible);
  try {
    const saved = JSON.parse(localStorage.getItem("frankierfuchs.panel") || "null");
    if (saved?.collapsed) toggle();
    if (!inline && saved?.dragged && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
      dragged = true;
      box.style.right = box.style.bottom = "auto";
      box.style.left = saved.left + "px";
      box.style.top = saved.top + "px";
      keepVisible();
    }
  } catch {}
  const normalize = (s) => (s || "").trim().replace(/\s+/g, " ");
  const visible = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const elements = () =>
    [...document.querySelectorAll("button,a,[role=button],input[type=submit]")].filter((e) =>
      visible(e) && !e.disabled && e.getAttribute("aria-disabled") !== "true"
    );
  const control = (rx) =>
    elements().find((e) => rx.test(normalize(e.innerText || e.value || e.getAttribute("aria-label"))));
  function button(label, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = (e) => {
      if (e.isTrusted) fn();
    };
    actions.append(b);
  }
  const say = (s) => {
    if (status.textContent === s) return;
    status.textContent = s;
    keepVisible();
  };
  function download() {
    const bytes = Versand.fileData(job.kind, job.orders, job.s);
    const url = URL.createObjectURL(new Blob([bytes], { type: "text/csv" })), a = document.createElement("a");
    a.href = url;
    a.download = "Frankierfuchs-" + job.kind + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 12000);
  }
  button("CSV speichern", download);
  async function advance(to) {
    const ok = await api("advance", { from: job.stage, to, index: job.index });
    if (!ok) throw Error("Der Auftrag hat sich geändert. Seite neu laden.");
    job = await api("job");
  }
  let timer, locked = false, stopped = false, attempts = 0;
  const postFileAttached = new WeakSet();
  const pageText = () => document.body.innerText.replace(panel.innerText, "");
  function postSession() {
    const account = document.getElementById("mainnav__item-login");
    const label = normalize(account?.getAttribute("aria-label") || account?.title);
    const icon = account?.querySelector("use");
    const mode = icon?.getAttribute("href") || icon?.getAttribute("xlink:href") || "";
    if (/^Anmelden$/i.test(label) || /#userLoggedOut$/i.test(mode)) {
      return { login: account };
    }
    const signedIn = /^(?:Mein Konto\b|Abmelden$)/i.test(label) || /#userLoggedIn$/i.test(mode) ||
      !!control(/^Abmelden$/i);
    return { signedIn };
  }

  async function post() {
    const session = postSession();
    if (!session.signedIn) {
      say(session.login
        ? "Bitte im Post-Shop anmelden. Frankierfuchs wartet auf die Anmeldung."
        : "Warte auf die Bestätigung der Anmeldung im Post-Shop.");
      if (session.login?.getAttribute("aria-expanded") !== "true") clickOnce(session.login);
      return;
    }
    if (job.stage === "postLogin") {
      await advance("postProduct");
      location.assign(job.url);
      return;
    }
    if (job.stage === "postProduct") {
      const row = document.querySelector('[role=row][aria-selected=true], tr[aria-selected=true]');
      const product = normalize(row?.getAttribute("aria-label") || row?.textContent).replace(/\u200b/g, "");
      if (!row?.id.endsWith("-WS1000") && !/^Warensendung bis 1[.\s]?000 g\b/i.test(product)) {
        say("Warte auf die Produktauswahl „Warensendung bis 1.000 g“ im Post-Shop.");
        return;
      }
      const dataImport = control(/^(?:Datenimport|CSV[- ](?:Adress[- ])?Import)$/i);
      if (!dataImport) {
        say("Bitte „Datenimport“ für die Warensendung öffnen. Die CSV lässt sich hier speichern.");
        return;
      }
      await advance("postImport");
      clickOnce(dataImport);
      return;
    }
    const params = new URLSearchParams(location.search);
    if (job.stage === "uploaded") {
      const main = document.querySelector('main, [role=main]');
      const result = normalize(main?.innerText);
      const error = /ungültig|fehlerhaft|nicht (?:möglich|importiert|gelesen|verarbeitet)|Import fehlgeschlagen|unbekannte (?:Spalte|Produktkennung)|keine (?:gültigen|verwertbaren) (?:Adressen|Daten)/i;
      const feedback = [...(main?.querySelectorAll('[role=alert], [role=status], h1, h2, p') || [])]
        .map((element) => normalize(element.innerText))
        .find((message) => message && error.test(message) && !/Bitte beachten Sie/i.test(message));
      if (feedback) {
        say("Der Post-Shop meldet: " + feedback);
        stopped = true;
        return;
      }
      const count = result.match(/(\d+)\s+(?:Adressen?|Einträg(?:e)?|Datensätz(?:e)?)\s+(?:gelesen|importiert|gefunden)/i);
      const review = control(/^Adressen übernehmen$/i);
      if (count && Number(count[1]) !== job.orders.length) {
        say("Der Post-Shop meldet eine abweichende Importmenge. Bitte die Vorschau prüfen.");
        stopped = true;
      } else if (count || review || /Datenimport erfolgreich|erfolgreich importiert/i.test(result)) {
        await advance("done");
        say("Importvorschau im Post-Shop prüfen.");
        stopped = true;
      } else {
        say("CSV an den Post-Shop übergeben. Warte auf die Importmeldung.");
      }
      return;
    }
    if (job.stage !== "postImport" || !["DataImport", "LetterAddress"].includes(params.get("type"))) {
      say("Warte auf den CSV-Import für die Warensendung.");
      return;
    }
    const main = document.querySelector('main, [role=main]');
    const inputs = main?.querySelectorAll('input[type=file]');
    if (inputs?.length !== 1) {
      say("Im Post-Shop ist kein eindeutiges CSV-Dateifeld sichtbar. Die CSV lässt sich hier speichern.");
      return;
    }
    const input = inputs[0];
    if (!postFileAttached.has(input)) {
      postFileAttached.add(input);
      attach(input);
    }
    const upload = control(/^(?:Meine )?CSV[- ]Datei (?:hochladen|importieren)$/i);
    if (!upload || !main.contains(upload)) {
      say("CSV ausgewählt. Warte auf die Freigabe des Uploads.");
      return;
    }
    await advance("uploaded");
    upload.click();
  }

  function selectTemplate() {
    const selects = [...document.querySelectorAll("select")].filter((e) => visible(e));
    for (const s of selects) {
      const option = [...s.options].find((o) => normalize(o.text) === job.s.template);
      if (!option) continue;
      if (s.value !== option.value) {
        s.value = option.value;
        s.dispatchEvent(new Event("change", { bubbles: true }));
        return false;
      }
      return true;
    }
    const dhlPicker = document.getElementById("csvShipmentImport-template");
    if (normalize(dhlPicker?.closest(".advanced-select__control")?.textContent) === job.s.template) return true;
    const pickers = [...document.querySelectorAll('[role="combobox"], button[aria-haspopup="listbox"]')]
      .filter(visible);
    if (pickers.some((e) => normalize(e.value || e.textContent) === job.s.template)) return true;
    const picker = dhlPicker || pickers.find((e) => {
      const labels = [...(e.labels || [])].map((label) => label.textContent).join(" ");
      const labelledBy = (e.getAttribute("aria-labelledby") || "").split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || "").join(" ");
      return /Vorlage|Import Template/i.test([labels, labelledBy, e.getAttribute("aria-label"), e.textContent].join(" "));
    });
    if (!picker) return false;
    if (picker.getAttribute("aria-expanded") !== "true") {
      clickOnce(picker);
      return false;
    }
    const menuId = picker.getAttribute("aria-controls");
    const menu = menuId ? document.getElementById(menuId) : document;
    const option = [...(menu?.querySelectorAll('[role="option"]') || [])].find(
      (e) => visible(e) && normalize(e.textContent) === job.s.template,
    );
    clickOnce(option);
    return false;
  }
  const clicked = new WeakSet();
  function clickOnce(el) {
    if (el && !clicked.has(el)) {
      clicked.add(el);
      el.click();
    }
  }
  function attach(input) {
    const bytes = Versand.fileData(job.kind, job.orders, job.s), dt = new DataTransfer();
    dt.items.add(new File([bytes], "Frankierfuchs-" + job.kind + ".csv", { type: "text/csv" }));
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  async function batch() {
    const gk = job.kind === "gk", txt = pageText();
    if (job.stage === "cartSent") {
      if (
        /(?:[?&]type=ShoppingCart(?:&|$)|\/warenkorb(?:\/|$))/i.test(location.href) ||
        document.querySelector("h1,h2") &&
          [...document.querySelectorAll("h1,h2")].some((h) => /^Warenkorb$/i.test(normalize(h.textContent)))
      ) {
        await advance("done");
        stopped = true;
        say("DHL-Warenkorb geöffnet. Bitte die " + job.orders.length + " Position(en) prüfen.");
      } else say("Warenkorb wurde angefordert. Bitte die Anzahl im Portal prüfen.");
      return;
    }
    if (job.stage === "uploaded") {
      if (gk) {
        if (/Import erfolgreich|Sendungen erfolgreich importiert|Import abgeschlossen/i.test(txt)) {
          await advance("done");
          stopped = true;
          say("Import abgeschlossen. Vorbereitete Sendungen im Portal prüfen.");
        } else say("Import angefordert. Importprotokoll und ggf. Zollangaben im Portal prüfen.");
      } else {
        const cart = control(/^(?:Weiter )?zum Warenkorb$/i);
        const count = txt.match(/(\d+)\s+(?:Eintr[aä]g(?:e)?|Datens[aä]tz(?:e)?)\s+(?:gelesen|importiert)/i);
        if (count && Number(count[1]) !== job.orders.length) {
          say("Abweichende Importmenge. Bitte das DHL-Protokoll prüfen.");
          return;
        }
        if (cart && /Datenimport erfolgreich|erfolgreich importiert|Einträge gelesen/i.test(txt)) {
          await advance("cartSent");
          cart.click();
        } else say("CSV hochgeladen. DHL-Importmeldung prüfen.");
      }
      return;
    }
    const file = document.querySelector(gk ? "input[type=file]" : "input#csv-file[type=file]");
    if (gk) {
      const importPage = /Sendungsdaten[- ]?import|Sendungsdaten importieren/i.test(txt) ||
        !!control(/^Import starten$/i);
      if (!importPage || !file) {
        const importLink = control(/^(?:CSV\s+)?(?:Sendungsdaten importieren|Sendungsdatenimport)$/i);
        const shipping = control(/^Versenden$/i) ||
          [...document.querySelectorAll("nav *")].find((e) =>
            !e.children.length && visible(e) && normalize(e.textContent) === "Paket"
          );
        if (importLink && !file && importLink !== shipping) {
          clickOnce(importLink);

        } else if (shipping && !file) {
          if (job.s.gkUrl && job.url !== location.href && !job.retriedLink) {
            const retryUrl = await api("retryGkLink");
            job.retriedLink = true;
            if (retryUrl) {
              location.assign(retryUrl);
              return;
            }
          }
          clickOnce(shipping);
        }
        say("Im Geschäftskundenportal anmelden und „CSV Sendungsdaten importieren“ öffnen.");
        return;
      }
      if (!selectTemplate()) {
        say("Importvorlage „" + job.s.template + "“ auswählen. Ersteinrichtung siehe Einstellungen.");
        return;
      }
    }
    if (!file) {
      say("Warte auf den DHL-Datenimport.");
      return;
    }
    if (job.stage === "ready") {
      attach(file);
      await advance("attached");
      return;
    }
    if (job.stage === "attached") {
      const action = control(gk ? /^Import (?:speichern|starten)$/i : /^Meine CSV[- ]Datei hochladen$/i);
      if (!action) {
        if (gk) clickOnce(control(/^Datei hochladen$/i));
        say("Datei zugeordnet. Warte auf die Freigabe des Imports.");
        return;
      }
      await advance("uploaded");
      action.click();
    }
  }
  async function tick() {
    if (locked || stopped) return;
    locked = true;
    try {
      if (job.kind === "post") await post();
      else await batch();
    } catch (e) {
      stopped = true;
      say(e.message);
    } finally {
      locked = false;
      if (!stopped && ++attempts < 1800) timer = setTimeout(tick, 1000);
    }
  }
  addEventListener("pagehide", () => clearTimeout(timer));
  addEventListener("pageshow", async (event) => {
    if (!event.persisted || job.kind !== "post") return;
    job = await api("job");
    if (!job || job.stage === "done") return;
    stopped = false;
    attempts = 0;
    tick();
  });
  tick();
})();
