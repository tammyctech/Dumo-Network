// A slim notice at the top of the screen, so an update never interrupts what someone is doing.
import React from "react";
import { ActivityIndicator, Pressable, StatusBar, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { C } from "./brand";

export default function UpdateBanner({ dark, title, note, action, busy, onPress, onClose }: { dark: boolean; title: string; note: string; action: string; busy?: boolean; onPress: () => void; onClose: () => void }) {
  return <View accessibilityLiveRegion="polite" style={{ position: "absolute", left: 12, right: 12, top: (StatusBar.currentHeight ?? 20) + 8, zIndex: 20, elevation: 10, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: C.primary, backgroundColor: dark ? "#172235" : "#ffffff" }}>
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 14, fontWeight: "700", color: dark ? "#edf3fa" : C.header }}>{title}</Text>
      <Text style={{ fontSize: 12, color: dark ? "#aab8ca" : "#64748b" }}>{note}</Text>
    </View>
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={{ minWidth: 78, minHeight: 40, borderRadius: 20, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", backgroundColor: C.primary }}>
      {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={{ color: "#ffffff", fontSize: 13, fontWeight: "700" }}>{action}</Text>}
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" disabled={busy} onPress={onClose} hitSlop={10}><Feather name="x" size={18} color={dark ? "#aab8ca" : "#64748b"} /></Pressable>
  </View>;
}
