---
summary: "Project Memory MCP skill - Persistent memory and continuous learning for AI agents"
autoclaw.schema: "skill/v1"
skill.name: "project-memory"
skill.version: "1.0.0"
skill.description: "Connect to Project Memory MCP for persistent memory across sessions and continuous learning"
skill.category: "memory"
skill.author: "Shalinda Jayasinghe"
---

# Project Memory MCP Skill

## Description

This skill connects OpenClaw to the Project Memory MCP, enabling persistent memory across all AI sessions and continuous learning about your projects.

## What It Does

1. **Saves all chat history** to local SQLite database
2. **Extracts patterns** (errors, successes, preferences) automatically
3. **Builds knowledge graph** of project concepts
4. **Recalls relevant context** for current queries
5. **Scores importance** of knowledge nodes over time
6. **Compresses old sessions** to save storage

## MCP Server Location

```
C:\Users\user\.openclaw-autoclaw\workspace\project-memory-mcp\dist\index.js
```

## MCP Tools (14)

| Tool | When to Use |
|------|-------------|
| `project_create` | Starting a new project |
| `project_get` | Getting project details |
| `project_list` | Listing all projects |
| `session_create` | Starting a new chat session |
| `session_end` | Ending a session with summary |
| `memory_save` | Saving messages, decisions, learnings |
| `memory_recall` | Getting relevant past context |
| `memory_search` | Searching for specific content |
| `memory_summarize` | Getting project overview |
| `memory_learn` | Extracting patterns from session |
| `context_build` | Building context before processing query |
| `knowledge_create_node` | Adding a concept to knowledge graph |
| `knowledge_create_edge` | Connecting two concepts |
| `stats_get` | Checking database stats |

## Usage Patterns

### Pattern 1: Start of Session

```
1. session_create(project_id, tool_name="openclaw", model)
   â†’ Returns session_id

2. memory_save(type="message", session_id, content={role, content})
   â†’ Save each message as chat progresses
```

### Pattern 2: Before Processing Query

```
1. context_build(project_id, query, max_tokens=2000)
   â†’ Returns formatted context with:
   - Project info
   - Recent messages
   - Key decisions
   - Learned patterns
   - Important knowledge nodes

2. Use context to inform response
```

### Pattern 3: After Important Decision

```
1. memory_save(type="decision", project_id, content={
     decision: "...",
     rationale: "...",
     impact: "high"
   })
```

### Pattern 4: End of Session

```
1. memory_learn(session_id)
   â†’ Extracts patterns from session

2. session_end(session_id, summary)
   â†’ Saves summary and closes session
```

## Database Tables

| Table | Purpose |
|-------|---------|
| `projects` | Project metadata |
| `sessions` | Session tracking |
| `messages` | Chat history |
| `decisions` | Key decisions |
| `learnings` | Patterns learned |
| `knowledge_nodes` | Knowledge graph |
| `knowledge_edges` | Relationships |

## Background Tasks

| Task | Frequency | CPU Impact |
|------|-----------|------------|
| Pattern Extraction | 5 min | ~2% |
| Compression | 1 hour | ~3% |
| Importance Scoring | 6 hours | ~1% |

## Performance

| Metric | Value |
|--------|-------|
| Save operation | ~5ms |
| Search operation | ~50ms |
| Memory usage | ~30MB |
| GPU usage | 0% |

## Example Integration

When you receive a message:
1. Check if session exists for current project
2. If not, call `session_create`
3. Save user message with `memory_save`
4. Call `context_build` to get relevant history
5. Process query with context
6. Save assistant response with `memory_save`
7. On session end, call `memory_learn` and `session_end`

---
*Skill by Jeni ðŸ¦ž*
