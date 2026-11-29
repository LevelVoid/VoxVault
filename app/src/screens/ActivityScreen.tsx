import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { EmptyState } from "../components/EmptyState";
import { Icon, type IconName } from "../components/Icon";
import { LoadingView, Screen } from "../components/Screen";
import { SectionHeader } from "../components/SectionHeader";
import { describeError } from "../lib/errors";
import { fetchFeedActivity, type FeedActivityItem } from "../lib/intelligence";
import { colors, radius, shadows, spacing, typography } from "../theme";

function formatRelative(iso: string): string {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function ActivityScreen() {
  const [items, setItems] = useState<FeedActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const feed = await fetchFeedActivity();
      setItems(feed);
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => void load(true)}
      contentStyle={styles.content}
    >
      <View style={styles.header}>
        <Text style={styles.eyebrow}>LIVE INTELLIGENCE LOG</Text>
        <Text style={styles.title}>Activity</Text>
      </View>

      {error ? (
        <Banner kind="error" message={error} onDismiss={() => setError(null)} />
      ) : null}

      {loading && items.length === 0 ? <LoadingView /> : null}

      {!loading && items.length === 0 ? (
        <EmptyState
          glyph="⚡"
          title="No intelligence events yet"
          message="Scan comps in Market or ask the Voice Deal Desk a question — live Firecrawl, ElevenLabs, and Supabase events appear here."
        />
      ) : (
        <View style={styles.section}>
          <SectionHeader
            icon="activity"
            iconColor={colors.cyan}
            title="Recent Events"
            subtitle="Synced with Supabase & Firecrawl"
          />

          <View style={styles.list}>
            {items.map((item) => {
              const meta: {
                label: string;
                tone: "cyan" | "success" | "gold";
                icon: IconName;
                color: string;
              } =
                item.kind === "firecrawl_scan"
                  ? {
                      label:
                        item.sourceEngine === "firecrawl"
                          ? "FIRECRAWL LIVE"
                          : "COMPS SCAN",
                      tone: "cyan",
                      icon: "sparkles",
                      color: colors.cyan,
                    }
                  : item.kind === "voice_turn"
                    ? {
                        label: "ELEVENLABS VOICE",
                        tone: "success",
                        icon: "mic",
                        color: colors.success,
                      }
                    : {
                        label: "SUPABASE ALERT",
                        tone: "gold",
                        icon: "bell",
                        color: colors.accent,
                      };

              return (
                <View key={item.id} style={styles.row}>
                  <View style={styles.iconCol}>
                    <Icon name={meta.icon} size={16} color={meta.color} />
                  </View>
                  <View style={styles.bodyCol}>
                    <View style={styles.rowTop}>
                      <Badge label={meta.label} tone={meta.tone} />
                      <Text style={styles.time}>
                        {formatRelative(item.timestamp)}
                      </Text>
                    </View>
                    <Text style={styles.rowTitle}>{item.title}</Text>
                    <Text style={styles.rowDetail}>{item.detail}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  header: {
    gap: 2,
  },
  eyebrow: {
    ...typography.label,
    color: colors.accent,
  },
  title: {
    ...typography.display,
    color: colors.text,
  },
  section: {
    gap: spacing.md,
  },
  list: {
    gap: spacing.sm + 2,
  },
  row: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.md + 2,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  iconCol: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  bodyCol: {
    flex: 1,
    gap: 5,
  },
  rowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  time: {
    ...typography.small,
    color: colors.faint,
  },
  rowTitle: {
    ...typography.body,
    fontWeight: "700",
    color: colors.text,
  },
  rowDetail: {
    ...typography.small,
    color: colors.muted,
  },
});
