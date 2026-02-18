
import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@/lib/cloudflare';
import { createIcebergTable } from '@/lib/iceberg/writer';

// Next.js runtime (defaults to what is compatible with OpenNext/Wrangler)

/**
 * POST /api/r2/iceberg/finalize
 *
 * Generates and uploads Iceberg metadata files for a table.
 *
 * Request body:
 * - tableName: The table name/path (e.g., 'iceberg-demo/customer')
 * - schema: Table schema with columns
 * - dataFiles: Array of data files with path, size, rowCount
 * - bucketBinding: R2 bucket binding name
 * - useProxyUrls: (optional) If true, generate URLs using the R2 proxy pattern
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { tableName, schema, dataFiles, bucketBinding, useProxyUrls } = body;

    if (!tableName || !schema || !dataFiles || !bucketBinding) {
      return NextResponse.json(
        { error: 'Missing required parameters: tableName, schema, dataFiles, bucketBinding' },
        { status: 400 }
      );
    }

    const { env } = await getCloudflareContext();
    const bucket = env[bucketBinding];

    if (!bucket) {
      return NextResponse.json(
        { error: `Bucket binding "${bucketBinding}" not available` },
        { status: 503 }
      );
    }

    // Determine base URL for proxy pattern if requested
    // This allows DuckDB-WASM httpfs to read files via the R2 proxy
    const proxyBaseUrl = useProxyUrls
      ? new URL(request.url).origin
      : undefined;

    // Generate Iceberg Metadata using the new options API
    const { files } = await createIcebergTable({
      tableName,
      schema,
      dataFiles,
      bucketBinding,
      proxyBaseUrl,
    });

    // Upload Metadata Files directly to R2 (we're server-side so can use bucket binding)
    // The proxy URLs in the metadata are for client-side reads via DuckDB-WASM httpfs
    for (const file of files) {
      await bucket.put(file.path, file.content, {
        httpMetadata: { contentType: file.contentType },
      });
    }

    // Find the metadata file path to return
    const metadataFile = files.find((f: { path: string; }) => f.path.endsWith('.metadata.json'));

    return NextResponse.json({
      success: true,
      metadataLocation: metadataFile ? metadataFile.path : null,
      filesGenerated: files.length,
      useProxyUrls: !!proxyBaseUrl,
    });

  } catch (error) {
    console.error('Iceberg Finalize Error:', error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Failed to finalize Iceberg table: ${errorMessage}` },
      { status: 500 }
    );
  }
}
