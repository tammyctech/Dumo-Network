import { C } from "./brand";
import React, { useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./text";
import { partyLogoUrls } from "./partyLogoUrls";
import { Feather } from "@expo/vector-icons";

// App-wide icon treatment: teal glyphs with a subtle matching glow.
export function AppIcon(props: React.ComponentProps<typeof Feather>) {
  return <Feather {...props} color={C.primary} style={[props.style, { color: C.primary, textShadowColor: "rgba(20,125,114,0.28)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3, elevation: 1 }]} />;
}

// The same colours the website uses, for both themes.
export const theme = (dark: boolean) => ({
  page: dark ? "#0b1220" : C.background,
  card: dark ? "#172235" : "#ffffff",
  soft: dark ? "#0f1a2c" : "#EAF2ED",
  border: dark ? "#29384d" : "#e5e5e5",
  text: dark ? "#edf3fa" : C.header,
  muted: dark ? "#9fb0c8" : "#555555",
  navy: C.header,
  green: dark ? "#25b7a2" : C.primary,
  greenSoft: dark ? "#0f2f33" : "#E6F4EC",
  amber: dark ? "#332a17" : "#fffbeb",
  amberText: dark ? "#fcd34d" : "#92400e",
  red: dark ? "#35171f" : "#fef2f2",
  redText: dark ? "#fca5a5" : "#b91c1c",
});
export type Theme = ReturnType<typeof theme>;
export const num = (value: number) => value.toLocaleString("en-NG");

export function Screen({ t, children }: { t: Theme; children: React.ReactNode }) {
  return <ScrollView style={{ backgroundColor: t.page }} contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}
export function Card({ t, children }: { t: Theme; children: React.ReactNode }) {
  return <View style={[s.card, { backgroundColor: t.card, borderColor: t.border }]}>{children}</View>;
}
export function T({ t, children, size = 14, bold, muted, color, style }: { t: Theme; children: React.ReactNode; size?: number; bold?: boolean; muted?: boolean; color?: string; style?: object }) {
  return <Text style={[{ fontFamily: bold ? "RobotoBold" : "Roboto", fontSize: size, lineHeight: Math.round(size * 1.4), fontWeight: bold ? "700" : "400", color: color ?? (muted ? t.muted : t.text) }, style]}>{children}</Text>;
}
export function Button({ t, title, onPress, outline, disabled, busy }: { t: Theme; title: string; onPress: () => void; outline?: boolean; disabled?: boolean; busy?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={onPress} style={[s.button, { backgroundColor: C.primary }, (disabled || busy) && { opacity: 0.45 }]}>
    {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={{ fontFamily: "RobotoBold", fontWeight: "700", color: "#ffffff", textAlign: "center" }}>{title}</Text>}
  </Pressable>;
}
export function Input({ t, label, ...props }: { t: Theme; label?: string } & React.ComponentProps<typeof TextInput>) {
  return <View style={{ marginTop: 12 }}>
    {label ? <T t={t} size={13} bold style={{ marginBottom: 6 }}>{label}</T> : null}
    <TextInput placeholderTextColor={t.muted} {...props} style={[s.input, { borderColor: t.border, color: t.text, backgroundColor: t.card }, props.style]} />
  </View>;
}
export function Select({ t, label, value, options, onChange, disabled }: { t: Theme; label: string; value: string; options: { id: string; label: string }[]; onChange: (id: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.id === value);
  return <View style={{ marginTop: 12 }}>
    <T t={t} size={13} bold style={{ marginBottom: 6 }}>{label}</T>
    <Pressable disabled={disabled} onPress={() => setOpen(true)} style={[s.input, { borderColor: t.border, backgroundColor: t.card, justifyContent: "center", opacity: disabled ? 0.45 : 1 }]}>
      <T t={t} muted={!current}>{current?.label ?? `Select ${label.toLowerCase()}`}</T>
    </Pressable>
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <Pressable style={s.shade} onPress={() => setOpen(false)}>
        <View style={[s.sheet, { backgroundColor: t.card }]}>
          <T t={t} size={16} bold>{label}</T>
          <ScrollView>{options.map(option => <Pressable key={option.id} onPress={() => { onChange(option.id); setOpen(false); }} style={[s.option, { borderColor: t.border }]}><T t={t} bold={option.id === value}>{option.label}</T></Pressable>)}</ScrollView>
        </View>
      </Pressable>
    </Modal>
  </View>;
}
export function Notice({ t, tone, children }: { t: Theme; tone: "warn" | "error" | "ok"; children: React.ReactNode }) {
  const [background, color] = tone === "warn" ? [t.amber, t.amberText] : tone === "error" ? [t.red, t.redText] : [t.greenSoft, t.green];
  return <View style={[s.notice, { backgroundColor: background }]}><Text style={{ color, fontSize: 13, lineHeight: 19 }}>{children}</Text></View>;
}
// Navy banner with figures, as on the website's LGA, ward and unit pages.
export function Hero({ eyebrow, title, sub, stats }: { eyebrow: string; title: string; sub?: string; stats?: [string, string][] }) {
  return <View style={s.hero}>
    <Text style={s.eyebrow}>{eyebrow.toUpperCase()}</Text>
    <Text style={s.heroTitle}>{title}</Text>
    {sub ? <Text style={s.heroSub}>{sub}</Text> : null}
    {stats ? <View style={s.stats}>{stats.map(([label, value]) => <View key={label} style={s.stat}><Text style={s.statValue}>{value}</Text><Text style={s.heroSub}>{label}</Text></View>)}</View> : null}
  </View>;
}
export function PartyLogo({ party, size = 56 }: { party: string; size?: number }) {
  const [failed, setFailed] = useState("");
  const url = partyLogoUrls[party?.toUpperCase()];
  return url && failed !== url
    ? <Image source={{ uri: url }} onError={() => setFailed(url)} resizeMode="contain" style={{ width: size, height: size, borderRadius: 10, backgroundColor: "#fff" }} />
    : <View style={{ width: size, height: size, borderRadius: 10, backgroundColor: "#e2e8f0", alignItems: "center", justifyContent: "center" }}><Text style={{ fontFamily: "RobotoBold", fontWeight: "700", color: "#334155" }}>{party}</Text></View>;
}

const s = StyleSheet.create({
  screen: { padding: 18, paddingTop: 24, gap: 16, paddingBottom: 36 },
  card: { borderRadius: 20, borderWidth: 1, padding: 18, shadowColor: C.header, shadowOpacity: 0.045, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  button: { minHeight: 52, borderRadius: 14, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", marginTop: 14, shadowColor: C.primary, shadowOpacity: 0.14, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 15 },
  shade: { flex: 1, backgroundColor: "rgba(0,0,0,.55)", justifyContent: "flex-end" },
  sheet: { maxHeight: "70%", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  option: { minHeight: 48, justifyContent: "center", borderBottomWidth: 1 },
  notice: { borderRadius: 14, padding: 14, marginTop: 4 },
  hero: { backgroundColor: C.header, borderRadius: 24, padding: 22 },
  eyebrow: { color: "#5eead4", fontSize: 11, fontFamily: "RobotoBold", fontWeight: "700", letterSpacing: 1.4 },
  heroTitle: { color: "#fff", fontSize: 30, fontFamily: "RobotoBold", fontWeight: "700", marginTop: 8 },
  heroSub: { color: "#cbd5e1", fontSize: 12, marginTop: 4 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 16 },
  stat: { flexGrow: 1, flexBasis: "45%", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,.12)", backgroundColor: "rgba(255,255,255,.06)", padding: 12 },
  statValue: { color: "#fff", fontSize: 22, fontFamily: "RobotoBold", fontWeight: "700" },
});
