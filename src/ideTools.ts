/**
 * Project Memory MCP - IDE Integration MCP Tools
 * Additional tools for IDE log detection and import
 */

import { getDatabase, saveDatabase } from './database/connection';
import { detectIDEs, getIDEInfo, getAllLogSources, getLogFiles } from './scanner/logDetector';
import { registerAllSources, getRegistryStats, getRegisteredSources } from './scanner/logRegistry';
import { quickScan } from './scanner/logScanner';
import { importLogs, getImportStatus } from './import/logImporter';

export interface IDEToolResult {
  success: boolean;
  data?: any;
  error?: string;
}

/**
 * MCP Tool: ide_detect
 * Detect installed IDEs on system
 */
export async function toolIDEDetect(): Promise<IDEToolResult> {
  try {
    const info = getIDEInfo();
    return {
      success: true,
      data: {
        platform: info.platform,
        home: info.home,
        ides: info.ides.map(ide => ({
          name: ide.name,
          displayName: ide.displayName,
          installed: ide.installed,
          logPaths: ide.logPaths,
          historyPaths: ide.historyPaths,
        })),
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * MCP Tool: ide_scan
 * Scan IDE folders for log files
 */
export async function toolIDEScan(ideName?: string): Promise<IDEToolResult> {
  try {
    const result = await quickScan();
    
    let files = result.files;
    if (ideName) {
      files = files.filter(f => f.includes(ideName));
    }

    return {
      success: true,
      data: {
        totalFiles: files.length,
        ides: result.ides.map(i => i.displayName),
        files: files.slice(0, 100), // First 100
        filesByIDE: groupFilesByIDE(files, result.ides),
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

function groupFilesByIDE(files: string[], ides: any[]): Record<string, number> {
  const groups: Record<string, number> = {};
  for (const file of files) {
    for (const ide of ides) {
      if (file.includes(ide.name) || file.toLowerCase().includes(ide.displayName.toLowerCase())) {
        groups[ide.name] = (groups[ide.name] || 0) + 1;
        break;
      }
    }
    if (!Object.keys(groups).some(k => file.includes(k))) {
      groups['unknown'] = (groups['unknown'] || 0) + 1;
    }
  }
  return groups;
}

/**
 * MCP Tool: ide_register
 * Register detected log sources in database
 */
export async function toolIDERegister(): Promise<IDEToolResult> {
  try {
    const sources = getAllLogSources();
    const count = await registerAllSources(sources);
    const stats = await getRegistryStats();

    return {
      success: true,
      data: {
        registered: count,
        totalSources: stats.totalSources,
        enabledSources: stats.enabledSources,
        ides: stats.ides,
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * MCP Tool: ide_import
 * Import logs from IDE folders to database
 */
export async function toolIDEImport(options: {
  maxFiles?: number;
  maxBytes?: number;
  ideName?: string;
}): Promise<IDEToolResult> {
  try {
    const scanResult = await quickScan();
    let files = scanResult.files;

    if (options.ideName) {
      files = files.filter(f => f.includes(options.ideName));
    }

    const result = await importLogs(files, {
      maxFilesPerDay: options.maxFiles || 100,
      maxBytesPerDay: options.maxBytes || 5 * 1024 * 1024,
      priority: 'recent',
      enabledIDEs: options.ideName ? [options.ideName] : ['cursor', 'claude', 'openclaw', 'vscode'],
    });

    return {
      success: true,
      data: {
        filesImported: result.filesImported,
        messagesImported: result.messagesImported,
        codeChangesImported: result.codeChangesImported,
        bytesImported: result.bytesImported,
        duplicates: result.duplicates,
        skipped: result.skipped,
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * MCP Tool: ide_status
 * Get IDE integration status
 */
export async function toolIDEStatus(): Promise<IDEToolResult> {
  try {
    const db = await getDatabase();
    const registryStats = await getRegistryStats();
    const importStatus = await getImportStatus();
    const dbStats = db.getStats();

    // Get import stats by IDE
    const importByIDE = db.query<any>(
      `SELECT ide_name, COUNT(*) as count, SUM(bytes_imported) as bytes
       FROM log_sources ls
       JOIN log_imports li ON ls.path = li.log_path
       WHERE li.import_status = 'done'
       GROUP BY ide_name`
    );

    return {
      success: true,
      data: {
        registry: registryStats,
        imports: {
          today: importStatus,
          byIDE: importByIDE,
        },
        database: dbStats,
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * MCP Tool: ide_sources
 * Get registered log sources
 */
export async function toolIDESources(ideName?: string): Promise<IDEToolResult> {
  try {
    const sources = await getRegisteredSources();
    
    let filtered = sources;
    if (ideName) {
      filtered = sources.filter(s => s.ide_name === ideName);
    }

    return {
      success: true,
      data: {
        total: sources.length,
        filtered: filtered.length,
        sources: filtered.slice(0, 50).map(s => ({
          ide: s.ide_name,
          path: s.path,
          type: s.type,
          enabled: s.enabled,
          lastScan: s.last_scan,
        })),
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * MCP Tool: ide_clear
 * Clear import history
 */
export async function toolIDEClear(): Promise<IDEToolResult> {
  try {
    const db = await getDatabase();
    
    db.execute('DELETE FROM log_imports');
    db.execute('DELETE FROM log_sources');
    saveDatabase();

    return {
      success: true,
      data: { message: 'IDE integration data cleared' },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}