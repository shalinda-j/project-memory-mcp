/**
 * Project Memory MCP - Semantic Search Module
 * Hybrid search: keyword (LIKE) + optional embeddings
 */

import { getDatabase } from '../database/connection';

export interface SearchConfig {
  useEmbeddings: boolean;
  embeddingModel: string;
  maxResults: number;
}

const DEFAULT_CONFIG: SearchConfig = {
  useEmbeddings: false, // Disabled by default (no GPU)
  embeddingModel: 'all-MiniLM-L6-v2',
  maxResults: 20,
};

/**
 * Keyword-based search (no GPU required)
 * Uses LIKE patterns for matching
 */
export async function keywordSearch(
  projectId: string,
  query: string,
  limit: number = 10
): Promise<SearchResult[]> {
  const db = await getDatabase();
  const results: SearchResult[] = [];

  // Search messages
  const messages = db.query<any>(
    `SELECT m.id, m.content, m.role, m.created_at, s.tool_name
     FROM messages m
     JOIN sessions s ON m.session_id = s.id
     WHERE s.project_id = ? AND m.content LIKE ?
     ORDER BY m.created_at DESC
     LIMIT ?`,
    [projectId, `%${query}%`, limit]
  );

  for (const msg of messages) {
    results.push({
      id: msg.id,
      type: 'message',
      content: msg.content,
      score: calculateRelevance(query, msg.content),
      metadata: { role: msg.role, tool: msg.tool_name, created: msg.created_at },
    });
  }

  // Search decisions
  const decisions = db.query<any>(
    `SELECT id, decision, rationale, impact, created_at
     FROM decisions
     WHERE project_id = ? AND (decision LIKE ? OR rationale LIKE ?)
     ORDER BY created_at DESC
     LIMIT ?`,
    [projectId, `%${query}%`, `%${query}%`, limit / 2]
  );

  for (const dec of decisions) {
    results.push({
      id: dec.id,
      type: 'decision',
      content: dec.decision,
      score: calculateRelevance(query, dec.decision + ' ' + (dec.rationale || '')),
      metadata: { impact: dec.impact, rationale: dec.rationale },
    });
  }

  // Search learnings
  const learnings = db.query<any>(
    `SELECT id, pattern_type, pattern, solution, frequency, confidence
     FROM learnings
     WHERE project_id = ? AND (pattern LIKE ? OR solution LIKE ?)
     ORDER BY frequency DESC, confidence DESC
     LIMIT ?`,
    [projectId, `%${query}%`, `%${query}%`, limit / 2]
  );

  for (const learn of learnings) {
    results.push({
      id: learn.id,
      type: 'learning',
      content: learn.pattern,
      score: learn.confidence * (1 + learn.frequency / 10),
      metadata: { type: learn.pattern_type, solution: learn.solution },
    });
  }

  // Search knowledge nodes
  const knowledge = db.query<any>(
    `SELECT id, node_type, name, content, importance
     FROM knowledge_nodes
     WHERE project_id = ? AND (name LIKE ? OR content LIKE ?)
     ORDER BY importance DESC
     LIMIT ?`,
    [projectId, `%${query}%`, `%${query}%`, limit / 2]
  );

  for (const kn of knowledge) {
    results.push({
      id: kn.id,
      type: 'knowledge',
      content: kn.name + ': ' + (kn.content || ''),
      score: kn.importance,
      metadata: { node_type: kn.node_type },
    });
  }

  // Sort by score and return top results
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

/**
 * Calculate relevance score based on query match
 * Simple frequency-based scoring (no embeddings)
 */
function calculateRelevance(query: string, content: string): number {
  const queryTerms = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);
  const contentLower = content.toLowerCase();
  
  let score = 0;
  for (const term of queryTerms) {
    const count = (contentLower.match(new RegExp(term, 'g')) || []).length;
    score += count;
  }
  
  // Normalize to 0-1 range
  return Math.min(1.0, score / Math.max(queryTerms.length, 1));
}

/**
 * Multi-field search with filters
 */
export async function advancedSearch(
  projectId: string,
  query: string,
  filters: {
    type?: 'message' | 'decision' | 'learning' | 'knowledge';
    startDate?: string;
    endDate?: string;
    minScore?: number;
  },
  limit: number = 20
): Promise<SearchResult[]> {
  const db = await getDatabase();
  const results: SearchResult[] = [];

  const type = filters.type || 'all';
  const minScore = filters.minScore || 0;

  // Build search based on type filter
  if (type === 'message' || type === 'all') {
    const messages = db.query<any>(
      `SELECT m.id, m.content, m.role, m.created_at
       FROM messages m
       JOIN sessions s ON m.session_id = s.id
       WHERE s.project_id = ? 
       AND m.content LIKE ?
       AND (? IS NULL OR m.created_at >= ?)
       AND (? IS NULL OR m.created_at <= ?)
       ORDER BY m.created_at DESC
       LIMIT ?`,
      [projectId, `%${query}%`, filters.startDate || null, filters.startDate || null, 
       filters.endDate || null, filters.endDate || null, limit]
    );

    for (const msg of messages) {
      const score = calculateRelevance(query, msg.content);
      if (score >= minScore) {
        results.push({
          id: msg.id,
          type: 'message',
          content: msg.content,
          score,
          metadata: { role: msg.role, created: msg.created_at },
        });
      }
    }
  }

  if (type === 'decision' || type === 'all') {
    const decisions = db.query<any>(
      `SELECT id, decision, rationale, impact, created_at
       FROM decisions
       WHERE project_id = ? 
       AND (decision LIKE ? OR rationale LIKE ?)
       AND (? IS NULL OR created_at >= ?)
       AND (? IS NULL OR created_at <= ?)
       ORDER BY created_at DESC
       LIMIT ?`,
      [projectId, `%${query}%`, `%${query}%`, filters.startDate || null, filters.startDate || null,
       filters.endDate || null, filters.endDate || null, limit]
    );

    for (const dec of decisions) {
      const score = calculateRelevance(query, dec.decision + ' ' + (dec.rationale || ''));
      if (score >= minScore) {
        results.push({
          id: dec.id,
          type: 'decision',
          content: dec.decision,
          score,
          metadata: { impact: dec.impact, rationale: dec.rationale },
        });
      }
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

export interface SearchResult {
  id: string;
  type: string;
  content: string;
  score: number;
  metadata?: Record<string, any>;
}

/**
 * Get related content (knowledge graph traversal)
 */
export async function getRelated(
  nodeId: string,
  depth: number = 2
): Promise<{ nodes: any[]; edges: any[] }> {
  const db = await getDatabase();
  
  const nodes: any[] = [];
  const edges: any[] = [];
  const visited = new Set<string>();
  
  // BFS traversal
  const queue = [nodeId];
  visited.add(nodeId);
  
  while (queue.length > 0 && depth > 0) {
    const current = queue.shift()!;
    
    // Get node info
    const node = db.queryOne<any>(
      'SELECT * FROM knowledge_nodes WHERE id = ?',
      [current]
    );
    
    if (node) {
      nodes.push(node);
    }
    
    // Get edges
    const outgoing = db.query<any>(
      'SELECT * FROM knowledge_edges WHERE source_id = ?',
      [current]
    );
    
    const incoming = db.query<any>(
      'SELECT * FROM knowledge_edges WHERE target_id = ?',
      [current]
    );
    
    for (const edge of [...outgoing, ...incoming]) {
      edges.push(edge);
      
      const nextId = edge.source_id === current ? edge.target_id : edge.source_id;
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push(nextId);
      }
    }
    
    depth--;
  }
  
  return { nodes, edges };
}