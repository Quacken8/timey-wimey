import { getDB } from "./db/db";
import { webviewCallback } from "./ui/frontendMaker";
import { subscribe } from "./utils";
import {
  getActiveTag,
  getRecentTags,
  MAX_TAG_LENGTH,
  normalizeTag,
  setActiveTag,
} from "./sessionTag";
import * as vscode from "vscode";

type TagPick = vscode.QuickPickItem & {
  tag?: string;
  create?: boolean;
  clear?: boolean;
};

async function tagCurrentSession(): Promise<void> {
  const active = getActiveTag();
  const picks: TagPick[] = [
    ...getRecentTags().map((tag) => ({
      label: tag,
      description: tag === active ? "active" : undefined,
      tag,
    })),
    { label: "New tag...", create: true },
    ...(active === undefined ? [] : [{ label: "Clear tag", clear: true }]),
  ];

  const picked = await vscode.window.showQuickPick(picks, {
    title: "Tag current session",
    placeHolder:
      active === undefined ? "No tag active" : `Active tag: ${active}`,
  });
  if (picked === undefined) return;

  if (picked.clear === true) {
    setActiveTag(undefined);
    return;
  }

  if (picked.create === true) {
    const value = await vscode.window.showInputBox({
      title: "New tag",
      prompt: "Tag the current session",
      validateInput: (input) => {
        const trimmed = input.trim();
        if (trimmed === "") return "Enter a tag";
        if (trimmed.length > MAX_TAG_LENGTH) {
          return `Use at most ${MAX_TAG_LENGTH} characters`;
        }
        return undefined;
      },
    });
    const tag = value === undefined ? undefined : normalizeTag(value);
    if (tag === undefined) return;
    setActiveTag(tag);
    return;
  }

  if (picked.tag !== undefined) setActiveTag(picked.tag);
}

export async function registerCommands(context: vscode.ExtensionContext) {
  const db = await getDB(context);

  subscribe(
    vscode.commands.registerCommand("timeyWimey.openDB", () => {
      const filePath = vscode.Uri.file(db.getFilePath());
      vscode.commands.executeCommand("vscode.open", filePath);
    }),
    context
  );

  subscribe(
    vscode.commands.registerCommand("timeyWimey.showStats", () =>
      webviewCallback(context)
    ),
    context
  );

  subscribe(
    vscode.commands.registerCommand("timeyWimey.tagSession", tagCurrentSession),
    context
  );
}
