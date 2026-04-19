/**
 * IDE Log Integration - Import Scheduler
 * Background job for daily imports
 * Configurable intervals and limits
 */

import { getDatabase, saveDatabase } from '../database/connection';
import { quickScan } from '../scanner/logScanner';
import { parseLogs } from '../parser/logParser';
import { batchProcessLayers } from '../layers/layerBuilder';
import { getRegistryStats } from '../scanner/logRegistry';

export interface SchedulerConfig {
  importInterval: number;        // ms between imports (default: 1 hour)
  maxFilesPerRun: number;        // Max files per import run
  maxBytesPerRun: number;        // Max bytes per import run
  enableAutoImport: boolean;     // Enable automatic imports
  priority: 'recent' | 'oldest'; // Priority order
}

const DEFAULT_CONFIG: SchedulerConfig = {
  importInterval: 3600000,       // 1 hour
  maxFilesPerRun: 100,
  maxBytesPerRun: 5 * 1024 * 1024, // 5MB
  enableAutoImport: true,
  priority: 'recent',
};

export interface ImportRunResult {
  timestamp: string;
  filesScanned: number;
  filesParsed: number;
  layersProcessed: {
    l0: number;
    l1: number;
    l2: number;
    l3: number;
  };
  totalStored: number;
  totalErrors: number;
  durationMs: number;
}

export type ImportCallback = (result: ImportRunResult) => void;

/**
 * Import Scheduler - Background import job
 */
export class ImportScheduler {
  private config: SchedulerConfig;
  private timer?: NodeJS.Timeout;
  private running: boolean = false;
  private onImport?: ImportCallback;
  private stats: {
    runsCompleted: number;
    totalFilesImported: number;
    totalBytesImported: number;
    lastRunTime: string | null;
    errors: number;
  };

  constructor(config: SchedulerConfig = DEFAULT_CONFIG) {
    this.config = config;
    this.stats = {
      runsCompleted: 0,
      totalFilesImported: 0,
      totalBytesImported: 0,
      lastRunTime: null,
      errors: 0,
    };
  }

  /**
   * Start scheduler
   */
  start(onImport?: ImportCallback): void {
    if (this.running) return;

    this.running = true;
    this.onImport = onImport;

    console.log('[ImportScheduler] Starting...');
    console.log(`  Interval: ${this.config.importInterval / 1000}s`);
    console.log(`  Max files per run: ${this.config.maxFilesPerRun}`);
    console.log(`  Max bytes per run: ${this.config.maxBytesPerRun}`);

    // Run immediately
    if (this.config.enableAutoImport) {
      this.runImport();
    }

    // Schedule recurring imports
    this.timer = setInterval(() => {
      if (this.config.enableAutoImport) {
        this.runImport();
      }
    }, this.config.importInterval);

    console.log('[ImportScheduler] Running');
  }

  /**
   * Stop scheduler
   */
  stop(): void {
    if (!this.running) return;

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }

    this.running = false;
    console.log('[ImportScheduler] Stopped');
  }

  /**
   * Run import job
   */
  async runImport(): Promise<ImportRunResult> {
    const startTime = Date.now();
    console.log('[ImportScheduler] Running import...');

    const result: ImportRunResult = {
      timestamp: new Date().toISOString(),
      filesScanned: 0,
      filesParsed: 0,
      layersProcessed: { l0: 0, l1: 0, l2: 0, l3: 0 },
      totalStored: 0,
      totalErrors: 0,
      durationMs: 0,
    };

    try {
      // Step 1: Scan for log files
      const scanResult = await quickScan();
      result.filesScanned = scanResult.files.length;

      console.log(`[ImportScheduler] Found ${result.filesScanned} files`);

      // Step 2: Apply limits
      let filesToProcess = scanResult.files;
      
      if (this.config.priority === 'recent') {
        filesToProcess.sort((a, b) => {
          const aTime = fs.statSync(a).mtime.getTime();
          const bTime = fs.statSync(b).mtime.getTime();
          return bTime - aTime;
        });
      } else {
        filesToProcess.sort((a, b) => {
          const aTime = fs.statSync(a).mtime.getTime();
          const bTime = fs.statSync(b).mtime.getTime();
          return aTime - bTime;
        });
      }

      // Limit files
      filesToProcess = filesToProcess.slice(0, this.config.maxFilesPerRun);

      // Limit bytes
      let totalBytes = 0;
      filesToProcess = filesToProcess.filter(f => {
        const size = fs.statSync(f).size;
        if (totalBytes + size > this.config.maxBytesPerRun) {
          return false;
        }
        totalBytes += size;
        return true;
      });

      console.log(`[ImportScheduler] Processing ${filesToProcess.length} files (${totalBytes} bytes)`);

      // Step 3: Parse logs
      const parsedLogs = parseLogs(filesToProcess);
      result.filesParsed = parsedLogs.length;

      console.log(`[ImportScheduler] Parsed ${result.filesParsed} logs`);

      // Step 4: Process through layers
      if (parsedLogs.length > 0) {
        const layerStats = await batchProcessLayers(parsedLogs);
        
        result.layersProcessed = {
          l0: layerStats.byLayer.l0,
          l1: layerStats.byLayer.l1,
          l2: layerStats.byLayer.l2,
          l3: layerStats.byLayer.l3,
        };
        result.totalStored = layerStats.totalStored;
        result.totalErrors = layerStats.totalErrors;

        console.log(`[ImportScheduler] Layers: L0=${layerStats.byLayer.l0}, L1=${layerStats.byLayer.l1}, L2=${layerStats.byLayer.l2}, L3=${layerStats.byLayer.l3}`);
      }

      // Update stats
      this.stats.runsCompleted++;
      this.stats.totalFilesImported += result.filesParsed;
      this.stats.totalBytesImported += totalBytes;
      this.stats.lastRunTime = result.timestamp;
      this.stats.errors += result.totalErrors;

      // Save import record
      const db = await getDatabase();
      db.execute(
        `INSERT INTO stats (stat_type, stat_key, stat_value, recorded_at)
         VALUES ('import', 'files_imported', ?, datetime("now"))`,
        [result.filesParsed]
      );
      saveDatabase();

      result.durationMs = Date.now() - startTime;
      console.log(`[ImportScheduler] Complete: ${result.durationMs}ms`);

      // Callback
      if (this.onImport) {
        this.onImport(result);
      }
    } catch (error: any) {
      console.error('[ImportScheduler] Error:', error.message);
      result.totalErrors = 1;
      this.stats.errors++;
    }

    return result;
  }

  /**
   * Get scheduler stats
   */
  getStats(): typeof this.stats & { config: SchedulerConfig; running: boolean } {
    return {
      ...this.stats,
      config: this.config,
      running: this.running,
    };
  }

  /**
   * Check if running
   */
  isRunning(): boolean {
    return this.running;
  }

  /**
   * Update config
   */
  setConfig(config: Partial<SchedulerConfig>): void {
    this.config = { ...this.config, ...config };
    console.log('[ImportScheduler] Config updated:', this.config);
  }
}

// Import fs for file operations
import * as fs from 'fs';

// Singleton
let schedulerInstance: ImportScheduler | null = null;

/**
 * Get scheduler singleton
 */
export function getImportScheduler(config?: SchedulerConfig): ImportScheduler {
  if (!schedulerInstance) {
    schedulerInstance = new ImportScheduler(config || DEFAULT_CONFIG);
  }
  return schedulerInstance;
}

/**
 * Stop scheduler singleton
 */
export function stopImportScheduler(): void {
  if (schedulerInstance) {
    schedulerInstance.stop();
    schedulerInstance = null;
  }
}

/**
 * Run one-time import (no scheduler)
 */
export async function oneTimeImport(config: Partial<SchedulerConfig> = {}): Promise<ImportRunResult> {
  const scheduler = new ImportScheduler({ ...DEFAULT_CONFIG, ...config, enableAutoImport: false });
  return await scheduler.runImport();
}