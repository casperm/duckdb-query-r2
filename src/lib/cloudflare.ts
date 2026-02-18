
import { getCloudflareContext as getOpenNextContext } from '@opennextjs/cloudflare';

interface CloudflareContext {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  env: Record<string, any>;
}

export async function getCloudflareContext(): Promise<CloudflareContext> {
  // Use @opennextjs/cloudflare's built-in context retrieval
  // This works in both dev (wrangler dev / getPlatformProxy) and production (worker)
  const ctx = await getOpenNextContext({ async: true });
  return { env: ctx.env as Record<string, any> };
}
