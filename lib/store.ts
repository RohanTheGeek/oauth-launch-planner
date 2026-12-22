import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BlobError, BlobNotFoundError, BlobPreconditionFailedError, del, get, head, put } from "@vercel/blob";
import type { RunState } from "./agent.ts";
import type { Guide } from "./types.ts";

export type StoredGuide = Guide & { id: string };

export type Store = {
  /** Without keys the guide has its own link, but the next person who asks for the app gets a new run. */
  save(guide: StoredGuide, appKeys: string[]): Promise<void>;
  get(id: string): Promise<StoredGuide | null>;
  findByApp(appKey: string): Promise<string | null>;
  /** Counts a run before it starts, because a run costs money even when it fails. A refused run is not counted. */
  reserve(visitor: string, limits: Limits): Promise<Reservation>;
  /** Keeps an unfinished run for the next request. */
  pause(id: string, state: RunState): Promise<void>;
  /** Hands an unfinished run over once. After that it is gone, so a counted run cannot be repeated for free. */
  resume(id: string): Promise<RunState | null>;
};

export type Limits = { perVisitor: number; perDay: number };
export type Reservation = "ok" | "visitor_limit" | "daily_limit";

type Day = { all: number; visitors: Record<string, number> };
const today = () => new Date().toISOString().slice(0, 10);

function addRun(day: Day, visitor: string, limits: Limits): Reservation {
  const own = day.visitors[visitor] ?? 0;
  if (own >= limits.perVisitor) return "visitor_limit";
  if (day.all >= limits.perDay) return "daily_limit";
  day.visitors[visitor] = own + 1;
  day.all += 1;
  return "ok";
}

const VALID_ID = /^[a-z0-9]{10}$/;
const REUSE_MS = 14 * 24 * 60 * 60 * 1000;
const RESERVE_ATTEMPTS = 12;
const TAKEN = "taken";

export const newGuideId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => (n % 36).toString(36)).join("");

export { appKey } from "./app-key.ts";

/** For local development. Counters last until the process stops. */
export function fileStore(dir: string): Store {
  const days = new Map<string, Day>();
  const paused = new Map<string, RunState>();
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
    async reserve(visitor, limits) {
      const day = days.get(today()) ?? { all: 0, visitors: {} };
      days.set(today(), day);
      return addRun(day, visitor, limits);
    },
    async pause(id, state) { paused.set(id, state); },
    async resume(id) {
      const state = paused.get(id) ?? null;
      paused.delete(id);
      return state;
    },
  };
}

/** The few things the hosted store needs from its files. */
export type Files = {
  read(path: string): Promise<string | null>;
  /** Changes with every write. Null when there is no file. Ask for it before reading, so that a write in between is noticed. */
  version(path: string): Promise<string | null>;
  write(path: string, text: string): Promise<void>;
  /** Writes only if the file is still at this version, or still missing when the version is null. Returns false if someone else was first. */
  writeIf(path: string, text: string, version: string | null): Promise<boolean>;
  remove(path: string): Promise<void>;
};

/** Private files in Vercel Blob. */
export const blobFiles: Files = {
  async read(path) {
    const file = await get(path, { access: "private", useCache: false });
    return file?.stream ? new Response(file.stream).text() : null;
  },
  // A download can carry another ETag than the stored file, for example when it is sent compressed. Only this one works for writeIf.
  version: (path) => head(path).then((file) => file.etag, (error) => { if (error instanceof BlobNotFoundError) return null; throw error; }),
  async write(path, text) {
    await put(path, text, { access: "private", contentType: "application/json", allowOverwrite: true });
  },
  async writeIf(path, text, version) {
    try {
      await put(path, text, { access: "private", contentType: "application/json", ...(version && { ifMatch: version }) });
      return true;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError) return false;
      // Blob has no separate error for a file that already exists, so finding one is what tells a lost race from a real failure.
      if (error instanceof BlobError && version === null && await blobFiles.version(path)) return false;
      throw error;
    }
  },
  remove: (path) => del(path),
};

/** For a hosted site. A day's counts share one file, so a run costs few writes and a refused run costs none. */
export function sharedStore(files: Files): Store {
  const appFile = (key: string) => `apps/${encodeURIComponent(key)}.json`;
  return {
    async save(guide, keys) {
      await files.write(`guides/${guide.id}.json`, JSON.stringify(guide));
      const pointer = JSON.stringify({ id: guide.id, until: Date.now() + REUSE_MS });
      for (const key of keys) await files.write(appFile(key), pointer);
    },
    async get(id) {
      const text = VALID_ID.test(id) ? await files.read(`guides/${id}.json`) : null;
      return text ? (JSON.parse(text) as StoredGuide) : null;
    },
    async findByApp(key) {
      const text = await files.read(appFile(key));
      if (!text) return null;
      const { id, until } = JSON.parse(text) as { id: string; until: number };
      return until > Date.now() ? id : null;
    },
    async reserve(visitor, limits) {
      const path = `days/${today()}.json`;
      for (let attempt = 0; attempt < RESERVE_ATTEMPTS; attempt++) {
        const version = await files.version(path);
        const text = version && await files.read(path);
        const day: Day = text ? JSON.parse(text) : { all: 0, visitors: {} };
        const result = addRun(day, visitor, limits);
        if (result !== "ok" || await files.writeIf(path, JSON.stringify(day), version)) return result;
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 50 * (attempt + 1)));
      }
      throw new Error("Could not count this run, so it was not started");
    },
    pause: (id, state) => files.write(`runs/${id}.json`, JSON.stringify(state)),
    async resume(id) {
      const path = `runs/${id}.json`;
      const version = VALID_ID.test(id) ? await files.version(path) : null;
      const text = version && await files.read(path);
      // Of two requests at the same moment, only one can write over this version. Deleting could succeed for both.
      if (!text || text === TAKEN || !await files.writeIf(path, TAKEN, version)) return null;
      await files.remove(path).catch((error) => console.error("A finished pause file was not deleted", error));
      return JSON.parse(text) as RunState;
    },
  };
}

let shared: Store | undefined;
/** Returns null on a hosted site with no storage, where live research must stay off. */
export function getStore(env: NodeJS.ProcessEnv = process.env): Store | null {
  if (shared) return shared;
  if (env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN) return (shared = sharedStore(blobFiles));
  if (env.VERCEL) return null;
  return (shared = fileStore(".data"));
}
