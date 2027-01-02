import { pretty } from "./names";
import React, { useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { C } from "./brand";
import { Text } from "./text";

type Props = {
  api: string; electionId?: number; over: boolean; reported?: number; total?: number;
  unit: { id?: number; name?: string; ward?: string; code?: string } | null;
  onSubmit: () => void; onReport: () => void; onLocate: () => void;
};

// Takes over from the countdown on polling day, for agents and the public alike.
export default function ElectionDay({ api, electionId, over, reported, total, unit, onSubmit, onReport, onLocate }: Props) {
  const [received, setReceived] = useState(false);
  useEffect(() => {
    setReceived(false);
    if (!electionId || !unit?.id) return;
    let active = true;
    const check = async () => {
      try {
        const response = await fetch(api + "/api/public-result-reports/submitted-units?election_id=" + electionId);
        if (!response.ok) return;
        const ids = (await response.json()).polling_unit_ids;
        if (active && Array.isArray(ids)) setReceived(ids.includes(unit.id));
      } catch {/* Offline: try again shortly. */}
    };
    void check();
    const timer = setInterval(() => void check(), 60000);
    return () => { active = false; clearInterval(timer); };
  }, [api, electionId, unit?.id]);

  const button = (label: string, icon: React.ComponentProps<typeof Feather>["name"], onPress: () => void, colour: string) =>
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flex: 1, minHeight: 50, borderRadius: 12, backgroundColor: colour, flexDirection: "row", gap: 7, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
      <Feather name={icon} size={17} color="#FFFFFF" /><Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>{label}</Text>
    </Pressable>;

  return <View style={{ gap: 10 }}>
    <Text style={{ color: "#FFFFFF", fontSize: 26, fontWeight: "700" }}>{over ? "Collation" : "Election Day"}</Text>
    {over ? null : <Text style={{ color: "#C9D5E3", fontSize: 13 }}>Accreditation and voting: 8:30 am to 2:30 pm</Text>}
    {/* The same unit card the home screen shows before election day. */}
    <Pressable accessibilityRole="button" onPress={onLocate} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.06)", opacity: pressed ? 0.8 : 1 })}>
      <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: C.primary }}><Feather name="map-pin" size={16} color="#FFFFFF" /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: "#8FA3BA", fontSize: 10, fontWeight: "700", letterSpacing: 1.4 }}>YOUR POLLING UNIT</Text>
        <Text numberOfLines={2} style={{ color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "700" }}>{unit?.id ? pretty(unit.name) : "Choose Your Polling Unit"}</Text>
        <Text numberOfLines={1} style={{ color: "#C9D5E3", fontSize: 12 }}>{unit?.id ? pretty(unit.ward) + " Ward" + (unit.code ? " · " + unit.code : "") : "Find it near you or search for it"}</Text>
      </View>
      <Feather name="chevron-right" size={18} color="#8FA3BA" />
    </Pressable>
    {unit?.id ? <>
      <Text style={{ color: received ? "#5CC8BB" : "#F3DDAA", fontSize: 13, fontWeight: "700" }}>{received ? "A result has been received for this unit" : "No result received for this unit yet"}</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {button("Send Result Sheet", "upload", onSubmit, C.primary)}
        {button("Report a Problem", "alert-triangle", onReport, "#B4303E")}
      </View>
    </> : null}
    <Pressable accessibilityRole="button" onPress={() => void Linking.openURL("tel:112")} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7 }}>
      <Feather name="phone-call" size={15} color="#F3DDAA" /><Text style={{ color: "#F3DDAA", fontSize: 13, fontWeight: "700" }}>In danger? Call 112</Text>
    </Pressable>
    <Text style={{ color: "#8FA3BA", fontSize: 11 }}>Stay safe. Only INEC declares official results.</Text>
  </View>;
}
