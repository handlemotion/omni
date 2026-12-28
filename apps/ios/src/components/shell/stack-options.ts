import { isLiquidGlassAvailable } from "expo-glass-effect";
import type { Stack } from "expo-router";
import type { ComponentProps } from "react";
import { colors, fonts, radius } from "@/theme/tokens.ts";

type Options = NonNullable<ComponentProps<typeof Stack>["screenOptions"]>;

/** Every module's stack: transparent native header in the app's type so content scrolls under it. */
export const stackOptions: Extract<Options, object> = {
  headerTintColor: colors.foreground,
  headerTitleStyle: { fontFamily: fonts.semibold, color: colors.foreground },
  headerLargeTitleStyle: { fontFamily: fonts.medium, color: colors.foreground },
  headerShadowVisible: false,
  headerLargeTitleShadowVisible: false,
  headerBackButtonDisplayMode: "minimal",
  headerTransparent: true,
  scrollEdgeEffects: { top: "hidden" },
  contentStyle: { backgroundColor: colors.background },
};

const corner = isLiquidGlassAvailable() ? {} : { sheetCornerRadius: radius.sheet };

/**
 * A native drawer (`UISheetPresentationController`): at a smaller detent it floats inset from the
 * screen's edges, and pulled up to the largest it fills them.
 */
export const sheetOptions = (detents: number[]) => ({
  presentation: "formSheet" as const,
  headerShown: false,
  sheetAllowedDetents: detents,
  sheetGrabberVisible: true,
  sheetExpandsWhenScrolledToEdge: true,
  ...corner,
  contentStyle: { backgroundColor: colors.background },
});
