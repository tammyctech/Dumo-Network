import React, { useEffect, useState } from "react";
import { Image, Linking, Modal, Pressable, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { C, SHADOW } from "./brand";
import VotingScene from "./VotingScene";

type Video = { title: string; url: string };
const videoId = (url: string) => url.match(/(?:v=|shorts\/|youtu\.be\/)([\w-]{11})/)?.[1] ?? "";

const SECTIONS: { title: string; items: string[] }[] = [
  { title: "Before Election Day", items: ["Collect your Permanent Voter's Card (PVC)", "Find and save your polling unit in PollEye", "Know the route to your polling unit", "Save emergency numbers and charge your phone"] },
  { title: "Election Day", items: ["Bring your PVC", "Vote at your own polling unit", "Keep your vote secret", "Stay calm and watch the count"] },
  { title: "After Counting", items: ["Officials post the result sheet at the unit", "Take a clear photo of the whole sheet", "Check each number, then send it in PollEye", "Results in PollEye are unofficial; only INEC declares winners"] },
  { title: "Your Safety", items: ["Do not argue or put yourself at risk to get a photo", "In an emergency, call 112"] },
  { title: "Your Privacy", items: ["You can view results without signing up", "Your location is used to find polling units near you", "Others see the chat name you use in Community"] },
];

export default function VoterGuide({ api, dark, visible, onClose }: { api: string; dark: boolean; visible: boolean; onClose: () => void }) {
  const [videos, setVideos] = useState<Video[]>([]);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    fetch(api + "/api/app-config")
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(data => { if (active) setVideos(data.videos ?? []); })
      .catch(() => {});
    return () => { active = false; };
  }, [api, visible]);

  const page = dark ? "#0b1220" : C.background;
  const card = { backgroundColor: dark ? "#172235" : "#FFFFFF", borderColor: dark ? "#29384d" : "#E6EBEF" };
  const ink = { color: dark ? "#edf3fa" : C.header };
  const muted = { color: dark ? "#aab8ca" : "#5B6B73" };

  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: page }}>
      <StatusBar barStyle="light-content" />
      <View style={[s.head, { backgroundColor: dark ? page : C.header }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={s.back}>
          <Feather name="chevron-left" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={s.heading}>Voter's Guide</Text>
      </View>
      <ScrollView contentContainerStyle={s.list}>
        {visible ? <View style={[s.card, card]}>
          <Text style={[s.title, ink]}>At the Polling Unit</Text>
          <VotingScene dark={dark} />
        </View> : null}
        {videos.length ? <View style={[s.card, card]}>
          <Text style={[s.title, ink]}>Watch and Learn</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {videos.map(video => <Pressable key={video.url} accessibilityRole="link" accessibilityLabel={"Watch " + video.title} onPress={() => void Linking.openURL(video.url)} style={s.video}>
              <View>
                <Image source={{ uri: "https://img.youtube.com/vi/" + videoId(video.url) + "/hqdefault.jpg" }} style={s.thumb} />
                <View style={s.play}><Feather name="play" size={20} color={C.primary} /></View>
              </View>
              <Text numberOfLines={2} style={[s.videoTitle, ink]}>{video.title}</Text>
            </Pressable>)}
          </ScrollView>
        </View> : null}
        {SECTIONS.map(section => <View key={section.title} style={[s.card, card]}>
          <Text style={[s.title, ink]}>{section.title}</Text>
          {section.items.map(item => <View key={item} style={s.item}>
            <View style={[s.dot, { backgroundColor: C.primary }]} />
            <Text style={[s.body, ink]}>{item}</Text>
          </View>)}
        </View>)}
        <View style={[s.card, card]}>
          <Text style={[s.title, ink]}>About PollEye</Text>
          <Text style={[s.body, muted]}>PollEye is not INEC and does not declare election winners.</Text>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL("https://dumo-network.vercel.app/privacy")} style={{ paddingVertical: 10 }}>
            <Text style={[s.body, { color: C.primary, fontFamily: "RobotoBold" }]}>Privacy Policy</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  head: { paddingTop: (StatusBar.currentHeight ?? 20) + 8, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
  back: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, borderColor: "#33476b", alignItems: "center", justifyContent: "center" },
  heading: { flex: 1, color: "#FFFFFF", fontSize: 19, fontFamily: "RobotoBold" },
  list: { padding: 16, paddingBottom: 32, gap: 12 },
  card: { ...SHADOW, borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  title: { fontSize: 16, fontFamily: "RobotoBold" },
  item: { flexDirection: "row", gap: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 7 },
  body: { flex: 1, fontSize: 14, lineHeight: 21 },
  video: { width: 150, gap: 7 },
  thumb: { width: 150, height: 110, borderRadius: 12, backgroundColor: "#cbd5e1" },
  play: { position: "absolute", top: 35, left: 55, width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  videoTitle: { fontSize: 12, lineHeight: 17, fontFamily: "RobotoBold" },
});
