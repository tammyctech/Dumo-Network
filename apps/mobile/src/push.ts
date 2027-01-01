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
let busy = false;

export async function registerForPush(api: string, deviceId: string, pollingUnitId?: number) {
  if (busy) return;
  busy = true;
  try {
    const inecAlerts = (await AsyncStorage.getItem(INEC_ALERTS_KEY)) !== "off";
    const key = deviceId + ":" + (pollingUnitId ?? "") + ":" + inecAlerts;
    if (registered === key) return;
    const Notifications = load();
    if (!Notifications) return;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    // Android 13+ shows the permission prompt only once a channel exists.
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "PollEye alerts", importance: Notifications.AndroidImportance.HIGH });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: PROJECT_ID })).data;
    const response = await fetch(api + "/api/notifications/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_id: deviceId, token, polling_unit_id: pollingUnitId ?? null, inec_alerts: inecAlerts }),
    });
    if (response.ok) registered = key;
  } catch {
    // No network, or Firebase is not set up for this build. Try again later.
  } finally {
    busy = false;
  }
}

export function onPushTap(open: () => void) {
  const subscription = load()?.addNotificationResponseReceivedListener(() => open());
  return () => subscription?.remove();
}
