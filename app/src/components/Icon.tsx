import React from "react";
import Svg, { Circle, Line, Path, Polyline, Rect } from "react-native-svg";

export type IconName =
  | "mic"
  | "stop"
  | "flame"
  | "vault"
  | "activity"
  | "settings"
  | "sparkles"
  | "refresh"
  | "bell"
  | "send"
  | "volume"
  | "external"
  | "chevronRight"
  | "trophy"
  | "zap";

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

/**
 * Crisp cross-platform Lucide-style vector icons powered by react-native-svg.
 * Works identically on Android, iOS, and Web without font loading issues.
 */
export function Icon({
  name,
  size = 20,
  color = "#F8FAFC",
  strokeWidth = 2,
}: Props) {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "mic" ? (
        <>
          <Rect x="9" y="2" width="6" height="11" rx="3" {...common} />
          <Path d="M19 10v2a7 7 0 0 1-14 0v-2" {...common} />
          <Line x1="12" y1="19" x2="12" y2="22" {...common} />
          <Line x1="8" y1="22" x2="16" y2="22" {...common} />
        </>
      ) : name === "stop" ? (
        <Rect x="6" y="6" width="12" height="12" rx="2" fill={color} />
      ) : name === "flame" ? (
        <Path
          d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
          {...common}
        />
      ) : name === "vault" ? (
        <>
          <Rect x="3" y="4" width="18" height="16" rx="3" {...common} />
          <Circle cx="12" cy="12" r="3" {...common} />
          <Line x1="12" y1="9" x2="12" y2="7" {...common} />
          <Line x1="12" y1="17" x2="12" y2="15" {...common} />
          <Line x1="9" y1="12" x2="7" y2="12" {...common} />
          <Line x1="17" y1="12" x2="15" y2="12" {...common} />
        </>
      ) : name === "activity" ? (
        <Polyline points="22 12 18 12 15 21 9 3 6 12 2 12" {...common} />
      ) : name === "settings" ? (
        <>
          <Circle cx="12" cy="12" r="3" {...common} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            {...common}
          />
        </>
      ) : name === "sparkles" ? (
        <>
          <Path
            d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"
            {...common}
          />
          <Path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z" {...common} />
        </>
      ) : name === "refresh" ? (
        <>
          <Path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" {...common} />
          <Polyline points="3 3 3 8 8 8" {...common} />
          <Path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" {...common} />
          <Polyline points="16 16 21 16 21 21" {...common} />
        </>
      ) : name === "bell" ? (
        <>
          <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" {...common} />
          <Path d="M13.73 21a2 2 0 0 1-3.46 0" {...common} />
        </>
      ) : name === "send" ? (
        <>
          <Line x1="22" y1="2" x2="11" y2="13" {...common} />
          <Path d="M22 2l-7 20-4-9-9-4 20-7z" {...common} />
        </>
      ) : name === "volume" ? (
        <>
          <Path d="M11 5L6 9H2v6h4l5 4V5z" {...common} />
          <Path d="M15.54 8.46a5 5 0 0 1 0 7.07" {...common} />
          <Path d="M19.07 4.93a10 10 0 0 1 0 14.14" {...common} />
        </>
      ) : name === "external" ? (
        <>
          <Path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" {...common} />
          <Polyline points="15 3 21 3 21 9" {...common} />
          <Line x1="10" y1="14" x2="21" y2="3" {...common} />
        </>
      ) : name === "chevronRight" ? (
        <Polyline points="9 18 15 12 9 6" {...common} />
      ) : name === "trophy" ? (
        <>
          <Path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" {...common} />
          <Path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" {...common} />
          <Path d="M4 22h16" {...common} />
          <Path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" {...common} />
          <Path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" {...common} />
          <Path d="M18 2H6v7a6 6 0 0 0 12 0V2z" {...common} />
        </>
      ) : (
        <Path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" {...common} />
      )}
    </Svg>
  );
}
