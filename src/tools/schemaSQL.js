export const SQL = {
  listTables: `
    SELECT TABLE_SCHEMA, TABLE_NAME
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_TYPE = 'BASE TABLE'
      AND TABLE_SCHEMA NOT IN ('INFORMATION_SCHEMA','sys')
    ORDER BY TABLE_SCHEMA, TABLE_NAME;
  `,

  countTables: `
    SELECT COUNT(*) AS table_count
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_TYPE = 'BASE TABLE'
      AND TABLE_SCHEMA NOT IN ('INFORMATION_SCHEMA','sys');
  `,

  listColumns: `
    SELECT TABLE_SCHEMA, TABLE_NAME, COLUMN_NAME, DATA_TYPE, IS_NULLABLE,
           CHARACTER_MAXIMUM_LENGTH AS max_length
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = @table
    ORDER BY ORDINAL_POSITION;
  `,

  rowCount: (schema, table) => `
    SELECT COUNT(*) AS row_count
    FROM ${schema}.${table};
  `,

  previewTop: (schema, table, top) => `
    SELECT TOP (${top}) *
    FROM ${schema}.${table};
  `
};
