"use strict";
const Versand = (() => {
  const targets = {
    post: {
      label: "Warensendung",
      url:
        "https://shop.deutschepost.de/internetmarke?productId=WS1000&receiverCountry=DEU&productCategory=DOCUMENT",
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
    gkUrl: "",
    kg: "",
    template: "Etsy Warenpost International",
  };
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
    return "";
  }
  function senderIssue(s, kind) {
    if ((kind === "dhl" || kind === "gk") && !/^[^\s@]+@[^\s@]+$/.test(clean(s.email))) {
      return "Bitte zuerst die Absender-E-Mail in den Einstellungen speichern.";
    }
    if (kind === "gk" && !/\d/.test(clean(s.phone))) {
      return "Bitte zuerst die Absender-Telefonnummer für Warenpost International speichern.";
    }
    return [s.name, s.street, s.number, s.city].every(clean) &&
        /^\d{5}$/.test(s.zip)
      ? ""
      : "Bitte zuerst deine deutsche Absenderadresse in den Einstellungen speichern.";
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
  function encode1252(text) {
    const decoder = new TextDecoder("windows-1252");
    const map = new Map(
      Array.from(
        { length: 256 },
        (_, i) => [decoder.decode(Uint8Array.of(i)), i],
      ),
    );
    return Uint8Array.from(Array.from(text, (c) => {
      if (!map.has(c)) {
        throw Error(
          "Zeichen „" + c +
            "“ ist im DHL-CSV nicht darstellbar. Schreibweise in der Vorschau anpassen.",
        );
      }
      return map.get(c);
    }));
  }
  function fileData(kind, orders, s) {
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
    country,
    splitStreet,
    issue,
    senderIssue,
    fileData,
    clean,
  };
})();
