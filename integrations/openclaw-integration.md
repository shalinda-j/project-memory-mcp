# Project Memory MCP - OpenClaw Integration

This skill enables OpenClaw to connect to the Project Memory MCP for persistent memory and continuous learning.

## Configuration

Add to your OpenClaw MCP configuration:

```json
{
  "mcpServers": {
    "project-memory": {
      "command": "node",
      "args": ["C:\\Users\\user\\.openclaw-autoclaw\\workspace\\project-memory-mcp\\dist\\index.js"]
    }
  }
}
```

## MCP Tools Available

| Tool | Description |
|------|-------------|
| `project_create` | Create a new project in memory |
| `project_get` | Get project details |
| `project_list` | List all projects |
| `session_create` | Create a new session |
| `session_end` | End a session |
| `memory_save` | Save message, decision, or learning |
| `memory_recall` | Recall relevant context |
| `memory_search` | Search across all memory |
| `memory_summarize` | Get project summary |
| `memory_learn` | Extract patterns from session |
| `context_build` | Build context for AI query |
| `knowledge_create_node` | Create knowledge node |
| `knowledge_create_edge` | Create knowledge relationship |
| `stats_get` | Get database/scheduler stats |

## Usage Example

When connected via MCP, any AI agent can:

1. **Start a session**: Call `session_create` with project_id and tool_name
2. **Save interactions**: Call `memory_save` for each message
3. **Recall context**: Call `memory_recall` to get relevant past context
4. **Build context**: Call `context_build` before processing a query

## Database Location

Default: `C:\Users\user\.openclaw-autoclaw\workspace\project-memory-mcp\data\memory.db`

Override with environment variable: `PROJECT_MEMORY_DB_PATH`

## Background Tasks

The MCP server runs these background tasks automatically:

- **Pattern Extraction**: Every 5 minutes
- **Knowledge Compression**: Every 1 hour
- **Importance Scoring**: Every 6 hours

## Performance

- Save operation: < 10ms
- Search operation: < 100ms
- CPU usage: < 5%
- GPU usage: 0%
- Memory usage: < 100MB