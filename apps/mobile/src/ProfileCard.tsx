// Who is signed in: initials, name, contact and role. Used by the admin and agent account pages.
import React from "react";
import { View } from "react-native";
import { Text } from "./text";
import { C } from "./brand";

export default function ProfileCard({ dark, name, detail, role }: { dark: boolean; name: string; detail: string; role: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? "").join("");
  const muted = dark ? "#aab8ca" : "#64748b";
  return <View style={{ alignItems: "center", gap: 4, padding: 22, borderRadius: 18, borderWidth: 1, backgroundColor: dark ? "#172235" : "#ffffff", borderColor: dark ? "#29384d" : "#D6DDE4" }}>
    <View style={{ width: 68, height: 68, borderRadius: 34, alignItems: "center", justifyContent: "center", backgroundColor: C.primary, marginBottom: 6 }}><Text style={{ color: "#ffffff", fontSize: 23, fontWeight: "700" }}>{initials || "?"}</Text></View>
    <Text style={{ fontSize: 18, fontWeight: "700", textAlign: "center", color: dark ? "#edf3fa" : C.header }}>{name}</Text>
    {detail ? <Text style={{ fontSize: 13, color: muted, textAlign: "center" }}>{detail}</Text> : null}
    <View style={{ marginTop: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20, borderWidth: 1, borderColor: C.primary }}><Text style={{ color: C.primary, fontSize: 12, fontWeight: "700" }}>{role}</Text></View>
  </View>;
}
