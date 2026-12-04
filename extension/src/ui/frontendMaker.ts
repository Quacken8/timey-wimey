import * as vscode from "vscode";
import { registerApiReplies } from "./backend";
import { randomBytes } from "crypto";
import path from "path";

let statsPanel: vscode.WebviewPanel | undefined;

export const webviewCallback = async (context: vscode.ExtensionContext) => {
  if (statsPanel !== undefined) {
    statsPanel.reveal();
    return;
  }

  const panel = vscode.window.createWebviewPanel(
    "Timey webview", // Identifies the type of the webview. Used internally
    "Timey Wimey", // Title of the panel displayed to the user
    vscode.ViewColumn.One, // Editor column to show the new webview panel in.
    {
      enableScripts: true,
      localResourceRoots: [],
    }
  );
  statsPanel = panel;
  context.subscriptions.push(panel);
  panel.onDidDispose(() => {
    if (statsPanel === panel) statsPanel = undefined;
  });

  registerApiReplies(panel, context);

  const html = await getWebviewContent(context, panel.webview);
  if (statsPanel !== panel) return;
  panel.webview.html = html;
};

async function getWebviewContent(
  context: vscode.ExtensionContext,
  webview: vscode.Webview
) {
  const pathToHtml = vscode.Uri.file(
    path.join(context.extensionPath, "src", "ui", "index.html")
  );
  try {
    const html = new TextDecoder().decode(
      await vscode.workspace.fs.readFile(pathToHtml)
    );
    return addContentSecurityPolicy(webview, html);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return addContentSecurityPolicy(webview, missingBuildHtml(message));
  }
}

function addContentSecurityPolicy(webview: vscode.Webview, html: string) {
  const nonce = randomBytes(16).toString("base64");
  const policy = [
    "default-src 'none'",
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
  ].join("; ");
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;

  return html
    .replace(/<head([^>]*)>/i, `<head$1>\n    ${meta}`)
    .replace(/<script(\s|>)/gi, `<script nonce="${nonce}"$1`);
}

function missingBuildHtml(message: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Timey Wimey</title>
</head>
<body>
  <h1>Timey-wimey data is not built yet</h1>
  <p>The statistics view needs the frontend bundle at <code>extension/src/ui/index.html</code>.</p>
  <p>Build it with:</p>
  <pre>cd frontend
pnpm install
pnpm build</pre>
  <p>Details: ${escapeHtml(message)}</p>
</body>
</html>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
