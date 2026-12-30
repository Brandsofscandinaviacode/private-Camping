// The printable guest guide for one washer/dryer: a one-page A4 Word file with
// QR code, prices and three steps, in Danish with English and German below.
// Browser-only (draws its icons on a canvas) — import it on click, the Word
// library is large.

import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, HeightRule, ImageRun, Packer,
  Paragraph, ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import QRCode from "qrcode";

export interface LaundryGuideData {
  name: string;
  kind: string;
  location: string | null;
  url: string;
  billingMode: string;
  /** Used when the machine has no programs. */
  durationMinutes: number;
  pricePerUse: number;
  pricePerMinute: number;
  maxReservationDKK: number;
  /** Enabled programs only — the ones the guest can pick. */
  programs: Array<{ name: string; durationMinutes: number; pricePerUse: number }>;
  /** Off: guests can't pay on the phone, the desk starts the machine. */
  cardPayment: boolean;
  campName: string;
}

interface Tri { da: string; en: string; de: string }
interface GuideText {
  title: Tri;
  steps: Array<{ heading: string; body: string; en: string; de: string }>;
  tip: Tri;
}

const dkk = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")} DKK`;

/** What the guide says — follows how the guest page and the relay behave. */
export function guideText(m: LaundryGuideData): GuideText {
  const dryer = m.kind === "DRYER";
  const metered = m.billingMode === "METERED";
  const hasPrograms = !metered && m.programs.length > 0;
  const da = dryer ? "tørretumbleren" : "vaskemaskinen";
  const en = dryer ? "dryer" : "washing machine";
  const de = dryer ? "der Trockner" : "die Waschmaschine";

  const scan = {
    heading: "Scan QR-koden",
    body: "Brug kameraet på din telefon, eller gå til adressen:",
    en: "Scan the QR code with your phone, or go to the address.",
    de: "QR-Code mit dem Handy scannen oder die Adresse aufrufen.",
  };
  const pay = !m.cardPayment
    ? {
        heading: "Betal i receptionen",
        body: `Så starter vi ${da} for dig.`,
        en: `Pay at reception – we will start the ${en} for you.`,
        de: `An der Rezeption bezahlen – wir schalten ${dryer ? "den Trockner" : "die Waschmaschine"} für Sie ein.`,
      }
    : metered
      ? {
          heading: "Betal på telefonen",
          body: `Der reserveres ${dkk(m.maxReservationDKK)}. Du betaler kun for den tid, du bruger.`,
          en: `Pay on your phone. ${dkk(m.maxReservationDKK)} is reserved – you only pay for the time you use.`,
          de: `Am Handy bezahlen. ${dkk(m.maxReservationDKK)} werden reserviert – Sie zahlen nur die genutzte Zeit.`,
        }
      : {
          heading: hasPrograms ? "Vælg program og betal" : "Betal på telefonen",
          body: "Tiden starter, når du har betalt.",
          en: `${hasPrograms ? "Choose a program and pay" : "Pay"} on your phone. The time starts after payment.`,
          de: `${hasPrograms ? "Programm wählen und am Handy bezahlen" : "Am Handy bezahlen"}. Die Zeit startet nach der Zahlung.`,
        };
  const start = {
    heading: `Start ${da}`,
    body: `Når ${dryer ? "tumbleren" : "maskinen"} tænder: Vælg ${hasPrograms ? "det samme program" : "program"} på ${dryer ? "tumbleren" : "maskinen"}, og tryk start.`,
    en: `When the ${en} turns on, select ${hasPrograms ? "the same" : "a"} program on it and press start.`,
    de: `Sobald ${de} angeht, ${hasPrograms ? "dasselbe" : "ein"} Programm wählen und Start drücken.`,
  };

  return {
    title: dryer
      ? { da: "Sådan tørrer du", en: "How to use the dryer", de: "So benutzen Sie den Trockner" }
      : { da: "Sådan vasker du", en: "How to use the washing machine", de: "So benutzen Sie die Waschmaschine" },
    steps: [scan, pay, start],
    tip: metered
      ? {
          da: "Tryk start inden 10 minutter – ellers slukker maskinen igen.",
          en: "Press start within 10 minutes, or the machine turns off again.",
          de: "Innerhalb von 10 Minuten starten, sonst schaltet sich die Maschine wieder aus.",
        }
      : {
          da: `Fyld ${dryer ? "tumbleren" : "maskinen"}, før du betaler. Den slukker, når tiden er gået.`,
          en: "Load the machine before you pay. It turns off when the time is up.",
          de: "Vor dem Bezahlen befüllen. Die Maschine schaltet sich nach Ablauf der Zeit aus.",
        },
  };
}

/** The price lines under step 2: what it is, how long, what it costs. */
export function guidePrices(m: LaundryGuideData): Array<[string, string, string]> {
  if (m.billingMode === "METERED") return [["Pris / Price / Preis", "pr. minut", dkk(m.pricePerMinute)]];
  if (m.programs.length > 0) return m.programs.map((p) => [p.name, `${p.durationMinutes} min`, dkk(p.pricePerUse)]);
  return [["Pris / Price / Preis", `${m.durationMinutes} min`, dkk(m.pricePerUse)]];
}

// Lucide icons (ISC licence), as drawn in the app.
const ICONS = {
  phone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  card: '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
  washer: '<path d="M3 6h3"/><path d="M17 6h.01"/><rect width="18" height="20" x="3" y="2" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5"/>',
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

const BRAND = "D9480F";
const INK = "1F2937";
const MUTED = "4B5563";
const CARD = "F6F3EF";
const WHITE = "FFFFFF";

// Twips (1/1440 inch): A4 with 1.5 cm margins.
const MARGIN = 850;
const WIDTH = 11906 - 2 * MARGIN;
const NUMBER_W = 1500;
const VISUAL_W = 3000;
const TEXT_W = WIDTH - NUMBER_W - VISUAL_W;

const none = { style: BorderStyle.NONE, size: 0, color: "auto" };
const noBorders = { top: none, bottom: none, left: none, right: none };
const tableDefaults = {
  layout: TableLayoutType.FIXED,
  borders: { ...noBorders, insideHorizontal: none, insideVertical: none },
};
const fill = (color: string) => ({ type: ShadingType.CLEAR, color: "auto", fill: color });
/** Sizes in points; Word counts in half points. */
const text = (t: string, pt: number, o: { bold?: boolean; color?: string } = {}) =>
  new TextRun({ text: t, size: pt * 2, bold: o.bold, color: o.color ?? INK });
const line = (children: ConstructorParameters<typeof Paragraph>[0] & object) =>
  new Paragraph({ spacing: { before: 0, after: 0 }, ...children });
const image = (data: Uint8Array, px: number, alt: string) =>
  new ImageRun({ type: "png", data, transformation: { width: px, height: px }, altText: { name: alt, title: alt, description: alt } });
const gap = (pt: number) => line({ spacing: { before: 0, after: 0, line: pt * 20, lineRule: "exact" }, children: [] });

function translation(code: string, t: string) {
  return line({ spacing: { before: 50, after: 0 }, children: [text(`${code}  `, 11, { bold: true, color: BRAND }), text(t, 11, { color: MUTED })] });
}

function priceTable(rows: Array<[string, string, string]>, width: number, compact: boolean) {
  const pad = compact ? 25 : 60;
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

export async function buildLaundryGuide(m: LaundryGuideData): Promise<Blob> {
  const machineIcon = m.kind === "DRYER" ? ICONS.dryer : ICONS.washer;
  const [qr, phone, card, machineWhite, machineBrand] = await Promise.all([
    QRCode.toDataURL(m.url, { width: 900, margin: 1, errorCorrectionLevel: "M" }).then(pngBytes),
    iconPng(ICONS.phone, WHITE),
    iconPng(ICONS.card, WHITE),
    iconPng(machineIcon, WHITE),
    iconPng(machineIcon, BRAND),
  ]);
  const t = guideText(m);
  const prices = guidePrices(m);
  // A long price list: tighten the rest so the guide stays on one page.
  const compact = prices.length > 4;
  const space = compact ? 7 : 12;

  const header = new Table({
    ...tableDefaults,
    width: { size: WIDTH, type: WidthType.DXA },
    columnWidths: [WIDTH - 2400, 2400],
    rows: [new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: WIDTH - 2400, type: WidthType.DXA },
          shading: fill(BRAND),
          margins: { top: compact ? 140 : 260, bottom: compact ? 140 : 260, left: 400, right: 100 },
          verticalAlign: VerticalAlign.CENTER,
          children: [
            line({ children: [text([m.name, m.location].filter(Boolean).join("  ·  "), 16, { bold: true, color: WHITE })] }),
            line({ heading: HeadingLevel.HEADING_1, children: [text(t.title.da, 40, { bold: true, color: WHITE })] }),
            line({ children: [text(t.title.en, 13, { color: WHITE })] }),
            line({ children: [text(t.title.de, 13, { color: WHITE })] }),
          ],
        }),
        new TableCell({
          width: { size: 2400, type: WidthType.DXA },
          shading: fill(BRAND),
          verticalAlign: VerticalAlign.CENTER,
          children: [line({ alignment: AlignmentType.CENTER, children: [image(machineWhite, 110, m.kind === "DRYER" ? "Tørretumbler" : "Vaskemaskine")] })],
        }),
      ],
    })],
  });

  const step = (i: number, icon: Uint8Array, extra: Array<Paragraph | Table>, visual: Paragraph | null) => {
    const s = t.steps[i];
    const textWidth = visual ? TEXT_W : TEXT_W + VISUAL_W;
    return new Table({
      ...tableDefaults,
      width: { size: WIDTH, type: WidthType.DXA },
      columnWidths: visual ? [NUMBER_W, TEXT_W, VISUAL_W] : [NUMBER_W, textWidth],
      rows: [new TableRow({
        cantSplit: true,
        height: { value: compact ? 1800 : 2500, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: NUMBER_W, type: WidthType.DXA },
            shading: fill(BRAND),
            verticalAlign: VerticalAlign.CENTER,
            children: [
              line({ alignment: AlignmentType.CENTER, children: [text(String(i + 1), 44, { bold: true, color: WHITE })] }),
              line({ alignment: AlignmentType.CENTER, children: [image(icon, 40, "")] }),
            ],
          }),
          new TableCell({
            width: { size: textWidth, type: WidthType.DXA },
            shading: fill(CARD),
            margins: { top: compact ? 110 : 180, bottom: compact ? 110 : 180, left: 340, right: 240 },
            verticalAlign: VerticalAlign.CENTER,
            children: [
              line({ heading: HeadingLevel.HEADING_2, children: [text(s.heading, 24, { bold: true })] }),
              line({ spacing: { before: 40, after: 0 }, children: [text(s.body, 14)] }),
              ...extra,
              translation("EN", s.en),
              translation("DE", s.de),
            ],
          }),
          ...(visual ? [new TableCell({
            width: { size: VISUAL_W, type: WidthType.DXA },
            shading: fill(CARD),
            margins: { top: 140, bottom: 140, left: 0, right: 200 },
            verticalAlign: VerticalAlign.CENTER,
            children: [visual],
          })] : []),
        ],
      })],
    });
  };

  // Guests type this by hand: shrink a long address rather than break it.
  const shown = m.url.replace(/^https?:\/\//, "");
  const addressPt = Math.max(9, Math.min(13, Math.floor((TEXT_W - 580) / 20 / (0.55 * shown.length) * 2) / 2));
  const address = line({
    spacing: { before: 60, after: 60 },
    children: [new ExternalHyperlink({ link: m.url, children: [text(shown, addressPt, { bold: true, color: BRAND })] })],
  });
  const centered = (img: ImageRun) => line({ alignment: AlignmentType.CENTER, children: [img] });

  const tip = new Table({
    ...tableDefaults,
    width: { size: WIDTH, type: WidthType.DXA },
    columnWidths: [WIDTH],
    rows: [new TableRow({
      cantSplit: true,
      children: [new TableCell({
        width: { size: WIDTH, type: WidthType.DXA },
        shading: fill("FFF1D6"),
        margins: { top: 160, bottom: 160, left: 340, right: 240 },
        children: [
          line({ children: [text("Husk: ", 14, { bold: true }), text(t.tip.da, 14)] }),
          translation("EN", t.tip.en),
          translation("DE", t.tip.de),
        ],
      })],
    })],
  });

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
        step(0, phone, [address], centered(image(qr, 172, `QR-kode til ${m.url}`))),
        gap(space),
        step(1, card, [gap(6), priceTable(prices, TEXT_W + VISUAL_W - 580, compact)], null),
        gap(space),
        step(2, machineWhite, [], centered(image(machineBrand, 120, m.kind === "DRYER" ? "Tørretumbler" : "Vaskemaskine"))),
        gap(space),
        tip,
        line({ alignment: AlignmentType.CENTER, spacing: { before: 160, after: 0 }, children: [text(m.campName, 11, { bold: true, color: MUTED })] }),
      ],
    }],
  });
  return Packer.toBlob(doc);
}
