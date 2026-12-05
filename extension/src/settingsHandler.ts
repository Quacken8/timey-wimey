import { defaultCheckers } from "./checkers";
import { getDB } from "./db/db";
import { RepeatingSaver } from "./timer";
import * as vscode from "vscode";
import { subscribe } from "./utils";
import { tagChecker } from "./sessionTag";

const DEFAULT_WRITE_INTERVAL_MINUTES = 5;
const MIN_WRITE_INTERVAL_MINUTES = 1;
const MAX_WRITE_INTERVAL_MINUTES = 60;

export function getAliases(): Record<string, string> {
  const settings = vscode.workspace.getConfiguration("timeyWimey");
  const configured = settings.get<Record<string, unknown>>("aliases");
  const aliases: Record<string, string> = {};

  if (configured !== undefined && configured !== null) {
    for (const [key, value] of Object.entries(configured)) {
      if (typeof value === "string") {
        aliases[key] = value;
      }
    }
  }

  return aliases;
}

export function getInterval(): number {
  const settings = vscode.workspace.getConfiguration("timeyWimey");
  const configured = settings.get<number>("writeInterval");
  const minutes =
    typeof configured === "number" && Number.isFinite(configured)
      ? Math.max(
          MIN_WRITE_INTERVAL_MINUTES,
          Math.min(MAX_WRITE_INTERVAL_MINUTES, configured)
        )
      : DEFAULT_WRITE_INTERVAL_MINUTES;
  return minutes * 60 * 1000;
}

export function setTimerSettingsAndSubscribe(
  repeatingSaver: RepeatingSaver,
  context: vscode.ExtensionContext
): vscode.Disposable {
  let checkerSubscriptions: vscode.Disposable[] = [];

  const disposeCheckers = () => {
    for (const subscription of checkerSubscriptions) {
      subscription.dispose();
    }
    checkerSubscriptions = [];
  };

  const rebuildCheckers = () => {
    disposeCheckers();

    const firstNewSubscription = context.subscriptions.length;
    repeatingSaver.checkers = [
      ...defaultCheckers.map((setup) =>
        setup(context, () => repeatingSaver.notifyLiveEstimate())
      ),
      tagChecker,
    ];
    checkerSubscriptions = context.subscriptions.splice(firstNewSubscription);
  };

  const applySettings = async () => {
    const interval = getInterval();
    const restartTimer =
      repeatingSaver.timer === undefined || repeatingSaver.interval !== interval;

    if (restartTimer && repeatingSaver.timer !== undefined) {
      try {
        await repeatingSaver.flush();
      } catch (error) {
        console.error(
          "Timey Wimey: failed to flush before restarting the timer",
          error
        );
      }
    }

    repeatingSaver.interval = interval;

    const db = await getDB(context);
    repeatingSaver.insertToDB = (row) => db.insert(row);
    repeatingSaver.insertToDBSync = (row) => db.insertSync(row);
    repeatingSaver.statePath = vscode.Uri.joinPath(
      context.globalStorageUri,
      "db",
      "state.json"
    ).fsPath;
    repeatingSaver.getFocused = () => vscode.window.state.focused;
    repeatingSaver.getWorkspace = () =>
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

    if (repeatingSaver.checkers.length === 0) {
      rebuildCheckers();
    }
    await repeatingSaver.activate();

    if (!restartTimer) {
      return;
    }

    const weGoin = repeatingSaver.startTimer();
    if (weGoin !== "started") {
      throw new Error(`Missing ${weGoin.missing} from the timer`);
    }
  };

  const reportError = (error: unknown) => {
    console.error("Timey Wimey: failed to apply the timer settings", error);
  };

  applySettings().catch(reportError);
  subscribe(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("timeyWimey")) {
        applySettings().catch(reportError);
      }
    }),
    context
  );

  return {
    dispose() {
      disposeCheckers();
    },
  };
}
