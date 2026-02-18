
import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@/lib/cloudflare';

// export const runtime = 'edge'; 

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const bucketBinding = searchParams.get('bucket');
    const prefix = searchParams.get('prefix') || '';
    
    if (!bucketBinding) {
      return NextResponse.json(
        { error: 'Missing bucket parameter' },
        { status: 400 }
      );
    }

    const { env } = await getCloudflareContext();
    
    const bucket = env[bucketBinding];

    if (!bucket) {
      return NextResponse.json(
        { error: `Bucket binding "${bucketBinding}" not available. Available: ${Object.keys(env).join(', ')}` },
        { status: 404 }
      );
    }

    // List all objects recursively (no delimiter).
    // buildTree in FileExplorer.tsx constructs the folder tree from flat paths.
    const options: Record<string, unknown> = {
      limit: 1000,
    };
    if (prefix) {
      options.prefix = prefix;
    }

    const listed = await bucket.list(options);

    const objects = listed.objects.map((obj: any) => ({
      key: obj.key,
      size: obj.size,
      uploaded: obj.uploaded,
      etag: obj.etag,
      httpMetadata: obj.httpMetadata
    }));

    // If truncated, we might want to return cursor, but for MVP let's just return first 500
    
    return NextResponse.json({
      objects,
      truncated: listed.truncated,
      cursor: listed.cursor,
    });

  } catch (error) {
    console.error('List files error:', error);
    return NextResponse.json(
      { error: `Failed to list files: ${error}` },
      { status: 500 }
    );
  }
}
