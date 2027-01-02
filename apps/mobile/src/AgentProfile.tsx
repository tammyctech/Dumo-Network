import { C } from "./brand";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "./text";
import { Feather } from "@expo/vector-icons";

type Props = { api: string; dark: boolean; token?: string | null; onBack: () => void; onSignOut: () => void };
type Agent = { id: number; full_name: string; email: string; phone_number?: string | null; role: string; is_active: boolean; must_change_password?: boolean };
type Assignment = { election: { id: number; name: string; election_date: string }; polling_unit: { id: number; code: string; name: string; lga: string; ward: string; state?: string } };
type AssignmentsResponse = { assignments?: Assignment[]; active_election?: { id: number; name: string; election_date: string } | null };

export default function AgentProfile({ api, dark, token, onBack, onSignOut }: Props) {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [activeElection, setActiveElection] = useState<AssignmentsResponse["active_election"]>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const colors = dark
    ? { page: "#0b1220", card: "#172235", border: "#29384d", text: "#edf3fa", muted: "#aab8ca", soft: "#1c3b32" }
    : { page: C.background, card: "#ffffff", border: "#dce8df", text: C.header, muted: "#5F6B66", soft: "#e7f5ec" };
  const headers = token ? { Authorization: "Bearer " + token } : undefined;

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [profileResponse, assignmentResponse] = await Promise.all([
        fetch(api + "/api/auth/me", { credentials: "include", headers }),
        fetch(api + "/api/agent/assignments", { credentials: "include", headers }),
      ]);
      if (!profileResponse.ok) throw new Error(profileResponse.status === 401 ? "Your session has expired. Please sign in again." : "Unable to load your agent profile.");
      const profile = await profileResponse.json() as Agent;
      if (profile.role !== "agent") throw new Error("This mobile workspace is for agent accounts.");
      setAgent(profile);
      if (assignmentResponse.ok) {
        const data = await assignmentResponse.json() as AssignmentsResponse;
        setAssignments(data.assignments || []);
        setActiveElection(data.active_election || null);
      } else {
        setAssignments([]);
        setActiveElection(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your agent details. Check your connection.");
    } finally { setLoading(false); }
  }, [api, token]);

  useEffect(() => { void load(); }, [load]);

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try { await fetch(api + "/api/auth/logout", { method: "POST", credentials: "include", headers }); } catch {}
    onSignOut();
  };

  const uniqueUnits = [...new Map(assignments.map(item => [item.polling_unit.id, item.polling_unit])).values()];
  const unit = uniqueUnits.length === 1 ? uniqueUnits[0] : null;

  const Info = ({ icon, label, value }: { icon: keyof typeof Feather.glyphMap; label: string; value: string }) => (
    <View style={[s.infoRow, { borderBottomColor: colors.border }]}>
      <View style={[s.infoIcon, { backgroundColor: colors.soft }]}><Feather name={icon} size={17} color={C.primary} /></View>
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { color: colors.muted }]}>{label}</Text>
        <Text style={[s.value, { color: colors.text }]}>{value || "Not provided"}</Text>
      </View>
    </View>
  );

  return <ScrollView style={{ flex: 1, backgroundColor: colors.page }} contentContainerStyle={s.page}>
    <View style={[s.heading, !dark && s.headingNavy]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to App" onPress={onBack} style={[s.backButton,{borderColor:colors.border,backgroundColor:colors.card}]}>
        <Feather name="arrow-left" size={19} color={colors.text}/>
        <Text style={[s.backText,{color:colors.text}]}>Back</Text>
      </Pressable>
      <View style={[s.avatar, { backgroundColor: colors.soft }]}><Feather name="user" size={30} color={C.primary} /></View>
      <Text style={[s.title, { color: dark ? colors.text : "#FFFFFF" }]}>Agent Profile</Text>
      <Text style={[s.subtitle, { color: dark ? colors.muted : "#C9D5E3" }]}>Your PollEye account and assigned polling location.</Text>
    </View>
    {loading ? <View style={s.loading}><ActivityIndicator size="large" color={C.primary} /><Text style={{ color: colors.muted, marginTop: 10 }}>Loading your agent details…</Text></View> : error ? <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}><Text style={[s.error, { color: dark ? "#fca5a5" : "#b42318" }]}>{error}</Text><Pressable onPress={() => void load()} style={s.retry}><Feather name="refresh-cw" size={16} color={C.primary}/><Text style={s.retryText}>Try Again</Text></Pressable></View> : <>
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={s.cardHeading}><Text style={[s.cardTitle, { color: colors.text }]}>Personal Details</Text><View style={s.status}><View style={s.statusDot}/><Text style={s.statusText}>{agent?.is_active ? "Active Account" : "Inactive Account"}</Text></View></View>
        <Info icon="user" label="Full Name" value={agent?.full_name || ""}/>
        <Info icon="mail" label="Email Address" value={agent?.email || ""}/>
        <Info icon="phone" label="Phone Number" value={agent?.phone_number || ""}/>
        <Info icon="shield" label="Account Type" value="Polling Unit Agent"/>
        <Info icon="hash" label="Agent ID" value={agent ? String(agent.id) : ""}/>
      </View>
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[s.cardTitle, { color: colors.text }]}>Polling Unit Assignment</Text>
        {unit ? <>
          <Info icon="map-pin" label="Polling Unit" value={unit.name}/>
          <Info icon="hash" label="PU Code" value={unit.code}/>
          <Info icon="map" label="Ward" value={unit.ward}/>
          <Info icon="map" label="Local Government" value={unit.lga}/>
          <Info icon="flag" label="State" value={unit.state || "Rivers"}/>
        </> : <Text style={[s.empty, { color: colors.muted }]}>{uniqueUnits.length > 1 ? "More than one polling unit is linked to this account. Please contact an administrator to confirm your assignment." : "No polling unit has been assigned to this account yet. Please contact an administrator."}</Text>}
        <View style={[s.electionBox, { backgroundColor: colors.soft }]}>
          <Feather name="calendar" size={17} color={C.primary}/>
          <View style={{ flex: 1 }}>
            <Text style={[s.label, { color: colors.muted }]}>Active Election</Text>
            <Text style={[s.electionName, { color: colors.text }]}>{activeElection?.name || "No active election"}</Text>
          </View>
        </View>
      </View>
      {agent?.must_change_password ? <View style={s.notice}><Feather name="alert-circle" size={18} color="#9a6700"/><Text style={s.noticeText}>Your account requires a password update. Please contact your administrator for the approved password-change process.</Text></View> : null}
    </>}
    <Pressable disabled={signingOut} onPress={() => void signOut()} style={[s.signOut, signingOut && { opacity: 0.6 }]}>
      {signingOut ? <ActivityIndicator color="#fff"/> : <><Feather name="log-out" size={18} color="#fff"/><Text style={s.signOutText}>Sign Out</Text></>}
    </Pressable>
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 36, gap: 14 },
  heading: { alignItems: "center", paddingVertical: 16 },
  headingNavy: { backgroundColor: C.header, borderRadius: 20, paddingHorizontal: 16 },
  backButton: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 8 },
  backText: { fontSize: 13, fontFamily: "RobotoBold" },
  avatar: { width: 66, height: 66, borderRadius: 23, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  title: { fontSize: 24, fontFamily: "RobotoBold" },
  subtitle: { fontSize: 13, textAlign: "center", marginTop: 6, lineHeight: 19 },
  loading: { minHeight: 180, alignItems: "center", justifyContent: "center" },
  card: { borderWidth: 1, borderRadius: 18, padding: 16 },
  cardHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 },
  cardTitle: { fontSize: 16, fontFamily: "RobotoBold", marginBottom: 8 },
  status: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#e8f6ee", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.primary },
  statusText: { color: "#087443", fontSize: 10, fontFamily: "RobotoBold" },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  infoIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 11, marginBottom: 3 },
  value: { fontSize: 14, fontFamily: "RobotoBold" },
  electionBox: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, marginTop: 12 },
  electionName: { fontSize: 13, fontFamily: "RobotoBold", marginTop: 2 },
  empty: { fontSize: 13, lineHeight: 20, paddingVertical: 8 },
  error: { fontSize: 13, lineHeight: 20 },
  retry: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 14 },
  retryText: { color: C.primary, fontFamily: "RobotoBold" },
  notice: { flexDirection: "row", gap: 10, backgroundColor: "#fff7df", padding: 13, borderRadius: 12 },
  noticeText: { flex: 1, color: "#775500", fontSize: 12, lineHeight: 18 },
  signOut: { backgroundColor: C.primary, borderRadius: 13, minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 },
  signOutText: { color: "#fff", fontSize: 14, fontFamily: "RobotoBold" },
});
