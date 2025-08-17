# MSSQL + Llama Agent (Node.js)

Ask questions in plain English; the agent plans steps and uses tools to inspect and read from **Microsoft SQL Server**. It runs on **Llama** via **Ollama** (local).

## Features
- Tools:
  - `db_list_tables`, `db_count_tables`
  - `db_list_columns(table, schema?)`
  - `db_preview_table(table, limit=20)`
  - `db_run_sql(sql)` (read-only; auto TOP cap)
  - `db_export_all_rows(table, schema?, outDir?)` → CSV
- START → THINK → TOOL → OBSERVE → OUTPUT JSON-step transcript
- Works with **Ollama** locally (Llama 3.1)

## Prereqs
- Node 18+
- **MSSQL** reachable (SQL Server)
- **Ollama** installed & running (`ollama serve`) and model pulled:
  ```bash
  ollama pull llama3.1
  ```

## Setup
```bash
npm i
cp .env.example .env   # edit with your MSSQL creds and Ollama host/model
```

Set environment variables (or use `.env`):
```
MSSQL_SERVER=localhost
MSSQL_DATABASE=master
MSSQL_USER=sa
MSSQL_PASSWORD=Strong!Passw0rd
MSSQL_PORT=1433
OLLAMA_HOST=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.1
```

## Run
LLM agent (tool-driven):
```bash
npm run agent -- "Show me all the tables"
npm run agent -- "What columns does orders have?"
npm run agent -- "Give me all records in customers"
```

Local heuristic (no LLM, just to test DB connectivity):
```bash
npm run agent:local -- "Show me all the tables"
```

## Notes
- Read-only: non-SELECT queries are rejected.
- For big tables, prefer `db_export_all_rows` (CSV in `./exports/`).
- Default schema is `dbo` if not specified.
- `db_run_sql` wraps queries with `SELECT TOP (cap) * FROM (...)` when not limited.
