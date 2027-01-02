import React, { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { C } from "./brand";
import { Text } from "./text";

type Row = { agent_id: number; name: string; phone: string; unit: string; code: string; lga: string; ward: string; checked_in: boolean; location?: string; distance_m?: number };
type Data = { election: string; practice: boolean; assigned: number; checked_in: number; agents: Row[] };

export default function AdminReporting({ api, token, dark }: { api: string; token: string; dark: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [missingOnly, setMissingOnly] = useState(true);
  const [limit, setLimit] = useState(30);
  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(api + "/api/admin/not-reporting", { headers: { Authorization: "Bearer " + token } });
      if (!response.ok) throw new Error();
      setData(await response.json());
    } catch { setError("Unable to load. Tap to try again."); }
  }, [api, token]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), 60000); return () => clearInterval(timer); }, [load]);
  const ink = dark ? "#edf3fa" : C.header, muted = dark ? "#aab8ca" : "#64748b";
  const card = { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6, backgroundColor: dark ? "#172235" : "#ffffff", borderColor: dark ? "#29384d" : "#D6DDE4" };
  const whatsapp = (phone: string) => { const digits = phone.replace(/\D/g, ""); return "https://wa.me/" + (digits.startsWith("0") ? "234" + digits.slice(1) : digits); };
  const rows = (data?.agents ?? []).filter(row => !missingOnly || !row.checked_in);
  const action = (label: string, icon: "phone" | "message-circle", url: string) => <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(url)} style={{ flex: 1, minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: C.primary, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" }}>
    <Feather name={icon} size={14} color={C.primary} /><Text style={{ color: C.primary, fontWeight: "700", fontSize: 13 }}>{label}</Text>
  </Pressable>;

  return <View style={{ gap: 10 }}>
    {error ? <Pressable onPress={() => void load()}><Text style={{ color: "#B4303E" }}>{error}</Text></Pressable> : null}
    {!data ? (error ? null : <Text style={{ color: muted }}>Loading…</Text>) : <>
      <View style={card}>
        <Text style={{ color: ink, fontSize: 18, fontWeight: "700" }}>{data.checked_in} of {data.assigned} agents checked in</Text>
        <Text style={{ color: muted, fontSize: 12 }}>{data.agents.length} assigned agents’ units have no result · {data.election}{data.practice ? " · Practice until election day" : ""}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {([[true, "Not checked in"], [false, "No result yet"]] as const).map(([value, label]) => <Pressable key={label} accessibilityRole="button" onPress={() => { setMissingOnly(value); setLimit(30); }} style={{ flex: 1, minHeight: 38, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: missingOnly === value ? C.primary : card.backgroundColor }}>
          <Text style={{ color: missingOnly === value ? "#FFFFFF" : ink, fontWeight: "700", fontSize: 13 }}>{label}</Text>
        </Pressable>)}
      </View>
      {!rows.length ? <Text style={{ color: muted, textAlign: "center", padding: 24 }}>Nobody is missing here.</Text> : null}
      {rows.slice(0, limit).map((row, index) => <React.Fragment key={row.agent_id}>
        {index === 0 || rows[index - 1].lga !== row.lga || rows[index - 1].ward !== row.ward ? <Text style={{ color: muted, fontSize: 12, fontWeight: "700", marginTop: 6 }}>{row.lga} · {row.ward}</Text> : null}
        <View style={card}>
          <Text style={{ color: ink, fontWeight: "700", fontSize: 15 }}>{row.name}</Text>
          <Text style={{ color: muted, fontSize: 12 }}>{row.unit} · {row.code}</Text>
          {row.checked_in ? <Text style={{ fontSize: 12, fontWeight: "700", color: row.location === "at_unit" ? C.primary : "#B45309" }}>Checked in · {row.location === "at_unit" ? "At unit" : row.location === "away" ? "About " + ((row.distance_m ?? 0) / 1000).toFixed(1) + " km away" : "Location not confirmed"}</Text> : null}
          {row.phone ? <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>{action("Call", "phone", "tel:" + row.phone)}{action("WhatsApp", "message-circle", whatsapp(row.phone))}</View> : <Text style={{ color: "#B4303E", fontSize: 12 }}>No phone number</Text>}
        </View>
      </React.Fragment>)}
      {rows.length > limit ? <Pressable onPress={() => setLimit(value => value + 30)} style={{ padding: 12, alignItems: "center" }}><Text style={{ color: C.primary, fontWeight: "700" }}>Show More ({rows.length - limit})</Text></Pressable> : null}
    </>}
  </View>;
}
