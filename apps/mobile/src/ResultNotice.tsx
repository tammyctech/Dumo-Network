import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, StatusBar, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { C } from "./brand";
import { pretty } from "./names";
import { Button, Card, PartyLogo, Screen, T, num, theme } from "./ui";

type Notice = {
  election: string; status: string; submitted_at: string; accredited_voters: number; valid_votes: number; rejected_votes: number;
  polling_unit: { code: string; name: string; ward: string; lga: string };
  party_results: { party: string; votes: number }[]; sheets: string[];
};

const when = (value: string) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Sheet({ uri }: { uri: string }) {
  const [ratio, setRatio] = useState(0.75);
  useEffect(() => { Image.getSize(uri, (width, height) => { if (width && height) setRatio(width / height); }, () => {}); }, [uri]);
  return <Image source={{ uri }} resizeMode="contain" style={{ width: "100%", aspectRatio: ratio, borderRadius: 12 }} accessibilityLabel="Uploaded result sheet" />;
}

// What a "result uploaded" notification opens: the figures beside the sheet that was sent.
export default function ResultNotice({ api, dark, link, onClose }: { api: string; dark: boolean; link: string; onClose: () => void }) {
  const t = theme(dark);
  const [data, setData] = useState<Notice | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setData(null); setError("");
    if (!link) return;
    let active = true;
    // The link is "/results?result=12" or "/results?sheet=5".
    fetch(api + "/api/public-result-reports/notice?" + link.split("?")[1])
      .then(async response => {
        if (response.status === 404) throw new Error("This result is no longer available.");
        if (!response.ok) throw new Error("Could not load this result. Check your internet connection.");
        const next = await response.json();
        if (active) setData(next);
      })
      .catch(caught => { if (active) setError(caught instanceof TypeError ? "Could not load this result. Check your internet connection." : caught.message); });
    return () => { active = false; };
  }, [api, link, attempt]);

  if (!link) return null;
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: t.page }}>
      <StatusBar barStyle="light-content" />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12, paddingTop: (StatusBar.currentHeight ?? 20) + 8, backgroundColor: dark ? t.page : C.header }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={{ width: 42, height: 42, borderRadius: 13, borderWidth: 1, borderColor: "#33476b", alignItems: "center", justifyContent: "center" }}>
          <Feather name="chevron-left" size={24} color="#FFFFFF" />
        </Pressable>
        <T t={t} size={19} bold color="#FFFFFF">Uploaded Result</T>
      </View>
      <Screen t={t}>
        {!data && !error && <ActivityIndicator color={t.green} />}
        {!!error && <><T t={t} muted>{error}</T><Button t={t} title="Try Again" onPress={() => setAttempt(value => value + 1)} /></>}
        {data && <>
          <Card t={t}>
            <T t={t} size={12} bold color={t.green}>{data.status.toUpperCase()}</T>
            <T t={t} size={18} bold>{pretty(data.polling_unit.name)}</T>
            <T t={t} size={13} muted>{data.polling_unit.code} · {pretty(data.polling_unit.ward)} · {data.polling_unit.lga}</T>
            <T t={t} size={13} muted>{data.election} · {when(data.submitted_at)}</T>
          </Card>
          <Card t={t}>
            {data.party_results.filter(row => row.votes > 0).map(row => <View key={row.party} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
              <PartyLogo party={row.party} size={32} />
              <View style={{ flex: 1 }}><T t={t} bold>{row.party}</T></View>
              <T t={t} size={16} bold>{num(row.votes)}</T>
            </View>)}
            <View style={{ borderTopWidth: 1, borderTopColor: t.border, marginTop: 6, paddingTop: 10, gap: 6 }}>
              {([["Accredited Voters", data.accredited_voters], ["Valid Votes", data.valid_votes], ["Rejected Votes", data.rejected_votes]] as const).map(([label, value]) =>
                <View key={label} style={{ flexDirection: "row", justifyContent: "space-between" }}><T t={t} muted>{label}</T><T t={t} bold>{num(value)}</T></View>)}
            </View>
          </Card>
          <Card t={t}>
            <T t={t} bold>Result Sheet</T>
            <View style={{ marginTop: 10, gap: 10 }}>
              {data.sheets.map(path => <Sheet key={path} uri={api + path} />)}
              {!data.sheets.length && <><T t={t} muted>The sheet photo has not arrived yet.</T><Button t={t} outline title="Check Again" onPress={() => setAttempt(value => value + 1)} /></>}
            </View>
          </Card>
          <T t={t} size={12} muted style={{ textAlign: "center" }}>Unofficial. Only INEC declares election results.</T>
        </>}
      </Screen>
    </View>
  </Modal>;
}
