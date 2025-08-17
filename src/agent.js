import pino from "pino";
import { CONFIG } from "./config.js";
import { SYSTEM_PROMPT } from "./prompt.js";
import { createDbTools } from "./tools/db.mjs";
import { Ollama } from "ollama";

const log = pino({ level: "info", transport: { target: "pino-pretty" } });

const ollama = new Ollama({ host: CONFIG.OLLAMA_HOST });

const db = await createDbTools(CONFIG.MSSQL, { DEFAULT_ROW_CAP: CONFIG.DEFAULT_ROW_CAP });

function isJsonObject(str) {
  try { const o = JSON.parse(str); return o && typeof o === "object"; } catch { return false; }
}

async function runLocal(query) {
  const L = query.toLowerCase();
  if (L.includes("how many tables")) {
    const res = JSON.parse(await db.exec.db_count_tables());
    console.log(JSON.stringify({ step: "OUTPUT", content: `There are ${res.table_count} tables.` }));
    return;
  }
  if (L.startsWith("list tables") || L.includes("show all tables")) {
    const rows = JSON.parse(await db.exec.db_list_tables());
    console.log(JSON.stringify({ step: "OUTPUT", content: rows.map(r => `${r.TABLE_SCHEMA}.${r.TABLE_NAME}`).join(", ") }));
    return;
  }
  // Default: preview 20 from guessed table name
  const m = query.match(/from\s+(\w+)|in\s+(\w+)|of\s+(\w+)/i);
  const table = m ? m[1] || m[2] || m[3] : query.trim();
  const preview = JSON.parse(await db.exec.db_preview_table({ table, limit: 20 }));
  console.log(JSON.stringify({ step: "OUTPUT", content: `Preview of ${table} (${preview.rows.length} rows)`, rows: preview.rows }));
}

async function runLLM(query) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: query }
  ];

  for (let step = 0; step < 16; step++) {
    const resp = await ollama.chat({
      model: CONFIG.MODEL,
      messages,
      options: { temperature: 0.2 }
    });

    const content = resp.message.content.trim();

    // Try to pull a single JSON object from the reply
    let jsonText = content;
    if (!isJsonObject(jsonText)) {
      const match = content.match(/\{[\s\S]*\}/);
      if (!match || !isJsonObject(match[0])) {
        console.log(content);
        return;
      }
      jsonText = match[0];
    }

    const obj = JSON.parse(jsonText);
    messages.push({ role: "assistant", content: jsonText });

    if (obj.step === "TOOL") {
      const name = obj.tool_name;
      let args = {};
      try { args = obj.input ? JSON.parse(obj.input) : {}; } catch { args = obj.input || {}; }
      if (!db.exec[name]) {
        const err = `ERROR: unknown tool ${name}`;
        messages.push({ role: "developer", content: JSON.stringify({ step: "OBSERVE", content: err }) });
        continue;
      }
      try {
        const result = await db.exec[name](args);
        messages.push({ role: "developer", content: JSON.stringify({ step: "OBSERVE", content: result }) });
      } catch (e) {
        messages.push({ role: "developer", content: JSON.stringify({ step: "OBSERVE", content: `ERROR: ${e.message}` }) });
      }
      continue;
    }

    if (obj.step === "OUTPUT") {
      console.log(jsonText);
      return;
    }

    // Otherwise loop (START/THINK/OBSERVE will iterate)
  }

  console.warn("Reached step limit without final OUTPUT.");
}

const q = CONFIG.USER_QUERY;
if (CONFIG.LOCAL_MODE) runLocal(q).catch(e => { log.error(e); process.exit(1); });
else runLLM(q).catch(e => { log.error(e); process.exit(1); });
