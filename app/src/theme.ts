/** Obsidian & Collector Gold palette for VoxVault Deal Desk. */
export const colors = {
  background: "#09090b",
  surface: "#131318",
  surfaceRaised: "#1c1c24",
  border: "#2a2a36",
  text: "#fafafa",
  muted: "#a1a1aa",
  faint: "#71717a",
  accent: "#f5c451",
  accentSoft: "rgba(245, 196, 81, 0.14)",
  accentText: "#171204",
  warning: "#fbbf24",
  warningSoft: "rgba(251, 191, 36, 0.14)",
  danger: "#fb7185",
  dangerSoft: "rgba(251, 113, 133, 0.14)",
  success: "#34d399",
  successSoft: "rgba(52, 211, 153, 0.14)",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 30, fontWeight: "800" as const, letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: "700" as const },
  heading: { fontSize: 17, fontWeight: "700" as const },
  body: { fontSize: 15, fontWeight: "500" as const },
  label: { fontSize: 12, fontWeight: "700" as const, letterSpacing: 0.6 },
  small: { fontSize: 12, fontWeight: "500" as const },
} as const;

export const shadows = {
  card: {
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;
