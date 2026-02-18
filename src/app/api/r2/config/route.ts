import { NextRequest, NextResponse } from 'next/server';

/**
 * GET /api/r2/config?bucket=BINDING
 *
 * Generates short-lived S3-compatible credentials via Cloudflare's
 * Temporary Access Credentials API. Returns { accessKeyId, secretAccessKey,
 * sessionToken, accountId, bucketName } — no long-lived secrets ever reach
 * the browser.
 */
export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const bucketBinding = url.searchParams.get('bucket');

    if (!bucketBinding) {
      return NextResponse.json(
        { error: 'Missing bucket parameter' },
        { status: 400 }
      );
    }

    // Required env vars
    const accountId = process.env.R2_ACCOUNT_ID;
    const parentAccessKeyId = process.env.R2_ACCESS_KEY_ID;
    const apiToken = process.env.CLOUDFLARE_API_TOKEN;

    if (!accountId || !parentAccessKeyId || !apiToken) {
      const missing = [
        !accountId && 'R2_ACCOUNT_ID',
        !parentAccessKeyId && 'R2_ACCESS_KEY_ID',
        !apiToken && 'CLOUDFLARE_API_TOKEN',
      ].filter(Boolean);

      return NextResponse.json(
        {
          error: 'R2 credentials not fully configured. Direct R2 writing (httpfs) will be disabled.',
          help: `Missing: ${missing.join(', ')}. Set these in your Cloudflare environment or .dev.vars file.`,
        },
        { status: 503 }
      );
    }

    // Resolve the actual bucket name from R2_BUCKETS
    const bucketsEnv = process.env.R2_BUCKETS || '';
    const bucketEntries = bucketsEnv.split(',').map(entry => {
      const [binding, bucketName] = entry.trim().split(':');
      return { binding, bucketName };
    });

    const bucketEntry = bucketEntries.find(b => b.binding === bucketBinding);
    if (!bucketEntry) {
      return NextResponse.json(
        { error: `Bucket binding "${bucketBinding}" not found in R2_BUCKETS configuration` },
        { status: 404 }
      );
    }

    // Call Cloudflare Temporary Access Credentials API
    const ttlSeconds = 900; // 15 minutes
    const cfRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/temp-access-credentials`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({
          bucket: bucketEntry.bucketName,
          parentAccessKeyId,
          permission: 'object-read-write',
          ttlSeconds,
        }),
      }
    );

    const cfData = await cfRes.json();

    if (!cfRes.ok || !cfData.success) {
      const errMsg = cfData.errors?.[0]?.message || cfRes.statusText;
      console.error('[Temp Credentials] Cloudflare API error:', errMsg, cfData);
      return NextResponse.json(
        {
          error: `Failed to generate temporary credentials: ${errMsg}`,
          help: 'Check that CLOUDFLARE_API_TOKEN has R2 read/write permissions and R2_ACCESS_KEY_ID is valid.',
        },
        { status: 502 }
      );
    }

    const { accessKeyId, secretAccessKey, sessionToken } = cfData.result;

    return NextResponse.json({
      accountId,
      accessKeyId,
      secretAccessKey,
      sessionToken,
      bucketName: bucketEntry.bucketName,
      ttlSeconds,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    });
  } catch (error) {
    console.error('S3 Config error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve S3 configuration' },
      { status: 500 }
    );
  }
}
