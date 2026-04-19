/**
 * Project Memory MCP - Context Builder
 * Updated for sql.js compatibility (async)
 */

import { getDatabase } from '../database/connection';
import { getTopImportantNodes } from '../learning/importance';

export interface ContextConfig {
  maxTokens: number;
  maxMessages: number;
  maxDecisions: number;
  maxLearnings: number;
  maxKnowledge: number;
}

export const DEFAULT_CONFIG: ContextConfig = {
  maxTokens: 2000,
  maxMessages: 10,
  maxDecisions: 5,
  maxLearnings: 5,
  maxKnowledge: 10,
};

export interface BuiltContext {
  project: {
    name: string;
    description?: string;
    tech_stack: string[];
  };
  recentMessages: {
    role: string;
    content: string;
  }[];
  decisions: {
    decision: string;
    rationale?: string;
  }[];
  learnings: {
    pattern: string;
    solution?: string;
  }[];
  knowledge: {
    name: string;
    content?: string;
    importance: number;
  }[];
  totalTokens: number;
}

function safeParse<T>(json: string | null, fallback: T): T {
  if (!json) return fallback;
  try { return JSON.parse(json); } catch { return fallback; }
}

export async function buildContext(
  projectId: string,
  query?: string,
  config: ContextConfig = DEFAULT_CONFIG
): Promise<BuiltContext> {
  const db = await getDatabase();
  
  const project = db.queryOne<any>(
    'SELECT name, description, tech_stack FROM projects WHERE id = ?',
    [projectId]
  );
  
  if (!project) throw new Error(`Project not found: ${projectId}`);
  
  let totalTokens = 0;
  const tokenEstimator = (text: string) => Math.ceil(text.length / 4);
  
  const projectContext = {
    name: project.name,
    description: project.description,
    tech_stack: safeParse(project.tech_stack, []),
  };
  totalTokens += tokenEstimator(project.name + (project.description || '') + project.tech_stack);
  
  const recentMessages: { role: string; content: string }[] = [];
  const messages = db.query<any>(
    `SELECT m.role, m.content FROM messages m
     JOIN sessions s ON m.session_id = s.id
     WHERE s.project_id = ?
     ORDER BY m.created_at DESC
     LIMIT ?`,
    [projectId, config.maxMessages * 2]
  );
  
  for (const msg of messages) {
    const tokens = tokenEstimator(msg.content);
    if (totalTokens + tokens <= config.maxTokens && recentMessages.length < config.maxMessages) {
      recentMessages.push({ role: msg.role, content: msg.content });
      totalTokens += tokens;
    }
  }
  
  const decisions: { decision: string; rationale?: string }[] = [];
  const decisionRows = db.query<any>(
    `SELECT decision, rationale FROM decisions WHERE project_id = ? ORDER BY created_at DESC LIMIT ?`,
    [projectId, config.maxDecisions]
  );
  
  for (const row of decisionRows) {
    const tokens = tokenEstimator(row.decision + (row.rationale || ''));
    if (totalTokens + tokens <= config.maxTokens) {
      decisions.push({ decision: row.decision, rationale: row.rationale });
      totalTokens += tokens;
    }
  }
  
  const learnings: { pattern: string; solution?: string }[] = [];
  const learningRows = db.query<any>(
    `SELECT pattern, solution FROM learnings WHERE project_id = ? ORDER BY frequency DESC, confidence DESC LIMIT ?`,
    [projectId, config.maxLearnings]
  );
  
  for (const row of learningRows) {
    const tokens = tokenEstimator(row.pattern + (row.solution || ''));
    if (totalTokens + tokens <= config.maxTokens) {
      learnings.push({ pattern: row.pattern, solution: row.solution });
      totalTokens += tokens;
    }
  }
  
  const knowledge = await getTopImportantNodes(projectId, config.maxKnowledge);
  totalTokens += knowledge.reduce((sum, k) => sum + tokenEstimator(k.name + (k.content || '')), 0);
  
  return { project: projectContext, recentMessages, decisions, learnings, knowledge, totalTokens };
}

export function formatContext(context: BuiltContext): string {
  const parts: string[] = [];
  
  parts.push(`# Project: ${context.project.name}`);
  if (context.project.description) parts.push(context.project.description);
  if (context.project.tech_stack.length > 0) parts.push(`Tech Stack: ${context.project.tech_stack.join(', ')}`);
  
  if (context.recentMessages.length > 0) {
    parts.push('\n## Recent Context');
    for (const msg of context.recentMessages) {
      parts.push(`${msg.role.toUpperCase()}: ${msg.content.substring(0, 200)}...`);
    }
  }
  
  if (context.decisions.length > 0) {
    parts.push('\n## Key Decisions');
    for (const d of context.decisions) {
      parts.push(`- ${d.decision}`);
      if (d.rationale) parts.push(`  Rationale: ${d.rationale}`);
    }
  }
  
  if (context.learnings.length > 0) {
    parts.push('\n## Learned Patterns');
    for (const l of context.learnings) {
      parts.push(`- ${l.pattern}`);
      if (l.solution) parts.push(`  Solution: ${l.solution}`);
    }
  }
  
  if (context.knowledge.length > 0) {
    parts.push('\n## Key Concepts');
    for (const k of context.knowledge) {
      parts.push(`- ${k.name} (importance: ${k.importance.toFixed(2)})`);
    }
  }
  
  parts.push(`\n[Token estimate: ${context.totalTokens}]`);
  return parts.join('\n');
}