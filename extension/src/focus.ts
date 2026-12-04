export type FocusTransition = { t: number; focused: boolean };

/** Seconds spent focused between `start` and `end`, given the focus state just
 * before the first transition and the transitions recorded so far. Transitions
 * at or after `end` do not contribute to this span. */
export function focusedSecondsBetween(
  transitions: readonly FocusTransition[],
  start: number,
  end: number,
  focusedAtStart: boolean
): number {
  if (end <= start) return 0;
  const ordered = [...transitions].sort((a, b) => a.t - b.t);
  let focused = focusedAtStart;
  let cursor = start;
  let total = 0;
  for (const transition of ordered) {
    if (transition.t < start) continue;
    if (transition.t >= end) break;
    if (focused) total += transition.t - cursor;
    focused = transition.focused;
    cursor = transition.t;
  }
  if (focused) total += end - cursor;
  return total / 1000;
}

/** Focus state at `at`, applying every transition recorded at or before it. */
export function focusStateAt(
  transitions: readonly FocusTransition[],
  at: number,
  fallback: boolean
): boolean {
  let focused = fallback;
  for (const transition of transitions) {
    if (transition.t <= at) focused = transition.focused;
  }
  return focused;
}
