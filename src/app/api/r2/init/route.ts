import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@/lib/cloudflare';

// export const runtime = 'edge';

// Helper to remove JSON comments (simple) and parse
function parseJsonc(content: string) {
  const json = content.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return JSON.parse(json);
}

// ... existing bucket config reading logic ...
async function getBucketConfigs(): Promise<{ binding: string; bucketName: string; label: string; }[]> {
  // 1. Try env var first (Production / wrangler dev)
  const envBuckets = process.env.R2_BUCKETS;
  if (envBuckets) {
    return envBuckets.split(',').map((entry) => {
      const [binding, bucketName, label] = entry.trim().split(':');
      return { binding, bucketName, label: label || bucketName };
    });
  }

  // 2. Fallback for local dev (npm run dev): read wrangler.jsonc directly
  if (process.env.NODE_ENV === 'development') {
    try {
      const fs = await import('fs/promises');
      const path = await import('path');
      
      const cwd = process.cwd();
      let configPath = path.join(cwd, 'wrangler.jsonc');
      
      try {
        await fs.access(configPath);
      } catch {
        configPath = path.join(cwd, 'wrangler.json');
      }

      const content = await fs.readFile(configPath, 'utf-8');
      const config = parseJsonc(content);

      if (config.vars && config.vars.R2_BUCKETS) {
        return config.vars.R2_BUCKETS.split(',').map((entry: string) => {
          const [binding, bucketName, label] = entry.trim().split(':');
          return { binding, bucketName, label: label || bucketName };
        });
      }

      if (config.r2_buckets && Array.isArray(config.r2_buckets)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return config.r2_buckets.map((b: any) => ({
          binding: b.binding,
          bucketName: b.bucket_name,
          label: b.binding, 
        }));
      }
    } catch (e) {
      console.warn('Failed to read wrangler configuration in dev mode:', e);
    }
  }

  return [];
}

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const bucketBinding = url.searchParams.get('bucket');

    if (!bucketBinding) {
      const buckets = await getBucketConfigs();
      return NextResponse.json({
        buckets: buckets.map((b) => ({
          binding: b.binding,
          name: b.bucketName,
          label: b.label,
        })),
      });
    }

    const buckets = await getBucketConfigs();
    const bucketConfig = buckets.find((b) => b.binding === bucketBinding);
    if (!bucketConfig) {
      return NextResponse.json(
        { error: `Bucket binding "${bucketBinding}" is not configured` },
        { status: 404 }
      );
    }

    // Check if bucket is truly empty (has any objects)
    let isEmpty = true;
    let catalog = { tables: [], createdAt: '', updatedAt: '' };
    const { env } = await getCloudflareContext();

    console.log('[Init] Attempting to read catalog from bucket binding:', bucketBinding);
    try {
      const bucket = env[bucketBinding];
      console.log('[Init] Bucket binding found:', !!bucket, 'has list:', bucket && typeof bucket.list === 'function');
      
      if (bucket && typeof bucket.list === 'function') {
        const listed = await bucket.list({ limit: 1 });
        isEmpty = listed.objects.length === 0;
        console.log('[Init] Bucket isEmpty:', isEmpty);
        
        // Try to read catalog from R2
        console.log('[Init] Attempting to read catalog.json...');
        const catalogObj = await bucket.get('catalog.json');
        console.log('[Init] catalog.json found:', !!catalogObj);
        
        if (catalogObj) {
          const catalogText = await catalogObj.text();
          console.log('[Init] catalog.json raw content (first 500 chars):', catalogText.substring(0, 500));
          catalog = JSON.parse(catalogText);
          console.log('[Init] Parsed catalog - tables count:', catalog.tables?.length);
          console.log('[Init] Catalog table names:', catalog.tables?.map((t: { name: string }) => t.name));
        } else {
          console.log('[Init] catalog.json does NOT exist in bucket');
        }
      } else {
        console.warn('[Init] Bucket binding not found or invalid');
      }
    } catch (e) {
      console.error('[Init] Could not read bucket state from R2 binding:', e);
    }

    // Generate URLs - always use proxy URLs to avoid R2 CORS issues
    // R2 signed URLs don't include CORS headers needed for DuckDB-WASM's httpfs
    const signedUrls: Record<string, string> = {};
    const expiresIn = 3600; // 1 hour (for reference, proxy doesn't actually expire)
    const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
    
    console.log('[Init] Generating proxy URLs - catalog.tables.length:', catalog.tables.length);

    if (catalog.tables.length > 0) {
      // Use proxy URLs for both dev and prod to avoid R2 CORS issues
      // URL format: /api/r2/object?bucket=BINDING&key=KEY
      const baseUrl = new URL(request.url).origin;
      console.log('[Init] Generating proxy URLs with base:', baseUrl);
      
      for (const table of catalog.tables) {
         // eslint-disable-next-line @typescript-eslint/no-explicit-any
         const parquetKey = (table as any).parquetKey;
         if (!parquetKey) {
           console.log('[Init] Table', (table as any).name, 'has no parquetKey, skipping');
           continue;
         }
         
         // Use binding name for proxy lookup
         const proxyUrl = `${baseUrl}/api/r2/object?bucket=${bucketConfig.binding}&key=${encodeURIComponent(parquetKey)}`;
         // eslint-disable-next-line @typescript-eslint/no-explicit-any
         signedUrls[(table as any).name] = proxyUrl;
         console.log('[Init] Generated proxy URL for table:', (table as any).name, '- URL:', proxyUrl);
      }
    } else {
      console.log('[Init] No tables in catalog, skipping URL generation');
    }
    
    console.log('[Init] Final signedUrls count:', Object.keys(signedUrls).length);

    return NextResponse.json({
      bucket: {
        binding: bucketConfig.binding,
        name: bucketConfig.bucketName,
        label: bucketConfig.label,
      },
      catalog,
      signedUrls,
      isEmpty,
      expiresIn,
      expiresAt,
    });
  } catch (error) {
    console.error('Init error:', error);
    return NextResponse.json(
      { error: 'Failed to initialize R2 connection' },
      { status: 500 }
    );
  }
}
