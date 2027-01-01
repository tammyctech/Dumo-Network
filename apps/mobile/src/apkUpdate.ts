import { Linking } from "react-native";
import { showDialog } from "./dialog";
import * as Updates from "expo-updates";

const LATEST_RELEASE = "https://dumo-network.vercel.app/app-version.json";
const DOWNLOAD = "https://dumo-network.vercel.app/polleye.apk";

const isNewer = (latest: string, installed: string) => {
  const a = latest.split(".").map(Number), b = installed.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
};

// In-app updates only reach the same app version, so a newer APK must be downloaded.
export async function promptNewApk() {
  const installed = Updates.runtimeVersion;
  if (!installed) return;
  try {
    const response = await fetch(LATEST_RELEASE);
    if (!response.ok) return;
    const latest = /(\d+\.\d+\.\d+)/.exec((await response.json()).name ?? "")?.[1];
    if (!latest || !isNewer(latest, installed)) return;
    showDialog("New Version Available", "Download the new version of PollEye to keep getting updates.", [
      { text: "Later", style: "cancel" },
      { text: "Download", onPress: () => { void Linking.openURL(DOWNLOAD); } },
    ]);
  } catch {}
}
