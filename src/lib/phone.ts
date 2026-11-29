// Phone numbers as guests type them on the self check-in tablet, matched
// against numbers as the booking system stores them ("+4946078359001",
// "004915150797969", "28410290"). Plain module, safe on server and client.

export interface CountryOption {
  code: string;
  dial: string;
  flag: string;
  name: { da: string; en: string; de: string };
  /** National numbers are written with a leading 0 that is dropped after the country code. */
  trunkZero: boolean;
}

export const KIOSK_COUNTRIES: CountryOption[] = [
  { code: "DK", dial: "45", flag: "🇩🇰", name: { da: "Danmark", en: "Denmark", de: "Dänemark" }, trunkZero: false },
  { code: "DE", dial: "49", flag: "🇩🇪", name: { da: "Tyskland", en: "Germany", de: "Deutschland" }, trunkZero: true },
  { code: "NL", dial: "31", flag: "🇳🇱", name: { da: "Holland", en: "Netherlands", de: "Niederlande" }, trunkZero: true },
  { code: "SE", dial: "46", flag: "🇸🇪", name: { da: "Sverige", en: "Sweden", de: "Schweden" }, trunkZero: true },
  { code: "NO", dial: "47", flag: "🇳🇴", name: { da: "Norge", en: "Norway", de: "Norwegen" }, trunkZero: false },
  { code: "GB", dial: "44", flag: "🇬🇧", name: { da: "Storbritannien", en: "United Kingdom", de: "Großbritannien" }, trunkZero: true },
  { code: "PL", dial: "48", flag: "🇵🇱", name: { da: "Polen", en: "Poland", de: "Polen" }, trunkZero: false },
  { code: "CH", dial: "41", flag: "🇨🇭", name: { da: "Schweiz", en: "Switzerland", de: "Schweiz" }, trunkZero: true },
  { code: "AT", dial: "43", flag: "🇦🇹", name: { da: "Østrig", en: "Austria", de: "Österreich" }, trunkZero: true },
  { code: "BE", dial: "32", flag: "🇧🇪", name: { da: "Belgien", en: "Belgium", de: "Belgien" }, trunkZero: true },
  { code: "FR", dial: "33", flag: "🇫🇷", name: { da: "Frankrig", en: "France", de: "Frankreich" }, trunkZero: true },
  { code: "IT", dial: "39", flag: "🇮🇹", name: { da: "Italien", en: "Italy", de: "Italien" }, trunkZero: false },
  { code: "ES", dial: "34", flag: "🇪🇸", name: { da: "Spanien", en: "Spain", de: "Spanien" }, trunkZero: false },
  { code: "OTHER", dial: "", flag: "🌍", name: { da: "Andet land", en: "Other country", de: "Anderes Land" }, trunkZero: false },
];

export function countryByCode(code: string): CountryOption | undefined {
  return KIOSK_COUNTRIES.find((c) => c.code === code);
}

/** Shortest national number we match on — shorter would hit other guests' numbers. */
export const MIN_NATIONAL_DIGITS = 6;

/** Digits only, with an international "00" written as "+" kept as a marker. */
function parse(raw: string): { international: boolean; digits: string } {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return { international: true, digits };
  if (digits.startsWith("00")) return { international: true, digits: digits.slice(2) };
  return { international: false, digits };
}

/**
 * The national part of what the guest typed, given the country they chose:
 * "+45 28 41 02 90", "0045 28410290" and "28410290" all give "28410290";
 * German "0151 5079 7969" and "+49 151 5079 7969" both give "15150797969".
 */
export function nationalNumber(input: string, country: CountryOption): string {
  const p = parse(input);
  let d = p.digits;
  if (p.international) {
    if (country.dial && d.startsWith(country.dial)) d = d.slice(country.dial.length);
    else return d; // another country's code: keep it whole, matching still works on the tail
  }
  if (country.trunkZero && d.startsWith("0")) d = d.slice(1);
  return d;
}

/**
 * Does a stored number belong to the guest who typed `input` (with `country`)?
 * Numbers stored with a country code must have the chosen country's code;
 * numbers stored without one are compared on their national part.
 */
export function phoneMatches(stored: string | null | undefined, input: string, country: CountryOption): boolean {
  if (!stored) return false;
  const national = nationalNumber(input, country);
  if (national.length < MIN_NATIONAL_DIGITS) return false;

  const s = parse(stored);
  if (s.international) {
    if (country.dial) {
      if (!s.digits.startsWith(country.dial)) return false;
      let rest = s.digits.slice(country.dial.length);
      if (country.trunkZero && rest.startsWith("0")) rest = rest.slice(1);
      return rest === national;
    }
    return s.digits.endsWith(national);
  }
  // Stored without a country code (e.g. Danish "28410290", German "015150797969").
  let local = s.digits;
  if (country.trunkZero && local.startsWith("0")) local = local.slice(1);
  if (country.dial && local.startsWith(country.dial) && local.length - country.dial.length === national.length) {
    local = local.slice(country.dial.length); // "4528410290" without the +
  }
  return local === national || (!country.dial && local.endsWith(national));
}
