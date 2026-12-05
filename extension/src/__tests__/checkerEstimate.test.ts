type WindowListener = (event: { focused: boolean }) => void;
type TextListener = (event: { contentChanges: unknown[] }) => void;

type MockVscode = {
  window: {
    state: { focused: boolean };
    onDidChangeWindowState: (
      listener: WindowListener
    ) => { dispose(): void };
  };
  workspace: {
    onDidChangeTextDocument: (
      listener: TextListener
    ) => { dispose(): void };
  };
  __mock: {
    windowListeners: WindowListener[];
    textListeners: TextListener[];
  };
};

jest.mock(
  "vscode",
  () => {
    const windowListeners: WindowListener[] = [];
    const textListeners: TextListener[] = [];
    return {
      window: {
        state: { focused: true },
        onDidChangeWindowState: (listener: WindowListener) => {
          windowListeners.push(listener);
          return { dispose: () => {} };
        },
      },
      workspace: {
        onDidChangeTextDocument: (listener: TextListener) => {
          textListeners.push(listener);
          return { dispose: () => {} };
        },
      },
      __mock: { windowListeners, textListeners },
    };
  },
  { virtual: true }
);

import {
  windowsFocusedCheckerSetup,
  workingCheckerSetup,
} from "../checkers";
import { focusedSecondsBetween } from "../focus";
import type { Checker, CheckerEstimate } from "../types";

const mock = jest.requireMock<MockVscode>("vscode");

function estimateOf(check: Checker): CheckerEstimate {
  const estimate = check.estimate;
  if (estimate === undefined) throw new Error("checker has no estimate");
  return estimate;
}

beforeEach(() => {
  mock.window.state.focused = true;
  mock.__mock.windowListeners.length = 0;
  mock.__mock.textListeners.length = 0;
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("windowsFocusedCheckerSetup estimate", () => {
  it("matches focusedSecondsBetween over the live span", () => {
    const check = windowsFocusedCheckerSetup({ subscriptions: [] });
    const estimate = estimateOf(check);
    const now = jest.spyOn(Date, "now");
    now.mockReturnValue(121_000);
    mock.__mock.windowListeners[0]({ focused: false });
    now.mockReturnValue(151_000);
    mock.__mock.windowListeners[0]({ focused: true });

    const span = { start: 100_000, end: 181_000 };
    expect(estimate(span)).toEqual([
      {
        key: "focused_seconds",
        value: focusedSecondsBetween(
          [
            { t: 121_000, focused: false },
            { t: 151_000, focused: true },
          ],
          span.start,
          span.end,
          true
        ),
      },
    ]);
  });

  it("notifies only when the window regains focus", () => {
    const notify = jest.fn();
    windowsFocusedCheckerSetup({ subscriptions: [] }, notify);

    mock.__mock.windowListeners[0]({ focused: false });
    expect(notify).not.toHaveBeenCalled();

    mock.__mock.windowListeners[0]({ focused: true });
    expect(notify).toHaveBeenCalledTimes(1);
  });
});

describe("workingCheckerSetup estimate", () => {
  it("reports qualifying changes and resets them at flush", async () => {
    const notify = jest.fn();
    const check = workingCheckerSetup({ subscriptions: [] }, notify);
    const estimate = estimateOf(check);
    const span = { start: 0, end: 1 };

    expect(estimate(span)).toEqual([{ key: "working", value: false }]);

    mock.__mock.textListeners[0]({ contentChanges: [] });
    expect(notify).not.toHaveBeenCalled();
    expect(estimate(span)).toEqual([{ key: "working", value: false }]);

    mock.__mock.textListeners[0]({ contentChanges: [{}] });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(estimate(span)).toEqual([{ key: "working", value: true }]);

    await check(span);
    expect(estimate(span)).toEqual([{ key: "working", value: false }]);
  });

  it("does not notify about changes while the window is unfocused", () => {
    const notify = jest.fn();
    workingCheckerSetup({ subscriptions: [] }, notify);
    mock.window.state.focused = false;

    mock.__mock.textListeners[0]({ contentChanges: [{}] });
    expect(notify).not.toHaveBeenCalled();
  });
});
