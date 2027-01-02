import React, { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { Feather } from "@expo/vector-icons";
import { C } from "./brand";
import { Text } from "./text";

export default function CheckIn({ api, token }: { api: string; token?: string | null }) {
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const call = async (method: "GET" | "POST") => {
    const response = await fetch(api + "/api/agent/check-in", { method, credentials: "include", headers: token ? { Authorization: "Bearer " + token } : undefined });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Check-in failed.");
    setAt(body.checked_in_at);
  };
  useEffect(() => { void call("GET").catch(() => {}); }, [api, token]);
  const press = async () => {
    setBusy(true); setError("");
    try { await call("POST"); } catch (caught) { setError(caught instanceof Error && caught.message !== "Network request failed" ? caught.message : "No network. Try again."); }
    finally { setBusy(false); }
  };
  return <>
    <Pressable accessibilityRole="button" disabled={busy || !!at} onPress={() => void press()} style={{ minHeight: 52, borderRadius: 14, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: at ? "#E7F3F1" : C.primary, opacity: busy ? 0.6 : 1 }}>
      <Feather name={at ? "check-circle" : "map-pin"} size={18} color={at ? C.primary : "#FFFFFF"} />
      <Text style={{ fontWeight: "700", fontSize: 14, color: at ? C.primary : "#FFFFFF" }}>{at ? "Checked in at " + new Date(at).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" }) : "I’m at My Polling Unit"}</Text>
    </Pressable>
    {error ? <Text style={{ color: "#B4303E", fontSize: 12 }}>{error}</Text> : null}
  </>;
}
