import yargs from "yargs";
import { hideBin } from "yargs/helpers";

const argv = yargs(hideBin(process.argv))
  .usage("$0 <query>", "Run the agent with a natural-language query")
  .option("local", { type: "boolean", default: false, describe: "Run simple heuristics instead of LLM" })
  .option("model", { type: "string", default: process.env.OLLAMA_MODEL || "llama3.1" })
  .option("maxRows", { type: "number", default: 1000, describe: "Default cap rows for ad-hoc queries" })
  .help()
  .parse();

export const CONFIG = {
  USER_QUERY: argv._.join(" ") || "Show me all the tables",
  LOCAL_MODE: argv.local,
  MODEL: argv.model,
  DEFAULT_ROW_CAP: argv.maxRows,
  OLLAMA_HOST: process.env.OLLAMA_HOST || "http://127.0.0.1:11434",
  MSSQL: {
    server: process.env.MSSQL_SERVER || "localhost",
    port: +(process.env.MSSQL_PORT || 1433),
    database: process.env.MSSQL_DATABASE || "master",
    user: process.env.MSSQL_USER || "sa",
    password: process.env.MSSQL_PASSWORD || "yourpassword",
    options: {
      encrypt: false,
      trustServerCertificate: true
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000
    }
  }
};
