#!/usr/bin/env node

/**
 * Upload DuckDB WASM/JS assets to R2 bucket "duck-db-asset".
 * 
 * Usage:
 *   node scripts/upload-duckdb-assets.mjs --local   # Upload to local R2 (wrangler dev persistence)
 *   node scripts/upload-duckdb-assets.mjs --remote  # Upload to remote R2 bucket
 *   node scripts/upload-duckdb-assets.mjs           # Default: requires --local or --remote
 *
 * Uses `wrangler r2 object put` under the hood.
 */

import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';

const BUCKET_NAME = 'duck-db-asset';

const DUCKDB_DIST = resolve('node_modules/@duckdb/duckdb-wasm/dist');

const FILES = [
  { file: 'duckdb-eh.wasm',                  contentType: 'application/wasm' },
  { file: 'duckdb-mvp.wasm',                 contentType: 'application/wasm' },
  { file: 'duckdb-browser-eh.worker.js',      contentType: 'application/javascript' },
  { file: 'duckdb-browser-mvp.worker.js',     contentType: 'application/javascript' },
];

// Parse command line arguments
const { values } = parseArgs({
  options: {
    local: { type: 'boolean', default: false },
    remote: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
  strict: true,
});

if (values.help) {
  console.log(`
Usage: node scripts/upload-duckdb-assets.mjs [options]

Options:
  --local   Upload to local R2 persistence (for wrangler dev)
  --remote  Upload to remote R2 bucket
  -h, --help  Show this help message

One of --local or --remote must be specified.
`);
  process.exit(0);
}

if (!values.local && !values.remote) {
  console.error('❌ Error: You must specify either --local or --remote');
  console.error('   Use --help for more information.');
  process.exit(1);
}

if (values.local && values.remote) {
  console.error('❌ Error: Cannot specify both --local and --remote');
  process.exit(1);
}

const isLocal = values.local;
const destination = isLocal ? 'local R2 persistence' : 'remote R2 bucket';
const storageFlag = isLocal ? ' --local' : ' --remote';

console.log(`\n📦 Uploading DuckDB assets to ${destination}: ${BUCKET_NAME}\n`);

for (const { file, contentType } of FILES) {
  const localPath = join(DUCKDB_DIST, file);

  if (!existsSync(localPath)) {
    console.warn(`⚠️  Skipping ${file} — not found at ${localPath}`);
    continue;
  }

  console.log(`⬆️  Uploading ${file} (${contentType})...`);

  try {
    execSync(
      `npx wrangler r2 object put "${BUCKET_NAME}/${file}" --file="${localPath}" --content-type="${contentType}"${storageFlag}`,
      { stdio: 'inherit' }
    );
    console.log(`✅ ${file} uploaded.\n`);
  } catch (err) {
    console.error(`❌ Failed to upload ${file}:`, err.message);
    process.exit(1);
  }
}

console.log(`🎉 All DuckDB assets uploaded to ${destination}.\n`);
