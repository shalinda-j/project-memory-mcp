/**
 * Project Memory MCP - Importance Scoring Algorithm
 * Updated for sql.js compatibility (async)
 */

import { getDatabase, saveDatabase } from '../database/connection';
import { v4 as uuidv4 } from 'uuid';

export interface ImportanceConfig {
  decayRate: number;
  accessBoost: number;
  connectionBoost: number;
  pruneThreshold: number;
  pruneAgeDays: number;
}

const DEFAULT_CONFIG: ImportanceConfig = {
  decayRate: 0.995,
  accessBoost: 0.1,
  connectionBoost: 0.05,
  pruneThreshold: 0.1,
  pruneAgeDays: 7,
};

/**
 * Update importance score for a knowledge node
 */
export async function updateImportance(
  nodeId: string,
  eventType: 'access' | 'connection' | 'decision' = 'access',
  config: ImportanceConfig = DEFAULT_CONFIG
): Promise<number> {
  const db = await getDatabase();
  
  const node = db.queryOne<any>(
    `SELECT id, importance, access_count, last_accessed 
     FROM knowledge_nodes WHERE id = ?`,
    [nodeId]
  );
  
  if (!node) return 0;
  
  const hoursSinceLastAccess = node.last_accessed
    ? (Date.now() - new Date(node.last_accessed).getTime()) / (1000 * 60 * 60)
    : 0;
  
  let newScore = node.importance * Math.pow(config.decayRate, hoursSinceLastAccess);
  
  switch (eventType) {
    case 'access':
      newScore += config.accessBoost;
      db.execute(
        'UPDATE knowledge_nodes SET access_count = access_count + 1 WHERE id = ?',
        [nodeId]
      );
      break;
    case 'connection':
      const connResult = db.queryOne<{ count: number }>(
        'SELECT COUNT(*) as count FROM knowledge_edges WHERE source_id = ? OR target_id = ?',
        [nodeId, nodeId]
      );
      const connections = connResult?.count || 0;
      newScore += connections * config.connectionBoost;
      break;
    case 'decision':
      newScore += 0.2;
      break;
  }
  
  newScore = Math.min(1.0, Math.max(0.0, newScore));
  
  db.transaction(() => {
    db.execute(
      `UPDATE knowledge_nodes 
       SET importance = ?, last_accessed = datetime('now')
       WHERE id = ?`,
      [newScore, nodeId]
    );
    
    db.execute(
      `INSERT INTO importance_history (id, node_id, node_type, old_score, new_score, reason)
       VALUES (?, ?, 'knowledge_node', ?, ?, ?)`,
      [uuidv4(), nodeId, node.importance, newScore, eventType]
    );
  });
  
  saveDatabase();
  return newScore;
}

/**
 * Batch update all importance scores
 */
export async function updateAllImportance(config: ImportanceConfig = DEFAULT_CONFIG): Promise<{
  updated: number;
  pruned: number;
}> {
  const db = await getDatabase();
  
  const nodes = db.query<any>(
    `SELECT id, importance, access_count, last_accessed 
     FROM knowledge_nodes 
     WHERE created_at < datetime('now', '-1 hour')`
  );
  
  let updated = 0;
  let pruned = 0;
  
  for (const node of nodes) {
    const hoursSinceLastAccess = node.last_accessed
      ? (Date.now() - new Date(node.last_accessed).getTime()) / (1000 * 60 * 60)
      : 24;
    
    let newScore = node.importance * Math.pow(config.decayRate, hoursSinceLastAccess);
    
    const connResult = db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM knowledge_edges 
       WHERE source_id = ? OR target_id = ?`,
      [node.id, node.id]
    );
    const connections = connResult?.count || 0;
    newScore += connections * config.connectionBoost;
    
    newScore = Math.min(1.0, Math.max(0.0, newScore));
    
    db.execute(
      'UPDATE knowledge_nodes SET importance = ? WHERE id = ?',
      [newScore, node.id]
    );
    
    updated++;
  }
  
  // Prune low importance nodes
  const prunedNodes = db.query<any>(
    `SELECT id FROM knowledge_nodes 
     WHERE importance < ? 
     AND created_at < datetime('now', '-${config.pruneAgeDays} days')`,
    [config.pruneThreshold]
  );
  
  for (const node of prunedNodes) {
    db.execute('DELETE FROM knowledge_nodes WHERE id = ?', [node.id]);
    db.execute('DELETE FROM knowledge_edges WHERE source_id = ? OR target_id = ?', [node.id, node.id]);
    pruned++;
  }
  
  saveDatabase();
  
  console.log(`[ProjectMemory] Importance update: ${updated} updated, ${pruned} pruned`);
  
  return { updated, pruned };
}

/**
 * Get top important nodes
 */
export async function getTopImportantNodes(
  projectId: string,
  limit: number = 20
): Promise<any[]> {
  const db = await getDatabase();
  
  return db.query<any>(
    `SELECT id, node_type, name, content, importance 
     FROM knowledge_nodes 
     WHERE project_id = ? AND importance > 0.5
     ORDER BY importance DESC, last_accessed DESC
     LIMIT ?`,
    [projectId, limit]
  );
}

/**
 * Create knowledge node
 */
export async function createKnowledgeNode(
  projectId: string,
  nodeType: 'concept' | 'file' | 'function' | 'class' | 'pattern',
  name: string,
  content?: string,
  importance: number = 0.5
): Promise<string> {
  const db = await getDatabase();
  const id = uuidv4();
  
  db.execute(
    `INSERT INTO knowledge_nodes (id, project_id, node_type, name, content, importance)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, projectId, nodeType, name, content || null, importance]
  );
  
  saveDatabase();
  return id;
}

/**
 * Create knowledge edge
 */
export async function createKnowledgeEdge(
  sourceId: string,
  targetId: string,
  relationship: 'imports' | 'calls' | 'extends' | 'depends_on' | 'relates_to',
  weight: number = 1.0
): Promise<string> {
  const db = await getDatabase();
  const id = uuidv4();
  
  db.execute(
    `INSERT INTO knowledge_edges (id, source_id, target_id, relationship, weight)
     VALUES (?, ?, ?, ?, ?)`,
    [id, sourceId, targetId, relationship, weight]
  );
  
  saveDatabase();
  
  // Boost importance
  await updateImportance(sourceId, 'connection');
  await updateImportance(targetId, 'connection');
  
  return id;
}