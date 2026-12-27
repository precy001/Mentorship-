/** Appearance choices. Kept free of React Native so it can be unit tested. */
export const THEME_PREFERENCES = ["system", "light", "dark"] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export const THEME_LABELS: Record<ThemePreference, string> = { system: "Automatic", light: "Light", dark: "Dark" };

/** "Automatic" follows the phone; a phone that reports nothing is treated as light. */
export function resolveScheme(preference: ThemePreference, system: string | null | undefined): "light" | "dark" {
  if (preference === "light" || preference === "dark") return preference;
  return system === "dark" ? "dark" : "light";
}
