declare module "node:sqlite" {
  export interface StatementSync {
    get(...params: Array<string | number | bigint | Uint8Array | null>): unknown;
    all(...params: Array<string | number | bigint | Uint8Array | null>): unknown[];
    run(...params: Array<string | number | bigint | Uint8Array | null>): {
      changes: number | bigint;
      lastInsertRowid: number | bigint;
    };
  }

  export class DatabaseSync {
    constructor(location: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
