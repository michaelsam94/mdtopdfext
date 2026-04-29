import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { mdToPdf } from "md-to-pdf";

export function activate(context: vscode.ExtensionContext) {
  const disposable = vscode.commands.registerCommand(
    "mdtopdfext.convertMarkdownToPdf",
    async (resource?: vscode.Uri) => {
      const sourceUri = await resolveSourceUri(resource);
      if (!sourceUri) {
        return;
      }

      const sourcePath = sourceUri.fsPath;
      const config = vscode.workspace.getConfiguration("mdtopdfext");
      const configuredOutputFolder = config.get<string>("outputFolder", "");
      const overwriteExisting = config.get<boolean>("overwriteExisting", false);
      const openAfterConvert = config.get<boolean>("openAfterConvert", true);
      const configuredChromePath = config.get<string>("chromeExecutablePath", "");

      const sourceDir = path.dirname(sourcePath);
      const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      const outputDir = resolveOutputDir(
        configuredOutputFolder,
        sourceDir,
        workspaceRoot
      );
      const outputPath = path.join(
        outputDir,
        `${path.parse(sourcePath).name}.pdf`
      );

      try {
        await fs.mkdir(outputDir, { recursive: true });

        if (!overwriteExisting && (await fileExists(outputPath))) {
          vscode.window.showErrorMessage(
            `Output file already exists: ${outputPath}`
          );
          return;
        }

        const result = await mdToPdf(
          { path: sourcePath },
          {
            dest: outputPath,
            launch_options: {
              executablePath: await resolveChromeExecutablePath(
                configuredChromePath
              )
            }
          }
        );

        if (!result || !result.content) {
          throw new Error("Could not convert Markdown to PDF.");
        }

        await fs.writeFile(outputPath, result.content);

        vscode.window.showInformationMessage(`Converted to PDF: ${outputPath}`);

        if (openAfterConvert) {
          const pdfUri = vscode.Uri.file(outputPath);
          await vscode.commands.executeCommand("vscode.open", pdfUri);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        vscode.window.showErrorMessage(
          `Markdown conversion failed: ${message}. Configure mdtopdfext.chromeExecutablePath or install Chrome/Chromium.`
        );
      }
    }
  );

  context.subscriptions.push(disposable);
}

async function resolveSourceUri(
  resource?: vscode.Uri
): Promise<vscode.Uri | undefined> {
  if (resource && resource.fsPath.toLowerCase().endsWith(".md")) {
    return resource;
  }

  const selection = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: "Convert Markdown to PDF",
    filters: {
      Markdown: ["md"]
    }
  });

  if (!selection || selection.length === 0) {
    return undefined;
  }

  return selection[0];
}

function resolveOutputDir(
  configuredOutputFolder: string,
  sourceDir: string,
  workspaceRoot?: string
): string {
  const trimmed = configuredOutputFolder.trim();
  if (!trimmed) {
    return sourceDir;
  }

  if (path.isAbsolute(trimmed)) {
    return trimmed;
  }

  if (workspaceRoot) {
    return path.join(workspaceRoot, trimmed);
  }

  return path.join(sourceDir, trimmed);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveChromeExecutablePath(
  configuredPath: string
): Promise<string | undefined> {
  const trimmed = configuredPath.trim();
  if (trimmed && (await fileExists(trimmed))) {
    return trimmed;
  }

  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    process.env.PUPPETEER_EXECUTABLE_PATH ?? ""
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

export function deactivate() {}
