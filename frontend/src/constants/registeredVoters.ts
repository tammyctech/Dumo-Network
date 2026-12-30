// Totals transcribed from Mundx Analytics pages (screenshots, 30 Dec 2026).
// Not yet verified against INEC: the LGA figures add to 3,638,081,
// while INEC's reported Rivers total is 3,736,434.
export const VOTER_SOURCE_NOTE = "Registered voters: Mundx Analytics, not yet verified against INEC. A dash means unavailable, not zero.";

const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

const LGA_VOTERS: Record<string, number> = {
  abuaodual: 99570, ahoadaeast: 92773, ahoadawest: 99756, akukutoru: 118558,
  andoni: 145456, asaritoru: 101483, bonny: 85499, degema: 104840,
  eleme: 129931, emohua: 144613, etche: 133450, gokana: 154138,
  ikwerre: 168732, khana: 190887, obioakpor: 698744, ogbaegbemandoni: 175648,
  ogubolo: 64789, okrika: 93487, omuma: 67836, opobonkoro: 60021,
  oyigbo: 126987, portharcourt: 499165, tai: 81718,
};

const WARD_VOTERS: Record<string, Record<string, number>> = {
  obioakpor: {
    oroigwe: 41092, rumuodara: 34259, rumuokwu2b: 34144, rumuodomaya3a: 31711,
    elelenwo3b: 49124, worji: 59002, rumuokoro: 49487, rumuomasi: 28917,
    rumueme7a: 44629, rumueme7b: 52844, rumueme7c: 13950, rumuigbo8a: 40815,
    rumukwuta8b: 41213, rukpoku: 45966, choba: 50987, ozuobaogbogoro: 46672,
    rumuolumeni: 33932,
  },
};

export const lgaVoters = (lga: string) => LGA_VOTERS[key(lga)];
export const wardVoters = (lga: string, ward = "") => WARD_VOTERS[key(lga)]?.[key(ward)];
export const formatVoters = (value?: number) => value?.toLocaleString("en-NG") ?? "—";
