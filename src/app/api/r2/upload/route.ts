import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@/lib/cloudflare';

// export const runtime = 'edge'; 

export async function POST(request: NextRequest) {
  try {
    const { env } = await getCloudflareContext();

    // 1. Check for specific object upload (priority)
    const bucketBinding = request.headers.get('x-r2-bucket-binding');
    const objectKey = request.headers.get('x-r2-object-key');

    if (bucketBinding && objectKey) {
        const bucket = env[bucketBinding];
        if (!bucket) {
          return NextResponse.json(
            { error: `R2 bucket binding "${bucketBinding}" not available.` },
            { status: 503 }
          );
        }

        const contentType = request.headers.get('content-type') || 'application/octet-stream';
        // Read body as buffer (works for text/json too)
        const data = await request.arrayBuffer();
        
        await bucket.put(objectKey, data, {
            httpMetadata: { contentType: contentType },
        });

        return NextResponse.json({
            success: true,
            key: objectKey,
            size: data.byteLength,
        });
    }

    // 2. Handle catalog update (JSON payload via body)
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await request.json();
      const { bucketBinding, catalog } = body;

      if (!bucketBinding || !catalog) {
        return NextResponse.json(
          { error: 'Missing bucketBinding or catalog' },
          { status: 400 }
        );
      }

      const bucket = env[bucketBinding];
      if (!bucket) {
        return NextResponse.json(
          { error: `R2 bucket binding "${bucketBinding}" not available.` },
          { status: 503 }
        );
      }

      // Catalog is always JSON
      await bucket.put('catalog.json', JSON.stringify(catalog, null, 2), {
        httpMetadata: { contentType: 'application/json' },
      });

      return NextResponse.json({ success: true, key: 'catalog.json' });
    }

    return NextResponse.json(
        { error: 'Invalid request. Missing headers or valid body.' },
        { status: 400 }
    );

  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json(
      { error: 'Failed to upload to R2' },
      { status: 500 }
    );
  }
}
