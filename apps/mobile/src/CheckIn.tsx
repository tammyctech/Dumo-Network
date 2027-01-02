import React, { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { Feather } from "@expo/vector-icons";
import { C } from "./brand";
import { Text } from "./text";
import { currentPosition, locationAvailable } from "./location";

const away = (metres: number) => metres < 1000 ? metres + " m" : (metres / 1000).toFixed(1) + " km";

export default function CheckIn({ api, token }: { api: string; token?: string | null }) {
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [where, setWhere] = useState("");
  const call = async (method: "GET" | "POST", position?: object) => {
    const response = await fetch(api + "/api/agent/check-in", { method, credentials: "include", headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(position ? { "Content-Type": "application/json" } : {}) }, body: position ? JSON.stringify(position) : undefined });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Check-in failed.");
    setAt(body.checked_in_at);
    setWhere(!body.checked_in_at ? "" : body.location === "at_unit" ? "At your polling unit" : body.location === "away" ? "About " + away(body.distance_m) + " from your polling unit" : "Location not confirmed");
  };
  useEffect(() => { void call("GET").catch(() => {}); }, [api, token]);
  const press = async () => {
    setBusy(true); setError("");
    try {
      // A refused or slow GPS never stops the check-in.
      let position: object | undefined;
      if (locationAvailable()) {
        try { position = await Promise.race([currentPosition(), new Promise<undefined>(resolve => setTimeout(resolve, 15000))]); } catch {}
      }
      await call("POST", position);
    } catch (caught) { setError(caught instanceof Error && caught.message !== "Network request failed" ? caught.message : "No network. Try again."); }
    finally { setBusy(false); }
  };
  return <>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void press()} style={{ minHeight: 52, borderRadius: 14, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: at ? "#E7F3F1" : C.primary, opacity: busy ? 0.6 : 1 }}>
      <Feather name={at ? "check-circle" : "map-pin"} size={18} color={at ? C.primary : "#FFFFFF"} />
      <Text style={{ fontWeight: "700", fontSize: 14, color: at ? C.primary : "#FFFFFF" }}>{busy ? "Checking Your Location…" : at ? "Checked in at " + new Date(at).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" }) + " · Check Again" : "I’m at My Polling Unit"}</Text>
    </Pressable>
    <Text style={{ color: "#64748b", fontSize: 12, textAlign: "center" }}>{where || "Your location is checked once, when you tap. Only the distance from your unit is saved."}</Text>
    {error ? <Text style={{ color: "#B4303E", fontSize: 12 }}>{error}</Text> : null}
  </>;
}
