import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

// Installs made before location support was added do not contain the native
// module, so it is only loaded when the app really has it.
export const locationAvailable = () => Platform.OS === "web" || requireOptionalNativeModule("ExpoLocation") != null;

export async function currentPosition() {
  const Location = require("expo-location") as typeof import("expo-location");
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error("Location permission was denied. Allow it and try again, or choose manually.");
  const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy ?? 100 };
}
