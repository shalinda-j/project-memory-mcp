/**
 * Project Memory MCP - Background Scheduler
 * Updated for sql.js compatibility (async)
 */

import { getDatabase, saveDatabase } from '../database/connection';
import { updateAllImportance } from './importance';
import { compressOldSessions } from './compression';
import { extractSessionPatterns, savePatterns } from './patterns';

export interface SchedulerConfig {
  patternExtractInterval: number;
  compressInterval: number;
  importanceInterval: number;
}

const DEFAULT_CONFIG: SchedulerConfig = {
  patternExtractInterval: 300000,
  compressInterval: 3600000,
  importanceInterval: 21600000,
};

export class BackgroundScheduler {
  private config: SchedulerConfig;
  private running: boolean = false;
  private timers: NodeJS.Timeout[] = [];
  private stats: {
    patternExtractRuns: number;
    compressRuns: number;
    importanceRuns: number;
    lastRun: string | null;
  };

  constructor(config: SchedulerConfig = DEFAULT_CONFIG) {
    this.config = config;
    this.stats = {
      patternExtractRuns: 0,
      compressRuns: 0,
      importanceRuns: 0,
      lastRun: null,
    };
  }

  start(): void {
    if (this.running) return;
    
    this.running = true;
    
    console.log('[ProjectMemory] Background scheduler started');
    
    this.timers.push(
      setInterval(() => this.runPatternExtraction(), this.config.patternExtractInterval)
    );
    
    this.timers.push(
      setInterval(() => this.runCompression(), this.config.compressInterval)
    );
    
    this.timers.push(
      setInterval(() => this.runImportanceUpdate(), this.config.importanceInterval)
    );
  }

  stop(): void {
    if (!this.running) return;
    
    for (const timer of this.timers) {
      clearInterval(timer);
    }
    this.timers = [];
    this.running = false;
    
    console.log('[ProjectMemory] Background scheduler stopped');
  }

  private async runPatternExtraction(): Promise<void> {
    try {
      const db = await getDatabase();
      
      const sessions = db.query<any>(
        `SELECT id, project_id FROM sessions 
         WHERE started_at > datetime('now', '-5 minutes')
         AND ended_at IS NULL`
      );
      
      for (const session of sessions) {
        const patterns = await extractSessionPatterns(session.id);
        if (patterns.length > 0) {
          await savePatterns(session.project_id, session.id, patterns);
        }
      }
      
      this.stats.patternExtractRuns++;
      this.stats.lastRun = new Date().toISOString();
      
      console.log(`[ProjectMemory] Pattern extraction: ${sessions.length} sessions`);
    } catch (error) {
      console.error('[ProjectMemory] Pattern extraction error:', error);
    }
  }

  private async runCompression(): Promise<void> {
    try {
      const result = await compressOldSessions();
      this.stats.compressRuns++;
      this.stats.lastRun = new Date().toISOString();
    } catch (error) {
      console.error('[ProjectMemory] Compression error:', error);
    }
  }

  private async runImportanceUpdate(): Promise<void> {
    try {
      const result = await updateAllImportance();
      this.stats.importanceRuns++;
      this.stats.lastRun = new Date().toISOString();
    } catch (error) {
      console.error('[ProjectMemory] Importance update error:', error);
    }
  }

  getStats(): typeof this.stats {
    return { ...this.stats };
  }

  isRunning(): boolean {
    return this.running;
  }
}

let schedulerInstance: BackgroundScheduler | null = null;

export function getScheduler(config?: SchedulerConfig): BackgroundScheduler {
  if (!schedulerInstance) {
    schedulerInstance = new BackgroundScheduler(config || DEFAULT_CONFIG);
  }
  return schedulerInstance;
}

export function stopScheduler(): void {
  if (schedulerInstance) {
    schedulerInstance.stop();
    schedulerInstance = null;
  }
}