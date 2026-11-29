/**
 * VoxVault Holo-Arena palette — inspired by graded TCG slabs,
 * gaming arenas, and Solana Mobile dark interfaces.
 */
export const colors = {
  background: "#0B0D18",
  surface: "#14182B",
  surfaceRaised: "#1C223D",
  border: "#2A3356",
  borderStrong: "#3B4778",
  text: "#F8FAFC",
  muted: "#9BA7C4",
  faint: "#6B7898",

  // Primary Collector / Trophy Gold (Pokémon / Championship vibe)
  accent: "#FFCB32",
  accentSoft: "rgba(255, 203, 50, 0.14)",
  accentText: "#1A1302",

  // Secondary Electric Gaming Violet & Holo Cyan
  violet: "#8B5CF6",
  violetSoft: "rgba(139, 92, 246, 0.18)",
  cyan: "#22D3EE",
  cyanSoft: "rgba(34, 211, 238, 0.14)",

  // Semantic deal & alert tones
  success: "#22C55E",
  successSoft: "rgba(34, 197, 94, 0.16)",
  warning: "#F59E0B",
  warningSoft: "rgba(245, 158, 11, 0.16)",
  danger: "#F43F5E",
  dangerSoft: "rgba(244, 63, 94, 0.16)",
} as const;

export const gradients = {
  heroCard: ["#1E1B4B", "#14182B"] as const,
  voiceOrb: ["#8B5CF6", "#6366F1"] as const,
  voiceOrbActive: ["#F43F5E", "#E11D48"] as const,
  goldAction: ["#FFCB32", "#F59E0B"] as const,
  dealHighlight: ["#132A2E", "#14182B"] as const,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 26,
  xxl: 36,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 28, fontWeight: "800" as const, letterSpacing: -0.5 },
  title: { fontSize: 21, fontWeight: "800" as const, letterSpacing: -0.3 },
  heading: { fontSize: 16, fontWeight: "700" as const },
  body: { fontSize: 14, fontWeight: "500" as const },
  label: { fontSize: 11, fontWeight: "800" as const, letterSpacing: 0.7 },
  small: { fontSize: 12, fontWeight: "500" as const },
} as const;

export const shadows = {
  card: {
    shadowColor: "#000",
    shadowOpacity: 0.42,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  glow: {
    shadowColor: "#8B5CF6",
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
} as const;
