import { NextRequest } from 'next/server';
import { getCloudflareContext } from '@/lib/cloudflare';

// Allowlist of valid DuckDB asset filenames
const ALLOWED_ASSETS = new Set([
  'duckdb-eh.wasm',
  'duckdb-mvp.wasm',
  'duckdb-browser-eh.worker.js',
  'duckdb-browser-mvp.worker.js',
]);

const CONTENT_TYPES: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.js': 'application/javascript',
};

function getContentType(filename: string): string {
  const ext = filename.substring(filename.lastIndexOf('.'));
  return CONTENT_TYPES[ext] || 'application/octet-stream';
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const key = url.searchParams.get('key');

  if (!key || !ALLOWED_ASSETS.has(key)) {
    return new Response(JSON.stringify({ error: 'Invalid or missing asset key' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Check cache first
  const cacheKey = new Request(url.toString(), request);
  const cache = typeof caches !== 'undefined' ? await caches.open('duckdb-assets') : null;

  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
  }

  // Fetch from R2
  try {
    const { env } = await getCloudflareContext();
    const bucket = env.ASSET_BUCKET;

    if (!bucket || typeof bucket.get !== 'function') {
      return new Response(JSON.stringify({ error: 'ASSET_BUCKET not available' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const object = await bucket.get(key);

    if (!object) {
      return new Response(JSON.stringify({ error: `Asset "${key}" not found in R2` }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const contentType = getContentType(key);
    const headers = new Headers({
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    });

    // For WASM, add required headers
    if (key.endsWith('.wasm')) {
      headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    }

    const response = new Response(object.body, { headers });

    // Cache the response for future requests
    if (cache) {
      // Clone and cache in the background
      const responseToCache = response.clone();
      cache.put(cacheKey, responseToCache);
    }

    return response;
  } catch (error) {
    console.error('Asset fetch error:', error);
    return new Response(JSON.stringify({ error: 'Failed to fetch asset from R2' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
