import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text, TextInput } from "./text";
import { showDialog } from "./dialog";
import { applyBrand, Brand, C, DEFAULT_BRAND, SHADOW } from "./brand";

type Video = { title: string; url: string };
type Props = { api: string; token: string; dark: boolean };

const SWATCHES = {
  primary: ["#0F766E", "#1D4ED8", "#6D28D9", "#B4303E", "#15803D", "#9A3412"],
  header: ["#132440", "#0F172A", "#134E4A", "#3B0764", "#450A0A", "#1F2937"],
  background: ["#F2F4F5", "#FFFFFF", "#F2F7F5", "#F4F6FC", "#FAF7F2", "#F3F4F6"],
};
const FONTS: [Brand["font"], string][] = [["roboto", "Roboto"], ["system", "Phone Default"], ["serif", "Serif"], ["condensed", "Condensed"]];
const SIZES: [number, string][] = [[0.93, "Small"], [1, "Normal"], [1.08, "Large"]];

export default function AdminAppearance({ api, token, dark }: Props) {
  const [theme, setTheme] = useState<Brand>({ ...C });
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const card = { backgroundColor: dark ? "#172235" : "#FFFFFF", borderColor: dark ? "#29384d" : "#E6EBEF" };
  const ink = { color: dark ? "#edf3fa" : C.header };
  const muted = { color: dark ? "#aab8ca" : "#64748b" };
  const input = [s.input, ink, { borderColor: card.borderColor }];

  useEffect(() => {
    fetch(api + "/api/app-config").then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(data => { setVideos(data.videos ?? []); if (data.theme) setTheme({ ...DEFAULT_BRAND, ...data.theme }); })
      .catch(() => showDialog("Could Not Load", "Check your connection and open this page again."));
  }, [api]);

  const save = async (body: object) => {
    setBusy(true);
    try {
      const response = await fetch(api + "/api/app-config", { method: "PUT", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const first = Array.isArray(data.detail) ? data.detail[0] : null;
        throw new Error(first ? String(first.loc?.slice(-1)[0]) + " " + String(first.msg).replace("Value error, ", "") : "Could not save. Please try again.");
      }
      return data;
    } catch (caught) {
      showDialog("Not Saved", caught instanceof Error ? caught.message : "Please try again.");
      return null;
    } finally { setBusy(false); }
  };
  const saveTheme = async (next: Brand | null) => {
    const data = await save({ theme: next });
    if (data) await applyBrand(data.theme).catch(() => showDialog("Saved", "Close and reopen the app to see the change."));
  };
  const saveVideos = async (next: Video[]) => {
    const data = await save({ videos: next });
    if (data) { setVideos(data.videos); setTitle(""); setUrl(""); }
  };

  const colour = (key: "primary" | "header" | "background", label: string) => <View style={{ gap: 8 }}>
    <Text style={[s.label, ink]}>{label}</Text>
    <View style={s.wrap}>
      {SWATCHES[key].map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={label + " " + value} onPress={() => setTheme(t => ({ ...t, [key]: value }))} style={[s.swatch, { backgroundColor: value, borderColor: card.borderColor }]}>
        {theme[key].toUpperCase() === value ? <Feather name="check" size={18} color={key === "background" ? "#132440" : "#FFFFFF"} /> : null}
      </Pressable>)}
    </View>
    <TextInput value={theme[key]} onChangeText={value => setTheme(t => ({ ...t, [key]: value.trim() }))} autoCapitalize="characters" maxLength={7} style={input} />
  </View>;

  const choice = <T,>(options: [T, string][], value: T, onPick: (next: T) => void) => <View style={s.wrap}>
    {options.map(([key, label]) => <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: value === key }} onPress={() => onPick(key)} style={[s.chip, { borderColor: card.borderColor }, value === key && { backgroundColor: C.primary, borderColor: C.primary }]}>
      <Text style={{ fontSize: 13, color: value === key ? "#FFFFFF" : ink.color }}>{label}</Text>
    </Pressable>)}
  </View>;

  return <>
    <View style={[s.card, card]}>
      <Text style={[s.title, ink]}>Colours and Fonts</Text>
      <Text style={[s.note, muted]}>Applies to every screen of the mobile app. Others see it after reopening the app twice. Dark mode keeps its own background.</Text>
      {colour("primary", "Buttons and Highlights")}
      {colour("header", "Headers and Headings")}
      {colour("background", "Page Background")}
      <Text style={[s.label, ink]}>Font</Text>
      {choice(FONTS, theme.font, font => setTheme(t => ({ ...t, font })))}
      <Text style={[s.label, ink]}>Text Size</Text>
      {choice(SIZES, theme.textScale, textScale => setTheme(t => ({ ...t, textScale })))}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void saveTheme(theme)} style={[s.button, { backgroundColor: C.primary, opacity: busy ? 0.6 : 1 }]}>
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.buttonText}>Save and Apply</Text>}
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => showDialog("Restore Original Look?", "This puts back PollEye's own colours and font.", [{ text: "Cancel", style: "cancel" }, { text: "Restore", onPress: () => void saveTheme(null) }])} style={[s.button, { borderWidth: 1, borderColor: card.borderColor }]}>
        <Text style={[s.buttonText, ink]}>Restore Original Look</Text>
      </Pressable>
    </View>
    <View style={[s.card, card]}>
      <Text style={[s.title, ink]}>Voter's Guide Videos</Text>
      {videos === null ? <ActivityIndicator color={C.primary} /> : videos.map(video => <View key={video.url} style={s.row}>
        <Text numberOfLines={2} style={[{ flex: 1, fontSize: 13 }, ink]}>{video.title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={"Remove " + video.title} disabled={busy} onPress={() => void saveVideos(videos.filter(v => v.url !== video.url))} style={s.remove}><Feather name="trash-2" size={18} color="#B4303E" /></Pressable>
      </View>)}
      <TextInput value={title} onChangeText={setTitle} maxLength={120} placeholder="Video title" placeholderTextColor="#8793a3" style={input} />
      <TextInput value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} placeholder="YouTube link" placeholderTextColor="#8793a3" style={input} />
      <Pressable accessibilityRole="button" disabled={busy || videos === null || title.trim().length < 2 || !url.trim()} onPress={() => void saveVideos([...(videos ?? []), { title: title.trim(), url: url.trim() }])} style={[s.button, { backgroundColor: C.primary, opacity: busy || title.trim().length < 2 || !url.trim() ? 0.5 : 1 }]}>
        <Text style={s.buttonText}>Add Video</Text>
      </Pressable>
    </View>
  </>;
}

const s = StyleSheet.create({
  card: { ...SHADOW, borderWidth: 1, borderRadius: 14, padding: 16, gap: 12 },
  title: { fontSize: 17, fontFamily: "RobotoBold" },
  label: { fontSize: 13, fontFamily: "RobotoBold" },
  note: { fontSize: 12, lineHeight: 18 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  chip: { minHeight: 40, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 14 },
  button: { minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FFFFFF", fontSize: 14, fontFamily: "RobotoBold" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  remove: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
});
