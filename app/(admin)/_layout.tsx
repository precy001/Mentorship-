import { Stack } from "expo-router";
import { useTheme } from "@/src/context/ThemeContext";

export default function AdminLayout() {
  const { colors } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
