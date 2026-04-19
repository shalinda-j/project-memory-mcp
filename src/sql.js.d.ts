// Type declarations for sql.js
declare module 'sql.js' {
  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number | Buffer>) => Database;
  }

  interface Database {
    run(sql: string, params?: any[]): void;
    prepare(sql: string): Statement;
    exec(sql: string): QueryExecResult[];
    export(): Uint8Array;
    close(): void;
    getRowsModified(): number;
  }

  interface Statement {
    bind(params?: any[]): boolean;
    step(): boolean;
    getAsObject(): Record<string, any>;
    get(): any[];
    getColumnNames(): string[];
    free(): boolean;
  }

  interface QueryExecResult {
    columns: string[];
    values: any[][];
  }

  // Use namespace pattern for module export
  namespace sql {
    export type Database = Database;
    export type Statement = Statement;
  }

  function initSqlJs(): Promise<SqlJsStatic>;
  
  export = initSqlJs;
}