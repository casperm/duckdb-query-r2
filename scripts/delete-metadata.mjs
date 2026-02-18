#!/usr/bin/env node

/**
 * Delete all objects in the metadata/ folder from R2 bucket.
 * Run: node scripts/delete-metadata.mjs
 * 
 * Requires environment variables:
 * - R2_ACCOUNT_ID
 * - R2_ACCESS_KEY_ID  
 * - R2_SECRET_ACCESS_KEY
 */

import { AwsClient } from 'aws4fetch';

const BUCKET_NAME = 'duckdb-iceberg-data';
const PREFIX = 'metadata/';

// Get credentials from environment
const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

if (!accountId || !accessKeyId || !secretAccessKey) {
  console.error('❌ Missing required environment variables:');
  console.error('   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY');
  console.error('\nSet them before running this script:');
  console.error('   export R2_ACCOUNT_ID=...');
  console.error('   export R2_ACCESS_KEY_ID=...');
  console.error('   export R2_SECRET_ACCESS_KEY=...');
  process.exit(1);
}

const r2 = new AwsClient({
  accessKeyId,
  secretAccessKey,
  service: 's3',
  region: 'auto',
});

const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;

async function listObjects(prefix) {
  const url = new URL(`/${BUCKET_NAME}`, endpoint);
  url.searchParams.set('list-type', '2');
  url.searchParams.set('prefix', prefix);
  
  const response = await r2.fetch(url.toString());
  
  if (!response.ok) {
    throw new Error(`Failed to list objects: ${response.status} ${response.statusText}`);
  }
  
  const text = await response.text();
  
  // Parse XML response to extract keys
  const keys = [];
  const keyMatches = text.matchAll(/<Key>([^<]+)<\/Key>/g);
  for (const match of keyMatches) {
    keys.push(match[1]);
  }
  
  return keys;
}

async function deleteObject(key) {
  const url = `${endpoint}/${BUCKET_NAME}/${key}`;
  const response = await r2.fetch(url, { method: 'DELETE' });
  
  if (!response.ok && response.status !== 204) {
    throw new Error(`Failed to delete ${key}: ${response.status} ${response.statusText}`);
  }
  
  return true;
}

async function main() {
  console.log(`\n🔍 Listing objects with prefix: ${PREFIX}\n`);
  
  const keys = await listObjects(PREFIX);
  
  if (keys.length === 0) {
    console.log('📭 No objects found in metadata/ folder.');
    return;
  }
  
  console.log(`📋 Found ${keys.length} objects to delete:\n`);
  keys.forEach(key => console.log(`   - ${key}`));
  
  console.log('\n🗑️  Deleting objects...\n');
  
  for (const key of keys) {
    try {
      await deleteObject(key);
      console.log(`   ✅ Deleted: ${key}`);
    } catch (err) {
      console.error(`   ❌ Failed: ${key} - ${err.message}`);
    }
  }
  
  console.log('\n🎉 Metadata folder cleanup complete!\n');
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
