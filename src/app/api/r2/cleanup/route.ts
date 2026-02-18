import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@/lib/cloudflare';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { bucketBinding, prefix } = body;

    if (!bucketBinding || !prefix) {
      return NextResponse.json(
        { error: 'Missing required parameters: bucketBinding, prefix' },
        { status: 400 }
      );
    }

    // Safety: prefix must end with /
    const safePrefix = prefix.endsWith('/') ? prefix : `${prefix}/`;

    const { env } = await getCloudflareContext();
    const bucket = env[bucketBinding];

    if (!bucket || typeof bucket.list !== 'function') {
      return NextResponse.json(
        { error: `Bucket binding "${bucketBinding}" not available` },
        { status: 503 }
      );
    }

    let totalDeleted = 0;
    let cursor: string | undefined;

    // Paginate through all objects with this prefix and delete them
    do {
      const listed = await bucket.list({
        prefix: safePrefix,
        limit: 500,
        ...(cursor ? { cursor } : {}),
      });

      if (listed.objects.length > 0) {
        // Delete objects one by one (R2 binding doesn't have batch delete)
        for (const obj of listed.objects) {
          await bucket.delete(obj.key);
        }
        totalDeleted += listed.objects.length;
      }

      cursor = listed.truncated ? listed.cursor : undefined;
    } while (cursor);

    // Also delete catalog.json if it exists (it references old tables)
    try {
      await bucket.delete('catalog.json');
    } catch {
      // Ignore if it doesn't exist
    }

    return NextResponse.json({
      success: true,
      deleted: totalDeleted,
      prefix: safePrefix,
    });
  } catch (error) {
    console.error('Cleanup error:', error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Failed to cleanup: ${errorMessage}` },
      { status: 500 }
    );
  }
}
