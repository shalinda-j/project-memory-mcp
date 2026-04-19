/**
 * IDE Log Integration - Log Detector
 * Auto-detect installed IDEs and their log paths
 * Cross-platform: Windows, macOS, Linux
 */

import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';

export interface IDEInfo {
  name: string;
  displayName: string;
  logPaths: string[];
  historyPaths: string[];
  installed: boolean;
  version?: string;
}

export interface LogSource {
  ide_name: string;
  path: string;
  type: 'logs' | 'history' | 'sessions';
  enabled: boolean;
}

/**
 * Get all possible IDE paths based on OS
 */
function getIDEPaths(): Map<string, string[]> {
  const platform = os.platform();
  const home = os.homedir();
  const paths = new Map<string, string[]>();

  // Windows paths
  if (platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');

    paths.set('cursor', [
      path.join(home, '.cursor', 'logs'),
      path.join(home, '.cursor'),
      path.join(appData, 'Cursor', 'User', 'globalStorage'),
      path.join(localAppData, 'Cursor', 'logs'),
    ]);

    paths.set('vscode', [
      path.join(home, '.vscode', 'logs'),
      path.join(appData, 'Code', 'User', 'globalStorage'),
      path.join(appData, 'Code', 'User', 'workspaceStorage'),
      path.join(localAppData, 'Code', 'logs'),
    ]);

    paths.set('claude', [
      path.join(home, '.claude'),
      path.join(appData, 'Claude'),
    ]);

    paths.set('openclaw', [
      path.join(home, '.openclaw-autoclaw', 'sessions'),
      path.join(home, '.openclaw-autoclaw', 'logs'),
    ]);

    // Anti-Gravity (if exists)
    paths.set('antigravity', [
      path.join(home, '.antigravity'),
      path.join(home, '.antigravity', 'logs'),
      path.join(appData, 'AntiGravity'),
    ]);
  }

  // macOS paths
  else if (platform === 'darwin') {
    const appSupport = path.join(home, 'Library', 'Application Support');

    paths.set('cursor', [
      path.join(home, '.cursor', 'logs'),
      path.join(home, '.cursor'),
      path.join(appSupport, 'Cursor', 'User', 'globalStorage'),
    ]);

    paths.set('vscode', [
      path.join(home, '.vscode', 'logs'),
      path.join(appSupport, 'Code', 'User', 'globalStorage'),
      path.join(appSupport, 'Code', 'User', 'workspaceStorage'),
    ]);

    paths.set('claude', [
      path.join(home, '.claude'),
      path.join(appSupport, 'Claude'),
    ]);

    paths.set('openclaw', [
      path.join(home, '.openclaw-autoclaw', 'sessions'),
      path.join(home, '.openclaw-autoclaw', 'logs'),
    ]);

    paths.set('antigravity', [
      path.join(home, '.antigravity'),
      path.join(home, '.antigravity', 'logs'),
      path.join(appSupport, 'AntiGravity'),
    ]);
  }

  // Linux paths
  else if (platform === 'linux') {
    const config = path.join(home, '.config');

    paths.set('cursor', [
      path.join(home, '.cursor', 'logs'),
      path.join(config, 'Cursor', 'logs'),
    ]);

    paths.set('vscode', [
      path.join(home, '.vscode', 'logs'),
      path.join(config, 'Code', 'logs'),
    ]);

    paths.set('claude', [
      path.join(home, '.claude'),
      path.join(config, 'Claude'),
    ]);

    paths.set('openclaw', [
      path.join(home, '.openclaw-autoclaw', 'sessions'),
      path.join(home, '.openclaw-autoclaw', 'logs'),
    ]);

    paths.set('antigravity', [
      path.join(home, '.antigravity'),
      path.join(home, '.antigravity', 'logs'),
    ]);
  }

  return paths;
}

/**
 * Check if path exists and is a directory
 */
function isDirectory(dirPath: string): boolean {
  try {
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Check if path exists and is a file
 */
function isFile(filePath: string): boolean {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

/**
 * Detect installed IDEs on system
 */
export function detectIDEs(): IDEInfo[] {
  const idePaths = getIDEPaths();
  const detected: IDEInfo[] = [];

  const ideNames = [
    { name: 'cursor', displayName: 'Cursor IDE' },
    { name: 'vscode', displayName: 'VS Code' },
    { name: 'claude', displayName: 'Claude Desktop' },
    { name: 'openclaw', displayName: 'OpenClaw' },
    { name: 'antigravity', displayName: 'Anti-Gravity' },
  ];

  for (const ide of ideNames) {
    const paths = idePaths.get(ide.name) || [];
    
    const existingPaths = paths.filter(isDirectory);
    const existingHistoryPaths = paths.filter(p => {
      // Check for specific history files
      const historyFile = path.join(p, 'chat_history.json');
      const sessionsDir = path.join(p, 'sessions');
      return isFile(historyFile) || isDirectory(sessionsDir);
    });

    const installed = existingPaths.length > 0 || existingHistoryPaths.length > 0;

    if (installed) {
      detected.push({
        name: ide.name,
        displayName: ide.displayName,
        logPaths: existingPaths,
        historyPaths: existingHistoryPaths,
        installed: true,
      });
    }
  }

  return detected;
}

/**
 * Get log files from IDE directory
 */
export function getLogFiles(dirPath: string): string[] {
  const files: string[] = [];

  try {
    if (!isDirectory(dirPath)) return files;

    const entries = fs.readdirSync(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);

      if (entry.isDirectory()) {
        // Recursively scan subdirectories
        files.push(...getLogFiles(fullPath));
      } else if (entry.isFile()) {
        // Check for log file patterns
        const ext = path.extname(entry.name);
        if (['.json', '.jsonl', '.log'].includes(ext)) {
          files.push(fullPath);
        }
      }
    }
  } catch (error) {
    console.error(`[LogDetector] Error scanning ${dirPath}:`, error);
  }

  return files;
}

/**
 * Get all log sources from all detected IDEs
 */
export function getAllLogSources(): LogSource[] {
  const ides = detectIDEs();
  const sources: LogSource[] = [];

  for (const ide of ides) {
    // Add log directories
    for (const logPath of ide.logPaths) {
      const files = getLogFiles(logPath);
      for (const file of files) {
        sources.push({
          ide_name: ide.name,
          path: file,
          type: 'logs',
          enabled: true,
        });
      }
    }

    // Add history directories
    for (const historyPath of ide.historyPaths) {
      const files = getLogFiles(historyPath);
      for (const file of files) {
        sources.push({
          ide_name: ide.name,
          path: file,
          type: 'history',
          enabled: true,
        });
      }
    }
  }

  return sources;
}

/**
 * Get IDE display info
 */
export function getIDEInfo(): { platform: string; home: string; ides: IDEInfo[] } {
  return {
    platform: os.platform(),
    home: os.homedir(),
    ides: detectIDEs(),
  };
}