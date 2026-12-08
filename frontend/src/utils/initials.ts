/** Two letters for an avatar: the first letters of the first and last words of a name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const last = words.length > 1 ? words[words.length - 1][0] : (words[0][1] ?? "");
  return (words[0][0] + last).toUpperCase();
}
