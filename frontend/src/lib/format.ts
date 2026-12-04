export function minutesToString(minutes: number): string {
  const total = Math.round(minutes);
  if (total <= 0) return "—";
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}m`;
}

export function basename(path: string): string {
  return path.split(/[\\/]/).at(-1) || path;
}
