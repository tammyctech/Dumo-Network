import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./text";
import { WebView } from "react-native-webview";
import { partyColor } from "../../../frontend/src/constants/partyColors";

type Party = { party: string; votes: number };
export type MapLga = { lga: string; total_polling_units: number; submitted_polling_units: number; party_totals?: Party[] };
type Ring = [number, number][];
type Feature = { properties: { shapeName: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: any } };

const key = (name: string) => {
  const plain = name.toLowerCase().replace(/[^a-z]/g, "");
  return ({ emuoha: "emohua", omumma: "omuma", obiaakpor: "obioakpor" } as Record<string, string>)[plain] || plain;
};
const leader = (row?: MapLga) => {
  const ranked = [...(row?.party_totals ?? [])].filter(p => p.votes > 0).sort((a, b) => b.votes - a.votes);
  return ranked.length && ranked.filter(p => p.votes === ranked[0].votes).length === 1 ? ranked[0] : undefined;
};
const hasTie = (row?: MapLga) => {
  const ranked = [...(row?.party_totals ?? [])].filter(p => p.votes > 0).sort((a, b) => b.votes - a.votes);
  return ranked.length > 1 && ranked[0].votes === ranked[1].votes;
};
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// The boundaries are the same file the website draws, so both show the same map.
function buildPage(features: Feature[], rows: Map<string, MapLga>, dark: boolean) {
  const shapes = features.map(feature => ({
    name: feature.properties.shapeName,
    rings: (feature.geometry.type === "Polygon" ? feature.geometry.coordinates : feature.geometry.coordinates.flat(1)) as Ring[],
  }));
  const points = shapes.flatMap(shape => shape.rings.flat(1));
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = 1000 / (maxX - minX);
  const height = Math.round((maxY - minY) * scale);
  const project = ([x, y]: [number, number]) => [(x - minX) * scale, (maxY - y) * scale];
  const paths: string[] = [], labels: string[] = [];
  for (const shape of shapes) {
    const row = rows.get(key(shape.name));
    const top = leader(row);
    const d = shape.rings.map(ring => ring.map((point, i) => {
      const [x, y] = project(point);
      return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join("") + "Z").join("");
    paths.push(`<path d="${d}" data-name="${escape(shape.name)}" fill="${top ? partyColor(top.party) : hasTie(row) ? "#64748b" : dark ? "#33445c" : "#d5dce4"}"/>`);
    const main = shape.rings.reduce((a, b) => (b.length > a.length ? b : a)).map(project);
    const cx = (Math.min(...main.map(p => p[0])) + Math.max(...main.map(p => p[0]))) / 2;
    const cy = (Math.min(...main.map(p => p[1])) + Math.max(...main.map(p => p[1]))) / 2;
    labels.push(`<text x="${cx.toFixed(0)}" y="${cy.toFixed(0)}">${escape(shape.name)}</text>`);
  }
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=4"><style>
html,body{margin:0;height:100%;background:${dark ? "#172235" : "#ffffff"}}svg{width:100%;height:100%}
path{stroke:${dark ? "#172235" : "#ffffff"};stroke-width:3.5;stroke-linejoin:round}path.on{stroke:#f59e0b;stroke-width:8}
text{font:700 22px Roboto,sans-serif;text-anchor:middle;dominant-baseline:middle;pointer-events:none;fill:#132440;paint-order:stroke;stroke:rgba(255,255,255,.92);stroke-width:4px;stroke-linejoin:round}
</style></head><body><svg viewBox="-12 -12 1024 ${height + 24}">${paths.join("")}${labels.join("")}</svg><script>
document.querySelectorAll("path").forEach(function(p){p.addEventListener("click",function(){
document.querySelectorAll("path.on").forEach(function(o){o.classList.remove("on")});p.classList.add("on");p.parentNode.insertBefore(p,p.parentNode.querySelector("text"));
window.ReactNativeWebView.postMessage(p.getAttribute("data-name"));});});
</script></body></html>`;
}

export default function RiversMap({ api, results, dark, onOpen }: { api: string; results: MapLga[]; dark: boolean; onOpen: (lga: string) => void }) {
  const [features, setFeatures] = useState<Feature[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState("");
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch(api + "/data/rivers-lgas.geojson");
      if (!response.ok) throw new Error();
      setFeatures((await response.json()).features);
    } catch { setFailed(true); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => new Map(results.map(row => [key(row.lga), row])), [results]);
  const html = useMemo(() => (features ? buildPage(features, rows, dark) : ""), [features, rows, dark]);
  const row = selected ? rows.get(key(selected)) : undefined;
  const top = leader(row);

  return <View>
    <View style={s.frame}>
      {failed ? <Pressable onPress={() => void load()} style={s.center}><Text style={s.muted}>The map could not load. Tap to try again.</Text></Pressable>
        : !features ? <View style={s.center}><ActivityIndicator color="#147d72" /></View>
        : <WebView originWhitelist={["*"]} source={{ html }} scrollEnabled={false} onMessage={event => { const lga = event.nativeEvent.data; setSelected(lga); onOpen(lga); }} style={{ flex: 1, backgroundColor: "transparent" }} />}
    </View>
    {selected ? <View style={[s.panel, dark && { backgroundColor: "#0b1220" }]}>
      <Text style={[s.name, dark && { color: "#edf3fa" }]}>{selected}</Text>
      <Text style={s.muted}>{(row?.submitted_polling_units ?? 0).toLocaleString("en-NG")} of {(row?.total_polling_units ?? 0).toLocaleString("en-NG")} units reported</Text>
      <Text style={s.muted}>{top ? `${top.party.trim().toUpperCase() === "A" ? "Accord" : top.party} leads with ${top.votes.toLocaleString("en-NG")} votes (unofficial)` : hasTie(row) ? "Tied standings — no leader shown" : "No votes reported yet"}</Text>
      <Pressable onPress={() => onOpen(selected)} style={s.button}><Text style={s.buttonText}>Open wards and polling units</Text></Pressable>
    </View> : <Text style={[s.muted, { textAlign: "center" }]}>Tap a local government for details</Text>}
  </View>;
}

const s = StyleSheet.create({
  frame: { height: 260, marginTop: 8, marginBottom: 4, borderRadius: 14, overflow: "hidden" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  muted: { fontSize: 12, color: "#728096", lineHeight: 18 },
  panel: { marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: "#f2f6f8" },
  name: { fontSize: 16, fontWeight: "800", color: "#12233d" },
  button: { marginTop: 10, minHeight: 44, borderRadius: 12, backgroundColor: "#147d72", alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontWeight: "700" },
});
