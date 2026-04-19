/**
 * IDE Log Integration - Log Registry
 * Track known log sources in database
 */

import { getDatabase, saveDatabase } from '../database/connection';
import { v4 as uuidv4 } from 'uuid';
import { LogSource } from './logDetector';

export interface RegisteredSource {
  id: string;
  ide_name: string;
  path: string;
  type: string;
  enabled: boolean;
  last_scan: string | null;
  file_count: number;
  total_bytes: number;
}

/**
 * Register log source in database
 */
export async function registerLogSource(source: LogSource): Promise<string> {
  const db = await getDatabase();
  const id = uuidv4();

  // Check if already registered
  const existing = db.queryOne<any>(
    'SELECT id FROM log_sources WHERE path = ?',
    [source.path]
  );

  if (existing) {
    // Update existing
    db.execute(
      'UPDATE log_sources SET enabled = ?, last_scan = datetime("now") WHERE id = ?',
      [source.enabled ? 1 : 0, existing.id]
    );
    saveDatabase();
    return existing.id;
  }

  // Create new
  db.execute(
    `INSERT INTO log_sources (id, ide_name, path, type, enabled, last_scan)
     VALUES (?, ?, ?, ?, ?, datetime("now"))`,
    [id, source.ide_name, source.path, source.type, source.enabled ? 1 : 0]
  );

  saveDatabase();
  return id;
}

/**
 * Register all log sources from detector
 */
export async function registerAllSources(sources: LogSource[]): Promise<number> {
  const db = await getDatabase();
  let count = 0;

  db.transaction(() => {
    for (const source of sources) {
      const id = uuidv4();

      // Check if exists
      const existing = db.queryOne<any>(
        'SELECT id FROM log_sources WHERE path = ?',
        [source.path]
      );

      if (!existing) {
        db.execute(
          `INSERT INTO log_sources (id, ide_name, path, type, enabled, last_scan)
           VALUES (?, ?, ?, ?, ?, datetime("now"))`,
          [id, source.ide_name, source.path, source.type, source.enabled ? 1 : 0]
        );
        count++;
      }
    }
  });

  saveDatabase();
  console.log(`[LogRegistry] Registered ${count} new log sources`);
  return count;
}

/**
 * Get all registered sources
 */
export async function getRegisteredSources(): Promise<RegisteredSource[]> {
  const db = await getDatabase();

  const rows = db.query<any>(
    `SELECT id, ide_name, path, type, enabled, last_scan 
     FROM log_sources 
     WHERE enabled = 1 
     ORDER BY ide_name, path`
  );

  return rows.map(row => ({
    id: row.id,
    ide_name: row.ide_name,
    path: row.path,
    type: row.type,
    enabled: row.enabled === 1,
    last_scan: row.last_scan,
    file_count: 0,
    total_bytes: 0,
  }));
}

/**
 * Get sources for specific IDE
 */
export async function getSourcesForIDE(ideName: string): Promise<RegisteredSource[]> {
  const db = await getDatabase();

  const rows = db.query<any>(
    `SELECT id, ide_name, path, type, enabled, last_scan 
     FROM log_sources 
     WHERE ide_name = ? AND enabled = 1`,
    [ideName]
  );

  return rows.map(row => ({
    id: row.id,
    ide_name: row.ide_name,
    path: row.path,
    type: row.type,
    enabled: row.enabled === 1,
    last_scan: row.last_scan,
    file_count: 0,
    total_bytes: 0,
  }));
}

/**
 * Update last scan timestamp
 */
export async function updateLastScan(sourceId: string): Promise<void> {
  const db = await getDatabase();

  db.execute(
    'UPDATE log_sources SET last_scan = datetime("now") WHERE id = ?',
    [sourceId]
  );

  saveDatabase();
}

/**
 * Disable a log source
 */
export async function disableSource(sourceId: string): Promise<void> {
  const db = await getDatabase();

  db.execute(
    'UPDATE log_sources SET enabled = 0 WHERE id = ?',
    [sourceId]
  );

  saveDatabase();
}

/**
 * Enable a log source
 */
export async function enableSource(sourceId: string): Promise<void> {
  const db = await getDatabase();

  db.execute(
    'UPDATE log_sources SET enabled = 1 WHERE id = ?',
    [sourceId]
  );

  saveDatabase();
}

/**
 * Clear all registered sources
 */
export async function clearAllSources(): Promise<void> {
  const db = await getDatabase();

  db.execute('DELETE FROM log_sources');
  saveDatabase();
}

/**
 * Get registry stats
 */
export async function getRegistryStats(): Promise<{
  totalSources: number;
  enabledSources: number;
  ides: string[];
}> {
  const db = await getDatabase();

  const total = db.queryOne<{ count: number }>(
    'SELECT COUNT(*) as count FROM log_sources'
  );

  const enabled = db.queryOne<{ count: number }>(
    'SELECT COUNT(*) as count FROM log_sources WHERE enabled = 1'
  );

  const ides = db.query<{ ide_name: string }>(
    'SELECT DISTINCT ide_name FROM log_sources WHERE enabled = 1'
  ).map(r => r.ide_name);

  return {
    totalSources: total?.count || 0,
    enabledSources: enabled?.count || 0,
    ides,
  };
}