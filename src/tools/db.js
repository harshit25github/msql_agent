import sql from "mssql";
import { SQL } from "./schemaSQL.js";
import { z } from "zod";
import { format as csvFormat } from "@fast-csv/format";
import { createWriteStream } from "node:fs";
import { finished } from "node:stream/promises";
import path from "node:path";

// Quote SQL Server identifiers safely: wrap in brackets and escape closing bracket
const ident = (s) => `[${String(s).replace(/]/g, ']]')}]`;

export async function createDbTools(mssqlConfig, defaults) {
  const pool = await new sql.ConnectionPool(mssqlConfig).connect();

  const Schemas = {
    listTables: z.object({}),
    listColumns: z.object({ schema: z.string().optional(), table: z.string() }),
    previewTable: z.object({
      schema: z.string().optional(),
      table: z.string(),
      limit: z.number().int().positive().max(10000).default(100)
    }),
    runSQL: z.object({ sql: z.string().min(1) }),
    exportAllRows: z.object({ schema: z.string().optional(), table: z.string(), outDir: z.string().optional() })
  };

  const ensureST = (schema, table) => ({ schema: schema || "dbo", table });

  const isReadOnly = (q) => {
    const s = q.trim().toLowerCase();
    return s.startsWith("select ") || s.startsWith("with ");
  };

  const wrapTopIfNoLimit = (q, cap) => {
    const s = q.trim().replace(/;\s*$/, "");
    // crude check for TOP or OFFSET FETCH
    if (/\btop\s*\(/i.test(s) || /\boffset\s+\d+\s+rows\s+fetch\s+next\s+\d+\s+rows\s+only/i.test(s)) return s;
    return `SELECT TOP (${cap}) * FROM ( ${s} ) AS t`;
  };

  async function listTables() {
    const result = await pool.request().query(SQL.listTables);
    return result.recordset;
  }

  async function countTables() {
    const result = await pool.request().query(SQL.countTables);
    return result.recordset[0];
  }

  async function listColumns(args) {
    const { schema, table } = Schemas.listColumns.parse(args);
    const st = ensureST(schema, table);
    const req = pool.request();
    req.input("schema", sql.NVarChar, st.schema);
    req.input("table", sql.NVarChar, st.table);
    const result = await req.query(SQL.listColumns);
    return result.recordset;
  }

  async function rowCount({ schema, table }) {
    const st = ensureST(schema, table);
    const sqlText = SQL.rowCount(ident(st.schema), ident(st.table));
    const result = await pool.request().query(sqlText);
    return result.recordset[0];
  }

  async function previewTable(args) {
    const { schema, table, limit } = Schemas.previewTable.parse(args);
    const st = ensureST(schema, table);
    const sqlText = SQL.previewTop(ident(st.schema), ident(st.table), limit);
    const result = await pool.request().query(sqlText);
    const rows = result.recordset;
    return { columns: rows.length ? Object.keys(rows[0]) : [], rows, limit };
  }

  async function runSQL(args) {
    const { sql: q } = Schemas.runSQL.parse(args);
    if (!isReadOnly(q)) throw new Error("Only read-only SELECT/CTE queries are allowed.");
    const enforced = wrapTopIfNoLimit(q, defaults.DEFAULT_ROW_CAP);
    const result = await pool.request().query(enforced);
    const rows = result.recordset;
    return { columns: rows.length ? Object.keys(rows[0]) : [], rows, appliedLimit: enforced !== q };
  }

  async function exportAllRows(args) {
    const { schema, table, outDir } = Schemas.exportAllRows.parse(args);
    const st = ensureST(schema, table);
    const dir = outDir || "./exports";
    const outPath = path.join(dir, `${st.schema}.${st.table}.csv`);
    await import("node:fs/promises").then(fs => fs.mkdir(dir, { recursive: true }));

    // Stream rows in chunks using batch queries
    const writer = csvFormat({ headers: true });
    const file = createWriteStream(outPath);
    writer.pipe(file);

    // Use keyset or simple chunks
    const chunkSize = 5000;
    let offset = 0;
    let total = 0;
    while (true) {
      const q = `SELECT * FROM ${ident(st.schema)}.${ident(st.table)}
                 ORDER BY (SELECT NULL)
                 OFFSET ${offset} ROWS FETCH NEXT ${chunkSize} ROWS ONLY`;
      const res = await pool.request().query(q);
      if (!res.recordset.length) break;
      res.recordset.forEach(r => writer.write(r));
      total += res.recordset.length;
      offset += res.recordset.length;
      if (res.recordset.length < chunkSize) break;
    }
    writer.end();
    await finished(file);

    return { outPath, rowCount: total };
  }

  return {
    specs: [
      { name: "db_list_tables", description: "List all non-system tables", parameters: { type: "object", properties: {}, required: [] } },
      { name: "db_count_tables", description: "Count non-system tables", parameters: { type: "object", properties: {}, required: [] } },
      {
        name: "db_list_columns",
        description: "List columns for a table (default schema dbo if not provided)",
        parameters: { type: "object", properties: { schema: { type: "string" }, table: { type: "string" } }, required: ["table"] }
      },
      {
        name: "db_preview_table",
        description: "Preview rows from a table (SELECT TOP n *)",
        parameters: { type: "object", properties: { schema: { type: "string" }, table: { type: "string" }, limit: { type: "integer" } }, required: ["table"] }
      },
      {
        name: "db_run_sql",
        description: "Run a read-only SELECT/CTE query; adds TOP(cap) if missing",
        parameters: { type: "object", properties: { sql: { type: "string" } }, required: ["sql"] }
      },
      {
        name: "db_export_all_rows",
        description: "Export ALL rows of a table to CSV using chunked fetching",
        parameters: { type: "object", properties: { schema: { type: "string" }, table: { type: "string" }, outDir: { type: "string" } }, required: ["table"] }
      }
    ],
    exec: {
      db_list_tables: async () => JSON.stringify(await listTables()),
      db_count_tables: async () => JSON.stringify(await countTables()),
      db_list_columns: async (args) => JSON.stringify(await listColumns(args)),
      db_preview_table: async (args) => JSON.stringify(await previewTable(args)),
      db_run_sql: async (args) => JSON.stringify(await runSQL(args)),
      db_export_all_rows: async (args) => JSON.stringify(await exportAllRows(args))
    }
  };
}
