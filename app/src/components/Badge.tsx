import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing, typography } from "../theme";

type Tone =
  | "ticket"
  | "collectible"
  | "gold"
  | "cyan"
  | "success"
  | "warning"
  | "danger"
  | "muted";

const tones: Record<Tone, { background: string; text: string; border: string }> = {
  ticket: {
    background: colors.cyanSoft,
    text: colors.cyan,
    border: "rgba(34, 211, 238, 0.3)",
  },
  collectible: {
    background: colors.violetSoft,
    text: "#C4B5FD",
    border: "rgba(139, 92, 246, 0.35)",
  },
  gold: {
    background: colors.accentSoft,
    text: colors.accent,
    border: "rgba(255, 203, 50, 0.35)",
  },
  cyan: {
    background: colors.cyanSoft,
    text: colors.cyan,
    border: "rgba(34, 211, 238, 0.3)",
  },
  success: {
    background: colors.successSoft,
    text: colors.success,
    border: "rgba(34, 197, 94, 0.35)",
  },
  warning: {
    background: colors.warningSoft,
    text: colors.warning,
    border: "rgba(245, 158, 11, 0.35)",
  },
  danger: {
    background: colors.dangerSoft,
    text: colors.danger,
    border: "rgba(244, 63, 94, 0.35)",
  },
  muted: {
    background: colors.surfaceRaised,
    text: colors.muted,
    border: colors.border,
  },
};

type Props = {
  label: string;
  tone?: Tone;
};

export function Badge({ label, tone = "muted" }: Props) {
  const palette = tones[tone];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: palette.background, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  label: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 0.5,
  },
});
