import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { C } from "./brand";
import { Text, TextInput } from "./text";

type Props = { api: string; dark: boolean; token: string; email: string; onDone: () => void };

// Shown while an account is still on a temporary password.
export default function FirstLogin({ api, dark, token, email: saved, onDone }: Props) {
  // Imported agents without an email carry a system placeholder, so ask them for a real one.
  const [email, setEmail] = useState(/(@dumo-network\.vercel\.app|\.invalid)$/i.test(saved) ? "" : saved);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    if (!email.trim()) { setError("Enter your email address."); return; }
    if (password.length < 8) { setError("Use at least 8 characters."); return; }
    if (password !== confirmation) { setError("The passwords do not match."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(api + "/api/auth/change-password", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), new_password: password, confirm_password: confirmation }) });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.detail === "string" ? body.detail : "Check your email address and try again.");
      }
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to change password.");
    } finally { setBusy(false); }
  };
  const ink = { color: dark ? "#edf3fa" : "#334155" };
  const input = { height: 50, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, paddingHorizontal: 14, marginTop: 6, marginBottom: 14, color: ink.color };
  return <ScrollView contentContainerStyle={{ padding: 22 }} keyboardShouldPersistTaps="handled">
    <Text style={[ink, { fontSize: 24, fontWeight: "700" }]}>Set your password</Text>
    <Text style={[ink, { marginVertical: 12 }]}>Change your temporary password to continue.</Text>
    {error ? <Text style={{ color: "#e11d48", marginBottom: 12 }}>{error}</Text> : null}
    <Text style={ink}>Email Address</Text>
    <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" style={input} />
    <Text style={ink}>New Password</Text>
    <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" style={input} />
    <Text style={ink}>Confirm New Password</Text>
    <TextInput value={confirmation} onChangeText={setConfirmation} secureTextEntry autoCapitalize="none" style={input} />
    <View><Pressable disabled={busy} onPress={() => void submit()} style={{ height: 50, borderRadius: 10, backgroundColor: C.primary, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : 1 }}><Text style={{ color: "#fff", fontWeight: "800" }}>Save Password</Text></Pressable></View>
  </ScrollView>;
}
