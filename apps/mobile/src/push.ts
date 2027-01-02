import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const INEC_ALERTS_KEY = "polleye.inec-alerts.v1";

const PROJECT_ID = "a3d9c38f-6bd2-4fc5-8135-67abb2c9fa9a";

// Older installed APKs do not contain the notifications module, yet receive the
// same in-app updates. Only load the library when the phone actually has it.
function load(): typeof import("expo-notifications") | null {
  if (!requireOptionalNativeModule("ExpoPushTokenManager")) return null;
  return require("expo-notifications") as typeof import("expo-notifications");
}

let registered = "";
let pending: Promise<boolean> | null = null;

// Resolves true once the server knows where to push for this phone.
export async function registerForPush(api: string, deviceId: string, pollingUnitId?: number): Promise<boolean> {
  while (pending) await pending;
  pending = register(api, deviceId, pollingUnitId);
  try { return await pending; } finally { pending = null; }
}

async function register(api: string, deviceId: string, pollingUnitId?: number): Promise<boolean> {
  try {
    const inecAlerts = (await AsyncStorage.getItem(INEC_ALERTS_KEY)) !== "off";
    const chat = { enabled: true, unit: "all", ward: "all", everyone: "all", quiet: true,
      ...JSON.parse((await AsyncStorage.getItem("polleye.community.chat-notifications.v1")) || "{}") };
    // The ward choice covers the LGA room too. "Replies only" sends no room messages.
    // Without a polling unit there is only the Everyone room.
    const chatRooms = !chat.enabled ? "" : [chat.everyone === "all" && "everyone", !!pollingUnitId && chat.ward === "all" && "lga,ward", !!pollingUnitId && chat.unit === "all" && "unit"].filter(Boolean).join(",");
    const key = [deviceId, pollingUnitId ?? "", inecAlerts, chatRooms, chat.quiet].join(":");
    if (registered === key) return true;
    const Notifications = load();
    if (!Notifications) return false;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    // Android 13+ shows the permission prompt only once a channel exists.
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "PollEye alerts", importance: Notifications.AndroidImportance.HIGH });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) return false;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: PROJECT_ID })).data;
    const response = await fetch(api + "/api/notifications/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_id: deviceId, token, polling_unit_id: pollingUnitId ?? null, inec_alerts: inecAlerts, chat_rooms: chatRooms, chat_quiet: chat.quiet }),
    });
    if (response.ok) registered = key;
    return response.ok;
  } catch {
    // No network, or Firebase is not set up for this build. Try again later.
    return false;
  }
}

// Turns administrator alerts on or off for this phone.
export async function setAdminAlerts(api: string, deviceId: string, token: string, on: boolean) {
  try {
    await fetch(api + "/api/notifications/devices/" + encodeURIComponent(deviceId) + "/admin", {
      method: on ? "PUT" : "DELETE", headers: { Authorization: "Bearer " + token },
    });
  } catch { /* Retried the next time the sign-in is renewed. */ }
}

// While an agent is signed in, chat replies from the admin reach this phone.
export async function setAgentAlerts(api: string, deviceId: string, token: string, on: boolean) {
  try {
    await fetch(api + "/api/notifications/devices/" + encodeURIComponent(deviceId) + "/agent", {
      method: on ? "PUT" : "DELETE", headers: { Authorization: "Bearer " + token },
    });
  } catch { /* Retried the next time the sign-in is renewed. */ }
}

export type PushPermission = "granted" | "ask" | "blocked" | "unsupported";

export async function pushPermission(): Promise<PushPermission> {
  const Notifications = load();
  if (!Notifications) return "unsupported";
  const permission = await Notifications.getPermissionsAsync();
  return permission.granted ? "granted" : permission.canAskAgain ? "ask" : "blocked";
}

export function onPushTap(open: (data: Record<string, string | undefined>) => void) {
  const subscription = load()?.addNotificationResponseReceivedListener(response =>
    open((response.notification.request.content.data ?? {}) as Record<string, string | undefined>));
  return () => subscription?.remove();
}
