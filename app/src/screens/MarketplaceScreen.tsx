import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useCallback, useMemo, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { AssetCard } from "../components/AssetCard";
import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { LoadingView, Screen } from "../components/Screen";
import { SectionHeader } from "../components/SectionHeader";
import { WalletButton } from "../components/WalletButton";
import { describeError } from "../lib/errors";
import {
  evaluateMarketListings,
  fetchMarketCatalog,
  saveWatchlistAlert,
  type CatalogEntry,
  type DealAnalysis,
} from "../lib/intelligence";
import { fetchActiveListings, resolveListing } from "../lib/marketplace";
import type { AssetSummary } from "../lib/types";
import type { RootStackParamList } from "../navigation/types";
import { colors, radius, shadows, spacing, typography } from "../theme";
import { useAppWallet } from "../wallet/context";

type CategoryFilter = "all" | "Pokémon TCG" | "Sports Card" | "One Piece TCG";

const filters: Array<{ key: CategoryFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "Pokémon TCG", label: "Pokémon" },
  { key: "Sports Card", label: "Sports" },
  { key: "One Piece TCG", label: "One Piece" },
];

export function MarketplaceScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { program, publicKey } = useAppWallet();

  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [onChainItems, setOnChainItems] = useState<AssetSummary[]>([]);
  const [valuations, setValuations] = useState<Record<string, DealAnalysis>>({});
  const [scanningComps, setScanningComps] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CategoryFilter>("all");

  const load = useCallback(
    async (isRefresh = false, forceComps = false) => {
      if (isRefresh) setRefreshing(true);
      if (forceComps) setScanningComps(true);
      setError(null);
      setStatusBanner(null);

      try {
        const [catalogRes, activeRecords] = await Promise.all([
          fetchMarketCatalog(forceComps),
          fetchActiveListings(program).catch(() => []),
        ]);

        setCatalog(catalogRes.items);

        const resolved = await Promise.all(
          activeRecords.map((record) =>
            resolveListing(program, record.publicKey, record.account).catch(
              () => null
            )
          )
        );
        const validOnChain = resolved.filter(
          (summary): summary is AssetSummary =>
            Boolean(summary) && summary!.kind === "collectible"
        );
        setOnChainItems(validOnChain);

        if (validOnChain.length > 0) {
          const vals = await evaluateMarketListings(validOnChain, forceComps);
          setValuations(vals);
        }

        if (forceComps) {
          const liveCount = catalogRes.items.filter(
            (i) => i.analysis.sourceEngine === "firecrawl"
          ).length;
          setStatusBanner(
            liveCount > 0
              ? `Firecrawl refreshed live market comps for ${liveCount}/${catalogRes.items.length} collectibles.`
              : `Refreshed ${catalogRes.items.length} collectibles (add FIRECRAWL_API_KEY in .env for live web scraping).`
          );
        }
      } catch (cause) {
        setError(describeError(cause));
      } finally {
        setLoading(false);
        setRefreshing(false);
        setScanningComps(false);
      }
    },
    [program]
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const visibleCatalog = useMemo(
    () =>
      filter === "all"
        ? catalog
        : catalog.filter((entry) => entry.asset.category === filter),
    [catalog, filter]
  );

  const hotDeals = useMemo(
    () =>
      visibleCatalog.filter((entry) => entry.analysis.verdict === "UNDERPRICED"),
    [visibleCatalog]
  );

  const otherCards = useMemo(
    () =>
      visibleCatalog.filter((entry) => entry.analysis.verdict !== "UNDERPRICED"),
    [visibleCatalog]
  );

  const renderCard = ({ asset, askSol, analysis }: CatalogEntry, highlight = false) => {
    const expanded = expandedId === asset.assetAddress;
    const isUnderpriced = analysis.verdict === "UNDERPRICED";
    const isOverpriced = analysis.verdict === "OVERPRICED";

    return (
      <Pressable
        key={asset.assetAddress}
        onPress={() => setExpandedId(expanded ? null : asset.assetAddress)}
        style={[styles.dealCard, highlight && styles.dealCardHot]}
      >
        <View style={styles.cardTop}>
          <View style={styles.badgeGroup}>
            <Badge
              label={asset.category.toUpperCase()}
              tone={asset.category === "Pokémon TCG" ? "gold" : "collectible"}
            />
            {analysis.discountPct != null ? (
              <Badge
                label={
                  analysis.discountPct >= 7
                    ? `${analysis.discountPct}% BELOW MKT`
                    : analysis.discountPct <= -7
                      ? `${Math.abs(analysis.discountPct)}% ABOVE MKT`
                      : "FAIR VALUE"
                }
                tone={
                  isUnderpriced ? "success" : isOverpriced ? "danger" : "muted"
                }
              />
            ) : null}
          </View>
          <Text style={styles.sourceTag}>
            {analysis.sourceEngine === "firecrawl" ? "FIRECRAWL" : "CACHED"}
          </Text>
        </View>

        <Text style={styles.cardName}>{asset.name}</Text>

        <View style={styles.priceRow}>
          <View>
            <Text style={styles.priceLabel}>ASK PRICE</Text>
            <Text style={styles.askPrice}>
              {askSol != null ? `${askSol.toFixed(2)} SOL` : "Unlisted"}
            </Text>
          </View>
          <View style={styles.priceRight}>
            <Text style={styles.priceLabel}>
              FAIR VALUE ({analysis.compsCount} COMPS)
            </Text>
            <Text style={styles.fairPrice}>
              ${analysis.fairValueUsd.toFixed(0)} ·{" "}
              {analysis.fairValueSol.toFixed(3)} SOL
            </Text>
          </View>
        </View>

        {expanded ? (
          <View style={styles.compsPanel}>
            <Text style={styles.rangeText}>
              Range: ${analysis.lowUsd.toFixed(0)} – ${analysis.highUsd.toFixed(0)} · SOL @ $
              {analysis.solUsdRate.toFixed(0)}
            </Text>
            {analysis.comps.slice(0, 3).map((comp, idx) => (
              <Pressable
                key={`${comp.url}-${idx}`}
                onPress={() => void Linking.openURL(comp.url)}
                style={styles.compRow}
              >
                <Text style={styles.compSource} numberOfLines={1}>
                  {comp.source} · {comp.title}
                </Text>
                <View style={styles.compRight}>
                  <Text style={styles.compPrice}>${comp.priceUsd.toFixed(0)}</Text>
                  <Icon name="external" size={12} color={colors.accent} />
                </View>
              </Pressable>
            ))}
            <View style={styles.cardActions}>
              <Pressable
                onPress={async () => {
                  const ok = await saveWatchlistAlert({
                    walletAddress: publicKey?.toBase58() ?? "guest-watcher",
                    assetAddress: asset.assetAddress,
                    assetName: asset.name,
                    targetDiscountPct: 10,
                  });
                  if (ok) {
                    setStatusBanner(
                      `Dip alert saved to Supabase for ${asset.name}.`
                    );
                  }
                }}
                style={styles.actionBtn}
              >
                <Icon name="bell" size={14} color={colors.accent} />
                <Text style={styles.actionBtnText}>Watch Dip Alert</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.tapRow}>
            <Text style={styles.tapHint}>Inspect Firecrawl comps</Text>
            <Icon name="chevronRight" size={14} color={colors.faint} />
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => void load(true, false)}
      contentStyle={styles.content}
    >
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroText}>
            <Text style={styles.eyebrow}>GRADED COLLECTIBLES MARKET</Text>
            <Text style={styles.title}>Live Market</Text>
          </View>
          <WalletButton />
        </View>
      </View>

      <View style={styles.filterRow}>
        {filters.map((entry) => {
          const active = entry.key === filter;
          return (
            <Pressable
              key={entry.key}
              accessibilityRole="button"
              onPress={() => setFilter(entry.key)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {entry.label}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          disabled={scanningComps}
          onPress={() => void load(false, true)}
          style={[styles.chip, styles.scanChip]}
        >
          <Icon name="refresh" size={13} color={colors.accent} />
          <Text style={[styles.chipText, styles.chipTextActive]}>
            {scanningComps ? "Scanning…" : "Scan Comps"}
          </Text>
        </Pressable>
      </View>

      {statusBanner ? (
        <Banner
          kind="success"
          message={statusBanner}
          onDismiss={() => setStatusBanner(null)}
        />
      ) : null}

      {error ? (
        <Banner kind="error" message={error} onDismiss={() => setError(null)} />
      ) : null}

      {loading && catalog.length === 0 ? <LoadingView /> : null}

      {!loading && visibleCatalog.length === 0 ? (
        <EmptyState
          glyph="◇"
          title="No collectibles matched"
          message="Start the VoxVault server (`npm --prefix server run dev`) and pull down to scan live comps."
        />
      ) : null}

      {hotDeals.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            icon="flame"
            iconColor={colors.success}
            title="Hot Deals Below Market"
            subtitle={`${hotDeals.length} graded cards trading at a discount`}
          />
          <View style={styles.list}>
            {hotDeals.map((entry) => renderCard(entry, true))}
          </View>
        </View>
      ) : null}

      {otherCards.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            icon="trophy"
            iconColor={colors.accent}
            title="Tracked Graded Cards"
            subtitle="Live Firecrawl fair-value benchmarks"
          />
          <View style={styles.list}>
            {otherCards.map((entry) => renderCard(entry, false))}
          </View>
        </View>
      ) : null}

      {onChainItems.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            icon="vault"
            iconColor={colors.cyan}
            title="On-Chain Solana Escrow"
            subtitle="Ready for atomic MWA settlement"
          />
          <View style={styles.list}>
            {onChainItems.map((summary) => (
              <AssetCard
                key={`escrow-${summary.asset.toBase58()}`}
                summary={summary}
                valuation={valuations[summary.asset.toBase58()]}
                onPress={() =>
                  navigation.navigate("AssetDetail", {
                    asset: summary.asset.toBase58(),
                    kind: summary.kind,
                    listing: summary.listing?.toBase58(),
                  })
                }
              />
            ))}
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  hero: {
    gap: spacing.xs,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  heroText: {
    flex: 1,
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
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
    flexWrap: "wrap",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: "rgba(255, 203, 50, 0.55)",
  },
  scanChip: {
    marginLeft: "auto",
    backgroundColor: colors.accentSoft,
    borderColor: "rgba(255, 203, 50, 0.55)",
  },
  chipText: {
    ...typography.small,
    fontWeight: "700",
    color: colors.muted,
  },
  chipTextActive: {
    color: colors.accent,
  },
  section: {
    gap: spacing.md,
  },
  list: {
    gap: spacing.md,
  },
  dealCard: {
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
    ...shadows.card,
  },
  dealCardHot: {
    borderColor: "rgba(34, 197, 94, 0.4)",
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.xs,
  },
  badgeGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    flex: 1,
  },
  sourceTag: {
    ...typography.label,
    fontSize: 9,
    color: colors.faint,
  },
  cardName: {
    ...typography.heading,
    color: colors.text,
  },
  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingTop: spacing.xs,
  },
  priceRight: {
    alignItems: "flex-end",
  },
  priceLabel: {
    ...typography.label,
    fontSize: 9,
    color: colors.faint,
  },
  askPrice: {
    ...typography.heading,
    color: colors.accent,
  },
  fairPrice: {
    ...typography.body,
    color: colors.text,
    fontWeight: "700",
  },
  tapRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  tapHint: {
    ...typography.small,
    color: colors.faint,
  },
  compsPanel: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: 8,
  },
  rangeText: {
    ...typography.small,
    color: colors.muted,
  },
  compRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 3,
  },
  compSource: {
    ...typography.small,
    color: colors.muted,
    flex: 1,
  },
  compRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  compPrice: {
    ...typography.small,
    color: colors.accent,
    fontWeight: "700",
  },
  cardActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  actionBtnText: {
    ...typography.small,
    color: colors.accent,
    fontWeight: "700",
  },
});
