# DuckDB Query R2 - Architecture & Flow Documentation

## Table of Contents

1. [Project Overview](#project-overview)
2. [Technology Stack](#technology-stack)
3. [System Architecture](#system-architecture)
4. [Component Hierarchy](#component-hierarchy)
5. [Data Flow Diagrams](#data-flow-diagrams)
6. [API Routes Reference](#api-routes-reference)
7. [Iceberg Table Format](#iceberg-table-format)
8. [Key Workflows](#key-workflows)

---

## Project Overview

**DuckDB Query R2** is a browser-based SQL query interface that runs DuckDB WebAssembly in the browser to query data stored in Cloudflare R2 buckets using the Apache Iceberg table format.

### Key Features

- **In-Browser Analytics**: DuckDB WASM executes SQL queries entirely in the browser
- **Cloudflare R2 Storage**: Data persisted in S3-compatible R2 object storage
- **Iceberg Table Format**: Full Iceberg v2 metadata for table management
- **TPC-DS Demo Data**: One-click generation of ~25 benchmark tables
- **Real-time Code Editor**: CodeMirror-based SQL editor with autocomplete
- **Data Visualization**: Plotly.js charts for query result visualization
- **R2 Proxy Architecture**: All R2 access proxied through API to avoid CORS issues

---

## Technology Stack

| Layer            | Technology                    | Version       | Purpose                              |
| ---------------- | ----------------------------- | ------------- | ------------------------------------ |
| **Frontend**     | Next.js + React               | 16.1.6 / 19.2 | UI Framework                         |
| **Query Engine** | DuckDB WASM                   | 1.33.1-dev18  | In-browser SQL execution             |
| **Code Editor**  | CodeMirror 6                  | 6.x           | SQL editing with syntax highlighting |
| **Charts**       | Plotly.js                     | 3.3.1         | Data visualization                   |
| **Storage**      | Cloudflare R2                 | -             | S3-compatible object storage         |
| **Table Format** | Apache Iceberg v2             | -             | Table metadata and file organization |
| **Deployment**   | OpenNext + Cloudflare Workers | 1.16.5 / 4.65 | Edge deployment                      |
| **Auth/Signing** | aws4fetch                     | 1.0.20        | S3 request signing for temp creds    |

---

## System Architecture

```mermaid
flowchart TB
    subgraph Browser
        UI[React UI Components]
        DDB[DuckDB WASM]
        CM[CodeMirror Editor]
    end

    subgraph CloudflareWorker[Cloudflare Worker - Next.js API]
        API[API Routes]
        PROXY[R2 Object Proxy]
        OPENNEXT[OpenNext Runtime]
    end

    subgraph CloudflareR2[Cloudflare R2]
        DATA[DATA_BUCKET]
        ASSETS[ASSET_BUCKET]
    end

    subgraph CloudflareAPI[Cloudflare API]
        TEMP[Temp Credentials API]
    end

    UI --> DDB
    UI --> CM
    DDB -->|httpfs via proxy| PROXY
    UI -->|fetch| API
    PROXY -->|R2 Binding| DATA
    API -->|R2 Binding| DATA
    API -->|R2 Binding| ASSETS
    API -->|REST| TEMP

    style Browser fill:#e1f5fe
    style CloudflareWorker fill:#fff3e0
    style CloudflareR2 fill:#e8f5e9
```

### Architecture Layers

1. **Browser Layer**
   - [`src/app/page.tsx`](src/app/page.tsx) - Main application orchestrator
   - [`src/lib/duckdb.ts`](src/lib/duckdb.ts) - DuckDB WASM initialization and query execution
   - React components for UI rendering

2. **API Layer** (Cloudflare Worker)
   - Next.js API routes deployed via OpenNext
   - **R2 Object Proxy** - All R2 access goes through `/api/r2/object` to avoid CORS issues
   - Direct R2 bucket access via Cloudflare bindings

3. **Storage Layer** (Cloudflare R2)
   - **DATA_BUCKET**: Stores Iceberg tables, Parquet files, and catalog
   - **ASSET_BUCKET**: Stores DuckDB WASM binaries

### R2 CORS Workaround

> **Important**: Cloudflare R2 does not properly handle CORS preflight OPTIONS requests, which are required by DuckDB-WASM's httpfs for cross-origin parquet reads. The solution is to proxy all R2 access through the Next.js API layer, which adds the necessary CORS headers.

```mermaid
flowchart LR
    subgraph Before[Direct R2 - Broken]
        B1[DuckDB httpfs] -->|OPTIONS preflight| R2A[R2]
        R2A -->|No CORS headers| B1
    end

    subgraph After[Proxy Pattern - Working]
        B2[DuckDB httpfs] -->|GET/HEAD with Range| PROXY[/api/r2/object]
        PROXY -->|R2 Binding| R2B[R2]
        PROXY -->|CORS headers added| B2
    end

    style Before fill:#ffebee
    style After fill:#e8f5e9
```

---

## Component Hierarchy

```mermaid
flowchart TD
    subgraph PageComponent[page.tsx - HomePage]
        STATE[State Management]
        INIT[DuckDB Init]
        CONN[Bucket Connection]
    end

    subgraph Components
        SIDEBAR[Sidebar.tsx]
        QE[QueryEditor.tsx]
        RP[ResultsPanel.tsx]
    end

    subgraph SidebarChildren[Sidebar Children]
        FE[FileExplorer.tsx]
    end

    subgraph ResultsChildren[Results Children]
        DT[DataTable.tsx]
        PC[PlotlyChart.tsx]
    end

    PageComponent --> SIDEBAR
    PageComponent --> QE
    PageComponent --> RP
    SIDEBAR --> FE
    RP --> DT
    RP --> PC

    style PageComponent fill:#bbdefb
    style Components fill:#c8e6c9
```

### Component Responsibilities

| Component        | File                                                                 | Responsibility                                        |
| ---------------- | -------------------------------------------------------------------- | ----------------------------------------------------- |
| **HomePage**     | [`src/app/page.tsx`](src/app/page.tsx)                               | Main state management, DuckDB init, bucket connection |
| **Sidebar**      | [`src/components/Sidebar.tsx`](src/components/Sidebar.tsx)           | Bucket selector, table explorer, file browser tabs    |
| **FileExplorer** | [`src/components/FileExplorer.tsx`](src/components/FileExplorer.tsx) | R2 file tree visualization                            |
| **QueryEditor**  | [`src/components/QueryEditor.tsx`](src/components/QueryEditor.tsx)   | CodeMirror SQL editor with DuckDB autocomplete        |
| **ResultsPanel** | [`src/components/ResultsPanel.tsx`](src/components/ResultsPanel.tsx) | Tab container for results, charts, messages           |
| **DataTable**    | [`src/components/DataTable.tsx`](src/components/DataTable.tsx)       | Tabular query result display                          |
| **PlotlyChart**  | [`src/components/PlotlyChart.tsx`](src/components/PlotlyChart.tsx)   | Chart visualization of query results                  |

---

## Data Flow Diagrams

### 1. Application Initialization Flow

```mermaid
sequenceDiagram
    participant Browser
    participant Page as page.tsx
    participant DuckDB as duckdb.ts
    participant InitAPI as /api/r2/init
    participant R2 as Cloudflare R2

    Browser->>Page: Load Application
    Page->>DuckDB: initDuckDB
    DuckDB->>DuckDB: Load WASM bundles from /api/r2/asset
    DuckDB->>DuckDB: Install httpfs extension
    DuckDB-->>Page: DuckDB Ready

    Page->>InitAPI: GET /api/r2/init
    InitAPI-->>Page: Return bucket list
    Page->>Page: Auto-select first bucket

    Page->>InitAPI: GET /api/r2/init?bucket=DATA_BUCKET
    InitAPI->>R2: bucket.list + get catalog.json
    InitAPI->>InitAPI: Generate proxy URLs for parquet files
    InitAPI-->>Page: Return catalog + proxyUrls

    Page->>DuckDB: registerAllSignedUrlViews
    DuckDB->>DuckDB: CREATE VIEW for each table
    Page-->>Browser: UI Ready with Tables
```

### 2. Query Execution Flow

```mermaid
sequenceDiagram
    participant User
    participant Editor as QueryEditor
    participant Page as page.tsx
    participant DuckDB as duckdb.ts
    participant Proxy as /api/r2/object
    participant R2 as R2

    User->>Editor: Type SQL Query
    User->>Editor: Press Ctrl+Enter
    Editor->>Page: onExecute callback
    Page->>DuckDB: executeQuery - SQL

    alt Query references Iceberg table
        DuckDB->>DuckDB: Resolve VIEW to proxy URL
        DuckDB->>Proxy: HEAD request for file size
        Proxy->>R2: bucket.head
        R2-->>Proxy: Object metadata
        Proxy-->>DuckDB: Content-Length + CORS headers
        DuckDB->>Proxy: GET with Range header
        Proxy->>R2: bucket.get with range option
        R2-->>Proxy: Partial content
        Proxy-->>DuckDB: 206 Partial Content + CORS
    end

    DuckDB->>DuckDB: Execute query in WASM
    DuckDB-->>Page: QueryResult - columns, rows, timing
    Page-->>User: Display in ResultsPanel
```

### 3. TPC-DS Demo Generation Pipeline

```mermaid
flowchart TD
    subgraph Step1[Step 1: Generate Data]
        GEN[CALL dsdgen - sf=0.2]
        TABLES[~25 TPC-DS Tables in Memory]
    end

    subgraph Step2[Step 2: Cleanup]
        CLEAN[POST /api/r2/cleanup]
        DEL[Delete iceberg-demo/ prefix]
    end

    subgraph Step3[Step 3: Per-Table Processing]
        COUNT[Count rows]
        EXPORT[Export to local VFS]
        UPLOAD[PUT /api/r2/object - Parquet]
        ICEBERG[POST /api/r2/iceberg/finalize]
        META[Generate Iceberg Metadata]
    end

    subgraph Step4[Step 4: Finalize]
        CATALOG[PUT /api/r2/object - catalog.json]
        REFRESH[Refresh table views]
    end

    Step1 --> Step2
    Step2 --> Step3
    Step3 --> Step4

    style Step1 fill:#e3f2fd
    style Step2 fill:#ffebee
    style Step3 fill:#e8f5e9
    style Step4 fill:#f3e5f5
```

### 4. Detailed TPC-DS Generation Sequence

```mermaid
sequenceDiagram
    participant UI as page.tsx
    participant DDB as duckdb.ts
    participant Cleanup as /api/r2/cleanup
    participant Proxy as /api/r2/object
    participant Iceberg as /api/r2/iceberg/finalize
    participant R2 as Cloudflare R2

    UI->>DDB: generateTpcdsData
    DDB->>DDB: dropAllTables - clear existing
    DDB->>DDB: INSTALL + LOAD tpcds
    DDB->>DDB: CALL dsdgen - sf=0.2

    DDB->>Cleanup: POST - prefix: iceberg-demo/
    Cleanup->>R2: Delete all objects with prefix
    Cleanup-->>DDB: Deleted count

    loop For each table
        DDB->>DDB: SELECT count from table
        DDB->>DDB: COPY to local VFS as parquet
        DDB->>DDB: Read buffer from VFS
        DDB->>Proxy: PUT parquet buffer
        Proxy->>R2: bucket.put
        Proxy-->>DDB: 201 Created

        DDB->>Iceberg: POST schema + dataFiles + useProxyUrls
        Iceberg->>Iceberg: createIcebergTable with proxyBaseUrl
        Iceberg->>R2: Upload metadata.json
        Iceberg->>R2: Upload manifest.avro
        Iceberg->>R2: Upload manifest-list.avro
        Iceberg-->>DDB: metadataLocation
    end

    DDB->>Proxy: PUT catalog.json
    Proxy->>R2: bucket.put catalog.json
    DDB-->>UI: Generation complete
```

---

## API Routes Reference

### Route Map

```mermaid
flowchart LR
    subgraph ReadOps[Read Operations]
        INIT[GET /api/r2/init]
        FILES[GET /api/r2/files]
        CONFIG[GET /api/r2/config]
        ASSET[GET /api/r2/asset]
    end

    subgraph ProxyOps[Proxy Operations - R2 CORS Workaround]
        OBJGET[GET /api/r2/object]
        OBJHEAD[HEAD /api/r2/object]
        OBJPUT[PUT /api/r2/object]
        OBJOPT[OPTIONS /api/r2/object]
    end

    subgraph WriteOps[Write Operations]
        UPLOAD[POST /api/r2/upload]
        FINALIZE[POST /api/r2/iceberg/finalize]
        CLEANUP[POST /api/r2/cleanup]
    end

    style ReadOps fill:#e8f5e9
    style ProxyOps fill:#e3f2fd
    style WriteOps fill:#fff3e0
```

### API Route Details

| Route                      | Method  | File                                                                                   | Purpose                                                                 |
| -------------------------- | ------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `/api/r2/init`             | GET     | [`src/app/api/r2/init/route.ts`](src/app/api/r2/init/route.ts)                         | List buckets or connect to specific bucket, return catalog + proxy URLs |
| `/api/r2/files`            | GET     | [`src/app/api/r2/files/route.ts`](src/app/api/r2/files/route.ts)                       | List all objects in bucket for file explorer                            |
| `/api/r2/object`           | GET     | [`src/app/api/r2/object/route.ts`](src/app/api/r2/object/route.ts)                     | Proxy R2 objects with CORS + Range support                              |
| `/api/r2/object`           | HEAD    | [`src/app/api/r2/object/route.ts`](src/app/api/r2/object/route.ts)                     | Return object metadata for httpfs file size checks                      |
| `/api/r2/object`           | PUT     | [`src/app/api/r2/object/route.ts`](src/app/api/r2/object/route.ts)                     | Upload objects through proxy                                            |
| `/api/r2/object`           | OPTIONS | [`src/app/api/r2/object/route.ts`](src/app/api/r2/object/route.ts)                     | CORS preflight handler                                                  |
| `/api/r2/config`           | GET     | [`src/app/api/r2/config/route.ts`](src/app/api/r2/config/route.ts)                     | Generate temporary S3 credentials for httpfs                            |
| `/api/r2/asset`            | GET     | [`src/app/api/r2/asset/route.ts`](src/app/api/r2/asset/route.ts)                       | Serve DuckDB WASM assets from ASSET_BUCKET                              |
| `/api/r2/upload`           | POST    | [`src/app/api/r2/upload/route.ts`](src/app/api/r2/upload/route.ts)                     | Legacy upload endpoint for catalog.json                                 |
| `/api/r2/iceberg/finalize` | POST    | [`src/app/api/r2/iceberg/finalize/route.ts`](src/app/api/r2/iceberg/finalize/route.ts) | Generate and upload Iceberg metadata files                              |
| `/api/r2/cleanup`          | POST    | [`src/app/api/r2/cleanup/route.ts`](src/app/api/r2/cleanup/route.ts)                   | Delete all objects under a prefix                                       |

### R2 Object Proxy - Range Request Support

The `/api/r2/object` endpoint supports HTTP Range requests, which DuckDB-WASM uses to efficiently read parquet files:

```mermaid
sequenceDiagram
    participant DDB as DuckDB httpfs
    participant Proxy as /api/r2/object
    participant R2 as R2 Bucket

    Note over DDB,R2: Reading parquet metadata

    DDB->>Proxy: HEAD ?bucket=X&key=file.parquet
    Proxy->>R2: bucket.head
    R2-->>Proxy: size: 10MB
    Proxy-->>DDB: Content-Length: 10MB, Accept-Ranges: bytes

    DDB->>Proxy: GET Range: bytes=9999000-9999999
    Proxy->>Proxy: parseRangeHeader
    Proxy->>R2: bucket.get with range option
    R2-->>Proxy: 1000 bytes
    Proxy-->>DDB: 206 Partial Content, Content-Range: bytes 9999000-9999999/10000000

    Note over DDB: Parse footer, get column locations

    DDB->>Proxy: GET Range: bytes=0-4095
    Proxy->>R2: bucket.get with range
    R2-->>Proxy: 4096 bytes
    Proxy-->>DDB: 206 Partial Content
```

---

## Iceberg Table Format

### Iceberg File Structure

```mermaid
flowchart TD
    subgraph R2Bucket[R2 Bucket Structure]
        CATALOG[catalog.json]

        subgraph TableDir[iceberg-demo/tablename/]
            subgraph DataDir[data/]
                PARQUET[uuid.parquet]
            end

            subgraph MetaDir[metadata/]
                METADATA[00001-uuid.metadata.json]
                MANIFEST[uuid.avro - Manifest File]
                MANIFESTLIST[snap-id-uuid.avro - Manifest List]
            end
        end
    end

    METADATA -->|references| MANIFESTLIST
    MANIFESTLIST -->|references| MANIFEST
    MANIFEST -->|references| PARQUET
    CATALOG -->|indexes| METADATA

    style CATALOG fill:#fff176
    style METADATA fill:#81d4fa
    style MANIFEST fill:#a5d6a7
    style MANIFESTLIST fill:#ce93d8
    style PARQUET fill:#ffab91
```

### Iceberg Metadata Components

| File                 | Format   | Purpose                                  | Generated By                                             |
| -------------------- | -------- | ---------------------------------------- | -------------------------------------------------------- |
| `metadata.json`      | JSON     | Table schema, snapshots, partition specs | [`src/lib/iceberg/writer.ts`](src/lib/iceberg/writer.ts) |
| `manifest-list.avro` | Avro OCF | List of manifest files per snapshot      | [`src/lib/iceberg/writer.ts`](src/lib/iceberg/writer.ts) |
| `manifest.avro`      | Avro OCF | List of data files with stats            | [`src/lib/iceberg/writer.ts`](src/lib/iceberg/writer.ts) |
| `*.parquet`          | Parquet  | Actual data in columnar format           | DuckDB COPY command                                      |

### Iceberg Writer - Proxy URL Support

The Iceberg writer now supports generating proxy URLs for file paths, enabling DuckDB-WASM to read the metadata and data files:

```typescript
// New options-based API
createIcebergTable({
  tableName: 'my_table',
  schema: { name: 'my_table', columns: [...] },
  dataFiles: [{ path: 'data/file.parquet', size: 1024, rowCount: 100 }],
  bucketBinding: 'DATA_BUCKET',
  proxyBaseUrl: 'https://example.com'  // Generates proxy URLs
});
```

File paths in metadata are generated using [`buildFileUrl()`](src/lib/iceberg/writer.ts:209):

- With `proxyBaseUrl`: `/api/r2/object?bucket=BINDING&key=encoded_path`
- Without: `s3://bucket/path`

### Catalog.json Structure

```json
{
  "tables": [
    {
      "name": "customer",
      "columns": [
        { "name": "c_customer_sk", "type": "INTEGER" },
        { "name": "c_customer_id", "type": "VARCHAR" }
      ],
      "parquetKey": "iceberg-demo/customer/data/uuid.parquet",
      "rowCount": 10000,
      "icebergMetadata": "iceberg-demo/customer/metadata/00001-uuid.metadata.json"
    }
  ],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

---

## Key Workflows

### 1. DuckDB WASM Initialization

```mermaid
flowchart TD
    START[initDuckDB called]
    CHECK{db exists?}
    RETURN1[Return existing db]

    BUNDLES[Define DUCKDB_BUNDLES with /api/r2/asset URLs]
    SELECT[selectBundle - auto-select MVP or EH]
    WORKER[Create Web Worker from Blob URL]
    INSTANTIATE[db.instantiate with WASM module]
    CONNECT[Create connection]
    HTTPFS[INSTALL + LOAD httpfs]
    DONE[Return AsyncDuckDB]

    START --> CHECK
    CHECK -->|Yes| RETURN1
    CHECK -->|No| BUNDLES
    BUNDLES --> SELECT
    SELECT --> WORKER
    WORKER --> INSTANTIATE
    INSTANTIATE --> CONNECT
    CONNECT --> HTTPFS
    HTTPFS --> DONE
```

### 2. Proxy URL Generation Flow

```mermaid
flowchart TD
    subgraph InitRoute[/api/r2/init Route]
        START[GET /api/r2/init?bucket=DATA_BUCKET]
        READ[Read catalog.json from R2]
        MODE{Always use proxy}
        PROXY[Generate /api/r2/object proxy URLs]
    end

    subgraph URLFormat[Proxy URL Format]
        FORMAT[/api/r2/object?bucket=BINDING&key=encoded_key]
    end

    START --> READ
    READ --> MODE
    MODE --> PROXY
    PROXY --> FORMAT

    style InitRoute fill:#e8f5e9
    style URLFormat fill:#fff3e0
```

**Note**: The application always uses proxy URLs regardless of environment. Direct R2 signed URLs were removed because R2 doesn't include CORS headers required for DuckDB-WASM's httpfs.

### 3. Iceberg Metadata Generation

```mermaid
flowchart TD
    INPUT[createIcebergTable - options with proxyBaseUrl]

    subgraph ManifestFile[Create Manifest File]
        MF1[Map dataFiles to manifest entries]
        MF2[Set status=ADDED, content=DATA]
        MF3[Include file_path with proxy URL]
        MF4[Encode as Avro OCF - custom encoder]
    end

    subgraph ManifestList[Create Manifest List]
        ML1[Create single entry]
        ML2[Reference manifest file via proxy URL]
        ML3[Sum row counts]
        ML4[Encode as Avro OCF]
    end

    subgraph MetadataJSON[Create Metadata JSON]
        MJ1[Convert DuckDB types to Iceberg types]
        MJ2[Build schema with field IDs]
        MJ3[Create snapshot with manifest-list proxy URL]
        MJ4[Set format-version: 2]
    end

    OUTPUT[Return files array for upload]

    INPUT --> ManifestFile
    ManifestFile --> ManifestList
    ManifestList --> MetadataJSON
    MetadataJSON --> OUTPUT
```

### 4. Lightweight Avro Encoder

The Iceberg writer uses a custom Avro encoder in [`src/lib/iceberg/writer.ts`](src/lib/iceberg/writer.ts:33) that avoids `new Function()` for Cloudflare Workers compatibility:

```mermaid
flowchart LR
    subgraph AvroEncoder[Custom AvroEncoder Class]
        LONG[writeLong - ZigZag encoding]
        INT[writeInt - ZigZag encoding]
        STRING[writeString - length-prefixed UTF-8]
        BYTES[writeBytes - length-prefixed binary]
        BOOL[writeBool - single byte]
    end

    subgraph RecursiveEncode[Recursive encode method]
        UNION[Handle unions - null index]
        RECORD[Handle records - field iteration]
        ARRAY[Handle arrays - count + items + zero]
        MAP[Handle maps - count + key-value pairs + zero]
    end

    subgraph OCF[createAvroOCF Function]
        MAGIC[Magic bytes: Obj0x01]
        META[Metadata map: schema + codec]
        SYNC[16-byte sync marker]
        BLOCK[Block: count + size + data + sync]
    end

    AvroEncoder --> RecursiveEncode
    RecursiveEncode --> OCF
```

---

## Environment Configuration

### Required Environment Variables

| Variable               | Purpose                       | Required For                  |
| ---------------------- | ----------------------------- | ----------------------------- |
| `R2_ACCOUNT_ID`        | Cloudflare account ID         | Temp credentials, signed URLs |
| `R2_ACCESS_KEY_ID`     | Parent R2 access key          | Temp credentials              |
| `CLOUDFLARE_API_TOKEN` | API token with R2 permissions | Temp credentials API          |
| `R2_BUCKETS`           | Comma-separated bucket config | Bucket discovery              |

### Wrangler Configuration

The [`wrangler.jsonc`](wrangler.jsonc) file defines:

- R2 bucket bindings (`DATA_BUCKET`, `ASSET_BUCKET`)
- Compatibility flags for Node.js APIs (`nodejs_compat`)
- Environment variables (`R2_BUCKETS`)
- OpenNext worker entry point (`.open-next/worker.js`)

---

## File Structure Summary

```
src/
├── app/
│   ├── page.tsx              # Main application component
│   ├── layout.tsx            # Root layout
│   ├── globals.css           # Global styles
│   └── api/r2/
│       ├── init/route.ts     # Bucket connection + catalog + proxy URLs
│       ├── files/route.ts    # File listing
│       ├── object/route.ts   # R2 proxy - GET/HEAD/PUT/OPTIONS + Range support
│       ├── upload/route.ts   # Legacy object upload
│       ├── config/route.ts   # Temp S3 credentials
│       ├── cleanup/route.ts  # Prefix deletion
│       ├── asset/route.ts    # WASM asset serving
│       └── iceberg/
│           └── finalize/route.ts  # Iceberg metadata generation
├── components/
│   ├── Sidebar.tsx           # Left panel with bucket/table/file explorer tabs
│   ├── FileExplorer.tsx      # R2 file tree component
│   ├── QueryEditor.tsx       # CodeMirror SQL editor
│   ├── ResultsPanel.tsx      # Results tabs container
│   ├── DataTable.tsx         # Query results table
│   └── PlotlyChart.tsx       # Chart visualization
└── lib/
    ├── duckdb.ts             # DuckDB WASM wrapper + TPC-DS generation
    ├── cloudflare.ts         # OpenNext context helper
    ├── sample-queries.ts     # Predefined SQL examples
    └── iceberg/
        ├── writer.ts         # Iceberg metadata generator with proxy URL support
        └── schemas.ts        # Avro schemas for manifests
```

---

## Summary

This application demonstrates a modern architecture for browser-based analytics:

1. **Zero Backend Query Execution**: DuckDB WASM runs entirely in the browser
2. **Edge-First Design**: API routes execute on Cloudflare Workers at the edge
3. **Standard Table Format**: Apache Iceberg v2 ensures interoperability
4. **Proxy-Based R2 Access**: All R2 operations proxied through API to work around CORS limitations
5. **Range Request Support**: Efficient parquet reading via HTTP Range headers
6. **Developer Experience**: Full SQL editing with autocomplete and syntax highlighting

The key innovation is generating TPC-DS benchmark data entirely in the browser, then persisting it to R2 in Iceberg format through a CORS-enabled proxy layer - enabling serverless, scalable analytics workloads.

### Architecture Decision: R2 Proxy Pattern

The most significant architectural decision is using the `/api/r2/object` proxy for all R2 access. This was necessary because:

1. R2 does not properly handle CORS preflight OPTIONS requests
2. DuckDB-WASM's httpfs requires cross-origin access to parquet files
3. Signed URLs from R2 don't include CORS headers

The proxy pattern adds latency but ensures compatibility with browser-based query engines. Future improvements may include:

- Caching frequently accessed metadata at the edge
- Using R2's native CORS support when/if it becomes available
- Batch operations for multiple small requests
