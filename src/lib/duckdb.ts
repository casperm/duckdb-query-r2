'use client';

import * as duckdb from '@duckdb/duckdb-wasm';

let db: duckdb.AsyncDuckDB | null = null;
let conn: duckdb.AsyncDuckDBConnection | null = null;
let initPromise: Promise<duckdb.AsyncDuckDB> | null = null;

export interface QueryResult {
  columns: string[];
  columnTypes: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  executionTime: number;
}

export interface TableSchema {
  name: string;
  columns: { name: string; type: string }[];
}

export interface CatalogTable {
  name: string;
  columns: { name: string; type: string }[];
  parquetKey: string;
  rowCount: number;
  icebergMetadata?: string;
}

export interface R2Catalog {
  tables: CatalogTable[];
  createdAt: string;
  updatedAt: string;
}

// ===== Initialization =====

export async function initDuckDB(): Promise<duckdb.AsyncDuckDB> {
  if (db) return db;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    // Load DuckDB WASM bundles from R2 asset bucket (cached at edge)
    // Use absolute URLs because workers created from Blob URLs need full paths for importScripts
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const DUCKDB_BUNDLES: duckdb.DuckDBBundles = {
      mvp: {
        mainModule: `${origin}/api/r2/asset?key=duckdb-mvp.wasm`,
        mainWorker: `${origin}/api/r2/asset?key=duckdb-browser-mvp.worker.js`,
      },
      eh: {
        mainModule: `${origin}/api/r2/asset?key=duckdb-eh.wasm`,
        mainWorker: `${origin}/api/r2/asset?key=duckdb-browser-eh.worker.js`,
      },
    };

    const bundle = await duckdb.selectBundle(DUCKDB_BUNDLES);
    const worker_url = URL.createObjectURL(
      new Blob([`importScripts("${bundle.mainWorker!}");`], { type: 'text/javascript' })
    );
    const worker = new Worker(worker_url);
    const logger = new duckdb.ConsoleLogger();
    db = new duckdb.AsyncDuckDB(logger, worker);
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);

    conn = await db.connect();

    // Install and load httpfs for remote parquet access and S3 writes
    await conn.query(`INSTALL httpfs;`);
    await conn.query(`LOAD httpfs;`);

    return db;
  })();

  return initPromise;
}

export async function getConnection(): Promise<duckdb.AsyncDuckDBConnection> {
  if (!db) await initDuckDB();
  if (!conn) {
    conn = await db!.connect();
  }
  return conn;
}

// ===== Query Execution =====

export async function executeQuery(sql: string): Promise<QueryResult> {
  const start = performance.now();
  const connection = await getConnection();
  const result = await connection.query(sql);
  const executionTime = performance.now() - start;

  const columns = result.schema.fields.map((f) => f.name);
  const columnTypes = result.schema.fields.map((f) => f.type.toString());
  const rows: Record<string, unknown>[] = [];

  for (let i = 0; i < result.numRows; i++) {
    const row: Record<string, unknown> = {};
    for (const col of columns) {
      const val = result.getChildAt(columns.indexOf(col))?.get(i);
      row[col] = val !== null && val !== undefined && typeof val === 'bigint' ? Number(val) : val;
    }
    rows.push(row);
  }

  return {
    columns,
    columnTypes,
    rows,
    rowCount: result.numRows,
    executionTime,
  };
}

// ===== TPC-DS Data Generation Pipeline =====

export interface GenerateProgress {
  step: string;
  detail: string;
  current?: number;
  total?: number;
}

export interface GenerateResult {
  tableNames: string[];
  catalogTables: CatalogTable[];
}

const DEMO_PREFIX = 'iceberg-demo';

export async function generateTpcdsData(
  bucketBinding: string,
  onProgress?: (progress: GenerateProgress) => void,
): Promise<GenerateResult> {
  const connection = await getConnection();
  const progress = (step: string, detail: string, current?: number, total?: number) =>
    onProgress?.({ step, detail, current, total });

  // ── Step 0: Drop any existing tables/views to avoid conflicts ──
  progress('Cleanup', 'Dropping existing tables/views...');
  await dropAllTables();

  // ── Step 1: Install + Load TPC-DS extension ──
  progress('Setup', 'Installing TPC-DS extension...');
  await connection.query(`INSTALL tpcds;`);

  progress('Setup', 'Loading TPC-DS extension...');
  await connection.query(`LOAD tpcds;`);

  // ── Step 2: Generate data (sf=0.2) ──
  progress('Generating Data', 'Running dsdgen(sf=0.2)... this may take a moment');
  await connection.query(`CALL dsdgen(sf = 0.2);`);

  // Get all generated table names
  const tablesResult = await connection.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'main' AND table_type = 'BASE TABLE' ORDER BY table_name`
  );
  const tableNames: string[] = [];
  for (let i = 0; i < tablesResult.numRows; i++) {
    tableNames.push(tablesResult.getChildAt(0)?.get(i) as string);
  }
  progress('Generating Data', `Generated ${tableNames.length} TPC-DS tables`);

  // ── Step 3: Cleanup existing iceberg-demo/ folder ──
  progress('Cleanup', `Removing existing ${DEMO_PREFIX}/ data...`);
  try {
    const cleanupRes = await fetch('/api/r2/cleanup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucketBinding, prefix: `${DEMO_PREFIX}/` }),
    });
    const cleanupData = await cleanupRes.json();
    if (cleanupRes.ok) {
      progress('Cleanup', `Deleted ${cleanupData.deleted} existing objects`);
    } else {
      progress('Cleanup', `Warning: cleanup returned ${cleanupRes.status}: ${cleanupData.error}`);
    }
  } catch (err) {
    progress('Cleanup', `Warning: cleanup failed (${err}), continuing...`);
  }

  // ── Step 4: Note on R2 CORS limitation ──
  // Cloudflare R2 doesn't handle OPTIONS preflight requests properly, so we always
  // use server-side API upload via /api/r2/upload instead of direct browser-to-R2 writes.
  // See: https://developers.cloudflare.com/r2/api/s3/api/#cors
  progress('S3 Config', 'ℹ️ Using server-side API upload (R2 CORS limitation)');

  // ── Step 5: Export, Upload, and Create Iceberg Metadata per table ──
  const catalogTables: CatalogTable[] = [];
  const total = tableNames.length;

  for (let i = 0; i < total; i++) {
    const tableName = tableNames[i];
    const idx = i + 1;

    console.log(`[generateTpcdsData] === Processing table ${idx}/${total}: ${tableName} ===`);

    // 5a. Get row count
    progress('Uploading', `[${idx}/${total}] ${tableName}: counting rows...`, idx, total);
    console.log(`[generateTpcdsData] 5a. Counting rows for ${tableName}...`);
    const countRes = await executeQuery(`SELECT count(*) as c FROM ${tableName}`);
    console.log(`[generateTpcdsData] 5a. countRes:`, countRes);
    const rowCount = Number(countRes.rows[0].c);
    console.log(`[generateTpcdsData] 5a. rowCount: ${rowCount}`);

    // 5b. Export parquet to local VFS, then upload via R2 proxy PUT endpoint
    // Uses /api/r2/object?bucket=...&key=... with PUT method for consistency
    const dataPath = `${DEMO_PREFIX}/${tableName}/data/${crypto.randomUUID()}.parquet`;

    progress('Uploading', `[${idx}/${total}] ${tableName}: exporting parquet...`, idx, total);
    console.log(`[generateTpcdsData] 5b. Exporting ${tableName} to local VFS...`);
    const buffer = await exportTableToParquet(tableName) as Uint8Array;
    const fileSize = buffer.byteLength;
    console.log(`[generateTpcdsData] 5b. Export done, buffer size: ${fileSize}`);

    progress('Uploading', `[${idx}/${total}] ${tableName}: uploading (${(fileSize / 1024).toFixed(1)} KB)...`, idx, total);
    console.log(`[generateTpcdsData] 5b. Uploading parquet via R2 proxy PUT...`);
    const uploadRes = await fetch(`/api/r2/object?bucket=${bucketBinding}&key=${encodeURIComponent(dataPath)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      body: buffer as unknown as BodyInit,
    });
    if (!uploadRes.ok) throw new Error(`Parquet upload failed for ${tableName}: ${uploadRes.status}`);
    console.log(`[generateTpcdsData] 5b. Upload complete for ${tableName}`);

    // 5c. Generate Iceberg metadata (server-side)
    // Use proxy URLs so DuckDB-WASM httpfs can read files via /api/r2/object
    progress('Iceberg Metadata', `[${idx}/${total}] ${tableName}: generating Iceberg metadata...`, idx, total);
    console.log(`[generateTpcdsData] 5c. Calling getTableSchema for ${tableName}...`);
    const schema = await getTableSchema(tableName);
    console.log(`[generateTpcdsData] 5c. Schema retrieved:`, schema);

    const finalizeRes = await fetch('/api/r2/iceberg/finalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tableName: `${DEMO_PREFIX}/${tableName}`,
        schema,
        dataFiles: [{ path: dataPath, size: fileSize, rowCount }],
        bucketBinding,
        useProxyUrls: true, // Generate URLs using R2 proxy pattern for httpfs compatibility
      }),
    });
    // Safe JSON parse — the worker might return non-JSON on 500
    let finalizeData: Record<string, unknown>;
    const finalizeText = await finalizeRes.text();
    try {
      finalizeData = JSON.parse(finalizeText);
    } catch {
      finalizeData = { error: finalizeText || `HTTP ${finalizeRes.status}` };
    }

    if (!finalizeRes.ok) {
      console.error(`Iceberg finalize error for ${tableName}:`, finalizeData);
      progress('Iceberg Metadata', `[${idx}/${total}] ⚠️ ${tableName}: metadata failed (${finalizeData.error})`, idx, total);
      // Continue with other tables rather than aborting
      continue;
    }

    catalogTables.push({
      name: tableName,
      columns: schema.columns,
      parquetKey: dataPath,
      rowCount,
      icebergMetadata: finalizeData.metadataLocation as string,
    });

    progress('Uploading', `[${idx}/${total}] ${tableName}: ✅ done`, idx, total);
  }

  // ── Step 6: Update catalog.json via R2 proxy PUT ──
  progress('Catalog', `Updating catalog with ${catalogTables.length} tables...`);
  const catalog = {
    tables: catalogTables,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await fetch(`/api/r2/object?bucket=${bucketBinding}&key=catalog.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(catalog, null, 2),
  });

  progress('Complete', `Pipeline finished: ${catalogTables.length}/${total} tables uploaded`);

  return { tableNames, catalogTables };
}

// ===== S3 Configuration =====

export interface S3Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  bucketName: string;
}

let s3Config: S3Config | null = null;

export async function configureS3Credentials(config: S3Config): Promise<void> {
  const connection = await getConnection();
  s3Config = config;
  
  // Use DuckDB's CREATE SECRET with TYPE R2 (recommended for Cloudflare R2)
  // This supports SESSION_TOKEN for temporary credentials
  const sessionTokenClause = config.sessionToken
    ? `SESSION_TOKEN '${config.sessionToken}',`
    : '';

  await connection.query(`
    CREATE OR REPLACE SECRET r2_secret (
      TYPE R2,
      KEY_ID '${config.accessKeyId}',
      SECRET '${config.secretAccessKey}',
      ${sessionTokenClause}
      ACCOUNT_ID '${config.accountId}'
    );
  `);
  
  console.log('✅ R2 credentials configured via CREATE SECRET' + (config.sessionToken ? ' (temp token)' : ''));
}

// ===== Parquet Export =====

export async function exportTableToParquet(
  tableName: string,
  targetPath?: string
): Promise<Uint8Array | string> {
  if (!db) throw new Error('DuckDB not initialized');
  const connection = await getConnection();

  // If S3 is configured and targetPath is provided, write directly to R2
  if (s3Config && targetPath) {
    const r2Path = `r2://${s3Config.bucketName}/${targetPath}`;
    console.log(`[exportTableToParquet] Starting COPY for ${tableName} to ${r2Path}`);
    try {
      const copyResult = await connection.query(
        `COPY "${tableName}" TO '${r2Path}' (FORMAT PARQUET, COMPRESSION 'snappy');`
      );
      console.log(`[exportTableToParquet] COPY query returned. Result:`, copyResult);
      console.log(`[exportTableToParquet] Result numRows:`, copyResult?.numRows);
      console.log(`[exportTableToParquet] Result schema:`, copyResult?.schema);
    } catch (copyErr) {
      console.error(`[exportTableToParquet] COPY query FAILED for ${tableName}:`, copyErr);
      throw copyErr;
    }
    console.log(`✅ Exported ${tableName} to ${r2Path}`);
    return targetPath; // Return the path for metadata tracking
  }

  // Fallback: export to local virtual filesystem and return buffer
  const path = `/tmp/${tableName}.parquet`;
  console.log(`[exportTableToParquet] Fallback: exporting ${tableName} to local VFS ${path}`);
  await connection.query(
    `COPY "${tableName}" TO '${path}' (FORMAT PARQUET, COMPRESSION 'snappy');`
  );

  // Read the parquet file from DuckDB's virtual filesystem
  const buffer = await db.copyFileToBuffer(path);
  console.log(`[exportTableToParquet] Fallback complete, buffer size: ${buffer.byteLength}`);
  return buffer;
}

// ===== Signed URL Views =====

export async function registerSignedUrlView(
  tableName: string,
  signedUrl: string,
): Promise<void> {
  const connection = await getConnection();
  // Create a view that reads parquet from the signed URL
  await connection.query(
    `CREATE OR REPLACE VIEW "${tableName}" AS SELECT * FROM read_parquet('${signedUrl}');`
  );
}

export async function registerAllSignedUrlViews(
  signedUrls: Record<string, string>,
): Promise<{ registered: string[]; failed: { table: string; error: string }[] }> {
  console.log('[DuckDB] registerAllSignedUrlViews called with:', Object.keys(signedUrls).length, 'tables');
  console.log('[DuckDB] Tables to register:', Object.keys(signedUrls));
  
  const registered: string[] = [];
  const failed: { table: string; error: string }[] = [];
  
  for (const [tableName, url] of Object.entries(signedUrls)) {
    try {
      console.log(`[DuckDB] Registering view for table: ${tableName}, URL: ${url.substring(0, 100)}...`);
      await registerSignedUrlView(tableName, url);
      registered.push(tableName);
      console.log(`[DuckDB] ✅ Successfully registered view: ${tableName}`);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error(`[DuckDB] ❌ Failed to register view for ${tableName}:`, errorMsg);
      failed.push({ table: tableName, error: errorMsg });
    }
  }
  
  console.log(`[DuckDB] View registration complete. Registered: ${registered.length}, Failed: ${failed.length}`);
  return { registered, failed };
}

// ===== Schema Introspection =====

export async function getTableSchema(tableName: string): Promise<TableSchema> {
  console.log(`[getTableSchema] Starting for table: ${tableName}`);
  const connection = await getConnection();
  console.log(`[getTableSchema] Got connection, executing query...`);
  const columnsResult = await connection.query(
    `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'main' AND table_name = '${tableName}' ORDER BY ordinal_position`
  );
  console.log(`[getTableSchema] Query returned. numRows:`, columnsResult?.numRows);
  console.log(`[getTableSchema] columnsResult schema:`, columnsResult?.schema);

  const columns: { name: string; type: string }[] = [];
  for (let j = 0; j < columnsResult.numRows; j++) {
    const nameCol = columnsResult.getChildAt(0);
    const typeCol = columnsResult.getChildAt(1);
    console.log(`[getTableSchema] Row ${j} - nameCol:`, nameCol, 'typeCol:', typeCol);
    columns.push({
      name: nameCol?.get(j) as string,
      type: typeCol?.get(j) as string,
    });
  }

  console.log(`[getTableSchema] Returning ${columns.length} columns for ${tableName}`);
  return { name: tableName, columns };
}

export async function getLoadedTables(): Promise<TableSchema[]> {
  const connection = await getConnection();
  const tablesResult = await connection.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'main' ORDER BY table_name`
  );

  const tables: TableSchema[] = [];
  for (let i = 0; i < tablesResult.numRows; i++) {
    const tableName = tablesResult.getChildAt(0)?.get(i) as string;
    tables.push(await getTableSchema(tableName));
  }

  return tables;
}

export async function dropAllTables(): Promise<void> {
  const connection = await getConnection();
  const tablesResult = await connection.query(
    `SELECT table_name, table_type FROM information_schema.tables WHERE table_schema = 'main'`
  );

  for (let i = 0; i < tablesResult.numRows; i++) {
    const name = tablesResult.getChildAt(0)?.get(i) as string;
    const type = tablesResult.getChildAt(1)?.get(i) as string;
    if (type === 'VIEW') {
      await connection.query(`DROP VIEW IF EXISTS "${name}";`);
    } else {
      await connection.query(`DROP TABLE IF EXISTS "${name}";`);
    }
  }
}

export async function isDuckDBReady(): Promise<boolean> {
  return db !== null;
}
