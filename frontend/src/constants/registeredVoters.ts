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

// Polling units in order of unit number (001 first). Unit 068 was cut off in the
// source list and is the ward total less the other 97 units.
// rumueme7b unit 101 was also cut off and is derived the same way.
const UNIT_VOTERS: Record<string, Record<string, number[]>> = {
  obioakpor: { worji: [
    6766, 3920, 2896, 1818, 2716, 2199, 2199, 2276, 1849, 1730, 2675, 2289, 1496, 1314,
    884, 1358, 761, 1440, 2865, 1418, 1820, 1650, 231, 574, 462, 270, 96, 349,
    447, 155, 124, 341, 178, 105, 143, 204, 240, 114, 52, 81, 268, 178,
    149, 105, 59, 51, 203, 140, 81, 86, 252, 52, 34, 51, 86, 95,
    139, 72, 128, 109, 45, 316, 93, 38, 36, 47, 54, 16, 107, 82,
    40, 191, 189, 77, 119, 49, 181, 33, 87, 74, 96, 112, 232, 45,
    54, 121, 64, 120, 115, 69, 117, 258, 53, 120, 87, 140, 198, 284,
  ], rumueme7b: [
    1293, 1165, 1499, 1259, 1577, 1359, 1110, 1615, 1152, 752, 994, 1310, 1633, 1208,
    1207, 1662, 1329, 1185, 1238, 1805, 2556, 720, 1440, 974, 930, 1187, 1115, 1190,
    741, 1457, 1198, 758, 1114, 1470, 1543, 661, 167, 34, 101, 30, 54, 40,
    239, 54, 208, 48, 28, 70, 77, 91, 20, 122, 23, 66, 29, 200,
    66, 35, 111, 26, 50, 32, 55, 83, 122, 64, 38, 22, 35, 113,
    76, 380, 656, 443, 381, 100, 174, 39, 58, 310, 97, 115, 49, 201,
    137, 22, 95, 64, 54, 99, 603, 51, 31, 83, 58, 60, 21, 78,
    24, 27, 16, 28, 67, 55, 133,
  ], choba: [
    1465, 1246, 1304, 1305, 1174, 1236, 1028, 1096, 709, 646, 866, 1117, 1035, 1529,
    1755, 1513, 1302, 1223, 1006, 1010, 1378, 1364, 3220, 4411, 1175, 860, 1428, 749,
    709, 1201, 1008, 867, 858, 829, 103, 346, 239, 175, 101, 110, 104, 117,
    143, 135, 101, 314, 184, 134, 220, 176, 126, 137, 92, 136, 66, 241,
    85, 68, 150, 131, 105, 101, 144, 149, 109, 58, 48, 370, 198, 72,
    75, 78, 49, 42, 118, 56, 191, 13, 76, 82, 74, 122, 68, 67,
    194, 56, 40, 340, 252, 32, 30, 22,
  ], rumuokoro: [
    1501, 3421, 1591, 1672, 2043, 1799, 2937, 1674, 1814, 1782, 1332, 1656, 2030, 1783,
    1286, 2461, 1152, 1172, 1518, 1910, 2402, 1307, 1588, 80, 196, 132, 112, 116,
    138, 197, 415, 976, 156, 330, 471, 86, 41, 71, 118, 99, 66, 36,
    69, 33, 35, 49, 21, 207, 18, 87, 225, 72, 70, 112, 78, 130,
    175, 123, 32, 25, 20, 27, 84, 36, 180, 25, 41, 84, 35, 40,
    439, 78, 70, 22, 93, 40, 135, 119, 112, 125, 97, 145, 94, 50,
    68,
  ], elelenwo3b: [
    1745, 1399, 1708, 1609, 2443, 2520, 1665, 2266, 2323, 2236, 1974, 1684, 1489, 1486,
    1768, 1313, 1224, 1455, 1447, 2058, 1112, 179, 86, 74, 154, 131, 92, 214,
    209, 187, 242, 216, 92, 209, 124, 127, 132, 373, 213, 276, 129, 357,
    254, 110, 118, 213, 159, 111, 111, 138, 425, 146, 219, 173, 108, 126,
    634, 235, 102, 164, 152, 166, 100, 107, 117, 221, 184, 81, 122, 12,
    248, 404, 180, 114, 444, 335, 197, 262, 553, 308, 74, 457,
  ] },
};

export const unitVoters = (lga: string, ward = "", code = "") =>
  UNIT_VOTERS[key(lga)]?.[key(ward)]?.[Number(code.split(/\D+/).filter(Boolean).pop()) - 1];
export const lgaVoters = (lga: string) => LGA_VOTERS[key(lga)];
export const wardVoters = (lga: string, ward = "") => WARD_VOTERS[key(lga)]?.[key(ward)];
export const formatVoters = (value?: number) => value?.toLocaleString("en-NG") ?? "—";
