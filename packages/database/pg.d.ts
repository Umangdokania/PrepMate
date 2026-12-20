declare module "pg" {
  export class Pool {
    constructor(config: { connectionString: string; max: number });
    connect(): Promise<{
      query(
        sql: string,
        args?: unknown[],
      ): Promise<{ rows: Record<string, unknown>[] }>;
      release(): void;
    }>;
    end(): Promise<void>;
  }
}
