"use strict";
const jobs = new Map();
const reserved = new Set();
const key = (kind, id) => kind + ":" + id;
const options = () => browser.storage.local.get(Versand.settings);
browser.browserAction.onClicked.addListener(() => browser.runtime.openOptionsPage());
browser.tabs.onRemoved.addListener((id) => {
  const job = jobs.get(id);
  if (job) { for (const o of job.orders) reserved.delete(key(job.kind, o.id)); }
  jobs.delete(id);
});
function validGK(value) {
  const u = new URL(value || Versand.targets.gk.url);
  if (
    u.origin !== "https://geschaeftskunden.dhl.de" || u.username || u.password
  ) {
    throw Error("Bitte eine Import-URL von geschaeftskunden.dhl.de verwenden.");
  }
  return u.pathname === "/" ? Versand.targets.gk.url : u.href;
}
async function start(msg, sender) {
  const from = new URL(sender.url);
  if (
    from.origin !== "https://www.etsy.com" ||
    !/\/your\/orders\/sold(?:\/|$)/.test(from.pathname)
  ) {
    throw Error("Etsy-Bestellseite erforderlich.");
  }
  const kind = msg.kind;
  if (
    !Object.hasOwn(Versand.targets, kind) || !Array.isArray(msg.orders) ||
    !msg.orders.length ||
    msg.orders.length > 100
  ) throw Error("Bitte 1 bis 100 Bestellungen auswählen.");
  const s = await options();
  const senderError = Versand.senderIssue(s, kind);
  if (senderError) throw Error(senderError);
  const ids = new Set();
  const orders = msg.orders.map((raw) => {
    const o = { id: String(raw.id), kg: Versand.clean(raw.kg), email: Versand.clean(raw.email) };
    for (const f of Versand.fields) o[f] = Versand.clean(raw[f]);
    if (kind === "gk") {
      for (const f of Versand.customsFields) o[f] = Versand.clean(raw[f]);
    }
    if (!/^\d+$/.test(o.id) || ids.has(o.id)) {
      throw Error("Bestellnummer fehlt oder ist doppelt.");
    }
    ids.add(o.id);
    if (reserved.has(key(kind, o.id))) {
      throw Error("Für #" + o.id + " ist bereits ein Versandtab offen.");
    }
    const error = Versand.issue(o, kind) || (kind === "gk" && Versand.customsIssue(o));
    if (error) throw Error("#" + o.id + " · " + error);
    return o;
  });
  const url = kind === "gk" ? validGK(s.gkUrl) : Versand.targets[kind].url;
  if (kind !== "post") Versand.fileData(kind, orders, s);
  for (const o of orders) reserved.add(key(kind, o.id));
  let tab;
  try {
    tab = await browser.tabs.create({ url: "about:blank", active: true });
    jobs.set(tab.id, { kind, orders, s, url, index: 0, stage: "ready" });
    await browser.tabs.update(tab.id, { url });
  } catch (e) {
    if (tab) jobs.delete(tab.id);
    for (const o of orders) reserved.delete(key(kind, o.id));
    throw e;
  }
  return true;
}
browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === "options") return browser.runtime.openOptionsPage();
  if (msg.type === "start") return start(msg, sender);
  const job = jobs.get(sender.tab?.id);
  const page = sender.url ? new URL(sender.url) : null;
  const gkImportFrame = job?.kind === "gk" && page?.pathname === "/vls/vc/ShipmentImport";
  if (
    !job || page?.origin !== new URL(job.url).origin ||
    (sender.frameId !== 0 && !gkImportFrame)
  ) {
    return Promise.resolve(null);
  }
  if (msg.type === "job") return Promise.resolve(job);
  if (msg.type === "retryGkLink" && job.kind === "gk" && job.stage === "ready" && !job.retriedLink) {
    job.retriedLink = true;
    return Promise.resolve(job.url);
  }
  if (msg.type === "enablePostIndividual" && job.kind === "post" && job.stage === "ready") {
    job.postIndividual = true;
    return Promise.resolve(true);
  }
  if (msg.type === "advance") {
    if (job.kind === "post" && !job.postIndividual) return Promise.resolve(false);
    if (job.index !== msg.index || job.stage !== msg.from) {
      return Promise.resolve(false);
    }
    const next = {
      ready: job.kind === "post" ? ["postSent"] : ["attached"],
      attached: ["uploaded"],
      uploaded: ["cartSent", "done"],
      cartSent: ["done"],
      postSent: ["ready", "done"],
    };
    if (!next[job.stage]?.includes(msg.to)) return Promise.resolve(false);
    if (job.stage === "postSent" && msg.to === "ready") job.index++;
    job.stage = msg.to;
    return Promise.resolve(true);
  }
});
