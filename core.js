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
  // Number suffixes and ranges occur in different formats (41/c, 12 bis, 12–14).
  const houseNumber = "\\d+[a-z]?(?:\\s?[-/–—]\\s?(?:\\d+[a-z]?|[a-z]))?(?:\\s+(?:bis|ter|quater|\\d+/\\d+|[a-z]))?";
  const leadingNumber = new RegExp("^(" + houseNumber + ")(?:[, ]+(.+))?$", "i");
  const trailingNumber = new RegExp("^(.+?)[ ,]+(" + houseNumber + ")$", "i");
  const unitLine = /^(?:flat|apt\.?|apartment|unit|suite|floor|building|block|room|house name|fabbricato|scala|interno|piano|citofono|c\/o|wohnung|wohnungsnummer|etage|stiege|tür|bâtiment|batiment|étage|résidence|residence|appartement|appt\.?|bte|bus|box|piso|puerta|portal|escalera|esc\.?|bloco|andar|dpto\.?|dept\.?|lokal|mieszkanie|klatka|lgh|lägenhet|attn\.?)\b/i;
  const noStreetNumber = /^(?:p\.?\s*o\.?\s*box|postfach|postbus|bo[iî]te postale|apartado de correos|casella postale|packstation|postfiliale)\b/i;
  const numericTokens = value => String(value ?? "").match(/\d[\d/-]*/g) || [];
  const textKey = value => clean(value).normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase();
  const localityKey = value => textKey(value).replace(/[\s,]+/g, "");
  function splitStreet(line) {
    const value = clean(line);
    if (!value || unitLine.test(value) || noStreetNumber.test(value)) return { street: value, number: "" };
    const front = value.match(leadingNumber);
    const rear = value.match(trailingNumber);
    // In a leading-number address the street itself may contain a number
    // (e.g. "10 Avenue du 8 Mai 1945"). Such cases always get reviewed.
    if (front?.[2]) return { street: front[2], number: front[1] };
    if (rear) return { street: rear[1], number: rear[2] };
    return { street: value, number: "" };
  }
  function splitAddressLines(lines) {
    const parts = lines.map(clean).filter(Boolean).flatMap(line => {
      // A comma before an explicit apartment/intercom/company descriptor is
      // a safe boundary; other commas stay in the original street text.
      const chunks = line.split(/,\s*/);
      const index = chunks.findIndex((chunk, i) => i > 0 && unitLine.test(chunk));
      return index < 0 ? [line] : [chunks.slice(0, index).join(", "), chunks.slice(index).join(", ")];
    });
    const [first = "", ...rest] = parts;
    let { street, number } = splitStreet(first);
    const extra = [...rest];
    const firstNumber = first.match(leadingNumber);
    const nextStreetIndex = rest.findIndex(line => !unitLine.test(line) &&
      !noStreetNumber.test(line) && !leadingNumber.test(line) && /[\p{L}]/u.test(line));
    const nextWithNumberIndex = rest.findIndex(line => !unitLine.test(line) &&
      !noStreetNumber.test(line) && !!splitStreet(line).number);
    // Flat/company/building before the street, including Malta's "86 Flat 2".
    if (rest.length && firstNumber?.[2] && unitLine.test(firstNumber[2])) {
      if (nextWithNumberIndex >= 0) {
        ({ street, number } = splitStreet(rest[nextWithNumberIndex]));
        extra.splice(nextWithNumberIndex, 1);
        extra.unshift(first);
      } else if (nextStreetIndex >= 0) {
        street = rest[nextStreetIndex];
        number = firstNumber[1];
        extra.splice(nextStreetIndex, 1);
        extra.unshift(firstNumber[2]);
      }
    } else if (unitLine.test(first) && nextWithNumberIndex >= 0) {
      ({ street, number } = splitStreet(rest[nextWithNumberIndex]));
      extra.splice(nextWithNumberIndex, 1);
      extra.unshift(first);
    } else if (unitLine.test(first) && nextStreetIndex >= 0) {
      street = rest[nextStreetIndex];
      number = "";
      extra.splice(nextStreetIndex, 1);
      extra.unshift(first);
    } else if (number && rest.length && (numericTokens(first).length > 1 || /^(?:calle|ruta|route|road|avenida|avenue|via|street|rue)\s+\d+$/i.test(first)) && rest[0].match(leadingNumber) && !rest[0].match(leadingNumber)[2]) {
      // Numbered street names (Calle 5, Rue du 8 Mai 1945) can have a
      // separate house number. The conflicting format still needs review.
      street = first;
      number = rest[0];
      extra.shift();
    } else if (!number && rest.length && !noStreetNumber.test(first) && !(firstNumber && !firstNumber[2])) {
      // A street can be followed by "41/c Fabbricato A" or just "11C".
      const numberIndex = rest.findIndex(line => {
        const match = line.match(leadingNumber);
        return match && (!match[2] || unitLine.test(match[2]));
      });
      if (numberIndex >= 0) {
        const [, house, unit] = rest[numberIndex].match(leadingNumber);
        number = house;
        extra.splice(numberIndex, 1, ...(unit ? [unit] : []));
      } else if (nextWithNumberIndex >= 0) {
        // A named building/company may precede a street. Do not lose that name;
        // the multi-line result must still be confirmed in the review dialog.
        ({ street, number } = splitStreet(rest[nextWithNumberIndex]));
        extra.splice(nextWithNumberIndex, 1);
        extra.unshift(first);
      }
    }
    // A numeric-only first line is sometimes the house number before the street.
    if (firstNumber && !firstNumber[2] && nextStreetIndex >= 0) {
      street = rest[nextStreetIndex];
      number = firstNumber[1];
      extra.splice(nextStreetIndex, 1);
    }
    return { street, number, extra: extra.join(", ") };
  }
  // Recover visible address lines between the name and postal locality.
  // Localities can be split over several lines or printed with commas.
  function visibleStreetLines(raw, name, zip, city, region) {
    const lines = String(raw ?? "").split(/\r?\n/).map(clean).filter(Boolean);
    if (!clean(name) || !clean(city)) return null;
    let start = -1;
    outer: for (let i = 0; i < lines.length; i++) {
      for (let count = 1; count <= 3 && i + count <= lines.length; count++) {
        if (textKey(lines.slice(i, i + count).join(" ")) === textKey(name)) {
          start = i + count;
          break outer;
        }
      }
    }
    if (start < 0) return null;
    const locality = new Map();
    for (const [parts, score] of [
      [[zip, city, region], 3], [[city, region, zip], 3], [[city, zip, region], 3],
      [[region, city, zip], 3], [[zip, region, city], 3], [[region, zip, city], 3],
      [[city, zip], 2], [[zip, city], 2], [[city, region], 1], [[city], 0],
    ]) {
      const actual = parts.map(clean).filter(Boolean);
      const key = localityKey(actual.join(" "));
      const strength = Math.min(score, actual.length - 1);
      if (key) locality.set(key, Math.max(strength, locality.get(key) ?? -1));
    }
    let best;
    for (let i = start + 1; i < lines.length; i++) {
      for (let count = 1; count <= 3 && i + count <= lines.length; count++) {
        const score = locality.get(localityKey(lines.slice(i, i + count).join(" ")));
        if (score !== undefined && (!best || score > best.score ||
            (score === best.score && i > best.i))) best = { i, score };
      }
    }
    if (!best) return null;
    let boundary = best.i;
    if (boundary > start && clean(zip) && localityKey(lines[boundary - 1]) === localityKey(zip)) boundary--;
    return boundary > start ? lines.slice(start, boundary) : null;
  }
  function readAddress(addr) {
    const field = (c) => {
      const node = addr?.querySelector(c);
      return clean(node?.innerText || node?.textContent);
    };
    const rawCountry = field(".country-name");
    const name = field(".name");
    const zip = field(".zip,.postal-code");
    const city = field(".city,.locality");
    const region = field(".state,.province,.administrative-area");
    const raw = clean(addr?.innerText) || clean(addr?.textContent);
    const structured = [...(addr?.querySelectorAll(".first-line,.second-line,.third-line,.fourth-line") || [])]
      .flatMap(node => String(node.innerText || node.textContent || "").split(/\r?\n/)).map(clean).filter(Boolean);
    const visible = visibleStreetLines(raw, name, zip, city, region);
    // If both readings disagree, retain both sets of information in the draft
    // and require a human to distinguish stale markup from the real address.
    const visibleKey = textKey((visible || []).join(" "));
    const containsLine = (key, line) => (" " + key + " ").includes(" " + textKey(line) + " ");
    const compatible = visible !== null && structured.length > 0 && structured.every(line => containsLine(visibleKey, line));
    const lines = visible ? [...visible] : [...structured];
    if (visible && !compatible) {
      for (const line of structured) {
        if (!containsLine(textKey(lines.join(" ")), line)) lines.push(line);
      }
    }
    const parts = splitAddressLines(lines);
    const ambiguous = lines.some(line => numericTokens(line).length > 1 || /[,;]|\b(?:bis|ter|quater)\b/i.test(line) ||
      unitLine.test(line) || noStreetNumber.test(line));
    return {
      name,
      ...parts,
      zip,
      city,
      region,
      country: country(rawCountry),
      raw,
      addressReview: !compatible || lines.length !== 1 || !parts.number || ambiguous,
    };
  }
  // Unusual addresses are allowed, but do not enter the automatic import.
  // Formats here are only a review heuristic, not a country/address validator.
  function unusualPostalCode(a) {
    const code = clean(a.zip);
    if (!code) return true;
    const numeric = { DE: 5, FR: 5, IT: 5, ES: 5, AT: 4, BE: 4, CH: 4, DK: 4, NO: 4, FI: 5, AU: 4, NZ: 4 };
    if (numeric[a.country]) return !new RegExp("^\\d{" + numeric[a.country] + "}$").test(code);
    if (a.country === "SE") return !/^(?:SE[- ]?)?\d{3}\s?\d{2}$/i.test(code);
    if (a.country === "PL") return !/^\d{2}-?\d{3}$/.test(code);
    if (a.country === "NL") return !/^\d{4}\s?[a-z]{2}$/i.test(code);
    if (a.country === "US") return !/^\d{5}(?:-\d{4})?$/.test(code);
    if (a.country === "CA") return !/^[a-z]\d[a-z]\s?\d[a-z]\d$/i.test(code);
    if (a.country === "IE") return !/^[a-z0-9]{3}\s?[a-z0-9]{4}$/i.test(code);
    if (a.country === "GB") return !/^[a-z0-9]{2,4}\s?\d[a-z]{2}$/i.test(code);
    return false;
  }
  function needsAddressReview(a) {
    return a.addressReview === true || !!clean(a.extra) || !clean(a.name) ||
      !clean(a.street) || !clean(a.number) || !clean(a.city) ||
      !known.has(a.country) || unusualPostalCode(a) || noStreetNumber.test(clean(a.street)) ||
      numericTokens(a.street).length > 0 || /[\s/–—-]/.test(clean(a.number));
  }
  function addressApprovalIssue(a, kind) {
    if (needsAddressReview(a) && a.addressReviewed !== true) {
      return "Bitte die mehrdeutige oder unvollständige Anschrift im Etsy-Original prüfen und bestätigen.";
    }
    if (kind === "gk") {
      if (!clean(a.number) && a.noNumberConfirmed !== true) return "Fehlende Hausnummer ausdrücklich bestätigen.";
      if (!clean(a.zip) && a.noZipConfirmed !== true) return "Fehlende Postleitzahl ausdrücklich bestätigen.";
    }
    return "";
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
    splitAddressLines,
    visibleStreetLines,
    readAddress,
    needsAddressReview,
    addressApprovalIssue,
    issue,
    senderIssue,
    fileData,
    clean,
  };
})();
