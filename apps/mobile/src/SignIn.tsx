import { C } from "./brand";
import React, { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./text";

type Session = { access_token: string; refresh_token: string; token_type?: string };
type Props = { api: string; dark: boolean; onSignedIn: (session: Session) => void };

async function problem(response: Response, fallback: string) {
  try {
    const body = await response.json();
    if (typeof body.detail === "string") return body.detail;
  } catch { /* keep the safe default */ }
  return fallback;
}

// Signs in against the same API as the website. The session cookie it returns is
// shared with the in-app dashboard, so no second sign-in is needed there.
export default function SignIn({ api, dark, onSignedIn }: Props) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState("");

  const sendReset = async () => {
    if (!email.trim()) { setError("Enter your email address."); return; }
    setBusy(true); setError(""); setSent("");
    try {
      const response = await fetch(api + "/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim() }) });
      if (!response.ok) throw new Error(await problem(response, "Enter a valid email address."));
      setSent((await response.json()).message);
    } catch (caught) {
      setError(caught instanceof TypeError ? "Could not reach PollEye. Check your internet connection." : caught instanceof Error ? caught.message : "Unable to send the link.");
    } finally { setBusy(false); }
  };

  const submit = async () => {
    if (busy) return;
    if (challenge ? !code.trim() : !identifier.trim() || !password) {
      setError(challenge ? "Enter your verification code." : "Enter your email or phone number and your password.");
      return;
    }
    setBusy(true); setError("");
    try {
      let session: Session;
      if (challenge) {
        const response = await fetch(api + "/api/auth/mfa/verify", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ challenge_token: challenge, code: code.trim() }) });
        if (!response.ok) throw new Error(await problem(response, "Invalid authenticator or recovery code."));
        session = await response.json() as Session;
      } else {
        const body = `username=${encodeURIComponent(identifier.trim())}&password=${encodeURIComponent(password)}`;
        const response = await fetch(api + "/api/auth/login", { method: "POST", credentials: "include", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
        if (!response.ok) throw new Error(await problem(response, "Invalid email/phone number or password."));
        const data = await response.json();
        if (data.mfa_required && data.challenge_token) { setChallenge(data.challenge_token); return; }
        session = data as Session;
      }
      setPassword("");
      onSignedIn(session);
    } catch (caught) {
      setError(caught instanceof TypeError ? "Could not reach PollEye. Check your internet connection." : caught instanceof Error ? caught.message : "Unable to sign in.");
    } finally { setBusy(false); }
  };

  const text = dark ? { color: "#edf3fa" } : null;
  const input = [s.input, dark && s.inputDark];
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <View style={[s.card, dark && s.cardDark]}>
        <Text style={s.eyebrow}>AUTHORISED ACCESS</Text>
        <Text style={[s.title, text]}>Sign in to PollEye</Text>
        <Text style={s.copy}>Enter your account details to access the monitoring workspace.</Text>
        {error ? <View style={s.error}><Text style={s.errorText}>{error}</Text></View> : null}
        {forgot ? <>
          {sent ? <Text style={[s.copy, text]}>{sent}</Text> : null}
          <Text style={[s.label, text]}>Email Address</Text>
          <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" style={input} placeholder="Enter your email" placeholderTextColor="#8895a8" />
        </> : challenge ? <>
          <Text style={[s.label, text]}>Verification Code</Text>
          <TextInput value={code} onChangeText={setCode} autoFocus autoCapitalize="none" style={input} placeholder="Authenticator or Recovery Code" placeholderTextColor="#8895a8" onSubmitEditing={() => void submit()} />
        </> : <>
          <Text style={[s.label, text]}>Email Address or Phone Number</Text>
          <TextInput value={identifier} onChangeText={setIdentifier} autoCapitalize="none" autoCorrect={false} autoComplete="username" style={input} placeholder="Enter your email or phone number" placeholderTextColor="#8895a8" />
          <Text style={[s.label, text]}>Password</Text>
          <View>
            <TextInput value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoComplete="password" style={input} placeholder="Enter your password" placeholderTextColor="#8895a8" onSubmitEditing={() => void submit()} />
            <Pressable accessibilityLabel={show ? "Hide Password" : "Show Password"} onPress={() => setShow(v => !v)} style={s.show}><Text style={s.link}>{show ? "Hide" : "Show"}</Text></Pressable>
          </View>
        </>}
        <Pressable disabled={busy} onPress={() => void (forgot ? sendReset() : submit())} style={[s.button, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>{forgot ? "Send Reset Link" : challenge ? "Verify" : "Sign In"}</Text>}
        </Pressable>
        <Pressable onPress={() => { setError(""); setSent(""); if (challenge) { setChallenge(""); setCode(""); } else setForgot(v => !v); }} style={s.secondary}>
          <Text style={s.link}>{challenge || forgot ? "Back to Sign In" : "Forgot Password?"}</Text>
        </Pressable>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const s = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", padding: 18 },
  card: { backgroundColor: "#fff", borderRadius: 20, padding: 22, borderWidth: 1, borderColor: "#e2e8f0" },
  cardDark: { backgroundColor: "#172235", borderColor: "#29384d" },
  eyebrow: { fontSize: 11, fontWeight: "700", letterSpacing: 1.5, color: "#728096" },
  title: { marginTop: 8, fontSize: 26, fontFamily: "RobotoBold", fontWeight: "700", color: C.header },
  copy: { marginTop: 6, fontSize: 13, lineHeight: 20, color: "#728096" },
  error: { marginTop: 14, padding: 12, borderRadius: 10, backgroundColor: "#fff1f2", borderWidth: 1, borderColor: "#fecdd3" },
  errorText: { color: "#9f1239", fontSize: 13 },
  label: { marginTop: 16, marginBottom: 6, fontSize: 13, fontWeight: "700", color: "#334155" },
  input: { height: 50, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, paddingHorizontal: 14, color: C.header, backgroundColor: "#fff" },
  inputDark: { backgroundColor: "#0b1220", borderColor: "#29384d", color: "#edf3fa" },
  show: { position: "absolute", right: 0, top: 0, height: 50, paddingHorizontal: 14, justifyContent: "center" },
  button: { marginTop: 22, height: 50, borderRadius: 10, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  secondary: { marginTop: 8, height: 44, alignItems: "center", justifyContent: "center" },
  link: { color: C.primary, fontWeight: "700" },
});
