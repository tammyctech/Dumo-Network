import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { C } from "./brand";
import { showDialog } from "./dialog";
import ProfileCard from "./ProfileCard";

export default function AdminAccount({ api, token, dark, onDashboard, onSignOut }: { api: string; token: string; dark: boolean; onDashboard: () => void; onSignOut: () => void }) {
  const [me, setMe] = useState<{ full_name?: string; email?: string } | null>(null);
  useEffect(() => {
    let active = true;
    fetch(api + "/api/auth/me", { headers: { Authorization: "Bearer " + token, Accept: "application/json" } })
      .then(response => response.ok ? response.json() : null)
      .then(found => { if (active && found) setMe(found); })
      .catch(() => {});
    return () => { active = false; };
  }, [api, token]);
  const ink = dark ? "#edf3fa" : C.header;
  const muted = dark ? "#aab8ca" : "#64748b";
  const card = { borderRadius: 16, borderWidth: 1, backgroundColor: dark ? "#172235" : "#ffffff", borderColor: dark ? "#29384d" : "#D6DDE4" };
  return <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 72, gap: 12 }}>
    <ProfileCard dark={dark} name={me?.full_name || "Administrator"} detail={me?.email || ""} role="Administrator" />
    <Text style={{ fontSize: 12, color: muted, marginTop: 6, marginLeft: 4 }}>Manage</Text>
    <Pressable accessibilityRole="button" onPress={onDashboard} style={[card, { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }]}>
      <Feather name="grid" size={19} color={C.primary} />
      <View style={{ flex: 1 }}><Text style={{ fontSize: 14, fontWeight: "700", color: ink }}>Admin Dashboard</Text><Text style={{ fontSize: 12, color: muted }}>Agents, coverage and results</Text></View>
      <Feather name="chevron-right" size={18} color={muted} />
    </Pressable>
    <Pressable accessibilityRole="button" onPress={() => showDialog("Sign Out?", "You will need your password to sign in again.", [{ text: "Cancel", style: "cancel" }, { text: "Sign Out", style: "destructive", onPress: onSignOut }])} style={[card, { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 15, marginTop: 6 }]}>
      <Feather name="log-out" size={17} color="#B4303E" /><Text style={{ color: "#B4303E", fontWeight: "700" }}>Sign Out</Text>
    </Pressable>
  </ScrollView>;
}
