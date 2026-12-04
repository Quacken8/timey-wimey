jest.mock("vscode", () => ({}), { virtual: true });

import {
  getRecentTags,
  MAX_TAG_LENGTH,
  normalizeTag,
  setActiveTag,
  tagChecker,
} from "../sessionTag";

const span = { start: 0, end: 1 };

afterEach(() => {
  setActiveTag(undefined);
});

describe("tagChecker", () => {
  it("emits the active tag and undefined after clearing", async () => {
    expect(await tagChecker(span)).toEqual({ key: "tag", value: undefined });

    setActiveTag("meeting");
    expect(await tagChecker(span)).toEqual({ key: "tag", value: "meeting" });

    setActiveTag(undefined);
    expect(await tagChecker(span)).toEqual({ key: "tag", value: undefined });
  });
});

describe("normalizeTag", () => {
  it("trims, rejects empty input and caps the length", () => {
    expect(normalizeTag("  meeting  ")).toBe("meeting");
    expect(normalizeTag("   ")).toBeUndefined();
    expect(normalizeTag("x".repeat(MAX_TAG_LENGTH + 5))).toHaveLength(
      MAX_TAG_LENGTH
    );
  });
});

describe("recent tags", () => {
  it("keeps the most recent eight unique tags", () => {
    for (let index = 0; index < 10; index++) {
      setActiveTag(`tag-${index}`);
    }
    setActiveTag("tag-5");

    expect(getRecentTags()).toHaveLength(8);
    expect(getRecentTags()[0]).toBe("tag-5");
    expect(getRecentTags().filter((tag) => tag === "tag-5")).toHaveLength(1);
  });
});
