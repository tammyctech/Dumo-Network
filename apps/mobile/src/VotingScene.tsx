import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { Text } from "./text";
import { C } from "./brand";
import { sceneHtml } from "./votingSceneArt";

// An animated walk through a polling centre. The drawings are in votingSceneArt.
const STAGES = [
  { title: "Join the Queue", note: "Go to your own polling unit and wait your turn." },
  { title: "Get Accredited", note: "Show your PVC. The officer checks you with the BVAS machine." },
  { title: "Vote in Private", note: "Mark your ballot where no one can see your choice." },
  { title: "Cast Your Ballot", note: "Drop your folded ballot into the ballot box." },
  { title: "Watch the Count", note: "Stay calm and watch. Then look for the posted result sheet." },
  { title: "Snap and Upload", note: "Take a clear photo of the result sheet and send it on PollEye." },
];

export default function VotingScene({ dark }: { dark: boolean }) {
  const [stage, setStage] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {}); }, []);
  // With motion reduced, people move between the steps themselves.
  useEffect(() => {
    if (still) return;
    const next = setTimeout(() => setStage(n => (n + 1) % STAGES.length), 4500);
    return () => clearTimeout(next);
  }, [stage, still]);

  const ink = dark ? "#edf3fa" : C.header;
  return <View accessible accessibilityLabel={STAGES[stage].title + ". " + STAGES[stage].note} style={{ gap: 10 }}>
    {/* Touches pass through, so the guide still scrolls over the drawing. */}
    <View pointerEvents="none" style={[s.frame, { backgroundColor: dark ? "#16233b" : "#bfe6ff" }]}>
      <WebView source={{ html: sceneHtml(stage, dark, C.primary) }} originWhitelist={["*"]} scrollEnabled={false} javaScriptEnabled={false} style={s.web} />
    </View>
    <Text style={[s.title, { color: ink }]}>{stage + 1}. {STAGES[stage].title}</Text>
    <Text style={[s.note, { color: dark ? "#aab8ca" : "#5B6B73" }]}>{STAGES[stage].note}</Text>
    <View style={s.dots}>
      {STAGES.map((item, i) => <Pressable key={item.title} accessibilityRole="button" accessibilityLabel={"Step " + (i + 1) + ": " + item.title} onPress={() => setStage(i)} hitSlop={10}>
        <View style={[s.dot, { backgroundColor: i === stage ? C.primary : (dark ? "#34465f" : "#d8e0e7"), width: i === stage ? 22 : 8 }]} />
      </Pressable>)}
    </View>
  </View>;
}

const s = StyleSheet.create({
  frame: { width: "100%", aspectRatio: 1.6, borderRadius: 16, overflow: "hidden" },
  web: { flex: 1, backgroundColor: "transparent" },
  title: { fontSize: 15, fontFamily: "RobotoBold", textAlign: "center" },
  note: { fontSize: 13, lineHeight: 19, textAlign: "center", minHeight: 38 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 8 },
  dot: { height: 8, borderRadius: 4 },
});
