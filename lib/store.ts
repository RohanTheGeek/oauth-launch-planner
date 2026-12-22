import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Redis } from "@upstash/redis";
import type { Guide } from "./types.ts";

export type StoredGuide = Guide & { id: string };

export type Store = {
  /** Without keys the guide has its own link, but the next person who asks for the app gets a new run. */
  save(guide: StoredGuide, appKeys: string[]): Promise<void>;
  get(id: string): Promise<StoredGuide | null>;
  findByApp(appKey: string): Promise<string | null>;
  /** Adds one to a counter that disappears after two days, and returns the new value. */
  count(key: string): Promise<number>;
};

const VALID_ID = /^[a-z0-9]{10}$/;
const REUSE_SECONDS = 14 * 24 * 60 * 60;
const COUNTER_SECONDS = 2 * 24 * 60 * 60;

export const newGuideId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => (n % 36).toString(36)).join("");

export { appKey } from "./app-key.ts";

/** For local development. Counters last until the process stops. */
export function fileStore(dir: string): Store {
  const counters = new Map<string, number>();
  const read = async (name: string) => {
    try { return await readFile(join(dir, name), "utf8"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
  };
  const appFile = (key: string) => `app-${encodeURIComponent(key)}.txt`;
  return {
    async save(guide, keys) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${guide.id}.json`), JSON.stringify(guide));
      for (const key of keys) await writeFile(join(dir, appFile(key)), guide.id);
    },
    async get(id) {
      const text = VALID_ID.test(id) ? await read(`${id}.json`) : null;
      return text ? (JSON.parse(text) as StoredGuide) : null;
    },
    findByApp: (key) => read(appFile(key)),
    async count(key) {
      const next = (counters.get(key) ?? 0) + 1;
      counters.set(key, next);
      return next;
    },
  };
}

export function redisStore(redis: Redis): Store {
  return {
    async save(guide, keys) {
      await redis.set(`guide:${guide.id}`, guide);
      for (const key of keys) await redis.set(`app:${key}`, guide.id, { ex: REUSE_SECONDS });
    },
    get: async (id) => (VALID_ID.test(id) ? redis.get<StoredGuide>(`guide:${id}`) : null),
    findByApp: (key) => redis.get<string>(`app:${key}`),
    async count(key) {
      const [value] = await redis.multi().incr(`count:${key}`).expire(`count:${key}`, COUNTER_SECONDS).exec<[number, number]>();
      return value;
    },
  };
}

let shared: Store | undefined;
/** Returns null on a hosted site with no database, where live research must stay off. */
export function getStore(env: NodeJS.ProcessEnv = process.env): Store | null {
  if (shared) return shared;
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (url && token) return (shared = redisStore(new Redis({ url, token })));
  if (env.VERCEL) return null;
  return (shared = fileStore(".data"));
}

export type Limits = { perVisitor: number; perDay: number };

/** Counts a run before it starts, because a run costs money even when it fails. */
export async function reserveRun(store: Store, visitor: string, limits: Limits): Promise<"ok" | "visitor_limit" | "daily_limit"> {
  const day = new Date().toISOString().slice(0, 10);
  if ((await store.count(`${day}:visitor:${visitor}`)) > limits.perVisitor) return "visitor_limit";
  if ((await store.count(`${day}:all`)) > limits.perDay) return "daily_limit";
  return "ok";
}
