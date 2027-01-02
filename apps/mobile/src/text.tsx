import React from "react";
import { StyleSheet, Text as NativeText, TextInput as NativeTextInput } from "react-native";
import { C } from "./brand";

// Every screen takes Text and TextInput from here, so the font and text size chosen
// by the administrator apply everywhere. The app starts out in Roboto.
// Headings (16pt and up, or already weighted) use the bold face. For Roboto the
// weight is reset to normal because Android drops a custom font when asked to embolden it.
const FAMILIES = { system: "sans-serif", serif: "serif", condensed: "sans-serif-condensed" } as const;
const face = (bold: boolean) => C.font === "roboto"
  ? { fontFamily: bold ? "RobotoBold" : "Roboto", fontWeight: "normal" as const }
  : { fontFamily: FAMILIES[C.font], fontWeight: bold ? "bold" as const : "normal" as const };
const scaled = (size?: number, line?: number) => C.textScale === 1 ? null
  : { fontSize: (size ?? 14) * C.textScale, ...(line ? { lineHeight: line * C.textScale } : null) };

export function Text({ style, ...props }: React.ComponentProps<typeof NativeText>) {
  const flat = StyleSheet.flatten(style) ?? {};
  const bold = flat.fontFamily === "RobotoBold" || ["bold", "600", "700", "800", "900"].includes(String(flat.fontWeight)) || (flat.fontSize ?? 14) >= 16;
  const small = flat.fontSize !== undefined && flat.fontSize < 11 ? { fontSize: 11, lineHeight: flat.lineHeight ? Math.max(flat.lineHeight, 15) : undefined } : null;
  return <NativeText {...props} style={[style, small, scaled(small?.fontSize ?? flat.fontSize, small?.lineHeight ?? flat.lineHeight), face(bold)]} />;
}

export function TextInput({ style, ...props }: React.ComponentProps<typeof NativeTextInput>) {
  const flat = StyleSheet.flatten(style) ?? {};
  return <NativeTextInput {...props} style={[style, scaled(flat.fontSize, flat.lineHeight), face(false)]} />;
}
