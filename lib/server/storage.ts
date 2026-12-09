import { put } from "@vercel/blob";
import { readFresh } from "@/lib/server/blobread";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { defaultStore, withDescUpdates, type StoreData } from "@/lib/store-data";

const KEY = "store.json";
const hasBlob = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const LOCAL = path.join(process.cwd(), ".data", "store.json");

/* the menu is read by every customer screen: keep the answer for a few seconds so storage is not asked on every request */
let cached: { at: number; data: StoreData } | null = null;

/** Reads the saved menu; before anything is saved it falls back to the menu shipped with the site. */
export async function readStore(): Promise<StoreData> {
  if (hasBlob()) {
    if (cached && Date.now() - cached.at < 10_000) return cached.data;
    const f = await readFresh(KEY);
    const data = f ? withDescUpdates(JSON.parse(f.text) as StoreData) : defaultStore();
    cached = { at: Date.now(), data };
    return data;
  }
  try {
    return withDescUpdates(JSON.parse(await fs.readFile(LOCAL, "utf8")) as StoreData);
  } catch {
    return defaultStore();
  }
}

export async function writeStore(data: StoreData): Promise<void> {
  const body = JSON.stringify(data);
  if (hasBlob()) {
    await put(KEY, body, { access: "public", contentType: "application/json", allowOverwrite: true, addRandomSuffix: false, cacheControlMaxAge: 60 });
    cached = { at: Date.now(), data };
    return;
  }
  if (process.env.NODE_ENV === "production") throw new Error("armazenamento não configurado");
  await fs.mkdir(path.dirname(LOCAL), { recursive: true });
  await fs.writeFile(LOCAL, body, "utf8");
}

/** Stores a product photo and returns the address to show it from. */
export async function saveImage(file: File, png = false): Promise<string> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = png ? "image/png" : "image/jpeg";
  if (hasBlob()) {
    const out = await put(`products/${randomBytes(6).toString("hex")}.${png ? "png" : "jpg"}`, bytes, { access: "public", contentType: type, addRandomSuffix: false });
    return out.url;
  }
  if (process.env.NODE_ENV === "production") throw new Error("armazenamento não configurado");
  return `data:${type};base64,${bytes.toString("base64")}`;
}
