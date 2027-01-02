// Shown for a new APK, which people must download, so it is more prominent than the update banner.
import React from "react";
import { Modal, Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { C } from "./brand";

export default function NewApkCard({ dark, version, onDownload, onClose }: { dark: boolean; version: string; onDownload: () => void; onClose: () => void }) {
  return <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 28, backgroundColor: "rgba(8,15,28,0.6)" }}>
      <View style={{ width: "100%", maxWidth: 360, borderRadius: 22, overflow: "hidden", backgroundColor: dark ? "#172235" : "#ffffff" }}>
        <View style={{ alignItems: "center", gap: 10, paddingVertical: 26, paddingHorizontal: 18, backgroundColor: C.primary }}>
          <Feather name="download" size={34} color="#ffffff" />
          <Text style={{ color: "#ffffff", fontSize: 19, fontWeight: "700", textAlign: "center" }}>New version available</Text>
        </View>
        <View style={{ padding: 18, gap: 12 }}>
          <Text style={{ fontSize: 14, lineHeight: 21, textAlign: "center", color: dark ? "#aab8ca" : "#64748b" }}>Download PollEye {version} to keep getting updates.</Text>
          <Pressable accessibilityRole="button" onPress={onDownload} style={{ minHeight: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: C.primary }}><Text style={{ color: "#ffffff", fontSize: 14, fontWeight: "700" }}>Download now</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={{ minHeight: 40, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 13, color: dark ? "#aab8ca" : "#64748b" }}>Not now</Text></Pressable>
        </View>
      </View>
    </View>
  </Modal>;
}
