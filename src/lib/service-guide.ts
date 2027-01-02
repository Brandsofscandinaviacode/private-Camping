// The printable guest guide for one washer, dryer or shower: a one-page A4 Word file with
// QR code, prices and three steps, with Danish, English and German side by side.
// Browser-only (draws its icons on a canvas) — import it on click, the Word
// library is large.

import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun, Packer,
  Paragraph, ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import QRCode from "qrcode";
import { showerPrice } from "./service-billing";

interface GuideBase {
  name: string;
  location: string | null;
  /** What the QR code opens — by id, so it keeps working if the code changes. */
  url: string;
  /** Short address to type by hand, e.g. https://x.dk/2001; null without a code. */
  shortUrl: string | null;
  /** Off: guests can't pay on the phone, the desk starts it for them. */
  cardPayment: boolean;
  campName: string;
}
export interface LaundryGuideData extends GuideBase {
  kind: "WASHER" | "DRYER";
  billingMode: string;
  /** Used when the machine has no programs. */
  durationMinutes: number;
  pricePerUse: number;
  pricePerMinute: number;
  maxReservationDKK: number;
  /** Enabled programs only — the ones the guest can pick. */
  programs: Array<{ name: string; durationMinutes: number; pricePerUse: number }>;
}
export interface ShowerGuideData extends GuideBase {
  kind: "SHOWER";
  pricePerMinute: number;
  serviceFee: number;
  minMinutes: number;
  maxMinutes: number;
}
export type ServiceGuideData = LaundryGuideData | ShowerGuideData;

const LANGS = ["da", "en", "de"] as const;
type Lang = (typeof LANGS)[number];
interface Block { heading: string; body: string }
type ByLang<T> = Record<Lang, T>;
interface GuideText {
  title: ByLang<string>;
  steps: Array<ByLang<Block>>;
  tip: ByLang<Block>;
}

const dkk = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")} DKK`;
const block = (da: [string, string], en: [string, string], de: [string, string]): ByLang<Block> => ({
  da: { heading: da[0], body: da[1] },
  en: { heading: en[0], body: en[1] },
  de: { heading: de[0], body: de[1] },
});

const SCAN = block(
  ["Scan QR-koden", "Brug telefonens kamera, eller skriv adressen."],
  ["Scan the QR code", "Use your phone camera, or type the address."],
  ["QR-Code scannen", "Mit der Handykamera, oder Adresse eingeben."],
);
const PAY_AT_DESK = block(
  ["Betal i receptionen", "Så starter vi for dig."],
  ["Pay at reception", "We will start it for you."],
  ["An der Rezeption bezahlen", "Wir starten für Sie."],
);

// The water starts by itself 10 seconds after the payment (SHOWER_WARMUP_MS),
// whether or not the guest is back on the page.
function showerText(m: ShowerGuideData): GuideText {
  const range = m.minMinutes === m.maxMinutes ? `${m.minMinutes}` : `${m.minMinutes}–${m.maxMinutes}`;
  return {
    title: { da: "Sådan bader du", en: "How to shower", de: "So duschen Sie" },
    steps: m.cardPayment
      ? [
          SCAN,
          block(
            ["Vælg minutter og betal", `${range} minutter. Vær klar, før du betaler.`],
            ["Choose minutes and pay", `${range} minutes. Be ready before you pay.`],
            ["Minuten wählen und bezahlen", `${range} Minuten. Machen Sie sich vorher bereit.`],
          ),
          block(
            ["Gå i bad", "Vandet starter selv ca. 10 sekunder efter betalingen."],
            ["Take your shower", "The water starts by itself about 10 seconds after payment."],
            ["Duschen", "Das Wasser startet etwa 10 Sekunden nach der Zahlung."],
          ),
        ]
      : [
          SCAN,
          PAY_AT_DESK,
          block(
            ["Gå i bad", "Vandet slukker, når tiden er gået."],
            ["Take your shower", "The water turns off when the time is up."],
            ["Duschen", "Das Wasser geht aus, wenn die Zeit um ist."],
          ),
        ],
    tip: m.cardPayment
      ? block(
          ["Husk", "Du kan holde pause i op til 5 minutter og købe mere tid på siden."],
          ["Remember", "You can pause for up to 5 minutes and buy more time on the page."],
          ["Hinweis", "Auf der Seite können Sie bis zu 5 Minuten pausieren und Zeit nachkaufen."],
        )
      : block(
          ["Husk", "Tiden starter, når vi tænder for badet."],
          ["Remember", "The time starts when we turn on the shower."],
          ["Hinweis", "Die Zeit startet, sobald wir die Dusche einschalten."],
        ),
  };
}

/** What the guide says — follows how the guest page and the relay behave. */
function guideText(m: ServiceGuideData): GuideText {
  if (m.kind === "SHOWER") return showerText(m);
  const dryer = m.kind === "DRYER";
  const metered = m.billingMode === "METERED";
  const hasPrograms = !metered && m.programs.length > 0;
  // A washer's programs are the ones on its own panel; a dryer's are usually
  // just hours, so there the guest picks freely on the machine.
  const same = hasPrograms && !dryer;
  const reserved = dkk(m.maxReservationDKK);

  const pay = !m.cardPayment
    ? PAY_AT_DESK
    : metered
      ? block(
          ["Betal på telefonen", `Der reserveres ${reserved}. Du betaler kun for den tid, du bruger.`],
          ["Pay on your phone", `${reserved} is reserved. You only pay for the time you use.`],
          ["Am Handy bezahlen", `${reserved} werden reserviert. Sie zahlen nur die genutzte Zeit.`],
        )
      : hasPrograms
        ? block(
            ["Vælg program og betal", "Tiden starter, når du har betalt."],
            ["Choose program and pay", "The time starts after payment."],
            ["Programm wählen und bezahlen", "Die Zeit startet nach der Zahlung."],
          )
        : block(
            ["Betal på telefonen", "Tiden starter, når du har betalt."],
            ["Pay on your phone", "The time starts after payment."],
            ["Am Handy bezahlen", "Die Zeit startet nach der Zahlung."],
          );
  const start = block(
    [dryer ? "Start tumbleren" : "Start maskinen", `Når den tænder: Vælg ${same ? "det samme program" : "program"}, og tryk start.`],
    [dryer ? "Start the dryer" : "Start the machine", `When it turns on: Select ${same ? "the same program" : "a program"} and press start.`],
    [dryer ? "Trockner starten" : "Maschine starten", `Sobald ${dryer ? "er" : "sie"} angeht: ${same ? "Dasselbe Programm" : "Programm"} wählen und Start drücken.`],
  );

  return {
    title: dryer
      ? { da: "Sådan tørrer du", en: "How to dry", de: "So trocknen Sie" }
      : { da: "Sådan vasker du", en: "How to wash", de: "So waschen Sie" },
    steps: [SCAN, pay, start],
    tip: metered
      ? block(
          ["Husk", "Tryk start inden 10 minutter, ellers slukker den igen."],
          ["Remember", "Press start within 10 minutes, or it turns off again."],
          ["Hinweis", "Innerhalb von 10 Minuten starten, sonst geht das Gerät wieder aus."],
        )
      : block(
          ["Husk", `Fyld ${dryer ? "tumbleren" : "maskinen"}, før du betaler. Den slukker, når tiden er gået.`],
          ["Remember", "Load it before you pay. It turns off when the time is up."],
          ["Hinweis", "Vor dem Bezahlen befüllen. Das Gerät geht aus, wenn die Zeit um ist."],
        ),
  };
}

const PRICE = "Pris / Price / Preis";

/** The price lines under step 2: what it is, how long, what it costs. */
function guidePrices(m: ServiceGuideData): Array<[string, string, string]> {
  if (m.kind === "SHOWER") {
    const example = Math.min(m.maxMinutes, Math.max(m.minMinutes, 10));
    return [
      [PRICE, "/ min", dkk(m.pricePerMinute)],
      ...(m.serviceFee > 0 ? [["Servicegebyr / Service fee / Servicegebühr", "", `+ ${dkk(m.serviceFee)}`] as [string, string, string]] : []),
      ["Eksempel / Example / Beispiel", `${example} min`, dkk(showerPrice(m, example))],
    ];
  }
  if (m.billingMode === "METERED") return [[PRICE, "/ min", dkk(m.pricePerMinute)]];
  if (m.programs.length > 0) return m.programs.map((p) => [p.name, `${p.durationMinutes} min`, dkk(p.pricePerUse)]);
  return [[PRICE, `${m.durationMinutes} min`, dkk(m.pricePerUse)]];
}

// Lucide icons (ISC licence), as drawn in the app.
const ICONS = {
  phone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  card: '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
  washer: '<path d="M3 6h3"/><path d="M17 6h.01"/><rect width="18" height="20" x="3" y="2" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5"/>',
  shower: '<path d="m4 4 2.5 2.5"/><path d="M13.5 6.5a4.95 4.95 0 0 0-7 7"/><path d="M15 5 5 15"/><path d="M14 17v.01"/><path d="M10 16v.01"/><path d="M13 13v.01"/><path d="M16 10v.01"/><path d="M11 20v.01"/><path d="M17 14v.01"/><path d="M20 11v.01"/>',
  dryer: '<path d="M12.8 19.6A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/><path d="M9.8 4.4A2 2 0 1 1 11 8H2"/>',
};

const pngBytes = (dataUrl: string) => Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0));

async function iconPng(shapes: string, color: string): Promise<Uint8Array> {
  const size = 384;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  canvas.getContext("2d")!.drawImage(img, 0, 0, size, size);
  return pngBytes(canvas.toDataURL("image/png"));
}

/** Colour, icon and name per service; showers are blue like their guest page. */
const LOOK = {
  WASHER: { color: "D9480F", icon: ICONS.washer, label: "Vaskemaskine" },
  DRYER: { color: "D9480F", icon: ICONS.dryer, label: "Tørretumbler" },
  SHOWER: { color: "0369A1", icon: ICONS.shower, label: "Bad" },
};
const INK = "1F2937";
const MUTED = "4B5563";
const CARD = "F6F3EF";
const WHITE = "FFFFFF";

// Twips (1/1440 inch): A4 with 1.5 cm margins, a number and three equal
// language columns that line up all the way down.
const MARGIN = 850;
const WIDTH = 11906 - 2 * MARGIN;
const COL = 3050;
const NUMBER_W = WIDTH - 3 * COL;
const PAD = 170;
const LANG_TAG = { da: "da-DK", en: "en-GB", de: "de-DE" } as const;
const LANG_NAME = { da: "Dansk", en: "English", de: "Deutsch" } as const;

const none = { style: BorderStyle.NONE, size: 0, color: "auto" };
const noBorders = { top: none, bottom: none, left: none, right: none };
const tableDefaults = {
  layout: TableLayoutType.FIXED,
  borders: { ...noBorders, insideHorizontal: none, insideVertical: none },
};
const fill = (color: string) => ({ type: ShadingType.CLEAR, color: "auto", fill: color });
/** Sizes in points; Word counts in half points. */
const text = (t: string, pt: number, o: { bold?: boolean; color?: string; lang?: Lang } = {}) =>
  new TextRun({ text: t, size: pt * 2, bold: o.bold, color: o.color ?? INK, language: { value: LANG_TAG[o.lang ?? "da"] } });
const line = (children: ConstructorParameters<typeof Paragraph>[0] & object) =>
  new Paragraph({ spacing: { before: 0, after: 0 }, ...children });
const image = (data: Uint8Array, px: number, alt: string) =>
  new ImageRun({ type: "png", data, transformation: { width: px, height: px }, altText: { name: alt, title: alt, description: alt } });
const gap = (pt: number) => line({ spacing: { before: 0, after: 0, line: pt * 20, lineRule: "exact" }, children: [] });

function priceTable(rows: Array<[string, string, string]>, width: number, compact: boolean) {
  const pad = compact ? 20 : 70;
  const cols = [width - 1500 - 1700, 1500, 1700];
  const rule = { style: BorderStyle.SINGLE, size: 4, color: "D6CFC6" };
  return new Table({
    ...tableDefaults,
    width: { size: width, type: WidthType.DXA },
    columnWidths: cols,
    rows: rows.map((r) => new TableRow({
      cantSplit: true,
      children: r.map((value, i) => new TableCell({
        width: { size: cols[i], type: WidthType.DXA },
        borders: { ...noBorders, top: rule },
        margins: { top: pad, bottom: pad, left: 0, right: 60 },
        verticalAlign: VerticalAlign.CENTER,
        children: [line({
          alignment: i === 0 ? AlignmentType.LEFT : AlignmentType.RIGHT,
          children: [text(value, (i === 2 ? 15 : 13) - (compact ? 2 : 0), { bold: i !== 1, color: i === 1 ? MUTED : INK })],
        })],
      })),
    })),
  });
}

async function buildServiceGuide(m: ServiceGuideData): Promise<Blob> {
  const { color: BRAND, icon: machineIcon, label } = LOOK[m.kind];
  const [qr, phone, card, machineWhite] = await Promise.all([
    QRCode.toDataURL(m.url, { width: 900, margin: 1, errorCorrectionLevel: "M" }).then(pngBytes),
    iconPng(ICONS.phone, WHITE),
    iconPng(ICONS.card, WHITE),
    iconPng(machineIcon, WHITE),
  ]);
  const t = guideText(m);
  const prices = guidePrices(m);
  // A long price list: tighten the rest so the guide stays on one page.
  const compact = prices.length > 4;
  const space = compact ? 6 : 12;
  const padY = compact ? 90 : 180;

  const table = (rows: TableRow[]) => new Table({
    ...tableDefaults,
    width: { size: WIDTH, type: WidthType.DXA },
    columnWidths: [NUMBER_W, COL, COL, COL],
    rows,
  });
  const cell = (children: Array<Paragraph | Table>, o: { bg: string; span?: number; top?: number; bottom?: number; left?: number; center?: boolean }) =>
    new TableCell({
      width: { size: (o.span ?? 1) * COL, type: WidthType.DXA },
      columnSpan: o.span,
      shading: fill(o.bg),
      margins: { top: o.top ?? padY, bottom: o.bottom ?? padY, left: o.left ?? PAD, right: PAD / 2 },
      verticalAlign: o.center ? VerticalAlign.CENTER : VerticalAlign.TOP,
      children,
    });
  const numberCell = (children: Paragraph[], bg: string, rowSpan = 1) => new TableCell({
    width: { size: NUMBER_W, type: WidthType.DXA },
    rowSpan,
    shading: fill(bg),
    verticalAlign: VerticalAlign.CENTER,
    children,
  });
  const centered = (child: ImageRun | TextRun) => line({ alignment: AlignmentType.CENTER, children: [child] });
  const columns = (texts: ByLang<Block>, bg: string, bottom?: number) => LANGS.map((lang) => cell([
    line({ heading: HeadingLevel.HEADING_2, children: [text(texts[lang].heading, compact ? 14 : 15, { bold: true, lang })] }),
    line({ spacing: { before: 50, after: 0 }, children: [text(texts[lang].body, compact ? 12 : 13, { lang })] }),
  ], { bg, bottom }));

  const where = [m.campName, m.location !== m.name && m.location].filter(Boolean).join("  ·  ");
  const header = table([
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: NUMBER_W + 2 * COL, type: WidthType.DXA },
          columnSpan: 3,
          shading: fill(BRAND),
          margins: { top: compact ? 120 : 200, bottom: compact ? 60 : 120, left: 300, right: 100 },
          verticalAlign: VerticalAlign.CENTER,
          children: [
            line({ children: [text(where, 13, { color: WHITE })] }),
            line({ heading: HeadingLevel.HEADING_1, children: [text(m.name, m.name.length > 18 ? 24 : 34, { bold: true, color: WHITE })] }),
          ],
        }),
        cell([centered(image(machineWhite, compact ? 62 : 78, label))], { bg: BRAND, center: true, top: compact ? 100 : 180, bottom: 60 }),
      ],
    }),
    new TableRow({
      cantSplit: true,
      children: [
        numberCell([line({ children: [] })], BRAND),
        ...LANGS.map((lang) => cell([
          line({ children: [text(LANG_NAME[lang], 12, { color: WHITE, lang })] }),
          line({ children: [text(t.title[lang], 16, { bold: true, color: WHITE, lang })] }),
        ], { bg: BRAND, top: 40, bottom: compact ? 110 : 170 })),
      ],
    }),
  ]);

  const step = (i: number, icon: Uint8Array, extra?: TableCell[]) => table([
    new TableRow({
      cantSplit: true,
      children: [
        numberCell([centered(text(String(i + 1), 34, { bold: true, color: WHITE })), centered(image(icon, 30, ""))], BRAND, extra ? 2 : 1),
        ...columns(t.steps[i], CARD, extra ? (compact ? 60 : 120) : undefined),
      ],
    }),
    ...(extra ? [new TableRow({ cantSplit: true, children: extra })] : []),
  ]);

  // Guests type this by hand: shrink a long address rather than break it.
  const link = m.shortUrl ?? m.url;
  const shown = link.replace(/^https?:\/\//, "");
  const addressPt = Math.max(9, Math.min(20, Math.floor((2 * COL - 1.5 * PAD) / 20 / (0.57 * shown.length) * 2) / 2));
  const qrRow = [
    cell([centered(image(qr, compact ? 130 : 180, `QR-kode til ${m.url}`))], { bg: CARD, top: 0, center: true }),
    cell([line({
      children: [new ExternalHyperlink({ link, children: [text(shown, addressPt, { bold: true, color: BRAND })] })],
    })], { bg: CARD, span: 2, top: 0, center: true }),
  ];
  const priceRow = [cell([priceTable(prices, 3 * COL - 2 * PAD, compact), gap(1)], { bg: CARD, span: 3, top: 20, bottom: 60 })];

  const TIP = "FFF1D6";
  const doc = new Document({
    title: `${t.title.da} – ${m.name}`,
    creator: m.campName || "CampSense",
    styles: {
      default: {
        document: { run: { font: "Arial", size: 24, color: INK, language: { value: "da-DK" } } },
        heading1: { run: { font: "Arial", bold: true }, paragraph: { spacing: { before: 0, after: 0 } } },
        heading2: { run: { font: "Arial", bold: true }, paragraph: { spacing: { before: 0, after: 0 } } },
      },
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: MARGIN, bottom: 600, left: MARGIN, right: MARGIN, header: 300, footer: 300 } } },
      children: [
        header,
        gap(space),
        step(0, phone, qrRow),
        gap(space),
        step(1, card, priceRow),
        gap(space),
        step(2, machineWhite),
        gap(space),
        table([new TableRow({ cantSplit: true, children: [numberCell([centered(text("!", 34, { bold: true, color: BRAND }))], TIP), ...columns(t.tip, TIP)] })]),
        gap(1),
      ],
    }],
  });
  return Packer.toBlob(doc);
}

/** Builds the guide and hands it to the browser as guide-<name>.docx. */
export async function downloadServiceGuide(m: ServiceGuideData): Promise<void> {
  const blob = await buildServiceGuide(m);
  const slug = m.name.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.download = `guide-${slug || m.kind.toLowerCase()}.docx`;
  a.href = href;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
