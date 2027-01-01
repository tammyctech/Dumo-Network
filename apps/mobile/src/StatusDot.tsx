import React, { useEffect, useRef } from "react";
import { Animated } from "react-native";

export type ServiceStatus = "working" | "slow" | "down" | "unknown";
export const STATUS_COLORS: Record<ServiceStatus, string> = { working: "#0F9D58", slow: "#F5A800", down: "#D32F2F", unknown: "#8A94A6" };

// The worst state wins: down, then slow. Green only when everything is confirmed working.
export const overallStatus = (states: ServiceStatus[]): ServiceStatus =>
  states.includes("down") ? "down" : states.includes("slow") ? "slow" : states.length && states.every(state => state === "working") ? "working" : "unknown";

export default function StatusDot({ status, size }: { status: ServiceStatus; size: number }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const blink = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.2, duration: 1100, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 1100, useNativeDriver: true }),
    ]));
    blink.start();
    return () => blink.stop();
  }, [opacity]);
  return <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: STATUS_COLORS[status] ?? STATUS_COLORS.unknown, opacity }} />;
}
