
import { MANIFEST_FILE_SCHEMA, MANIFEST_LIST_SCHEMA } from './schemas';
import type { TableSchema } from '../duckdb';

export interface DataFile {
  path: string;
  size: number;
  rowCount: number;
}

export interface IcebergTable {
  files: {
    path: string;
    content: string | Buffer;
    contentType: 'application/json' | 'application/octet-stream' | 'avro/binary';
  }[];
}

export interface IcebergTableOptions {
  tableName: string;
  schema: TableSchema;
  dataFiles: DataFile[];
  /** R2 bucket binding name (e.g., 'DATA_BUCKET') */
  bucketBinding: string;
  /** Base URL for proxy access (e.g., 'https://example.com') - if provided, uses proxy URLs instead of s3:// */
  proxyBaseUrl?: string;
}

/**
 * Lightweight Avro Encoder that doesn't use new Function()
 * Supporting basic types needed for Iceberg Manifests
 */
class AvroEncoder {
  private buffers: Buffer[] = [];

  writeLong(n: number) {
    // ZigZag encoding for long
    let val = BigInt(n);
    val = (val << 1n) ^ (val >> 63n);
    while (val >= 128n) {
      this.buffers.push(Buffer.from([Number((val & 0x7fn) | 0x80n)]));
      val >>= 7n;
    }
    this.buffers.push(Buffer.from([Number(val)]));
  }

  writeInt(n: number) {
    // ZigZag encoding for int
    let val = (n << 1) ^ (n >> 31);
    while (val & ~0x7f) {
      this.buffers.push(Buffer.from([(val & 0x7f) | 0x80]));
      val >>>= 7;
    }
    this.buffers.push(Buffer.from([val]));
  }

  writeBool(b: boolean) {
    this.buffers.push(Buffer.from([b ? 1 : 0]));
  }

  writeString(s: string) {
    const b = Buffer.from(s, 'utf-8');
    this.writeLong(b.length);
    this.buffers.push(b);
  }

  writeBytes(b: Buffer) {
    this.writeLong(b.length);
    this.buffers.push(b);
  }

  getBuffer(): Buffer {
    return Buffer.concat(this.buffers);
  }

  // Recursive encoder based on schema
  encode(schema: any, datum: any) {
    if (schema === 'long' || schema === 'int') {
      this.writeLong(datum || 0);
      return;
    }
    if (schema === 'string') {
      this.writeString(datum || '');
      return;
    }
    if (schema === 'boolean') {
      this.writeBool(!!datum);
      return;
    }
    if (schema === 'bytes') {
      this.writeBytes(datum || Buffer.alloc(0));
      return;
    }

    // Handle Unions (e.g. ["null", "long"])
    if (Array.isArray(schema)) {
      if (datum === null || datum === undefined) {
        const nullIdx = schema.indexOf('null');
        this.writeInt(nullIdx);
      } else {
        // Assume non-null index (usually 1 in ["null", "type"])
        const typeIdx = schema.findIndex(s => s !== 'null');
        this.writeInt(typeIdx);
        this.encode(schema[typeIdx], datum);
      }
      return;
    }

    // Handle Records
    if (schema.type === 'record') {
      for (const field of schema.fields) {
        this.encode(field.type, datum[field.name]);
      }
      return;
    }

    // Handle Arrays
    if (schema.type === 'array') {
      if (datum.length > 0) {
        this.writeLong(datum.length);
        for (const item of datum) {
          this.encode(schema.items, item);
        }
      }
      this.writeLong(0); // End of array
      return;
    }

    // Handle Maps
    if (schema.type === 'map') {
      const keys = Object.keys(datum || {});
      if (keys.length > 0) {
        this.writeLong(keys.length);
        for (const key of keys) {
          this.writeString(key);
          this.encode(schema.values, datum[key]);
        }
      }
      this.writeLong(0); // End of map
      return;
    }
  }
}

function createAvroOCF(schema: any, records: any[]): Buffer {
  const headerEncoder = new AvroEncoder();
  
  // 1. Magic
  const magic = Buffer.from('Obj\x01');
  
  // 2. Metadata (Map: avro.schema, avro.codec)
  const metadata: Record<string, any> = {
    'avro.schema': JSON.stringify(schema),
    'avro.codec': 'null'
  };
  
  const metaEncoder = new AvroEncoder();
  metaEncoder.encode({ type: 'map', values: 'bytes' }, {
    'avro.schema': Buffer.from(JSON.stringify(schema)),
    'avro.codec': Buffer.from('null')
  });
  const metadataBuffer = metaEncoder.getBuffer();
  
  // 3. Sync Marker (16 bytes)
  const syncMarker = Buffer.alloc(16);
  for(let i=0; i<16; i++) syncMarker[i] = Math.floor(Math.random() * 256);
  
  // 4. Data Block
  const dataEncoder = new AvroEncoder();
  for (const record of records) {
    dataEncoder.encode(schema, record);
  }
  const dataBuffer = dataEncoder.getBuffer();
  
  const blockCountEncoder = new AvroEncoder();
  blockCountEncoder.writeLong(records.length);
  const blockCountBuffer = blockCountEncoder.getBuffer();
  
  const blockSizeEncoder = new AvroEncoder();
  blockSizeEncoder.writeLong(dataBuffer.length);
  const blockSizeBuffer = blockSizeEncoder.getBuffer();
  
  return Buffer.concat([
    magic,
    metadataBuffer,
    syncMarker,
    blockCountBuffer,
    blockSizeBuffer,
    dataBuffer,
    syncMarker
  ]);
}

// Convert DuckDB types to Iceberg types
function duckdbToIcebergType(duckType: string): any {
    const type = duckType.toUpperCase();
    if (type.includes('INT') || type.includes('BIGINT')) return 'long';
    if (type.includes('DOUBLE') || type.includes('FLOAT') || type.includes('DECIMAL')) return 'double';
    if (type.includes('VARCHAR') || type.includes('CHAR') || type.includes('STRING')) return 'string';
    if (type.includes('DATE')) return 'date';
    if (type.includes('TIMESTAMP')) return 'timestamp';
    if (type.includes('BOOLEAN')) return 'boolean';
    return 'string';
}

/**
 * Helper to build file URL based on whether we're using proxy or S3 protocol
 */
function buildFileUrl(
  baseUrl: string | undefined,
  bucketBinding: string,
  filePath: string
): string {
  if (baseUrl) {
    // Use R2 proxy URL pattern: /api/r2/object?bucket=BINDING&key=KEY
    return `${baseUrl}/api/r2/object?bucket=${bucketBinding}&key=${encodeURIComponent(filePath)}`;
  }
  // Fallback to S3 protocol (for direct R2 access via credentials)
  return `s3://${bucketBinding}/${filePath}`;
}

/**
 * Create Iceberg table metadata files.
 *
 * @param options - Configuration options including proxy URL support
 * @returns IcebergTable with files to upload
 *
 * @example
 * // Using proxy URLs (recommended for browser/DuckDB-WASM)
 * createIcebergTable({
 *   tableName: 'my_table',
 *   schema: { name: 'my_table', columns: [...] },
 *   dataFiles: [{ path: 'data/file.parquet', size: 1024, rowCount: 100 }],
 *   bucketBinding: 'DATA_BUCKET',
 *   proxyBaseUrl: 'https://example.com'
 * });
 *
 * @example
 * // Using S3 protocol (for server-side access with credentials)
 * createIcebergTable({
 *   tableName: 'my_table',
 *   schema: { name: 'my_table', columns: [...] },
 *   dataFiles: [...],
 *   bucketBinding: 'my-bucket'
 * });
 */
export async function createIcebergTable(options: IcebergTableOptions): Promise<IcebergTable>;
/**
 * @deprecated Use the options object overload instead
 */
export async function createIcebergTable(
    tableName: string,
    schema: TableSchema,
    dataFiles: DataFile[],
    bucketName?: string
): Promise<IcebergTable>;
export async function createIcebergTable(
    tableNameOrOptions: string | IcebergTableOptions,
    schema?: TableSchema,
    dataFiles?: DataFile[],
    bucketName: string = 'data'
  ): Promise<IcebergTable> {
      // Handle both old and new API
      let tableName: string;
      let tableSchema: TableSchema;
      let files: DataFile[];
      let bucketBinding: string;
      let proxyBaseUrl: string | undefined;
      
      if (typeof tableNameOrOptions === 'object') {
        // New options-based API
        tableName = tableNameOrOptions.tableName;
        tableSchema = tableNameOrOptions.schema;
        files = tableNameOrOptions.dataFiles;
        bucketBinding = tableNameOrOptions.bucketBinding;
        proxyBaseUrl = tableNameOrOptions.proxyBaseUrl;
      } else {
        // Legacy API
        tableName = tableNameOrOptions;
        tableSchema = schema!;
        files = dataFiles!;
        bucketBinding = bucketName;
        proxyBaseUrl = undefined;
      }

      const now = Date.now();
      const snapshotId = Math.floor(Math.random() * 1000000000) + 1;
      const manifestUuid = crypto.randomUUID();
      const manifestListUuid = `snap-${snapshotId}-1-${manifestUuid}`;
      
      // Build paths relative to table location
      const tableBasePath = tableName;
      const manifestPath = `${tableBasePath}/metadata/${manifestUuid}.avro`;
      const manifestListPath = `${tableBasePath}/metadata/${manifestListUuid}.avro`;
      const metadataPath = `${tableBasePath}/metadata/00001-${crypto.randomUUID()}.metadata.json`;
  
      // --- 1. Create Manifest File (Avro) ---
      const manifestEntries = files.map(f => ({
          status: 1, // ADDED
          snapshot_id: snapshotId,
          sequence_number: null,
          file_sequence_number: null,
          data_file: {
              content: 0, // DATA
              file_path: buildFileUrl(proxyBaseUrl, bucketBinding, f.path),
              file_format: 'PARQUET',
              partition: {},
              record_count: Math.floor(f.rowCount || 0),
              file_size_in_bytes: Math.floor(f.size || 0),
              column_sizes: null,
              value_counts: null,
              null_value_counts: null,
              nan_value_counts: null,
              lower_bounds: null,
              upper_bounds: null,
              key_metadata: null,
              split_offsets: null,
              equality_ids: null,
              sort_order_id: null
          }
      }));
  
      const manifestAvroBuffer = createAvroOCF(MANIFEST_FILE_SCHEMA, manifestEntries);
  
      // --- 2. Create Manifest List (Avro) ---
      const manifestListEntry = {
        manifest_path: buildFileUrl(proxyBaseUrl, bucketBinding, manifestPath),
        manifest_length: manifestAvroBuffer.length,
        partition_spec_id: 0,
        content: 0,
        sequence_number: 1,
        min_sequence_number: 1,
        added_snapshot_id: snapshotId,
        added_files_count: files.length,
        existing_files_count: 0,
        deleted_files_count: 0,
        added_rows_count: files.reduce((acc, f) => acc + Math.floor(f.rowCount || 0), 0),
        existing_rows_count: 0,
        deleted_rows_count: 0,
        partitions: null
      };
      
      const manifestListAvroBuffer = createAvroOCF(MANIFEST_LIST_SCHEMA, [manifestListEntry]);
  
      // --- 3. Create Metadata JSON ---
      const icebergSchema = {
          type: 'struct',
          schema_id: 0,
          fields: tableSchema.columns.map((c, i) => ({
              id: i + 1,
              name: c.name,
              required: false,
              type: duckdbToIcebergType(c.type)
          }))
      };
      
      // Table location uses the base URL pattern
      const tableLocation = proxyBaseUrl
        ? `${proxyBaseUrl}/api/r2/object?bucket=${bucketBinding}&key=${encodeURIComponent(tableBasePath)}`
        : `s3://${bucketBinding}/${tableBasePath}`;
      
      const metadata = {
          "format-version": 2,
          "table-uuid": crypto.randomUUID(),
          "location": tableLocation,
          "last-sequence-number": 1,
          "last-updated-ms": now,
          "last-column-id": tableSchema.columns.length,
          "current-schema-id": 0,
          "schemas": [ icebergSchema ],
          "partition-specs": [ { "spec-id": 0, "fields": [] } ],
          "default-spec-id": 0,
          "last-partition-id": 999,
          "properties": {},
          "current-snapshot-id": snapshotId,
          "snapshots": [
              {
                  "snapshot-id": snapshotId,
                  "timestamp-ms": now,
                  "summary": { "operation": "append" },
                  "manifest-list": buildFileUrl(proxyBaseUrl, bucketBinding, manifestListPath),
                  "schema-id": 0
              }
          ],
          "snapshot-log": [
             { "snapshot-id": snapshotId, "timestamp-ms": now }
          ],
          "metadata-log": []
      };
      
      return {
          files: [
              { path: metadataPath, content: JSON.stringify(metadata, null, 2), contentType: 'application/json' },
              { path: manifestPath, content: manifestAvroBuffer, contentType: 'avro/binary' },
              { path: manifestListPath, content: manifestListAvroBuffer, contentType: 'avro/binary' }
          ]
      };
  }
