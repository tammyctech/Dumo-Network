// INEC's register writes names in capitals and often repeats them in brackets.
// This tidies them for display only; saved and submitted values are unchanged.
const SMALL = new Set(["a", "an", "and", "at", "by", "for", "in", "near", "of", "off", "on", "opp", "the", "to"]);
const KEEP = new Set(["UBE", "UPE", "SDA", "AME", "ABC", "UMC", "RSU", "UST", "NNPC", "NTA", "PHC", "LGA", "INEC", "UPTH", "IAUE", "NYSC", "CPS", "GSS", "CSS", "UBEC"]);
const ROMAN = /^(?=[IVX])X{0,3}(IX|IV|V?I{0,3})$/;
// Short words with no vowels are usually initials, except these.
const NOT_INITIALS = new Set(["ST", "SCH", "MR", "MRS", "DR", "RD", "SNR", "JNR", "NR", "CH", "PRY"]);

const words = (value: string) => value.toUpperCase().match(/[A-Z0-9]+/g) ?? [];

const word = (raw: string, first: boolean) => {
  const upper = raw.toUpperCase();
  if (/\d/.test(upper)) return upper;
  if (ROMAN.test(upper) || KEEP.has(upper) || /^([A-Z]\.){2,}[A-Z]?$/.test(upper)) return upper;
  if (upper.length >= 2 && upper.length <= 4 && !/[AEIOUY.]/.test(upper) && !NOT_INITIALS.has(upper)) return upper;
  const lower = upper.toLowerCase();
  if (!first && SMALL.has(lower)) return lower;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
};

export function pretty(value?: string | null): string {
  let text = String(value ?? "").replace(/\s+/g, " ").trim();
  // Drop a bracket that only repeats words already in the name.
  const bracket = /^(.*\S)\s*\(([^()]*)\)$/.exec(text);
  if (bracket) {
    const outer = " " + words(bracket[1]).join(" ") + " ";
    const inner = words(bracket[2]).join(" ");
    if (!inner || outer.includes(" " + inner + " ")) text = bracket[1];
  }
  text = text.replace(/\s*\(\s*/g, " (").replace(/\s*\)/g, ")").trim();
  // Names already written in mixed case are left as they are.
  if (/[a-z]/.test(text)) return text;
  let first = true;
  return text.replace(/[A-Za-z0-9.']+|\(/g, part => {
    if (part === "(") { first = true; return part; }
    const result = word(part, first);
    first = false;
    return result;
  });
}
