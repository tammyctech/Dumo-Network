import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { C } from "./brand";

// An animated walk through a polling centre, drawn with plain views so that it
// needs no downloads and reaches installed apps through a normal update.
const STAGES = [
  { title: "Join the Queue", note: "Go to your own polling unit and wait your turn." },
  { title: "Get Accredited", note: "Show your PVC. The officer checks you with the BVAS machine." },
  { title: "Vote in Private", note: "Mark your ballot where no one can see your choice." },
  { title: "Cast Your Ballot", note: "Drop your folded ballot into the ballot box." },
  { title: "Watch the Count", note: "Stay calm and watch. Then look for the posted result sheet." },
];
const WIDTH = 280;
const SHIRTS = ["#2563EB", "#D97706", "#7C3AED", "#DB2777"];

function Person({ x, shirt, style }: { x: number; shirt: string; style?: object }) {
  return <Animated.View style={[{ position: "absolute", left: x, bottom: 22, width: 34, alignItems: "center" }, style]}>
    <View style={s.head} />
    <View style={[s.body, { backgroundColor: shirt }]} />
    <View style={s.legs}><View style={s.leg} /><View style={s.leg} /></View>
  </Animated.View>;
}

export default function VotingScene({ dark }: { dark: boolean }) {
  const [stage, setStage] = useState(0);
  const [still, setStill] = useState(false);
  const loop = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {}); }, []);

  useEffect(() => {
    fade.setValue(still ? 1 : 0);
    loop.setValue(still ? 1 : 0);
    if (still) return;
    const motion = Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.loop(Animated.timing(loop, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.quad), useNativeDriver: true })),
    ]);
    motion.start();
    // With motion reduced, people move between the steps themselves.
    const next = setTimeout(() => setStage(n => (n + 1) % STAGES.length), 4500);
    return () => { motion.stop(); clearTimeout(next); };
  }, [stage, still]);

  const move = (from: number, to: number) => loop.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const bob = loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -6, 0] });

  const scene = () => {
    if (stage === 0) return <>
      <View style={s.building}><Text style={s.sign}>POLLING UNIT</Text><View style={s.door} /></View>
      {SHIRTS.map((shirt, i) => <Person key={shirt} shirt={shirt} x={14 + i * 40} style={{ transform: [{ translateX: move(0, 22) }, { translateY: bob }] }} />)}
    </>;
    if (stage === 1) return <>
      <Person x={190} shirt="#0F766E" />
      <View style={[s.table, { left: 140 }]} />
      <Person x={60} shirt={SHIRTS[0]} />
      <Animated.View style={[s.pvc, { transform: [{ translateX: move(0, 58) }, { translateY: bob }] }]}><Text style={s.pvcText}>PVC</Text></Animated.View>
      <Animated.View style={[s.tick, { opacity: loop.interpolate({ inputRange: [0, 0.6, 0.8, 1], outputRange: [0, 0, 1, 1] }) }]}><Feather name="check" size={20} color="#FFFFFF" /></Animated.View>
    </>;
    if (stage === 2) return <>
      <Person x={123} shirt={SHIRTS[1]} />
      <View style={s.booth}><Feather name="lock" size={22} color="#FFFFFF" /></View>
      <Animated.View style={{ position: "absolute", left: 190, top: 26, transform: [{ translateY: bob }] }}><Feather name="edit-3" size={30} color={C.primary} /></Animated.View>
    </>;
    if (stage === 3) return <>
      <Person x={50} shirt={SHIRTS[2]} />
      <Animated.View style={[s.ballot, { opacity: loop.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }), transform: [{ translateY: move(0, 62) }] }]}><Feather name="check" size={14} color={C.primary} /></Animated.View>
      <View style={s.lid} />
      <View style={s.box}><View style={[s.paper, { transform: [{ rotate: "-12deg" }] }]} /><View style={[s.paper, { transform: [{ rotate: "9deg" }] }]} /></View>
    </>;
    return <>
      <View style={s.sheet}>
        <Text style={s.sheetTitle}>RESULT SHEET</Text>
        {[0, 1, 2, 3].map(i => <Animated.View key={i} style={[s.tally, { width: 78 - i * 12, opacity: loop.interpolate({ inputRange: [0, 0.15 + i * 0.18, 0.25 + i * 0.18, 1], outputRange: [0, 0, 1, 1] }) }]} />)}
      </View>
      <Person x={26} shirt={SHIRTS[3]} style={{ transform: [{ translateY: bob }] }} />
      <Person x={218} shirt={SHIRTS[0]} />
    </>;
  };

  const ink = dark ? "#edf3fa" : C.header;
  return <View accessible accessibilityLabel={STAGES[stage].title + ". " + STAGES[stage].note} style={{ gap: 10 }}>
    <View style={[s.frame, { backgroundColor: dark ? "#1c2b44" : "#E8F4F8" }]}>
      <Animated.View style={[s.canvas, { opacity: fade }]}>{scene()}</Animated.View>
      <View style={[s.ground, { backgroundColor: dark ? "#24403a" : "#CFE8D8" }]} />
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
  frame: { height: 170, borderRadius: 16, overflow: "hidden", alignItems: "center" },
  ground: { position: "absolute", left: 0, right: 0, bottom: 0, height: 24 },
  canvas: { width: WIDTH, height: 170, zIndex: 1 },
  head: { width: 20, height: 20, borderRadius: 10, backgroundColor: "#8D5524" },
  body: { width: 30, height: 34, borderTopLeftRadius: 14, borderTopRightRadius: 14, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, marginTop: 2 },
  legs: { flexDirection: "row", gap: 5 },
  leg: { width: 7, height: 18, borderRadius: 3, backgroundColor: "#334155" },
  building: { position: "absolute", right: 4, bottom: 22, width: 92, height: 108, borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "space-between", paddingTop: 10 },
  sign: { fontSize: 11, color: "#132440", fontFamily: "RobotoBold" },
  door: { width: 38, height: 58, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: "#64748B" },
  table: { position: "absolute", bottom: 22, width: 110, height: 42, borderTopWidth: 8, borderColor: "#92400E", backgroundColor: "#B45309" },
  pvc: { position: "absolute", left: 88, top: 82, width: 36, height: 24, borderRadius: 4, backgroundColor: "#15803D", alignItems: "center", justifyContent: "center" },
  pvcText: { fontSize: 11, color: "#FFFFFF", fontFamily: "RobotoBold" },
  tick: { position: "absolute", left: 192, top: 26, width: 32, height: 32, borderRadius: 16, backgroundColor: "#15803D", alignItems: "center", justifyContent: "center" },
  booth: { position: "absolute", left: 90, bottom: 22, width: 100, height: 58, borderRadius: 8, backgroundColor: "#475569", alignItems: "center", justifyContent: "center" },
  ballot: { position: "absolute", left: 148, top: 20, width: 28, height: 36, borderRadius: 3, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#94A3B8", alignItems: "center", justifyContent: "center" },
  lid: { position: "absolute", left: 114, bottom: 88, width: 96, height: 10, borderRadius: 4, backgroundColor: "#334155", zIndex: 2 },
  box: { position: "absolute", left: 122, bottom: 22, width: 80, height: 68, borderWidth: 3, borderColor: "#334155", backgroundColor: "rgba(148,163,184,0.35)", alignItems: "center", justifyContent: "flex-end", flexDirection: "row", gap: 2, paddingBottom: 4, paddingHorizontal: 8, zIndex: 1 },
  paper: { width: 26, height: 20, backgroundColor: "#FFFFFF" },
  sheet: { position: "absolute", left: 88, top: 20, width: 104, height: 112, borderRadius: 8, backgroundColor: "#FFFFFF", padding: 12, gap: 9 },
  sheetTitle: { fontSize: 11, color: "#132440", fontFamily: "RobotoBold" },
  tally: { height: 8, borderRadius: 4, backgroundColor: "#64748B" },
  title: { fontSize: 15, fontFamily: "RobotoBold", textAlign: "center" },
  note: { fontSize: 13, lineHeight: 19, textAlign: "center", minHeight: 38 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 8 },
  dot: { height: 8, borderRadius: 4 },
});
