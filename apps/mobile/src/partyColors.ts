// One fixed colour per party, taken roughly from its logo, so a party looks the same on every screen.
const COLORS: Record<string, string> = { NDC: "#1D4ED8", APC: "#DC2626", ADC: "#15803D", A: "#EAB308", ACCORD: "#EAB308", PDP: "#EA580C", LP: "#DB2777", NNPP: "#7C3AED", APGA: "#0891B2", SDP: "#92400E" };
const OTHERS = ["#0F766E", "#6366F1", "#A16207", "#BE185D", "#4D7C0F", "#475569"];
export const partyColor = (party: string) => {
  const code = party.trim().toUpperCase();
  return COLORS[code] ?? OTHERS[[...code].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % OTHERS.length];
};
