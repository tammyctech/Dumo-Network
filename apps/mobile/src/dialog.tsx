import { C } from "./brand";
import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";

// PollEye's own pop-up, used instead of the grey system one. It takes the same
// arguments as Alert.alert and follows the app's light and dark mode.
export type DialogButton = { text?: string; style?: "default" | "cancel" | "destructive"; onPress?: () => void };
type Dialog = { title: string; message?: string; buttons: DialogButton[] };

const queue: Dialog[] = [];
let notify: (() => void) | null = null;

export function showDialog(title: string, message?: string, buttons?: DialogButton[]) {
  queue.push({ title, message, buttons: buttons?.length ? buttons : [{ text: "OK" }] });
  notify?.();
}

export function DialogHost({ dark }: { dark: boolean }) {
  const [current, setCurrent] = useState<Dialog | null>(null);
  useEffect(() => {
    notify = () => setCurrent(queue[0] ?? null);
    notify();
    return () => { notify = null; };
  }, []);
  if (!current) return null;

  const close = (button?: DialogButton) => {
    queue.shift();
    setCurrent(queue[0] ?? null);
    button?.onPress?.();
  };
  const stacked = current.buttons.length > 2;
  const destructive = current.buttons.some(button => button.style === "destructive");

  return <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => close(current.buttons.find(button => button.style === "cancel"))}>
    <View style={s.backdrop}>
      <View accessibilityRole="alert" style={[s.card, dark && s.cardDark]}>
        <View style={[s.icon, { backgroundColor: destructive ? (dark ? "#3a1d24" : "#fdecee") : (dark ? "#183d35" : "#e7f5ec") }]}>
          <Feather name={destructive ? "alert-triangle" : "info"} size={24} color={destructive ? "#B4303E" : C.primary} />
        </View>
        <Text style={[s.title, { color: dark ? "#edf3fa" : C.header }]}>{current.title}</Text>
        {current.message ? <Text style={[s.message, { color: dark ? "#aab8ca" : "#5F6B66" }]}>{current.message}</Text> : null}
        <View style={[s.actions, stacked && { flexDirection: "column" }]}>
          {current.buttons.map((button, index) => {
            const cancel = button.style === "cancel";
            return <Pressable key={index} accessibilityRole="button" onPress={() => close(button)}
              style={({ pressed }) => [s.button, !stacked && { flex: 1 }, cancel ? [s.cancel, dark && s.cancelDark] : { backgroundColor: button.style === "destructive" ? "#B4303E" : C.primary }, pressed && { opacity: 0.75 }]}>
              <Text style={[s.buttonText, { color: cancel ? (dark ? "#c5d3e5" : "#40536b") : "#FFFFFF" }]}>{button.text ?? "OK"}</Text>
            </Pressable>;
          })}
        </View>
      </View>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(8,15,28,0.6)", alignItems: "center", justifyContent: "center", padding: 28 },
  card: { width: "100%", maxWidth: 360, backgroundColor: "#FFFFFF", borderRadius: 22, padding: 22, alignItems: "center", elevation: 12 },
  cardDark: { backgroundColor: "#172235", borderColor: "#29384d", borderWidth: 1 },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  title: { fontSize: 18, textAlign: "center" },
  message: { fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 8 },
  actions: { flexDirection: "row", alignSelf: "stretch", gap: 10, marginTop: 22 },
  button: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 10 },
  cancel: { borderWidth: 1, borderColor: "#d8e0e7", backgroundColor: "transparent" },
  cancelDark: { borderColor: "#34465f" },
  buttonText: { fontSize: 14, fontWeight: "700", textAlign: "center" },
});
