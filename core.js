"use strict";
const Versand = (() => {
  const targets = {
    post: {
      label: "Warensendung",
      shop: "https://shop.deutschepost.de/",
      url: "https://shop.deutschepost.de/shop/deeplink/internetmarke?pplId=290",
    },
    dhl: {
      label: "Päckchen S",
      url:
        "https://www.dhl.de/de/privatkunden/pakete-versenden/online-frankieren.html?type=ShoppingCartImport",
    },
    gk: {
      label: "Warenpost International",
      url: "https://geschaeftskunden.dhl.de/content/vls/vc/ShipmentImport",
    },
  };
  const settings = {
    name: "",
    extra: "",
    street: "",
    number: "",
    zip: "",
    city: "",
    email: "",
    phone: "",
    billingNumber: "",
    billingSource: "csv",
    gkPremium: true,
    gkUrl: "",
    kg: "",
    template: "Etsy Warenpost International",
  };
  const customsItemFields = {
    Beschreibung: "Warenbeschreibung für den Zoll",
    Menge: "Stückzahl",
    GewichtKg: "Nettogewicht der Position (kg)",
    Warenwert: "Warenwert je Stück",
    Ursprungsland: "Ursprungsland (ISO-2)",
    Tarifnummer: "Zolltarifnummer",
  };
  const customsPositions = 4;
  const customsFields = [
    "ZollSendungsart", "ZollWaehrung", "ZollVersandkosten",
    ...Array.from({ length: customsPositions }, (_, i) =>
      Object.keys(customsItemFields).map((key) => "Zoll" + key + (i + 1))
    ).flat(),
  ];
  const eu = new Set("AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split(" "));
  const needsCustoms = (country) => known.has(country) && !eu.has(country);
  const postHeader = ["NAME", "ZUSATZ", "STRASSE", "NUMMER", "PLZ", "STADT", "LAND", "ADRESS_TYP"];
  const gkHeader = [
    "EtsyReferenz",
    "Name",
    "Adresszusatz",
    "Strasse",
    "Hausnummer",
    "PLZ",
    "Ort",
    "Region",
    "LandISO2",
    "GewichtKg",
    "EmpfaengerEmail",
    "AbsenderName",
    "AbsenderAdresszusatz",
    "AbsenderStrasse",
    "AbsenderHausnummer",
    "AbsenderPLZ",
    "AbsenderOrt",
    "AbsenderLandISO2",
    "AbsenderEmail",
    "AbsenderTelefon",
    "Produktkennung",
    "Abrechnungsnummer",
    ...customsFields,
  ];
  const fields = [
    "name",
    "extra",
    "street",
    "number",
    "zip",
    "city",
    "region",
    "country",
  ];
  const clean = (v) => String(v ?? "").trim();
  const decimal = (v) => clean(v).replace(",", ".");
  function customsIssue(order) {
    if (!needsCustoms(order.country) && !customsFields.some((key) => clean(order[key]))) return "";
    if (order.ZollSendungsart !== "COMMERCIAL_GOODS" || !/^[A-Z]{3}$/.test(order.ZollWaehrung)) {
      return "Für den Zoll bitte Handelsware und eine dreistellige Währung angeben.";
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(decimal(order.ZollVersandkosten))) {
      return "Versandkosten für den Zoll angeben, bei Gratisversand 0,00.";
    }
    let positions = 0;
    let weight = 0;
    for (let i = 1; i <= customsPositions; i++) {
      const { Beschreibung, Menge, GewichtKg, Warenwert, Ursprungsland, Tarifnummer } =
        Object.fromEntries(Object.keys(customsItemFields).map((key) => [key, clean(order["Zoll" + key + i])]));
      if (![Beschreibung, Menge, GewichtKg, Warenwert, Ursprungsland, Tarifnummer].some(Boolean)) continue;
      positions++;
      if (positions !== i) return "Zollpositionen ohne Lücken ab Position 1 ausfüllen.";
      if (!Beschreibung || !/^[1-9]\d*$/.test(Menge) ||
          !/^\d+(?:\.\d{1,3})?$/.test(decimal(GewichtKg)) || Number(decimal(GewichtKg)) <= 0 ||
          !/^\d+(?:\.\d{1,2})?$/.test(decimal(Warenwert)) || Number(decimal(Warenwert)) <= 0 ||
          !known.has(Ursprungsland) || !/^(?:\d{6}|\d{8}|\d{10})$/.test(Tarifnummer)) {
        return "Zollposition " + i + " prüfen: Beschreibung, Menge, Nettogewicht, Stückwert, Ursprungsland und Zolltarifnummer.";
      }
      weight += Math.round(Number(decimal(GewichtKg)) * 1000);
    }
    if (!positions) return "Mindestens eine Zollposition ausfüllen.";
    if (weight > Math.round(Number(order.kg) * 1000)) return "Das Nettogewicht der Zollpositionen überschreitet das Versandgewicht.";
    return "";
  }
  function splitStreet(line) {
    const rear = clean(line).match(
      /^(.+?)[ ,]+(\d+[a-z]?(?:\s?[-/]\s?\d+[a-z]?)?(?:\s[a-z])?)$/i,
    );
    if (rear) return { street: rear[1], number: rear[2] };
    const front = clean(line).match(
      /^(\d+[a-z]?(?:[-/]\d+[a-z]?)?)[, ]+(.+)$/i,
    );
    return front ? { street: front[2], number: front[1] } : { street: clean(line), number: "" };
  }
  const known = new Set(
    "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
      .split(" "),
  );
  const norm = (value) => clean(value).normalize("NFKC").toLocaleLowerCase();
  const countries = new Map([["usa", "US"], ["uk", "GB"], ["u.s.", "US"], [
    "großbritannien",
    "GB",
  ]]);
  for (const loc of ["de", "en", "fr"]) {
    const display = new Intl.DisplayNames([loc], { type: "region" });
    for (const code of known) countries.set(norm(display.of(code)), code);
  }
  function country(value) {
    return known.has(clean(value).toUpperCase())
      ? clean(value).toUpperCase()
      : countries.get(norm(value)) || "";
  }
  function issue(a, kind) {
    if (![a.name, a.street, a.city, a.country].every(clean)) {
      return "Name, Straße, Ort und Land prüfen.";
    }
    if (!known.has(a.country)) {
      return "Land als ISO-Code mit zwei Buchstaben eintragen.";
    }
    if (kind === "gk") {
      if (a.country === "DE") {
        return "Warenpost International braucht eine Auslandsadresse.";
      }
      if (!/^(?:0\.\d{1,3}|1(?:\.0{1,3})?)$/.test(a.kg) || Number(a.kg) <= 0) {
        return "Versandgewicht von 0,001 bis 1 kg eintragen.";
      }
    } else {
      if (a.country !== "DE") return "Dieses Produkt ist für Deutschland.";
      if (!/^\d{5}$/.test(a.zip) || !a.number) {
        return "PLZ und Hausnummer prüfen.";
      }
      if (/^(postfach|packstation|postfiliale)\b/i.test(a.street)) {
        return "Diese Anschrift braucht im Portal einen eigenen Adresstyp.";
      }
    }
    return kind === "post" ? postIssue(a) : "";
  }
  function postIssue(a) {
    for (const [key, label, max] of [
      ["name", "Name", 140], ["extra", "Adresszusatz", 50], ["street", "Straße", 35],
      ["number", "Hausnummer", 7], ["city", "Ort", 50],
    ]) {
      const field = clean(a[key]);
      if (field.length > max) return label + " ist für die Postshop-CSV zu lang (maximal " + max + " Zeichen).";
      if (/[\r\n\x00]/.test(field)) return label + " enthält einen Zeilenumbruch.";
      try {
        encode1252(field, "Postshop");
      } catch (e) {
        return e.message;
      }
    }
    return "";
  }
  function senderIssue(s, kind) {
    if ((kind === "dhl" || kind === "gk") && !/^[^\s@]+@[^\s@]+$/.test(clean(s.email))) {
      return "Bitte zuerst die Absender-E-Mail in den Einstellungen speichern.";
    }
    if (kind === "gk" && !/\d/.test(clean(s.phone))) {
      return "Bitte zuerst die Absender-Telefonnummer für Warenpost International speichern.";
    }
    if (kind === "gk" && s.billingSource !== "template" && !/^\d{10}66[A-Z0-9]{2}$/i.test(clean(s.billingNumber))) {
      return "Bitte die 14-stellige DHL-Abrechnungsnummer für Warenpost International (Verfahren 66) in den Einstellungen speichern.";
    }
    if (![s.name, s.street, s.number, s.city].every(clean) || !/^\d{5}$/.test(s.zip)) {
      return "Bitte zuerst deine deutsche Absenderadresse in den Einstellungen speichern.";
    }
    return kind === "post" ? postIssue(s) : "";
  }
  function csv(rows) {
    return rows.map((row) =>
      row.map((v) => {
        const t = clean(v);
        if (/[\r\n\x00]/.test(t)) {
          throw Error("Ein CSV-Feld enthält einen Zeilenumbruch.");
        }
        return /[";]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
      }).join(";")
    ).join("\r\n") + "\r\n";
  }
  const windows1252 = (() => {
    const decoder = new TextDecoder("windows-1252");
    return new Map(
      Array.from({ length: 256 }, (_, i) => [decoder.decode(Uint8Array.of(i)), i]),
    );
  })();
  function encode1252(text, portal = "DHL") {
    return Uint8Array.from(Array.from(text, (c) => {
      if (!windows1252.has(c)) {
        throw Error(
          "Zeichen „" + c +
            "“ ist im " + portal + "-CSV nicht darstellbar. Schreibweise anpassen.",
        );
      }
      return windows1252.get(c);
    }));
  }
  function fileData(kind, orders, s) {
    if (kind === "post") {
      const senderError = senderIssue(s, kind);
      if (senderError) throw Error(senderError);
      if (!orders.length || orders.length > 999) throw Error("Der Postshop erlaubt 1 bis 999 Empfänger je Import.");
      const row = (a) => [a.name, a.extra, a.street, a.number, a.zip, a.city, "DEU", "HOUSE"];
      for (const a of orders) {
        const error = issue(a, kind);
        if (error) throw Error("#" + a.id + " · " + error);
      }
      return encode1252(csv([postHeader, row(s), ...orders.map(row)]), "Postshop");
    }
    if (kind === "gk") {
      return new TextEncoder().encode(
        csv([
          gkHeader,
          ...orders.map(
            (
              a,
            ) => [
              a.id,
              a.name,
              a.extra,
              a.street,
              a.number,
              a.zip,
              a.city,
              a.region,
              a.country,
              a.kg,
              a.email,
              s.name,
              s.extra,
              s.street,
              s.number,
              s.zip,
              s.city,
              "DE",
              s.email,
              s.phone,
              s.gkPremium === false ? "V66WPI" : "V66WPI.V66PREM",
              s.billingSource === "template" ? "" : clean(s.billingNumber).toUpperCase(),
              ...customsFields.map((key) => /Versandkosten|GewichtKg|Warenwert/.test(key) ? decimal(a[key]) : a[key]),
            ],
          ),
        ]),
      );
    }
    const part = (
      a,
    ) => [a.name, a.extra, a.street, a.number, a.zip, a.city, "DEU"];
    const columns = [
      "NAME1",
      "NAME2",
      "STREET",
      "HOUSENUMBER",
      "PLZ",
      "CITY",
      "COUNTRY",
    ];
    const head = [
      ...columns.map((n) => "SEND_" + n),
      ...columns.map((n) => "RECV_" + n),
      "PRODUCT",
      "COUPON",
      "SEND_EMAIL",
      "RECV_EMAIL",
    ];
    return encode1252(
      csv([
        head,
        ...orders.map((
          a,
        ) => [...part(s), ...part(a), "PAECKS.DEU", "", s.email, a.email]),
      ]),
    );
  }
  return {
    targets,
    settings,
    fields,
    gkHeader,
    customsFields,
    customsItemFields,
    customsPositions,
    customsIssue,
    needsCustoms,
    country,
    splitStreet,
    issue,
    senderIssue,
    fileData,
    clean,
  };
})();
