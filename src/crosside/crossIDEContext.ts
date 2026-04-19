/**
 * IDE Log Integration - Cross-IDE Context Builder
 * Aggregate context from all IDE sources
 * Unified memory for any AI tool
 */

import { getDatabase } from '../database/connection';
import { getTopImportantNodes } from '../learning/importance';

export interface CrossIDEConfig {
  maxTokens: number;
  maxMessages: number;
  maxDecisions: number;
  maxLearnings: number;
  maxKnowledge: number;
  includeCodeChanges: boolean;
  idePriority: string[];  // Which IDEs to prioritize
}

const DEFAULT_CONFIG: CrossIDEConfig = {
  maxTokens: 2000,
  maxMessages: 20,
  maxDecisions: 10,
  maxLearnings: 10,
  maxKnowledge: 15,
  includeCodeChanges: true,
  idePriority: ['cursor', 'claude', 'openclaw', 'vscode'],
};

export interface CrossIDEContext {
  sources: {
    ide: string;
    messageCount: number;
    lastActivity: string;
  }[];
  messages: {
    ide: string;
    role: string;
    content: string;
    timestamp: string;
  }[];
  decisions: {
    ide: string;
    decision: string;
    rationale?: string;
    impact: string;
  }[];
  learnings: {
    pattern: string;
    type: string;
    frequency: number;
    confidence: number;
  }[];
  knowledge: {
    name: string;
    importance: number;
    nodeType: string;
  }[];
  codeChanges: {
    ide: string;
    filePath: string;
    operation: string;
    timestamp: string;
  }[];
  totalTokens: number;
}

/**
 * Build cross-IDE context
 */
export async function buildCrossIDEContext(
  projectId: string | null,
  config: CrossIDEConfig = DEFAULT_CONFIG
): Promise<CrossIDEContext> {
  const db = await getDatabase();

  const context: CrossIDEContext = {
    sources: [],
    messages: [],
    decisions: [],
    learnings: [],
    knowledge: [],
    codeChanges: [],
    totalTokens: 0,
  };

  // Token estimator
  const estimateTokens = (text: string) => Math.ceil(text.length / 4);

  // Step 1: Get IDE sources
  const ideStats = db.query<any>(
    `SELECT ide_name, COUNT(*) as count, MAX(created_at) as last_activity
     FROM ide_sessions
     WHERE ended_at IS NULL OR ended_at > datetime("now", "-7 days")
     GROUP BY ide_name
     ORDER BY last_activity DESC`
  );

  context.sources = ideStats.map(s => ({
    ide: s.ide_name,
    messageCount: s.count,
    lastActivity: s.last_activity,
  }));

  // Step 2: Get recent messages from all IDEs
  let messagesQuery = `
    SELECT m.role, m.content, m.created_at, s.tool_name as ide
    FROM messages m
    JOIN sessions s ON m.session_id = s.id
    WHERE m.created_at > datetime("now", "-7 days")
  `;

  if (projectId) {
    messagesQuery += ` AND s.project_id = '${projectId}'`;
  }

  messagesQuery += `
    ORDER BY 
      CASE s.tool_name
        WHEN 'cursor' THEN 1
        WHEN 'claude' THEN 2
        WHEN 'openclaw' THEN 3
        ELSE 4
      END,
      m.created_at DESC
    LIMIT ${config.maxMessages}
  `;

  const messages = db.query<any>(messagesQuery);

  for (const msg of messages) {
    const tokens = estimateTokens(msg.content);
    if (context.totalTokens + tokens <= config.maxTokens) {
      context.messages.push({
        ide: msg.ide,
        role: msg.role,
        content: msg.content.substring(0, 500),
        timestamp: msg.created_at,
      });
      context.totalTokens += tokens;
    }
  }

  // Step 3: Get decisions from all IDEs
  let decisionsQuery = `
    SELECT d.decision, d.rationale, d.impact, s.tool_name as ide
    FROM decisions d
    JOIN sessions s ON d.session_id = s.id
    WHERE d.created_at > datetime("now", "-30 days")
  `;

  if (projectId) {
    decisionsQuery += ` AND d.project_id = '${projectId}'`;
  }

  decisionsQuery += `
    ORDER BY 
      CASE d.impact
        WHEN 'high' THEN 1
        WHEN 'medium' THEN 2
        ELSE 3
      END,
      d.created_at DESC
    LIMIT ${config.maxDecisions}
  `;

  const decisions = db.query<any>(decisionsQuery);

  for (const dec of decisions) {
    const tokens = estimateTokens(dec.decision + (dec.rationale || ''));
    if (context.totalTokens + tokens <= config.maxTokens) {
      context.decisions.push({
        ide: dec.ide,
        decision: dec.decision,
        rationale: dec.rationale,
        impact: dec.impact,
      });
      context.totalTokens += tokens;
    }
  }

  // Step 4: Get top learnings
  const learnings = db.query<any>(
    `SELECT pattern, pattern_type as type, frequency, confidence
     FROM learnings
     WHERE frequency > 1 AND confidence > 0.5
     ORDER BY frequency DESC, confidence DESC
     LIMIT ${config.maxLearnings}`
  );

  for (const learn of learnings) {
    const tokens = estimateTokens(learn.pattern);
    if (context.totalTokens + tokens <= config.maxTokens) {
      context.learnings.push({
        pattern: learn.pattern,
        type: learn.type,
        frequency: learn.frequency,
        confidence: learn.confidence,
      });
      context.totalTokens += tokens;
    }
  }

  // Step 5: Get top knowledge nodes
  const knowledge = projectId 
    ? await getTopImportantNodes(projectId, config.maxKnowledge)
    : db.query<any>(
      `SELECT name, importance, node_type
       FROM knowledge_nodes
       WHERE importance > 0.5
       ORDER BY importance DESC
       LIMIT ${config.maxKnowledge}`
    );

  for (const node of knowledge) {
    const tokens = estimateTokens(node.name);
    if (context.totalTokens + tokens <= config.maxTokens) {
      context.knowledge.push({
        name: node.name,
        importance: node.importance,
        nodeType: node.node_type,
      });
      context.totalTokens += tokens;
    }
  }

  // Step 6: Get recent code changes
  if (config.includeCodeChanges) {
    const codeChanges = db.query<any>(
      `SELECT file_path, operation, created_at, s.tool_name as ide
       FROM code_changes cc
       LEFT JOIN sessions s ON cc.session_id = s.id
       WHERE cc.created_at > datetime("now", "-7 days")
       ORDER BY cc.created_at DESC
       LIMIT 10`
    );

    for (const change of codeChanges) {
      const tokens = estimateTokens(change.file_path);
      if (context.totalTokens + tokens <= config.maxTokens) {
        context.codeChanges.push({
          ide: change.ide || 'unknown',
          filePath: change.file_path,
          operation: change.operation,
          timestamp: change.created_at,
        });
        context.totalTokens += tokens;
      }
    }
  }

  return context;
}

/**
 * Format cross-IDE context for AI
 */
export function formatCrossIDEContext(context: CrossIDEContext): string {
  const parts: string[] = [];

  // Header
  parts.push(`# Cross-IDE Memory Context`);
  parts.push(`Sources: ${context.sources.map(s => `${s.ide}(${s.messageCount})`).join(', ')}`);
  parts.push(`Tokens: ${context.totalTokens}`);

  // Recent messages
  if (context.messages.length > 0) {
    parts.push('\n## Recent Activity (All IDEs)');
    for (const msg of context.messages) {
      parts.push(`[${msg.ide}] ${msg.role.toUpperCase()}: ${msg.content.substring(0, 200)}...`);
    }
  }

  // Decisions
  if (context.decisions.length > 0) {
    parts.push('\n## Key Decisions (Cross-IDE)');
    for (const dec of context.decisions) {
      parts.push(`[${dec.ide}] ${dec.decision} (${dec.impact})`);
      if (dec.rationale) {
        parts.push(`  Rationale: ${dec.rationale}`);
      }
    }
  }

  // Learnings
  if (context.learnings.length > 0) {
    parts.push('\n## Learned Patterns');
    for (const learn of context.learnings) {
      parts.push(`- [${learn.type}] ${learn.pattern} (freq: ${learn.frequency})`);
    }
  }

  // Knowledge
  if (context.knowledge.length > 0) {
    parts.push('\n## Knowledge Graph');
    for (const node of context.knowledge) {
      parts.push(`- ${node.name} (${node.nodeType}, importance: ${node.importance.toFixed(2)})`);
    }
  }

  // Code changes
  if (context.codeChanges.length > 0) {
    parts.push('\n## Recent Code Changes');
    for (const change of context.codeChanges) {
      parts.push(`[${change.ide}] ${change.operation}: ${change.filePath}`);
    }
  }

  return parts.join('\n');
}

/**
 * Get IDE activity summary
 */
export async function getIDEActivitySummary(): Promise<{
  totalIDEs: number;
  totalMessages: number;
  totalDecisions: number;
  totalCodeChanges: number;
  byIDE: Record<string, { messages: number; decisions: number; changes: number }>;
}> {
  const db = await getDatabase();

  const ideSummary = db.query<any>(
    `SELECT 
      s.tool_name as ide,
      COUNT(DISTINCT m.id) as messages,
      COUNT(DISTINCT d.id) as decisions,
      COUNT(DISTINCT cc.id) as changes
     FROM sessions s
     LEFT JOIN messages m ON s.id = m.session_id
     LEFT JOIN decisions d ON s.id = d.session_id
     LEFT JOIN code_changes cc ON s.id = cc.session_id
     WHERE s.started_at > datetime("now", "-7 days")
     GROUP BY s.tool_name`
  );

  const byIDE: Record<string, { messages: number; decisions: number; changes: number }> = {};
  let totalMessages = 0;
  let totalDecisions = 0;
  let totalCodeChanges = 0;

  for (const row of ideSummary) {
    byIDE[row.ide] = {
      messages: row.messages || 0,
      decisions: row.decisions || 0,
      changes: row.changes || 0,
    };
    totalMessages += row.messages || 0;
    totalDecisions += row.decisions || 0;
    totalCodeChanges += row.changes || 0;
  }

  return {
    totalIDEs: Object.keys(byIDE).length,
    totalMessages,
    totalDecisions,
    totalCodeChanges,
    byIDE,
  };
}