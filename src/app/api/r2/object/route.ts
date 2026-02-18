import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@/lib/cloudflare';

// export const runtime = 'edge'; // Removed for dev compatibility

/**
 * Parse Range header and return start/end bytes
 * Format: bytes=start-end or bytes=start-
 */
function parseRangeHeader(rangeHeader: string, fileSize: number): { start: number; end: number } | null {
  const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
  if (!match) return null;
  
  const start = parseInt(match[1], 10);
  const end = match[2] ? parseInt(match[2], 10) : fileSize - 1;
  
  if (start >= fileSize || end >= fileSize || start > end) {
    return null;
  }
  
  return { start, end };
}

/**
 * GET /api/r2/object?bucket=BINDING&key=KEY
 *
 * Proxies R2 objects through the Next.js API to avoid CORS issues.
 * This is used both in development and production because R2 signed URLs
 * don't include CORS headers needed for DuckDB-WASM's httpfs.
 * 
 * Supports HTTP Range requests for partial content, which DuckDB-WASM
 * uses to efficiently read parquet file metadata and columns.
 */
export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const bucketName = url.searchParams.get('bucket');
    const key = url.searchParams.get('key');

    if (!bucketName || !key) {
      return NextResponse.json(
        { error: 'Missing bucket or key' },
        { status: 400 }
      );
    }

    const { env } = await getCloudflareContext();
    const bucket = env[bucketName];

    if (!bucket || typeof bucket.get !== 'function') {
      return NextResponse.json(
        { error: `Bucket binding "${bucketName}" not found` },
        { status: 404 }
      );
    }

    // Check for Range header (DuckDB-WASM uses this for partial reads)
    const rangeHeader = request.headers.get('Range');
    
    // R2 supports range option directly
    const r2Options: { range?: { offset: number; length: number } } = {};
    
    if (rangeHeader) {
      // First get file size via head to validate range
      const headObject = await bucket.head(key);
      if (!headObject) {
        return NextResponse.json(
          { error: 'Object not found' },
          { status: 404 }
        );
      }
      
      const range = parseRangeHeader(rangeHeader, headObject.size);
      if (range) {
        r2Options.range = { offset: range.start, length: range.end - range.start + 1 };
      }
    }

    const object = await bucket.get(key, r2Options);

    if (!object) {
      return NextResponse.json(
        { error: 'Object not found' },
        { status: 404 }
      );
    }

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);

    // Add CORS headers to allow browser access from DuckDB-WASM httpfs
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Range');
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Type, ETag, Content-Range, Accept-Ranges');
    headers.set('Accept-Ranges', 'bytes');
    
    // Handle partial content response for range requests
    if (rangeHeader && r2Options.range && 'offset' in r2Options.range) {
      const { offset, length } = r2Options.range;
      const start = offset;
      const end = offset + length - 1;
      // Get total size from the object - for range requests, object.size is the range size
      // We need to calculate total from the range info
      const headObject = await bucket.head(key);
      const totalSize = headObject?.size || end + 1;
      
      headers.set('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      headers.set('Content-Length', String(length));
      
      return new NextResponse(object.body, {
        status: 206, // Partial Content
        headers,
      });
    }
    
    // Full content response
    headers.set('Content-Length', String(object.size));
    return new NextResponse(object.body, {
      status: 200,
      headers,
    });

  } catch (error) {
    console.error('Object proxy error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch object' },
      { status: 500 }
    );
  }
}

/**
 * HEAD /api/r2/object?bucket=BINDING&key=KEY
 *
 * Returns object metadata without body. DuckDB-WASM httpfs uses HEAD requests
 * to determine file size before reading.
 */
export async function HEAD(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const bucketName = url.searchParams.get('bucket');
    const key = url.searchParams.get('key');

    if (!bucketName || !key) {
      return new NextResponse(null, { status: 400 });
    }

    const { env } = await getCloudflareContext();
    const bucket = env[bucketName];

    if (!bucket || typeof bucket.head !== 'function') {
      return new NextResponse(null, { status: 404 });
    }

    const object = await bucket.head(key);

    if (!object) {
      return new NextResponse(null, { status: 404 });
    }

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    headers.set('content-length', String(object.size));

    // Add CORS headers and range support
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Range');
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Type, ETag, Content-Range, Accept-Ranges');
    headers.set('Accept-Ranges', 'bytes');
    
    return new NextResponse(null, {
      status: 200,
      headers,
    });

  } catch (error) {
    console.error('Object HEAD proxy error:', error);
    return new NextResponse(null, { status: 500 });
  }
}

/**
 * PUT /api/r2/object?bucket=BINDING&key=KEY
 *
 * Proxies uploads to R2 through the Next.js API to avoid CORS issues.
 * This enables DuckDB-WASM httpfs to write directly via the proxy,
 * similar to how reads work. Used for Iceberg metadata file uploads.
 */
export async function PUT(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const bucketName = url.searchParams.get('bucket');
    const key = url.searchParams.get('key');

    if (!bucketName || !key) {
      return NextResponse.json(
        { error: 'Missing bucket or key' },
        { status: 400 }
      );
    }

    const { env } = await getCloudflareContext();
    const bucket = env[bucketName];

    if (!bucket || typeof bucket.put !== 'function') {
      return NextResponse.json(
        { error: `Bucket binding "${bucketName}" not found` },
        { status: 404 }
      );
    }

    // Get content type from request headers
    const contentType = request.headers.get('Content-Type') || 'application/octet-stream';
    
    // Read request body as ArrayBuffer
    const data = await request.arrayBuffer();
    
    // Upload to R2
    const result = await bucket.put(key, data, {
      httpMetadata: { contentType },
    });

    const headers = new Headers();
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, PUT, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Range');
    
    if (result?.httpEtag) {
      headers.set('ETag', result.httpEtag);
    }

    return new NextResponse(null, {
      status: 201, // Created
      headers,
    });

  } catch (error) {
    console.error('Object PUT proxy error:', error);
    return NextResponse.json(
      { error: 'Failed to upload object' },
      { status: 500 }
    );
  }
}

/**
 * OPTIONS /api/r2/object
 *
 * Handle CORS preflight requests for httpfs (both reads and writes)
 */
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Range',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Type, ETag, Content-Range, Accept-Ranges',
      'Access-Control-Max-Age': '86400',
      'Accept-Ranges': 'bytes',
    },
  });
}
