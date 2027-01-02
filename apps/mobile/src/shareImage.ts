// Shares a view as a picture. Older installed apps lack the native parts, so they get false and share text instead.
import { TurboModuleRegistry } from "react-native";
import { requireOptionalNativeModule } from "expo";

export async function shareAsImage(view: unknown, title: string): Promise<boolean> {
  // Check before loading: loading a package whose native part is missing can close the app.
  if (!view || !TurboModuleRegistry.get("RNViewShot") || !requireOptionalNativeModule("ExpoSharing")) return false;
  try {
    const { captureRef } = require("react-native-view-shot");
    const Sharing = require("expo-sharing");
    const uri = await captureRef(view, { format: "png", quality: 1, result: "tmpfile" });
    await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: title });
    return true;
  } catch {
    return false;
  }
}
