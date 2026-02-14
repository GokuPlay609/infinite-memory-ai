declare module 'bun:sqlite' {
  export class Database {
    constructor(path: string);
    run(sql: string, ...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
    run(sql: string, params: Record<string, unknown>): { changes: number; lastInsertRowid: number | bigint };
    query<T = unknown>(sql: string): Statement<T>;
    prepare(sql: string): Statement;
    pragma(pragma: string): unknown;
    close(): void;
    transaction<T>(fn: () => T): T;
  }

  export interface Statement<T = unknown> {
    get(...params: unknown[]): T | undefined;
    get(params: Record<string, unknown>): T | undefined;
    all(...params: unknown[]): T[];
    all(params: Record<string, unknown>): T[];
    run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
    run(params: Record<string, unknown>): { changes: number; lastInsertRowid: number | bigint };
    values(...params: unknown[]): unknown[][];
    finalize(): void;
  }
}
