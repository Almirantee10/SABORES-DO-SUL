/*
 * Reading a public Blob straight from its address costs one "simple operation" and no API call.
 * (`list` and `put` are "advanced operations": the free plan only has a few thousand a month, so reads must not use them.)
 * The `t` parameter gives every read its own cache entry, so the answer always comes from storage and never from an old CDN copy.
 */

/** Public address of a blob, built from the store id inside the token (the same way the SDK does it). */
export function blobUrl(pathname: string): string {
  const id = (process.env.BLOB_READ_WRITE_TOKEN ?? "").split("_")[3]?.toLowerCase() ?? "";
  return `https://${id}.public.blob.vercel-storage.com/${pathname}`;
}

/** The blob's current text and ETag, or null when it does not exist. Any other failure throws. */
export async function readFresh(pathname: string): Promise<{ text: string; etag: string } | null> {
  const res = await fetch(`${blobUrl(pathname)}?t=${Date.now()}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Vercel Blob: leitura falhou (${res.status})`);
  return { text: await res.text(), etag: res.headers.get("etag") ?? "" };
}
