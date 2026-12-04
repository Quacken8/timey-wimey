import type { Checker } from "./types";

export const MAX_TAG_LENGTH = 40;
const MAX_RECENT_TAGS = 8;

let activeTag: string | undefined;
let recentTags: string[] = [];

export function getActiveTag(): string | undefined {
  return activeTag;
}

export function getRecentTags(): string[] {
  return [...recentTags];
}

export function normalizeTag(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  return trimmed.slice(0, MAX_TAG_LENGTH);
}

export function setActiveTag(tag: string | undefined): void {
  activeTag = tag;
  if (tag === undefined) return;
  recentTags = [
    tag,
    ...recentTags.filter((recent) => recent !== tag),
  ].slice(0, MAX_RECENT_TAGS);
}

export const tagChecker: Checker = () => ({
  key: "tag",
  value: activeTag,
});
