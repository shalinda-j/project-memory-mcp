/**
 * IDE Log Integration - Log Scanner
 * Watch IDE folders for new/modified logs
 * Real-time file watching with FileSystemWatcher
 */

import * as fs from 'fs';
import * as path from 'path';
import { detectIDEs, getLogFiles, IDEInfo } from './logDetector';
import { registerLogSource, registerAllSources, getRegisteredSources, updateLastScan } from './logRegistry';

export interface ScannerConfig {
  watchInterval: number;      // ms between scans (default: 60000 = 1 min)
  enableWatching: boolean;     // Enable real-time watching
  scanOnStartup: boolean;      // Scan all folders on startup
}

const DEFAULT_CONFIG: ScannerConfig = {
  watchInterval: 60000,
  enableWatching: true,
  scanOnStartup: true,
};

export type ScanCallback = (files: string[]) => void;
export type ChangeCallback = (filePath: string, eventType: 'add' | 'change' | 'remove') => void;

/**
 * Log Scanner - Watch and detect IDE logs
 */
export class LogScanner {
  private config: ScannerConfig;
  private watchers: Map<string, fs.FSWatcher> = new Map();
  private scanTimer?: NodeJS.Timeout;
  private onScan?: ScanCallback;
  private onChange?: ChangeCallback;
  private running: boolean = false;
  private stats: {
    scansCompleted: number;
    filesDetected: number;
    filesProcessed: number;
    lastScanTime: string | null;
  };

  constructor(config: ScannerConfig = DEFAULT_CONFIG) {
    this.config = config;
    this.stats = {
      scansCompleted: 0,
      filesDetected: 0,
      filesProcessed: 0,
      lastScanTime: null,
    };
  }

  /**
   * Start scanner - watch folders and periodic scan
   */
  async start(onScan?: ScanCallback, onChange?: ChangeCallback): Promise<void> {
    if (this.running) return;

    this.onScan = onScan;
    this.onChange = onChange;
    this.running = true;

    console.log('[LogScanner] Starting...');
    
    // Detect installed IDEs
    const ides = detectIDEs();
    console.log(`[LogScanner] Detected IDEs: ${ides.map(i => i.displayName).join(', ')}`);

    // Initial scan
    if (this.config.scanOnStartup) {
      await this.scanAll();
    }

    // Setup watchers
    if (this.config.enableWatching) {
      this.setupWatchers(ides);
    }

    // Setup periodic scan
    this.scanTimer = setInterval(() => {
      this.scanAll();
    }, this.config.watchInterval);

    console.log('[LogScanner] Running');
  }

  /**
   * Stop scanner
   */
  stop(): void {
    if (!this.running) return;

    // Stop timer
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = undefined;
    }

    // Close watchers
    for (const [path, watcher] of this.watchers) {
      watcher.close();
    }
    this.watchers.clear();

    this.running = false;
    console.log('[LogScanner] Stopped');
  }

  /**
   * Setup file watchers for IDE directories
   */
  private setupWatchers(ides: IDEInfo[]): void {
    for (const ide of ides) {
      // Watch log paths
      for (const logPath of ide.logPaths) {
        this.watchDirectory(logPath, ide.name);
      }

      // Watch history paths
      for (const historyPath of ide.historyPaths) {
        this.watchDirectory(historyPath, ide.name);
      }
    }
  }

  /**
   * Watch a directory for file changes
   */
  private watchDirectory(dirPath: string, ideName: string): void {
    try {
      if (!fs.existsSync(dirPath)) {
        console.log(`[LogScanner] Directory not found: ${dirPath}`);
        return;
      }

      const watcher = fs.watch(dirPath, { recursive: true }, (eventType, filename) => {
        if (!filename) return;

        const filePath = path.join(dirPath, filename);

        // Check if log file
        const ext = path.extname(filename);
        if (!['.json', '.jsonl', '.log'].includes(ext)) return;

        console.log(`[LogScanner] Change detected: ${eventType} ${filePath}`);

        if (this.onChange) {
          if (eventType === 'rename') {
            // Check if file was added or removed
            if (fs.existsSync(filePath)) {
              this.onChange(filePath, 'add');
            } else {
              this.onChange(filePath, 'remove');
            }
          } else if (eventType === 'change') {
            this.onChange(filePath, 'change');
          }
        }
      });

      this.watchers.set(dirPath, watcher);
      console.log(`[LogScanner] Watching: ${dirPath} (${ideName})`);
    } catch (error: any) {
      console.error(`[LogScanner] Error watching ${dirPath}:`, error.message);
    }
  }

  /**
   * Scan all IDE directories for log files
   */
  async scanAll(): Promise<string[]> {
    console.log('[LogScanner] Scanning all IDE directories...');

    const ides = detectIDEs();
    const allFiles: string[] = [];

    for (const ide of ides) {
      for (const logPath of ide.logPaths) {
        const files = getLogFiles(logPath);
        allFiles.push(...files);
        console.log(`[LogScanner] Found ${files.length} files in ${logPath}`);
      }

      for (const historyPath of ide.historyPaths) {
        const files = getLogFiles(historyPath);
        allFiles.push(...files);
        console.log(`[LogScanner] Found ${files.length} files in ${historyPath}`);
      }
    }

    this.stats.scansCompleted++;
    this.stats.filesDetected = allFiles.length;
    this.stats.lastScanTime = new Date().toISOString();

    // Notify callback
    if (this.onScan) {
      this.onScan(allFiles);
    }

    console.log(`[LogScanner] Scan complete: ${allFiles.length} total files`);
    return allFiles;
  }

  /**
   * Scan specific IDE directory
   */
  async scanIDE(ideName: string): Promise<string[]> {
    const ides = detectIDEs();
    const ide = ides.find(i => i.name === ideName);

    if (!ide) {
      console.log(`[LogScanner] IDE not found: ${ideName}`);
      return [];
    }

    const files: string[] = [];

    for (const logPath of ide.logPaths) {
      files.push(...getLogFiles(logPath));
    }

    for (const historyPath of ide.historyPaths) {
      files.push(...getLogFiles(historyPath));
    }

    return files;
  }

  /**
   * Get scanner stats
   */
  getStats(): typeof this.stats {
    return { ...this.stats };
  }

  /**
   * Check if scanner is running
   */
  isRunning(): boolean {
    return this.running;
  }

  /**
   * Get watched directories
   */
  getWatchedDirectories(): string[] {
    return Array.from(this.watchers.keys());
  }
}

// Singleton instance
let scannerInstance: LogScanner | null = null;

/**
 * Get scanner singleton
 */
export function getScanner(config?: ScannerConfig): LogScanner {
  if (!scannerInstance) {
    scannerInstance = new LogScanner(config || DEFAULT_CONFIG);
  }
  return scannerInstance;
}

/**
 * Stop scanner singleton
 */
export function stopScanner(): void {
  if (scannerInstance) {
    scannerInstance.stop();
    scannerInstance = null;
  }
}

/**
 * Quick scan - one-time scan without starting continuous watching
 */
export async function quickScan(): Promise<{ ides: IDEInfo[]; files: string[] }> {
  const ides = detectIDEs();
  const files: string[] = [];

  for (const ide of ides) {
    for (const logPath of ide.logPaths) {
      files.push(...getLogFiles(logPath));
    }
    for (const historyPath of ide.historyPaths) {
      files.push(...getLogFiles(historyPath));
    }
  }

  return { ides, files };
}