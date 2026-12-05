import * as vscode from "vscode";

export const subscribe = <T extends { dispose(): void }>(
  d: T,
  context: { subscriptions: vscode.Disposable[] }
) => {
  context.subscriptions.push(d);
  return d;
};
