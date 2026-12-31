import React from "react";
import { StyleSheet, Text as NativeText, TextInput as NativeTextInput } from "react-native";

// Every screen takes Text and TextInput from here, so the whole app is in Roboto.
// Headings (16pt and up, or already weighted) use the bold face. The weight is
// reset to normal because Android drops a custom font when asked to embolden it.
export function Text({ style, ...props }: React.ComponentProps<typeof NativeText>) {
  const flat = StyleSheet.flatten(style) ?? {};
  const bold = flat.fontFamily === "RobotoBold" || ["bold", "600", "700", "800", "900"].includes(String(flat.fontWeight)) || (flat.fontSize ?? 14) >= 16;
  const small = flat.fontSize !== undefined && flat.fontSize < 11 ? { fontSize: 11, lineHeight: flat.lineHeight ? Math.max(flat.lineHeight, 15) : undefined } : null;
  return <NativeText {...props} style={[style, small, { fontFamily: bold ? "RobotoBold" : "Roboto", fontWeight: "normal" }]} />;
}

export function TextInput({ style, ...props }: React.ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput {...props} style={[style, { fontFamily: "Roboto", fontWeight: "normal" }]} />;
}
