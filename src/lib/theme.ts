/** Mentorship+ design tokens — shared across iOS and Android. Light palette (the original look). */
export const lightColors = {
  // Brand
  ink: "#111827",
  navy: "#172554",
  primary: "#2937F5",
  primaryDark: "#202CC7",
  teal: "#0F766E",
  accentTint: "#E8EBFF",
  champagne: "#D6C3A1",

  // Surfaces and text
  bg: "#F7F8FA",
  surface: "#FFFFFF",
  surfaceSecondary: "#F1F5F9",
  muted: "#64748B",
  mutedLight: "#94A3B8",
  line: "#E2E8F0",
  glass: "rgba(255,255,255,0.88)",
  glassBorder: "rgba(255,255,255,0.72)",

  // Legacy aliases retained so existing screens keep working
  softBlue: "#E8EEF8",
  softTeal: "#E8EBFF",
  amber: "#FEF3C7",
  danger: "#B91C1C",
  softRed: "#FEE2E2",
  purple: "#7565C7",

  // Semantic
  success: "#15803D",
  successBg: "#DCFCE7",
  warning: "#B45309",
  warningBg: "#FEF3C7",
  error: "#B91C1C",
  errorBg: "#FEE2E2",
  info: "#1D4ED8",
  infoBg: "#DBEAFE",
  white: "#FFFFFF",

  // Added by the UI/UX pass (all additive; nothing above was changed)
  /** Placeholder text: ~3.7:1 on white, readable without looking like entered text. */
  placeholder: "#7C8798",
  /** Light brand surface used for selected states and icon badges. */
  brandSurface: "#F4F5FF",
  brandBorder: "#DCE1FF",
  /** Hairline border shared by every card. */
  cardBorder: "#E8EDF4",
  overlay: "rgba(15,23,42,0.45)",
  /** Text on dark (navy / primary) surfaces. */
  onDark: "#E2E8F0",
  onDarkMuted: "#CBD5E1",
  mint: "#99F6E4",

  // Dark mode (December 2026): tokens for colours that used to be typed straight into screens. Light values are
  // exactly the colours those screens used, so light mode looks the same as before.
  /** Pill text on the light blue pill (navy itself is also a background, for hero cards). */
  navyText: "#172554",
  /** Solid red behind white text (danger buttons). */
  dangerSolid: "#B91C1C",
  divider: "#EEF2F6",
  inputBg: "#FCFDFE",
  inputBorder: "#DCE3EC",
  controlBorder: "#E3E9F1",
  /** Border of admin cards and calendars. */
  panelBorder: "#E5EBEF",
  errorBorder: "#F3B5B5",
  errorSoftBorder: "#FBCACA",
  errorInputBg: "#FFF8F8",
  successBorder: "#A7E3BA",
  warningSoftBg: "#FFFBEB",
  warningBorder: "#FCD34D",
  secondaryButtonBg: "#EEF0FF",
  /** Image drop zones and image buttons. */
  brandTint: "#F6F7FF",
  brandDash: "#C9D1FF",
  radioBorder: "#CBD5E1",
  disabledText: "#C3CCD8",
  purpleBg: "#F0EDFF",
  purpleFg: "#5B4BB0",
  sendDisabled: "#C7CCEF",
  /** The welcome screen's canvas and logo halo. */
  canvas: "#FFFFFF",
  haloOuter: "#F4F5FF",
  haloInner: "#E9ECFF",
  backdrop: "rgba(15,23,42,0.45)",
};

export type Palette = typeof lightColors;

/**
 * Dark palette. Same names as the light one, so every screen switches by reading `colors`. Text and accents are
 * lighter, surfaces are deep navy. `white` stays white: it is the text on solid primary/danger buttons.
 */
export const darkColors: Palette = {
  // Brand
  ink: "#E6EAF2",
  navy: "#1A2552",
  primary: "#5D69FF",
  primaryDark: "#AAB4FF",
  teal: "#2DD4BF",
  accentTint: "#1C2350",
  champagne: "#D6C3A1",

  // Surfaces and text
  bg: "#0B1220",
  surface: "#121B2D",
  surfaceSecondary: "#1A2438",
  muted: "#9AA8BD",
  mutedLight: "#738199",
  line: "#26324A",
  glass: "rgba(18,27,45,0.9)",
  glassBorder: "rgba(255,255,255,0.08)",

  // Legacy aliases
  softBlue: "#1A2542",
  softTeal: "#1C2350",
  amber: "#2E2208",
  danger: "#F87171",
  softRed: "#33141A",
  purple: "#A59AF0",

  // Semantic
  success: "#4ADE80",
  successBg: "#0F2A1B",
  warning: "#FBBF24",
  warningBg: "#2E2208",
  error: "#F87171",
  errorBg: "#33141A",
  info: "#93C5FD",
  infoBg: "#13254A",
  white: "#FFFFFF",

  placeholder: "#7A889E",
  brandSurface: "#161E40",
  brandBorder: "#2E3A80",
  cardBorder: "#223049",
  overlay: "rgba(0,0,0,0.6)",
  onDark: "#E2E8F0",
  onDarkMuted: "#CBD5E1",
  mint: "#99F6E4",

  navyText: "#C7D2FE",
  dangerSolid: "#DC2626",
  divider: "#1F2A3F",
  inputBg: "#0F1828",
  inputBorder: "#2C3A55",
  controlBorder: "#2C3A55",
  panelBorder: "#223049",
  errorBorder: "#7F1D1D",
  errorSoftBorder: "#7F1D1D",
  errorInputBg: "#2A1215",
  successBorder: "#14532D",
  warningSoftBg: "#2B2108",
  warningBorder: "#92400E",
  secondaryButtonBg: "#1C2350",
  brandTint: "#141B38",
  brandDash: "#3B4A9A",
  radioBorder: "#475569",
  disabledText: "#475569",
  purpleBg: "#2A2450",
  purpleFg: "#C4B5FD",
  sendDisabled: "#2C3A55",
  canvas: "#0B1220",
  haloOuter: "#131B3A",
  haloInner: "#1A2350",
  backdrop: "rgba(0,0,0,0.6)",
};

export type ColorScheme = "light" | "dark";
let activeScheme: ColorScheme = "light";

/**
 * The colours screens read. It is one object whose values are swapped when the scheme changes (see ThemeProvider),
 * so `colors.surface` read during a render is always the current scheme's.
 */
export const colors: Palette = { ...lightColors };

/** Switches the palette. ThemeProvider calls this before the screens re-render. */
export function applyColorScheme(scheme: ColorScheme) {
  if (scheme === activeScheme) return;
  activeScheme = scheme;
  Object.assign(colors, scheme === "dark" ? darkColors : lightColors);
}

export const currentColorScheme = (): ColorScheme => activeScheme;

/**
 * For style objects built once at module level (StyleSheet.create, tone tables): builds them for the current scheme
 * the first time they are read in that scheme and keeps both versions. Reads, spreads and Object.keys all work.
 */
export function themed<T extends object>(build: () => T): T {
  const cache: Partial<Record<ColorScheme, T>> = {};
  const current = () => (cache[activeScheme] ??= build());
  return new Proxy({} as T, {
    get: (_target, key) => Reflect.get(current(), key),
    has: (_target, key) => key in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_target, key) => {
      const descriptor = Object.getOwnPropertyDescriptor(current(), key);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
  });
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 22, xxl: 28 };
export const radii = { sm: 10, md: 14, lg: 20, xl: 26, pill: 999 };

/** Type scale. Use these instead of ad-hoc font sizes so screens stay consistent. */
export const type = {
  display: { fontSize: 32, lineHeight: 39, fontWeight: "800" as const, letterSpacing: -1 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: "800" as const, letterSpacing: -0.7 },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: "800" as const, letterSpacing: -0.3 },
  subheading: { fontSize: 16, lineHeight: 22, fontWeight: "800" as const, letterSpacing: -0.1 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "400" as const },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: "700" as const },
  small: { fontSize: 13, lineHeight: 19, fontWeight: "400" as const },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: "400" as const },
};

/** Elevation presets shared by cards and floating surfaces. */
export const shadows = {
  card: {
    shadowColor: "#172554",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.055,
    shadowRadius: 16,
    elevation: 2,
  },
  raised: {
    shadowColor: "#172554",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 22,
    elevation: 6,
  },
};

/** Layout constants. `maxContentWidth` keeps lines readable on tablets and the web build. */
export const layout = { maxContentWidth: 640, minTouchTarget: 44 };
