import { unitVoters } from "./registeredVoters";

export type AnomalyUnit = { id: number; name: string; code: string; result_status: string; accredited_voters: number | null; valid_votes: number | null; rejected_votes: number | null; party_totals: { party: string; votes: number }[] };
export type AnomalyGeo = { lga: string; wards: { id: number; name: string; units: AnomalyUnit[] }[] };
export type Severity = "critical" | "review";
export type Anomaly = { type: string; severity: Severity; detail: string; lga: string; ward: string; wardId: number; unit: AnomalyUnit };

const n = (value: number) => value.toLocaleString("en-NG");

/** Checks the latest submitted result of every polling unit. A flag asks for a look; it proves nothing by itself. */
export function findAnomalies(geos: AnomalyGeo[]): Anomaly[] {
  const found: Anomaly[] = [];
  for (const geo of geos) for (const ward of geo.wards) {
    const patterns = new Map<string, AnomalyUnit[]>();
    for (const unit of ward.units) {
      if (unit.result_status !== "submitted") continue;
      const add = (type: string, severity: Severity, detail: string) => found.push({ type, severity, detail, lga: geo.lga, ward: ward.name, wardId: ward.id, unit });
      const registered = unitVoters(geo.lga, ward.name, unit.code);
      const accredited = unit.accredited_voters;
      const valid = unit.valid_votes;
      const rejected = unit.rejected_votes;
      const cast = valid === null || rejected === null ? null : valid + rejected;
      const partySum = unit.party_totals.reduce((sum, item) => sum + item.votes, 0);

      if (cast !== null && accredited !== null && cast > accredited) add("Over-voting", "critical", `${n(cast)} votes cast but only ${n(accredited)} voters accredited.`);
      if (registered !== undefined && accredited !== null && accredited > registered) add("Accredited above registered", "critical", `${n(accredited)} accredited but only ${n(registered)} registered.`);
      if (registered !== undefined && cast !== null && cast > registered) add("Votes above registered", "critical", `${n(cast)} votes cast but only ${n(registered)} registered.`);
      if (valid !== null && partySum !== valid) add("Party votes do not add up", "critical", `Party votes total ${n(partySum)} but valid votes are ${n(valid)}.`);

      if (registered && accredited !== null && accredited <= registered && accredited / registered > 0.9) add("Very high turnout", "review", `${n(accredited)} of ${n(registered)} registered voters accredited.`);
      if (accredited && rejected !== null && rejected / accredited > 0.1) add("Many rejected votes", "review", `${n(rejected)} rejected out of ${n(accredited)} accredited.`);
      if (accredited && cast === 0) add("No votes recorded", "review", `${n(accredited)} accredited but no votes cast.`);
      const top = unit.party_totals.reduce<{ party: string; votes: number } | null>((best, item) => (!best || item.votes > best.votes ? item : best), null);
      if (top && valid && valid >= 20 && top.votes / valid > 0.95) add("One party takes almost all", "review", `${top.party} has ${n(top.votes)} of ${n(valid)} valid votes.`);

      // Two units rarely return exactly the same figures for every party.
      const scored = unit.party_totals.filter(item => item.votes > 0).sort((a, b) => a.party.localeCompare(b.party));
      if (scored.length > 1) {
        const pattern = scored.map(item => item.party + ":" + item.votes).join("|");
        patterns.set(pattern, [...(patterns.get(pattern) ?? []), unit]);
      }
    }
    for (const units of patterns.values()) if (units.length > 1) for (const unit of units)
      found.push({ type: "Identical results in ward", severity: "review", detail: `Same party figures as ${units.length - 1} other unit${units.length > 2 ? "s" : ""} in this ward.`, lga: geo.lga, ward: ward.name, wardId: ward.id, unit });
  }
  return found.sort((a, b) => (a.severity === b.severity ? a.type.localeCompare(b.type) : a.severity === "critical" ? -1 : 1));
}
