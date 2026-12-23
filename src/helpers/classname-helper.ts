// Smart Canteen — tiny className joiner (same contract as the app's `cn` helper).
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
