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
    for (const f of ["addressReview", "addressReviewed", "noNumberConfirmed", "noZipConfirmed"]) o[f] = raw[f] === true;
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
    const error = Versand.issue(o, kind) || Versand.addressApprovalIssue(o, kind) || (kind === "gk" && Versand.customsIssue(o));
    if (error) throw Error("#" + o.id + " · " + error);
    return o;
  });
  const url = kind === "gk" ? validGK(s.gkUrl) : Versand.targets[kind].url;
  Versand.fileData(kind, orders, s);
  for (const o of orders) reserved.add(key(kind, o.id));
  let tab;
  try {
    tab = await browser.tabs.create({ url: "about:blank", active: true });
    const stage = kind === "post" ? "postLogin" : "ready";
    jobs.set(tab.id, { kind, orders, s, url, index: 0, stage });
    await browser.tabs.update(tab.id, { url: kind === "post" ? Versand.targets.post.shop : url });
  } catch (e) {
    if (tab) jobs.delete(tab.id);
    for (const o of orders) reserved.delete(key(kind, o.id));
    throw e;
  }
  return true;
}
let aiActive = 0;
function etsySender(sender) {
  try {
    const u = new URL(sender.url);
    return sender.frameId === 0 && u.origin === "https://www.etsy.com" &&
      /\/your\/orders\/sold(?:\/|$)/.test(u.pathname);
  } catch { return false; }
}
async function aiMessage(msg, sender) {
  if (!etsySender(sender)) return null;
  const s = await browser.storage.local.get(AddressAI.defaults);
  if (msg.type === "aiStatus") return {
    enabled: s.aiEnabled === true && s.aiConsent === true,
    mode: s.aiMode === "all" ? "all" : "suspicious",
  };
  if (aiActive >= 2) return { status: "unavailable", reason: "Weitere Prüfung läuft. Bitte gleich erneut versuchen." };
  aiActive++;
  try { return await AddressAI.check(s, msg.order || {}); }
  finally { aiActive--; }
}
browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === "aiStatus" || msg.type === "aiCheck") return aiMessage(msg, sender);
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
  if (msg.type === "advance") {
    if (job.index !== msg.index || job.stage !== msg.from) {
      return Promise.resolve(false);
    }
    const next = job.kind === "post" ? {
      postLogin: ["postProduct"],
      postProduct: ["postImport"],
      postImport: ["uploaded"],
      uploaded: ["done"],
    } : {
      ready: ["attached"],
      attached: ["uploaded"],
      uploaded: ["cartSent", "done"],
      cartSent: ["done"],
    };
    if (!next[job.stage]?.includes(msg.to)) return Promise.resolve(false);
    job.stage = msg.to;
    return Promise.resolve(true);
  }
});
