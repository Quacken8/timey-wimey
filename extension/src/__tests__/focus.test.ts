import { focusedSecondsBetween } from "../focus";

test("a span without transitions is entirely focused or entirely not", () => {
  expect(focusedSecondsBetween([], 1_000, 61_000, true)).toBe(60);
  expect(focusedSecondsBetween([], 1_000, 61_000, false)).toBe(0);
});

test("transitions inside the span split the accrued time", () => {
  const transitions = [
    { t: 11_000, focused: false },
    { t: 31_000, focused: true },
  ];
  expect(focusedSecondsBetween(transitions, 1_000, 61_000, true)).toBe(40);
});

test("transitions are applied in time order even when recorded out of order", () => {
  const transitions = [
    { t: 31_000, focused: false },
    { t: 11_000, focused: true },
  ];
  expect(focusedSecondsBetween(transitions, 1_000, 61_000, false)).toBe(20);
});

test("a transition exactly at the span start applies from the start", () => {
  expect(
    focusedSecondsBetween([{ t: 1_000, focused: false }], 1_000, 61_000, true)
  ).toBe(0);
  expect(
    focusedSecondsBetween([{ t: 1_000, focused: true }], 1_000, 61_000, false)
  ).toBe(60);
});

test("a transition exactly at the span end belongs to the next span", () => {
  const transitions = [{ t: 61_000, focused: false }];
  expect(focusedSecondsBetween(transitions, 1_000, 61_000, true)).toBe(60);
  expect(focusedSecondsBetween(transitions, 61_000, 121_000, true)).toBe(0);
});

test("transitions after the span are ignored", () => {
  const transitions = [{ t: 61_001, focused: false }];
  expect(focusedSecondsBetween(transitions, 1_000, 61_000, true)).toBe(60);
});

test("an empty or reversed span accrues nothing", () => {
  expect(focusedSecondsBetween([], 61_000, 61_000, true)).toBe(0);
  expect(focusedSecondsBetween([], 61_000, 1_000, true)).toBe(0);
});
