import React from "react";
import { StyleSheet, Text as NativeText, TextInput as NativeTextInput } from "react-native";
import { C } from "./brand";

// Every screen takes Text and TextInput from here, so the font and text size chosen
// by the administrator apply everywhere. The app starts out in Roboto.
// "RobotoBold" is the heavier face, loaded as Roboto Medium so headings do not shout.
// Headings (16pt and up, or already weighted) use the bold face. For Roboto the
// weight is reset to normal because Android drops a custom font when asked to embolden it.
const FAMILIES = { system: "sans-serif", serif: "serif", condensed: "sans-serif-condensed" } as const;
const face = (bold: boolean) => C.font === "roboto"
  ? { fontFamily: bold ? "RobotoBold" : "Roboto", fontWeight: "normal" as const }
  : { fontFamily: FAMILIES[C.font], fontWeight: bold ? "bold" as const : "normal" as const };
// Small print is hard to read on a phone, so it is drawn a little larger than each screen
// asks for: 1.5pt more up to 12pt, 1pt more below 16pt. Headings stay as they are.
// A size under 11pt counts as 11pt. Text with no size of its own is left to inherit.
const sized = (size?: number, line?: number) => {
  if (size === undefined) return null;
  const from = Math.max(size, 11);
  const next = (from + (from <= 12 ? 1.5 : from < 16 ? 1 : 0)) * C.textScale;
  return { fontSize: next, ...(line ? { lineHeight: Math.round(Math.max(line, size < 11 ? 15 : 0) * next / from) } : null) };
};

export function Text({ style, ...props }: React.ComponentProps<typeof NativeText>) {
  const flat = StyleSheet.flatten(style) ?? {};
  const bold = flat.fontFamily === "RobotoBold" || ["bold", "600", "700", "800", "900"].includes(String(flat.fontWeight)) || (flat.fontSize ?? 14) >= 16;
  return <NativeText {...props} style={[style, sized(flat.fontSize, flat.lineHeight), face(bold)]} />;
}

export function TextInput({ style, ...props }: React.ComponentProps<typeof NativeTextInput>) {
  const flat = StyleSheet.flatten(style) ?? {};
  return <NativeTextInput {...props} style={[style, sized(flat.fontSize ?? 14, flat.lineHeight), face(false)]} />;
}
