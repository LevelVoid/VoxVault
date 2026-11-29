import {
  DarkTheme,
  NavigationContainer,
  type Theme,
} from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import React from "react";
import { StyleSheet, View } from "react-native";

import { Icon, type IconName } from "../components/Icon";
import { ActivityScreen } from "../screens/ActivityScreen";
import { AssetDetailScreen } from "../screens/AssetDetailScreen";
import { ListAssetScreen } from "../screens/ListAssetScreen";
import { MarketplaceScreen } from "../screens/MarketplaceScreen";
import { PortfolioScreen } from "../screens/PortfolioScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { VoiceDeskScreen } from "../screens/VoiceDeskScreen";
import { colors, radius, typography } from "../theme";
import type { RootStackParamList, TabParamList } from "./types";

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    notification: colors.accent,
  },
};

const tabIcons: Record<keyof TabParamList, IconName> = {
  VoiceDesk: "mic",
  Marketplace: "flame",
  Portfolio: "vault",
  Activity: "activity",
  Settings: "settings",
};

function Tabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        sceneStyle: styles.scene,
        tabBarStyle: styles.tabBar,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.faint,
        tabBarLabelStyle: styles.tabLabel,
        tabBarIcon: ({ color, focused }) => (
          <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
            <Icon
              name={tabIcons[route.name]}
              size={20}
              color={color}
              strokeWidth={focused ? 2.3 : 1.8}
            />
          </View>
        ),
      })}
    >
      <Tab.Screen
        name="VoiceDesk"
        component={VoiceDeskScreen}
        options={{ tabBarLabel: "Desk" }}
      />
      <Tab.Screen
        name="Marketplace"
        component={MarketplaceScreen}
        options={{ tabBarLabel: "Market" }}
      />
      <Tab.Screen
        name="Portfolio"
        component={PortfolioScreen}
        options={{ tabBarLabel: "Vault" }}
      />
      <Tab.Screen
        name="Activity"
        component={ActivityScreen}
        options={{ tabBarLabel: "Activity" }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ tabBarLabel: "Settings" }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  return (
    <NavigationContainer theme={navigationTheme}>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: "700" },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen
          name="Tabs"
          component={Tabs}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="AssetDetail"
          component={AssetDetailScreen}
          options={{ title: "Collectible" }}
        />
        <Stack.Screen
          name="ListAsset"
          component={ListAssetScreen}
          options={{ title: "List Asset", presentation: "modal" }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  scene: {
    backgroundColor: colors.background,
  },
  tabBar: {
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    height: 68,
    paddingTop: 8,
    paddingBottom: 10,
  },
  tabLabel: {
    ...typography.small,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 2,
  },
  iconWrap: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  iconWrapActive: {
    backgroundColor: colors.accentSoft,
  },
});
