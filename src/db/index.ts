import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import {
  buildPgPoolConfig,
  resolvePostgresConfig,
  type DatabaseMode,
  type PostgresConfigSource,
  type PostgresProvider,
} from './config.ts';
import * as schema from './schema.ts';

export type { DatabaseMode, PostgresConfigSource, PostgresProvider };

export function isPostgresConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return resolvePostgresConfig(env).source !== 'none';
}

export function getDatabaseMode(
  env: Record<string, string | undefined> = process.env
): DatabaseMode {
  return isPostgresConfigured(env) ? 'postgres' : 'sqlite-fallback';
}

export function getDatabaseStatusInfo(
  env: Record<string, string | undefined> = process.env
): {
  mode: DatabaseMode;
  source: PostgresConfigSource;
  provider: PostgresProvider;
  tlsEnabled: boolean;
  persistentAcrossRedeploys: boolean;
} {
  const resolved = resolvePostgresConfig(env);
  if (resolved.source !== 'none') {
    return {
      mode: 'postgres',
      source: resolved.source,
      provider: resolved.provider,
      tlsEnabled: resolved.tlsEnabled,
      persistentAcrossRedeploys: true,
    };
  }
  return {
    mode: 'sqlite-fallback',
    source: 'none',
    provider: 'sqlite-fallback',
    tlsEnabled: false,
    persistentAcrossRedeploys: false,
  };
}

function redactSensitiveText(input: string): string {
  return input
    .replace(/\bpostgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(
      /\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*(['"]?)[^\s,'";}]+\2/gi,
      '$1=[REDACTED]'
    );
}

function sanitizeErrorMessage(raw: string): string {
  // Strip Drizzle's "params: ..." suffix so emails/tokens/hashes are never logged
  const withoutParams = raw.replace(/\s*\n?\s*params:\s*[\s\S]*$/i, '').trim();
  const compact = withoutParams.replace(/\s+/g, ' ').slice(0, 320);
  return redactSensitiveText(compact);
}

export function formatSafeDbError(err: unknown): string {
  if (!err) return 'Unknown database error';
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = err;
  let depth = 0;

  while (current && depth < 4 && !seen.has(current)) {
    seen.add(current);
    if (typeof current === 'object') {
      const e = current as {
        name?: unknown;
        message?: unknown;
        code?: unknown;
        errno?: unknown;
        syscall?: unknown;
        address?: unknown;
        port?: unknown;
        severity?: unknown;
        detail?: unknown;
        hint?: unknown;
        schema?: unknown;
        table?: unknown;
        column?: unknown;
        constraint?: unknown;
        routine?: unknown;
        cause?: unknown;
      };
      const meta: string[] = [];
      if (typeof e.code === 'string' || typeof e.code === 'number') {
        meta.push(`code=${String(e.code)}`);
      }
      if (typeof e.severity === 'string' && e.severity) {
        meta.push(`severity=${e.severity}`);
      }
      if (typeof e.syscall === 'string' && e.syscall) {
        meta.push(`syscall=${e.syscall}`);
      }
      if (typeof e.address === 'string' && e.address) {
        meta.push(`address=${e.address}`);
      }
      if (typeof e.port === 'number' || typeof e.port === 'string') {
        meta.push(`port=${String(e.port)}`);
      }
      if (typeof e.schema === 'string' && e.schema) {
        meta.push(`schema=${e.schema}`);
      }
      if (typeof e.table === 'string' && e.table) {
        meta.push(`table=${e.table}`);
      }
      if (typeof e.column === 'string' && e.column) {
        meta.push(`column=${e.column}`);
      }
      if (typeof e.constraint === 'string' && e.constraint) {
        meta.push(`constraint=${e.constraint}`);
      }
      if (typeof e.hint === 'string' && e.hint) {
        meta.push(`hint=${sanitizeErrorMessage(e.hint)}`);
      }
      if (typeof e.detail === 'string' && e.detail) {
        meta.push(`detail=${sanitizeErrorMessage(e.detail)}`);
      }

      const msg =
        typeof e.message === 'string' && e.message.trim()
          ? sanitizeErrorMessage(e.message)
          : '';
      const prefix = depth === 0 ? '' : `cause[${depth}]: `;
      const metaStr = meta.length > 0 ? ` [${meta.join(' ')}]` : '';
      if (msg || metaStr) {
        parts.push(`${prefix}${msg || 'error'}${metaStr}`);
      }
      current = e.cause;
    } else {
      parts.push(
        `${depth === 0 ? '' : `cause[${depth}]: `}${sanitizeErrorMessage(String(current))}`
      );
      break;
    }
    depth += 1;
  }

  return parts.join(' | ') || 'Database operation failed';
}

export function resolveFallbackSqlitePath(): string {
  const configured = (process.env.VYBE_DB_PATH || '').trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
  }
  const dataDbPath = path.resolve(process.cwd(), 'data/vybe.db');
  if (fs.existsSync(dataDbPath) || fs.existsSync(path.dirname(dataDbPath))) {
    return dataDbPath;
  }
  return path.resolve(process.cwd(), '.vybe-cache/vybe.db');
}

function splitTopLevelCsv(input: string): string[] {
  const items: string[] = [];
  let cur = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inSingle) {
      cur += ch;
      if (ch === "'" && input[i + 1] === "'") {
        cur += "'";
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      cur += ch;
      if (ch === '"' && input[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      cur += ch;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      cur += ch;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (ch === ',' && depth === 0) {
      items.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim() || items.length > 0) {
    items.push(cur.trim());
  }
  return items;
}

function findMatchingParen(str: string, openIdx: number): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = openIdx; i < str.length; i += 1) {
    const ch = str[i];
    if (inSingle) {
      if (ch === "'" && str[i + 1] === "'") i += 1;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && str[i + 1] === '"') i += 1;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function rewritePgInsertDefaultsForSqlite(sqlText: string): string {
  // Drizzle PgDialect emits `insert into "table" ("a", "b") values ($1, default) ...`
  // when nullable/defaulted columns are omitted. SQLite requires omitting those columns
  // from the INSERT column list and VALUES tuple instead of passing bare `default`.
  const insertHead = /^(\s*insert\s+into\s+"[^"]+"\s*)\(/i.exec(sqlText);
  if (!insertHead) return sqlText;

  const colsOpen = insertHead[1].length;
  const colsClose = findMatchingParen(sqlText, colsOpen);
  if (colsClose < 0) return sqlText;

  const afterCols = sqlText.slice(colsClose + 1);
  const valuesMatch = /^(\s*values\s*)/i.exec(afterCols);
  if (!valuesMatch) return sqlText;

  let cursor = colsClose + 1 + valuesMatch[1].length;
  const tupleRanges: Array<{ start: number; end: number; items: string[] }> = [];

  while (cursor < sqlText.length) {
    while (cursor < sqlText.length && /\s/.test(sqlText[cursor])) cursor += 1;
    if (sqlText[cursor] !== '(') break;
    const closeIdx = findMatchingParen(sqlText, cursor);
    if (closeIdx < 0) return sqlText;
    const items = splitTopLevelCsv(sqlText.slice(cursor + 1, closeIdx));
    tupleRanges.push({ start: cursor, end: closeIdx, items });
    cursor = closeIdx + 1;
    while (cursor < sqlText.length && /\s/.test(sqlText[cursor])) cursor += 1;
    if (sqlText[cursor] === ',') {
      cursor += 1;
      continue;
    }
    break;
  }

  if (tupleRanges.length === 0) return sqlText;
  const cols = splitTopLevelCsv(sqlText.slice(colsOpen + 1, colsClose));
  if (cols.length === 0) return sqlText;
  if (tupleRanges.some((t) => t.items.length !== cols.length)) return sqlText;

  const omitIndices = new Set<number>();
  for (let i = 0; i < cols.length; i += 1) {
    if (tupleRanges.every((t) => /^default$/i.test(t.items[i]))) {
      omitIndices.add(i);
    }
  }
  if (omitIndices.size === 0) return sqlText;

  const keptCols = cols.filter((_, idx) => !omitIndices.has(idx));
  const suffix = sqlText.slice(tupleRanges[tupleRanges.length - 1].end + 1);
  if (keptCols.length === 0) {
    return `${insertHead[1]}default values${suffix}`;
  }

  const rebuiltTuples = tupleRanges
    .map(
      (t) =>
        `(${t.items.filter((_, idx) => !omitIndices.has(idx)).join(', ')})`
    )
    .join(', ');

  return `${insertHead[1]}(${keptCols.join(', ')}) values ${rebuiltTuples}${suffix}`;
}

function convertPgPlaceholdersToSqlite(rawSqlText: string): {
  sql: string;
  maxParamIndex: number;
} {
  const sqlText = rewritePgInsertDefaultsForSqlite(rawSqlText);
  let out = '';
  let i = 0;
  let maxParamIndex = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;

  while (i < sqlText.length) {
    const ch = sqlText[i];
    if (inSingleQuote) {
      out += ch;
      if (ch === "'" && sqlText[i + 1] === "'") {
        out += "'";
        i += 2;
        continue;
      }
      if (ch === "'") inSingleQuote = false;
      i += 1;
      continue;
    }
    if (inDoubleQuote) {
      out += ch;
      if (ch === '"' && sqlText[i + 1] === '"') {
        out += '"';
        i += 2;
        continue;
      }
      if (ch === '"') inDoubleQuote = false;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDoubleQuote = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '$' && i + 1 < sqlText.length && /[1-9]/.test(sqlText[i + 1])) {
      let j = i + 1;
      while (j < sqlText.length && /[0-9]/.test(sqlText[j])) j += 1;
      const idx = Number(sqlText.slice(i + 1, j));
      if (idx > maxParamIndex) maxParamIndex = idx;
      out += `?${idx}`;
      i = j;
      continue;
    }
    out += ch;
    i += 1;
  }

  return { sql: out, maxParamIndex };
}

function toSqliteParam(val: unknown): SQLInputValue {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (val instanceof Date) return val.toISOString();
  if (
    typeof val === 'string' ||
    typeof val === 'number' ||
    typeof val === 'bigint' ||
    val instanceof Uint8Array
  ) {
    return val;
  }
  return JSON.stringify(val);
}

type PgQueryConfigInput =
  | string
  | {
      text: string;
      rowMode?: string;
    };

class SqliteCompatClient {
  private readonly sqlite: DatabaseSync;

  constructor(sqlite: DatabaseSync) {
    this.sqlite = sqlite;
  }

  async query(
    queryOrText: PgQueryConfigInput,
    params: unknown[] = []
  ): Promise<{ rows: unknown[]; rowCount: number }> {
    const rawText =
      typeof queryOrText === 'string' ? queryOrText : queryOrText.text;
    const rowMode =
      typeof queryOrText === 'string' ? undefined : queryOrText.rowMode;

    const trimmed = rawText.trim();
    const upper = trimmed.toUpperCase();
    if (
      upper === 'BEGIN' ||
      upper.startsWith('BEGIN ') ||
      upper === 'COMMIT' ||
      upper === 'ROLLBACK' ||
      upper.startsWith('SAVEPOINT ') ||
      upper.startsWith('RELEASE SAVEPOINT ') ||
      upper.startsWith('ROLLBACK TO SAVEPOINT ')
    ) {
      this.sqlite.exec(upper.startsWith('BEGIN ') ? 'BEGIN IMMEDIATE' : trimmed);
      return { rows: [], rowCount: 0 };
    }

    const { sql: sqliteSql, maxParamIndex } = convertPgPlaceholdersToSqlite(rawText);
    const boundArgs: SQLInputValue[] = [];
    for (let idx = 0; idx < maxParamIndex; idx += 1) {
      boundArgs.push(toSqliteParam(params[idx]));
    }

    const stmt = this.sqlite.prepare(sqliteSql);
    const hasResultColumns = stmt.columns().length > 0;
    if (hasResultColumns) {
      if (rowMode === 'array') {
        stmt.setReturnArrays(true);
      }
      const rows = stmt.all(...boundArgs);
      return { rows, rowCount: rows.length };
    }

    const info = stmt.run(...boundArgs);
    return { rows: [], rowCount: Number(info.changes ?? 0) };
  }

  release(): void {
    // Shared DatabaseSync connection; nothing to release
  }
}

class SqliteCompatPool {
  readonly sqlite: DatabaseSync;
  readonly sqlitePath: string;
  private readonly client: SqliteCompatClient;
  private txChain: Promise<void> = Promise.resolve();

  constructor(sqlitePath: string) {
    this.sqlitePath = sqlitePath;
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
    this.sqlite = new DatabaseSync(sqlitePath);
    this.sqlite.exec('PRAGMA journal_mode = WAL;');
    this.sqlite.exec('PRAGMA busy_timeout = 5000;');
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
    this.client = new SqliteCompatClient(this.sqlite);
  }

  on(_event: string, _listener: (...args: unknown[]) => void): this {
    return this;
  }

  async query(
    queryOrText: PgQueryConfigInput,
    params: unknown[] = []
  ): Promise<{ rows: unknown[]; rowCount: number }> {
    return this.client.query(queryOrText, params);
  }

  async connect(): Promise<SqliteCompatClient> {
    let releaseLock!: () => void;
    const prev = this.txChain;
    const next = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    this.txChain = prev.then(() => next).catch(() => next);
    await prev;
    return {
      query: (q: PgQueryConfigInput, p?: unknown[]) => this.client.query(q, p),
      release: () => {
        releaseLock();
      },
    } as unknown as SqliteCompatClient;
  }
}

declare global {
  var _postgresPool: Pool | undefined;
  var _sqliteFallbackPool: SqliteCompatPool | undefined;
  var _vybeDbReady: boolean | undefined;
  var _vybeDbReadyPromise: Promise<void> | undefined;
  var _vybeDbModeWarned: boolean | undefined;
}

export const createPool = (
  env: Record<string, string | undefined> = process.env
): Pool => {
  const built = buildPgPoolConfig(env);
  if (built) {
    if (!global._postgresPool) {
      global._postgresPool = new Pool(built.poolConfig);

      global._postgresPool.on('error', (err) => {
        console.error(
          '[VYBE DB] Unexpected error on idle SQL pool client:',
          formatSafeDbError(err)
        );
      });
    }
    return global._postgresPool;
  }

  if (!global._sqliteFallbackPool) {
    const sqlitePath = resolveFallbackSqlitePath();
    global._sqliteFallbackPool = new SqliteCompatPool(sqlitePath);
    if (!global._vybeDbModeWarned) {
      global._vybeDbModeWarned = true;
      const rel = path.relative(process.cwd(), sqlitePath) || sqlitePath;
      console.warn(
        `[VYBE DB] Neither DATABASE_URL nor Cloud SQL env vars (SQL_HOST, SQL_USER, SQL_DB_NAME) are configured; using local SQLite fallback at "${rel}".`
      );
    }
  }
  return global._sqliteFallbackPool as unknown as Pool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });

export function getActiveSqliteInstance(): {
  sqlite: DatabaseSync;
  sqlitePath: string;
} | null {
  if (isPostgresConfigured() || !global._sqliteFallbackPool) {
    return null;
  }
  return {
    sqlite: global._sqliteFallbackPool.sqlite,
    sqlitePath: global._sqliteFallbackPool.sqlitePath,
  };
}

const POSTGRES_ADDITIVE_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" text PRIMARY KEY NOT NULL,
    "uid" text UNIQUE,
    "auth_provider" text DEFAULT 'password' NOT NULL,
    "email" text NOT NULL UNIQUE,
    "display_name" text NOT NULL,
    "password_hash" text DEFAULT '' NOT NULL,
    "recovery_key_hash" text DEFAULT '' NOT NULL,
    "avatar_color" text NOT NULL,
    "avatar_updated_at" bigint DEFAULT 0 NOT NULL,
    "created_at" bigint NOT NULL,
    "updated_at" bigint NOT NULL
  )`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "uid" text`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "auth_provider" text DEFAULT 'password' NOT NULL`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "recovery_key_hash" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatar_updated_at" bigint DEFAULT 0 NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "users_uid_unique" ON "users" ("uid")`,
  `CREATE INDEX IF NOT EXISTS "idx_users_uid" ON "users" ("uid")`,
  `CREATE INDEX IF NOT EXISTS "idx_users_email" ON "users" ("email")`,

  `CREATE TABLE IF NOT EXISTS "user_avatars" (
    "user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "mime_type" text NOT NULL,
    "image_data" bytea NOT NULL,
    "byte_size" integer NOT NULL,
    "updated_at" bigint NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS "user_sessions" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "token_hash" text NOT NULL UNIQUE,
    "expires_at" bigint NOT NULL,
    "created_at" bigint NOT NULL,
    "last_seen_at" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_user_sessions_user_id" ON "user_sessions" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_user_sessions_expires" ON "user_sessions" ("expires_at")`,

  `CREATE TABLE IF NOT EXISTS "password_resets" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "token_hash" text NOT NULL UNIQUE,
    "expires_at" bigint NOT NULL,
    "used_at" bigint,
    "created_at" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_password_resets_user_id" ON "password_resets" ("user_id")`,

  `CREATE TABLE IF NOT EXISTS "user_state" (
    "user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "settings_json" text,
    "favorites_json" text,
    "saved_albums_json" text,
    "playlists_json" text,
    "lyrics_overrides_json" text,
    "metadata_overrides_json" text,
    "track_cache_json" text,
    "playback_queue_json" text,
    "playlist_sort_prefs_json" text,
    "state_version" bigint DEFAULT 0 NOT NULL,
    "updated_at" bigint NOT NULL
  )`,
  `ALTER TABLE "user_state" ADD COLUMN IF NOT EXISTS "playback_queue_json" text`,
  `ALTER TABLE "user_state" ADD COLUMN IF NOT EXISTS "playlist_sort_prefs_json" text`,
  `ALTER TABLE "user_state" ADD COLUMN IF NOT EXISTS "state_version" bigint DEFAULT 0 NOT NULL`,

  `CREATE TABLE IF NOT EXISTS "spotify_connections" (
    "user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "access_token" text NOT NULL,
    "refresh_token" text,
    "expires_at" bigint NOT NULL,
    "scope" text DEFAULT '' NOT NULL,
    "spotify_user_id" text,
    "display_name" text,
    "product" text,
    "country" text,
    "avatar_url" text,
    "updated_at" bigint NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS "spotify_pending_auth" (
    "state" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "code_verifier" text NOT NULL,
    "redirect_uri" text NOT NULL,
    "opener_origin" text NOT NULL,
    "created_at" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_spotify_pending_created" ON "spotify_pending_auth" ("created_at")`,

  `CREATE TABLE IF NOT EXISTS "google_pending_auth" (
    "state" text PRIMARY KEY NOT NULL,
    "code_verifier" text NOT NULL,
    "nonce" text NOT NULL,
    "poll_secret_hash" text NOT NULL,
    "redirect_uri" text NOT NULL,
    "opener_origin" text NOT NULL,
    "status" text DEFAULT 'pending' NOT NULL,
    "claim_code_hash" text,
    "user_id" text,
    "google_sub" text,
    "google_email" text,
    "google_name" text,
    "error_message" text,
    "expires_at" bigint NOT NULL,
    "created_at" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_google_pending_expires" ON "google_pending_auth" ("expires_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_google_pending_claim" ON "google_pending_auth" ("claim_code_hash")`,

  `CREATE TABLE IF NOT EXISTS "playlist_usage" (
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "playlist_id" text NOT NULL,
    "kind" text NOT NULL,
    "play_count" integer DEFAULT 1 NOT NULL,
    "last_played_at" bigint NOT NULL,
    PRIMARY KEY("user_id", "playlist_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_playlist_usage_user_last" ON "playlist_usage" ("user_id", "last_played_at")`,

  `CREATE TABLE IF NOT EXISTS "listening_events" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "spotify_user_id" text DEFAULT 'local' NOT NULL,
    "track_id" text NOT NULL,
    "track_title" text NOT NULL,
    "artist_id" text DEFAULT '' NOT NULL,
    "artist_name" text NOT NULL,
    "album_id" text DEFAULT '' NOT NULL,
    "album_title" text DEFAULT '' NOT NULL,
    "artwork" text DEFAULT '' NOT NULL,
    "genres_json" text DEFAULT '[]' NOT NULL,
    "source_type" text DEFAULT 'spotify' NOT NULL,
    "listened_ms" integer NOT NULL,
    "track_duration_ms" integer DEFAULT 0 NOT NULL,
    "started_at" bigint NOT NULL,
    "ended_at" bigint NOT NULL,
    "day_key" text NOT NULL,
    "hour_of_day" integer NOT NULL,
    "room_id" text,
    "session_nonce" text NOT NULL,
    "is_new_play" integer DEFAULT 1 NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_listening_events_nonce" ON "listening_events" ("user_id", "session_nonce")`,
  `CREATE INDEX IF NOT EXISTS "idx_listening_events_user_ended" ON "listening_events" ("user_id", "ended_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_listening_events_user_spotify_ended" ON "listening_events" ("user_id", "spotify_user_id", "ended_at")`,

  `CREATE TABLE IF NOT EXISTS "mood_preferences" (
    "user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "favorite_moods_json" text DEFAULT '[]' NOT NULL,
    "recent_moods_json" text DEFAULT '[]' NOT NULL,
    "selected_mood" text,
    "updated_at" bigint NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS "mood_feedback" (
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "track_id" text NOT NULL,
    "mood_id" text NOT NULL,
    "vote" integer DEFAULT 0 NOT NULL,
    "tag_explicit" integer DEFAULT 0 NOT NULL,
    "track_json" text DEFAULT '{}' NOT NULL,
    "updated_at" bigint NOT NULL,
    PRIMARY KEY("user_id", "track_id", "mood_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_mood_feedback_user_mood" ON "mood_feedback" ("user_id", "mood_id", "updated_at")`,

  `CREATE TABLE IF NOT EXISTS "rooms" (
    "id" text PRIMARY KEY NOT NULL,
    "invite_code" text NOT NULL UNIQUE,
    "title" text NOT NULL,
    "host_user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "host_controls_playback" integer DEFAULT 1 NOT NULL,
    "allow_everyone_suggest" integer DEFAULT 1 NOT NULL,
    "allow_everyone_reorder" integer DEFAULT 0 NOT NULL,
    "voting_enabled" integer DEFAULT 1 NOT NULL,
    "fully_collaborative" integer DEFAULT 0 NOT NULL,
    "queue_locked" integer DEFAULT 0 NOT NULL,
    "allow_participant_remove_own" integer DEFAULT 1 NOT NULL,
    "revision" integer DEFAULT 1 NOT NULL,
    "current_track_json" text,
    "playback_position_ms" integer DEFAULT 0 NOT NULL,
    "is_playing" integer DEFAULT 0 NOT NULL,
    "playback_updated_at" bigint DEFAULT 0 NOT NULL,
    "playback_seq" integer DEFAULT 0 NOT NULL,
    "ended_at" bigint,
    "created_at" bigint NOT NULL
  )`,
  `ALTER TABLE "rooms" ADD COLUMN IF NOT EXISTS "fully_collaborative" integer DEFAULT 0 NOT NULL`,
  `ALTER TABLE "rooms" ADD COLUMN IF NOT EXISTS "queue_locked" integer DEFAULT 0 NOT NULL`,
  `ALTER TABLE "rooms" ADD COLUMN IF NOT EXISTS "allow_participant_remove_own" integer DEFAULT 1 NOT NULL`,
  `ALTER TABLE "rooms" ADD COLUMN IF NOT EXISTS "revision" integer DEFAULT 1 NOT NULL`,
  `CREATE INDEX IF NOT EXISTS "idx_rooms_host_created" ON "rooms" ("host_user_id", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_rooms_invite_code" ON "rooms" ("invite_code")`,

  `CREATE TABLE IF NOT EXISTS "room_members" (
    "room_id" text NOT NULL REFERENCES "rooms"("id") ON DELETE cascade,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "joined_at" bigint NOT NULL,
    "last_seen_at" bigint NOT NULL,
    PRIMARY KEY("room_id", "user_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_room_members_user" ON "room_members" ("user_id", "last_seen_at")`,

  `CREATE TABLE IF NOT EXISTS "room_queue" (
    "id" text PRIMARY KEY NOT NULL,
    "room_id" text NOT NULL REFERENCES "rooms"("id") ON DELETE cascade,
    "track_id" text NOT NULL,
    "track_json" text NOT NULL,
    "added_by_user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "added_by_name" text NOT NULL,
    "mood_id" text,
    "position" integer NOT NULL,
    "status" text DEFAULT 'queued' NOT NULL,
    "approved_by_user_id" text,
    "created_at" bigint NOT NULL,
    "updated_at" bigint DEFAULT 0 NOT NULL
  )`,
  `ALTER TABLE "room_queue" ADD COLUMN IF NOT EXISTS "approved_by_user_id" text`,
  `ALTER TABLE "room_queue" ADD COLUMN IF NOT EXISTS "updated_at" bigint DEFAULT 0 NOT NULL`,
  `CREATE INDEX IF NOT EXISTS "idx_room_queue_room_status_pos" ON "room_queue" ("room_id", "status", "position", "created_at")`,

  `CREATE TABLE IF NOT EXISTS "room_votes" (
    "queue_item_id" text NOT NULL REFERENCES "room_queue"("id") ON DELETE cascade,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "vote" integer DEFAULT 1 NOT NULL,
    "created_at" bigint NOT NULL,
    PRIMARY KEY("queue_item_id", "user_id")
  )`,
  `ALTER TABLE "room_votes" ADD COLUMN IF NOT EXISTS "vote" integer DEFAULT 1 NOT NULL`,

  `CREATE TABLE IF NOT EXISTS "room_activity" (
    "id" text PRIMARY KEY NOT NULL,
    "room_id" text NOT NULL REFERENCES "rooms"("id") ON DELETE cascade,
    "actor_user_id" text NOT NULL,
    "actor_name" text NOT NULL,
    "action_type" text NOT NULL,
    "summary" text NOT NULL,
    "target_track_title" text,
    "revision" integer DEFAULT 1 NOT NULL,
    "created_at" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_room_activity_room_created" ON "room_activity" ("room_id", "created_at")`,

  `CREATE TABLE IF NOT EXISTS "local_tracks" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "storage_provider" text NOT NULL,
    "storage_key" text NOT NULL,
    "audio_mime_type" text DEFAULT 'audio/mpeg' NOT NULL,
    "file_size_bytes" integer NOT NULL,
    "sha256" text NOT NULL,
    "original_filename" text NOT NULL,
    "duration_sec" integer DEFAULT 0 NOT NULL,
    "title" text NOT NULL,
    "artist_name" text NOT NULL,
    "album_title" text DEFAULT '' NOT NULL,
    "release_year" integer,
    "track_number" integer,
    "genre" text DEFAULT 'Personal Audio' NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "artwork_storage_provider" text,
    "artwork_storage_key" text,
    "artwork_mime_type" text,
    "artwork_updated_at" bigint DEFAULT 0 NOT NULL,
    "spotify_artist_id" text,
    "spotify_artist_name" text,
    "spotify_artist_image_url" text,
    "created_at" bigint NOT NULL,
    "updated_at" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_local_tracks_user_created" ON "local_tracks" ("user_id", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_local_tracks_user_sha" ON "local_tracks" ("user_id", "sha256")`,

  `CREATE TABLE IF NOT EXISTS "followed_podcasts" (
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "podcast_id" text NOT NULL,
    "feed_url" text NOT NULL,
    "title" text NOT NULL,
    "publisher" text DEFAULT '' NOT NULL,
    "artwork" text DEFAULT '' NOT NULL,
    "description" text DEFAULT '' NOT NULL,
    "categories_json" text DEFAULT '[]' NOT NULL,
    "language" text,
    "episode_count" integer,
    "followed_at" bigint NOT NULL,
    PRIMARY KEY("user_id", "podcast_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_followed_podcasts_user_at" ON "followed_podcasts" ("user_id", "followed_at")`,

  `CREATE TABLE IF NOT EXISTS "saved_episodes" (
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "episode_id" text NOT NULL,
    "podcast_id" text NOT NULL,
    "podcast_title" text NOT NULL,
    "publisher" text DEFAULT '' NOT NULL,
    "feed_url" text NOT NULL,
    "title" text NOT NULL,
    "description" text DEFAULT '' NOT NULL,
    "artwork" text DEFAULT '' NOT NULL,
    "enclosure_url" text NOT NULL,
    "duration_sec" integer DEFAULT 0 NOT NULL,
    "published_at" bigint,
    "saved_at" bigint NOT NULL,
    PRIMARY KEY("user_id", "episode_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_saved_episodes_user_at" ON "saved_episodes" ("user_id", "saved_at")`,

  `CREATE TABLE IF NOT EXISTS "episode_progress" (
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "episode_id" text NOT NULL,
    "podcast_id" text NOT NULL,
    "podcast_title" text NOT NULL,
    "episode_title" text NOT NULL,
    "artwork" text DEFAULT '' NOT NULL,
    "enclosure_url" text DEFAULT '' NOT NULL,
    "feed_url" text DEFAULT '' NOT NULL,
    "position_sec" integer DEFAULT 0 NOT NULL,
    "duration_sec" integer DEFAULT 0 NOT NULL,
    "completion_pct" integer DEFAULT 0 NOT NULL,
    "completed" integer DEFAULT 0 NOT NULL,
    "last_played_at" bigint NOT NULL,
    "updated_at" bigint DEFAULT 0 NOT NULL,
    PRIMARY KEY("user_id", "episode_id")
  )`,
  `ALTER TABLE "episode_progress" ADD COLUMN IF NOT EXISTS "updated_at" bigint DEFAULT 0 NOT NULL`,
  `CREATE INDEX IF NOT EXISTS "idx_episode_progress_user_last" ON "episode_progress" ("user_id", "last_played_at")`,

  `CREATE TABLE IF NOT EXISTS "podcast_listening_events" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "podcast_id" text NOT NULL,
    "podcast_title" text NOT NULL,
    "publisher" text DEFAULT '' NOT NULL,
    "episode_id" text NOT NULL,
    "episode_title" text NOT NULL,
    "artwork" text DEFAULT '' NOT NULL,
    "listened_ms" integer NOT NULL,
    "episode_duration_ms" integer DEFAULT 0 NOT NULL,
    "started_at" bigint NOT NULL,
    "ended_at" bigint NOT NULL,
    "day_key" text NOT NULL,
    "hour_of_day" integer NOT NULL,
    "session_nonce" text NOT NULL,
    "is_new_play" integer DEFAULT 1 NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_podcast_events_nonce" ON "podcast_listening_events" ("user_id", "session_nonce")`,
  `CREATE INDEX IF NOT EXISTS "idx_podcast_events_user_ended" ON "podcast_listening_events" ("user_id", "ended_at")`,

  `CREATE TABLE IF NOT EXISTS "podcast_video_cache" (
    "cache_key" text PRIMARY KEY NOT NULL,
    "episode_id" text NOT NULL,
    "podcast_id" text DEFAULT '' NOT NULL,
    "podcast_title" text DEFAULT '' NOT NULL,
    "episode_title" text DEFAULT '' NOT NULL,
    "status" text DEFAULT 'unchecked' NOT NULL,
    "payload_json" text NOT NULL,
    "matched_video_id" text,
    "source_type" text,
    "verified_at" bigint NOT NULL,
    "expires_at" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_podcast_video_cache_ep" ON "podcast_video_cache" ("episode_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_podcast_video_cache_exp" ON "podcast_video_cache" ("expires_at")`,

  `CREATE TABLE IF NOT EXISTS "app_config" (
    "key" text PRIMARY KEY NOT NULL,
    "value" text NOT NULL,
    "updated_at" bigint NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS "track_ratings" (
    "id" text NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "canonical_track_key" text NOT NULL,
    "provider_source" text DEFAULT 'spotify' NOT NULL,
    "spotify_track_id" text,
    "isrc" text,
    "track_title" text NOT NULL,
    "artist_id" text DEFAULT '' NOT NULL,
    "artist_name" text NOT NULL,
    "artists_json" text DEFAULT '[]' NOT NULL,
    "canonical_album_key" text,
    "spotify_album_id" text,
    "album_title" text DEFAULT '' NOT NULL,
    "album_artwork" text DEFAULT '' NOT NULL,
    "album_release_date" text DEFAULT '' NOT NULL,
    "album_total_tracks" integer,
    "disc_number" integer DEFAULT 1 NOT NULL,
    "track_number" integer DEFAULT 1 NOT NULL,
    "duration_sec" integer DEFAULT 0 NOT NULL,
    "rating_tenths" integer NOT NULL,
    "track_snapshot_json" text,
    "created_at" bigint NOT NULL,
    "updated_at" bigint NOT NULL,
    PRIMARY KEY("user_id", "canonical_track_key")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_track_ratings_user_updated" ON "track_ratings" ("user_id", "updated_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_track_ratings_user_album" ON "track_ratings" ("user_id", "canonical_album_key")`,
  `CREATE INDEX IF NOT EXISTS "idx_track_ratings_user_artist" ON "track_ratings" ("user_id", "artist_id")`,

  `CREATE TABLE IF NOT EXISTS "ranking_album_catalog" (
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "canonical_album_key" text NOT NULL,
    "spotify_album_id" text,
    "title" text NOT NULL,
    "edition_label" text DEFAULT '' NOT NULL,
    "artist_id" text DEFAULT '' NOT NULL,
    "artist_name" text NOT NULL,
    "artwork" text DEFAULT '' NOT NULL,
    "release_date" text DEFAULT '' NOT NULL,
    "total_tracks" integer DEFAULT 0 NOT NULL,
    "track_keys_json" text DEFAULT '[]' NOT NULL,
    "updated_at" bigint NOT NULL,
    PRIMARY KEY("user_id", "canonical_album_key")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_ranking_album_catalog_user_updated" ON "ranking_album_catalog" ("user_id", "updated_at")`,

  `CREATE TABLE IF NOT EXISTS "ranking_preferences" (
    "user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "active_tab" text DEFAULT 'albums' NOT NULL,
    "albums_layout" text DEFAULT 'grid' NOT NULL,
    "albums_prefs_json" text DEFAULT '{}' NOT NULL,
    "songs_prefs_json" text DEFAULT '{}' NOT NULL,
    "extended_prefs_json" text DEFAULT '{}' NOT NULL,
    "updated_at" bigint NOT NULL
  )`,
  `ALTER TABLE "ranking_preferences" ADD COLUMN IF NOT EXISTS "extended_prefs_json" text DEFAULT '{}' NOT NULL`,

  `CREATE TABLE IF NOT EXISTS "track_rating_history" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "canonical_track_key" text NOT NULL,
    "canonical_album_key" text,
    "track_title" text NOT NULL,
    "artist_name" text NOT NULL,
    "album_title" text DEFAULT '' NOT NULL,
    "album_artwork" text DEFAULT '' NOT NULL,
    "previous_tenths" integer,
    "new_tenths" integer,
    "action_type" text DEFAULT 'update' NOT NULL,
    "changed_at" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_track_rating_history_user_changed" ON "track_rating_history" ("user_id", "changed_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_track_rating_history_user_album" ON "track_rating_history" ("user_id", "canonical_album_key", "changed_at")`,

  `CREATE TABLE IF NOT EXISTS "ranking_reviews" (
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "entity_type" text NOT NULL,
    "canonical_entity_key" text NOT NULL,
    "title" text DEFAULT '' NOT NULL,
    "artist_name" text DEFAULT '' NOT NULL,
    "artwork" text DEFAULT '' NOT NULL,
    "short_review" text DEFAULT '' NOT NULL,
    "long_notes" text DEFAULT '' NOT NULL,
    "favorite_moments" text DEFAULT '' NOT NULL,
    "created_at" bigint NOT NULL,
    "updated_at" bigint NOT NULL,
    PRIMARY KEY("user_id", "entity_type", "canonical_entity_key")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_ranking_reviews_user_updated" ON "ranking_reviews" ("user_id", "updated_at")`,
];

const SQLITE_ADDITIVE_TABLES_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "uid" TEXT,
    "auth_provider" TEXT NOT NULL DEFAULT 'password',
    "email" TEXT NOT NULL UNIQUE,
    "display_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL DEFAULT '',
    "recovery_key_hash" TEXT NOT NULL DEFAULT '',
    "avatar_color" TEXT NOT NULL,
    "avatar_updated_at" INTEGER NOT NULL DEFAULT 0,
    "created_at" INTEGER NOT NULL,
    "updated_at" INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "user_avatars" (
    "user_id" TEXT PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "mime_type" TEXT NOT NULL,
    "image_data" BLOB NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "updated_at" INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "user_sessions" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "token_hash" TEXT NOT NULL UNIQUE,
    "expires_at" INTEGER NOT NULL,
    "created_at" INTEGER NOT NULL,
    "last_seen_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_user_sessions_user_id" ON "user_sessions" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_user_sessions_expires" ON "user_sessions" ("expires_at")`,
  `CREATE TABLE IF NOT EXISTS "password_resets" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "token_hash" TEXT NOT NULL UNIQUE,
    "expires_at" INTEGER NOT NULL,
    "used_at" INTEGER,
    "created_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_password_resets_user_id" ON "password_resets" ("user_id")`,
  `CREATE TABLE IF NOT EXISTS "user_state" (
    "user_id" TEXT PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "settings_json" TEXT,
    "favorites_json" TEXT,
    "saved_albums_json" TEXT,
    "playlists_json" TEXT,
    "lyrics_overrides_json" TEXT,
    "metadata_overrides_json" TEXT,
    "track_cache_json" TEXT,
    "playback_queue_json" TEXT,
    "playlist_sort_prefs_json" TEXT,
    "state_version" INTEGER NOT NULL DEFAULT 0,
    "updated_at" INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "spotify_connections" (
    "user_id" TEXT PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "access_token" TEXT NOT NULL,
    "refresh_token" TEXT,
    "expires_at" INTEGER NOT NULL,
    "scope" TEXT NOT NULL DEFAULT '',
    "spotify_user_id" TEXT,
    "display_name" TEXT,
    "product" TEXT,
    "country" TEXT,
    "avatar_url" TEXT,
    "updated_at" INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "spotify_pending_auth" (
    "state" TEXT PRIMARY KEY NOT NULL,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "code_verifier" TEXT NOT NULL,
    "redirect_uri" TEXT NOT NULL,
    "opener_origin" TEXT NOT NULL,
    "created_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_spotify_pending_created" ON "spotify_pending_auth" ("created_at")`,
  `CREATE TABLE IF NOT EXISTS "google_pending_auth" (
    "state" TEXT PRIMARY KEY NOT NULL,
    "code_verifier" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "poll_secret_hash" TEXT NOT NULL,
    "redirect_uri" TEXT NOT NULL,
    "opener_origin" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "claim_code_hash" TEXT,
    "user_id" TEXT,
    "google_sub" TEXT,
    "google_email" TEXT,
    "google_name" TEXT,
    "error_message" TEXT,
    "expires_at" INTEGER NOT NULL,
    "created_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_google_pending_expires" ON "google_pending_auth" ("expires_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_google_pending_claim" ON "google_pending_auth" ("claim_code_hash")`,
  `CREATE TABLE IF NOT EXISTS "playlist_usage" (
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "playlist_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "play_count" INTEGER NOT NULL DEFAULT 1,
    "last_played_at" INTEGER NOT NULL,
    PRIMARY KEY("user_id", "playlist_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_playlist_usage_user_last" ON "playlist_usage" ("user_id", "last_played_at")`,
  `CREATE TABLE IF NOT EXISTS "listening_events" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "spotify_user_id" TEXT NOT NULL DEFAULT 'local',
    "track_id" TEXT NOT NULL,
    "track_title" TEXT NOT NULL,
    "artist_id" TEXT NOT NULL DEFAULT '',
    "artist_name" TEXT NOT NULL,
    "album_id" TEXT NOT NULL DEFAULT '',
    "album_title" TEXT NOT NULL DEFAULT '',
    "artwork" TEXT NOT NULL DEFAULT '',
    "genres_json" TEXT NOT NULL DEFAULT '[]',
    "source_type" TEXT NOT NULL DEFAULT 'spotify',
    "listened_ms" INTEGER NOT NULL,
    "track_duration_ms" INTEGER NOT NULL DEFAULT 0,
    "started_at" INTEGER NOT NULL,
    "ended_at" INTEGER NOT NULL,
    "day_key" TEXT NOT NULL,
    "hour_of_day" INTEGER NOT NULL,
    "room_id" TEXT,
    "session_nonce" TEXT NOT NULL,
    "is_new_play" INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_listening_events_nonce" ON "listening_events" ("user_id", "session_nonce")`,
  `CREATE INDEX IF NOT EXISTS "idx_listening_events_user_ended" ON "listening_events" ("user_id", "ended_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_listening_events_user_spotify_ended" ON "listening_events" ("user_id", "spotify_user_id", "ended_at")`,
  `CREATE TABLE IF NOT EXISTS "mood_preferences" (
    "user_id" TEXT PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "favorite_moods_json" TEXT NOT NULL DEFAULT '[]',
    "recent_moods_json" TEXT NOT NULL DEFAULT '[]',
    "selected_mood" TEXT,
    "updated_at" INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "mood_feedback" (
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "track_id" TEXT NOT NULL,
    "mood_id" TEXT NOT NULL,
    "vote" INTEGER NOT NULL DEFAULT 0,
    "tag_explicit" INTEGER NOT NULL DEFAULT 0,
    "track_json" TEXT NOT NULL DEFAULT '{}',
    "updated_at" INTEGER NOT NULL,
    PRIMARY KEY("user_id", "track_id", "mood_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_mood_feedback_user_mood" ON "mood_feedback" ("user_id", "mood_id", "updated_at")`,
  `CREATE TABLE IF NOT EXISTS "rooms" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "invite_code" TEXT NOT NULL UNIQUE,
    "title" TEXT NOT NULL,
    "host_user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "host_controls_playback" INTEGER NOT NULL DEFAULT 1,
    "allow_everyone_suggest" INTEGER NOT NULL DEFAULT 1,
    "allow_everyone_reorder" INTEGER NOT NULL DEFAULT 0,
    "voting_enabled" INTEGER NOT NULL DEFAULT 1,
    "fully_collaborative" INTEGER NOT NULL DEFAULT 0,
    "queue_locked" INTEGER NOT NULL DEFAULT 0,
    "allow_participant_remove_own" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "current_track_json" TEXT,
    "playback_position_ms" INTEGER NOT NULL DEFAULT 0,
    "is_playing" INTEGER NOT NULL DEFAULT 0,
    "playback_updated_at" INTEGER NOT NULL DEFAULT 0,
    "playback_seq" INTEGER NOT NULL DEFAULT 0,
    "ended_at" INTEGER,
    "created_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_rooms_host_created" ON "rooms" ("host_user_id", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_rooms_invite_code" ON "rooms" ("invite_code")`,
  `CREATE TABLE IF NOT EXISTS "room_members" (
    "room_id" TEXT NOT NULL REFERENCES "rooms"("id") ON DELETE CASCADE,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "joined_at" INTEGER NOT NULL,
    "last_seen_at" INTEGER NOT NULL,
    PRIMARY KEY("room_id", "user_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_room_members_user" ON "room_members" ("user_id", "last_seen_at")`,
  `CREATE TABLE IF NOT EXISTS "room_queue" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "room_id" TEXT NOT NULL REFERENCES "rooms"("id") ON DELETE CASCADE,
    "track_id" TEXT NOT NULL,
    "track_json" TEXT NOT NULL,
    "added_by_user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "added_by_name" TEXT NOT NULL,
    "mood_id" TEXT,
    "position" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "approved_by_user_id" TEXT,
    "created_at" INTEGER NOT NULL,
    "updated_at" INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_room_queue_room_status_pos" ON "room_queue" ("room_id", "status", "position", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "room_votes" (
    "queue_item_id" TEXT NOT NULL REFERENCES "room_queue"("id") ON DELETE CASCADE,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "vote" INTEGER NOT NULL DEFAULT 1,
    "created_at" INTEGER NOT NULL,
    PRIMARY KEY("queue_item_id", "user_id")
  )`,
  `CREATE TABLE IF NOT EXISTS "room_activity" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "room_id" TEXT NOT NULL REFERENCES "rooms"("id") ON DELETE CASCADE,
    "actor_user_id" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "action_type" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "target_track_title" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_room_activity_room_created" ON "room_activity" ("room_id", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "local_tracks" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "storage_provider" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "audio_mime_type" TEXT NOT NULL DEFAULT 'audio/mpeg',
    "file_size_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL,
    "duration_sec" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "artist_name" TEXT NOT NULL,
    "album_title" TEXT NOT NULL DEFAULT '',
    "release_year" INTEGER,
    "track_number" INTEGER,
    "genre" TEXT NOT NULL DEFAULT 'Personal Audio',
    "notes" TEXT NOT NULL DEFAULT '',
    "artwork_storage_provider" TEXT,
    "artwork_storage_key" TEXT,
    "artwork_mime_type" TEXT,
    "artwork_updated_at" INTEGER NOT NULL DEFAULT 0,
    "spotify_artist_id" TEXT,
    "spotify_artist_name" TEXT,
    "spotify_artist_image_url" TEXT,
    "created_at" INTEGER NOT NULL,
    "updated_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_local_tracks_user_created" ON "local_tracks" ("user_id", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_local_tracks_user_sha" ON "local_tracks" ("user_id", "sha256")`,
  `CREATE TABLE IF NOT EXISTS "followed_podcasts" (
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "podcast_id" TEXT NOT NULL,
    "feed_url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "publisher" TEXT NOT NULL DEFAULT '',
    "artwork" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "categories_json" TEXT NOT NULL DEFAULT '[]',
    "language" TEXT,
    "episode_count" INTEGER,
    "followed_at" INTEGER NOT NULL,
    PRIMARY KEY("user_id", "podcast_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_followed_podcasts_user_at" ON "followed_podcasts" ("user_id", "followed_at")`,
  `CREATE TABLE IF NOT EXISTS "saved_episodes" (
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "episode_id" TEXT NOT NULL,
    "podcast_id" TEXT NOT NULL,
    "podcast_title" TEXT NOT NULL,
    "publisher" TEXT NOT NULL DEFAULT '',
    "feed_url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "artwork" TEXT NOT NULL DEFAULT '',
    "enclosure_url" TEXT NOT NULL,
    "duration_sec" INTEGER NOT NULL DEFAULT 0,
    "published_at" INTEGER,
    "saved_at" INTEGER NOT NULL,
    PRIMARY KEY("user_id", "episode_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_saved_episodes_user_at" ON "saved_episodes" ("user_id", "saved_at")`,
  `CREATE TABLE IF NOT EXISTS "episode_progress" (
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "episode_id" TEXT NOT NULL,
    "podcast_id" TEXT NOT NULL,
    "podcast_title" TEXT NOT NULL,
    "episode_title" TEXT NOT NULL,
    "artwork" TEXT NOT NULL DEFAULT '',
    "enclosure_url" TEXT NOT NULL DEFAULT '',
    "feed_url" TEXT NOT NULL DEFAULT '',
    "position_sec" INTEGER NOT NULL DEFAULT 0,
    "duration_sec" INTEGER NOT NULL DEFAULT 0,
    "completion_pct" INTEGER NOT NULL DEFAULT 0,
    "completed" INTEGER NOT NULL DEFAULT 0,
    "last_played_at" INTEGER NOT NULL,
    "updated_at" INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY("user_id", "episode_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_episode_progress_user_last" ON "episode_progress" ("user_id", "last_played_at")`,
  `CREATE TABLE IF NOT EXISTS "podcast_listening_events" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "podcast_id" TEXT NOT NULL,
    "podcast_title" TEXT NOT NULL,
    "publisher" TEXT NOT NULL DEFAULT '',
    "episode_id" TEXT NOT NULL,
    "episode_title" TEXT NOT NULL,
    "artwork" TEXT NOT NULL DEFAULT '',
    "listened_ms" INTEGER NOT NULL,
    "episode_duration_ms" INTEGER NOT NULL DEFAULT 0,
    "started_at" INTEGER NOT NULL,
    "ended_at" INTEGER NOT NULL,
    "day_key" TEXT NOT NULL,
    "hour_of_day" INTEGER NOT NULL,
    "session_nonce" TEXT NOT NULL,
    "is_new_play" INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_podcast_events_nonce" ON "podcast_listening_events" ("user_id", "session_nonce")`,
  `CREATE INDEX IF NOT EXISTS "idx_podcast_events_user_ended" ON "podcast_listening_events" ("user_id", "ended_at")`,
  `CREATE TABLE IF NOT EXISTS "podcast_video_cache" (
    "cache_key" TEXT PRIMARY KEY NOT NULL,
    "episode_id" TEXT NOT NULL,
    "podcast_id" TEXT NOT NULL DEFAULT '',
    "podcast_title" TEXT NOT NULL DEFAULT '',
    "episode_title" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'unchecked',
    "payload_json" TEXT NOT NULL,
    "matched_video_id" TEXT,
    "source_type" TEXT,
    "verified_at" INTEGER NOT NULL,
    "expires_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_podcast_video_cache_ep" ON "podcast_video_cache" ("episode_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_podcast_video_cache_exp" ON "podcast_video_cache" ("expires_at")`,
  `CREATE TABLE IF NOT EXISTS "app_config" (
    "key" TEXT PRIMARY KEY NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "track_ratings" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "canonical_track_key" TEXT NOT NULL,
    "provider_source" TEXT NOT NULL DEFAULT 'spotify',
    "spotify_track_id" TEXT,
    "isrc" TEXT,
    "track_title" TEXT NOT NULL,
    "artist_id" TEXT NOT NULL DEFAULT '',
    "artist_name" TEXT NOT NULL,
    "artists_json" TEXT NOT NULL DEFAULT '[]',
    "canonical_album_key" TEXT,
    "spotify_album_id" TEXT,
    "album_title" TEXT NOT NULL DEFAULT '',
    "album_artwork" TEXT NOT NULL DEFAULT '',
    "album_release_date" TEXT NOT NULL DEFAULT '',
    "album_total_tracks" INTEGER,
    "disc_number" INTEGER NOT NULL DEFAULT 1,
    "track_number" INTEGER NOT NULL DEFAULT 1,
    "duration_sec" INTEGER NOT NULL DEFAULT 0,
    "rating_tenths" INTEGER NOT NULL,
    "track_snapshot_json" TEXT,
    "created_at" INTEGER NOT NULL,
    "updated_at" INTEGER NOT NULL,
    PRIMARY KEY("user_id", "canonical_track_key")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_track_ratings_user_updated" ON "track_ratings" ("user_id", "updated_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_track_ratings_user_album" ON "track_ratings" ("user_id", "canonical_album_key")`,
  `CREATE INDEX IF NOT EXISTS "idx_track_ratings_user_artist" ON "track_ratings" ("user_id", "artist_id")`,
  `CREATE TABLE IF NOT EXISTS "ranking_album_catalog" (
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "canonical_album_key" TEXT NOT NULL,
    "spotify_album_id" TEXT,
    "title" TEXT NOT NULL,
    "edition_label" TEXT NOT NULL DEFAULT '',
    "artist_id" TEXT NOT NULL DEFAULT '',
    "artist_name" TEXT NOT NULL,
    "artwork" TEXT NOT NULL DEFAULT '',
    "release_date" TEXT NOT NULL DEFAULT '',
    "total_tracks" INTEGER NOT NULL DEFAULT 0,
    "track_keys_json" TEXT NOT NULL DEFAULT '[]',
    "updated_at" INTEGER NOT NULL,
    PRIMARY KEY("user_id", "canonical_album_key")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_ranking_album_catalog_user_updated" ON "ranking_album_catalog" ("user_id", "updated_at")`,
  `CREATE TABLE IF NOT EXISTS "ranking_preferences" (
    "user_id" TEXT PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "active_tab" TEXT NOT NULL DEFAULT 'albums',
    "albums_layout" TEXT NOT NULL DEFAULT 'grid',
    "albums_prefs_json" TEXT NOT NULL DEFAULT '{}',
    "songs_prefs_json" TEXT NOT NULL DEFAULT '{}',
    "extended_prefs_json" TEXT NOT NULL DEFAULT '{}',
    "updated_at" INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "track_rating_history" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "canonical_track_key" TEXT NOT NULL,
    "canonical_album_key" TEXT,
    "track_title" TEXT NOT NULL,
    "artist_name" TEXT NOT NULL,
    "album_title" TEXT NOT NULL DEFAULT '',
    "album_artwork" TEXT NOT NULL DEFAULT '',
    "previous_tenths" INTEGER,
    "new_tenths" INTEGER,
    "action_type" TEXT NOT NULL DEFAULT 'update',
    "changed_at" INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_track_rating_history_user_changed" ON "track_rating_history" ("user_id", "changed_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_track_rating_history_user_album" ON "track_rating_history" ("user_id", "canonical_album_key", "changed_at")`,
  `CREATE TABLE IF NOT EXISTS "ranking_reviews" (
    "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "entity_type" TEXT NOT NULL,
    "canonical_entity_key" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "artist_name" TEXT NOT NULL DEFAULT '',
    "artwork" TEXT NOT NULL DEFAULT '',
    "short_review" TEXT NOT NULL DEFAULT '',
    "long_notes" TEXT NOT NULL DEFAULT '',
    "favorite_moments" TEXT NOT NULL DEFAULT '',
    "created_at" INTEGER NOT NULL,
    "updated_at" INTEGER NOT NULL,
    PRIMARY KEY("user_id", "entity_type", "canonical_entity_key")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_ranking_reviews_user_updated" ON "ranking_reviews" ("user_id", "updated_at")`,
];

async function verifyAndEnsurePostgresSchema(): Promise<void> {
  const requiredUserCols = [
    'id',
    'uid',
    'auth_provider',
    'email',
    'display_name',
    'password_hash',
    'recovery_key_hash',
    'avatar_color',
    'avatar_updated_at',
    'created_at',
    'updated_at',
  ];
  const requiredSessionCols = [
    'id',
    'user_id',
    'token_hash',
    'expires_at',
    'created_at',
    'last_seen_at',
  ];
  const requiredUserStateCols = [
    'playback_queue_json',
    'playlist_sort_prefs_json',
    'state_version',
  ];
  const requiredRoomCols = [
    'fully_collaborative',
    'queue_locked',
    'allow_participant_remove_own',
    'revision',
  ];
  const requiredRoomQueueCols = ['approved_by_user_id', 'updated_at'];
  const requiredRoomVoteCols = ['vote'];
  const requiredEpisodeProgressCols = ['updated_at'];
  const requiredRankingPrefsCols = ['extended_prefs_json'];

  const colRes = await pool.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
         AND table_name IN (
           'users', 'user_sessions', 'user_state', 'user_avatars',
           'password_resets', 'spotify_connections', 'spotify_pending_auth',
           'google_pending_auth',
           'playlist_usage', 'listening_events', 'mood_preferences',
           'mood_feedback', 'rooms', 'room_members', 'room_queue',
           'room_votes', 'room_activity', 'local_tracks',
           'followed_podcasts', 'saved_episodes', 'episode_progress',
           'podcast_listening_events', 'podcast_video_cache', 'app_config',
           'track_ratings', 'ranking_album_catalog', 'ranking_preferences',
           'track_rating_history', 'ranking_reviews'
         )`
  );

  const byTable = new Map<string, Set<string>>();
  for (const r of colRes.rows) {
    let s = byTable.get(r.table_name);
    if (!s) {
      s = new Set<string>();
      byTable.set(r.table_name, s);
    }
    s.add(r.column_name);
  }

  const expectedTables = [
    'users',
    'user_sessions',
    'user_state',
    'user_avatars',
    'password_resets',
    'spotify_connections',
    'spotify_pending_auth',
    'google_pending_auth',
    'playlist_usage',
    'listening_events',
    'mood_preferences',
    'mood_feedback',
    'rooms',
    'room_members',
    'room_queue',
    'room_votes',
    'room_activity',
    'local_tracks',
    'followed_podcasts',
    'saved_episodes',
    'episode_progress',
    'podcast_listening_events',
    'podcast_video_cache',
    'app_config',
    'track_ratings',
    'ranking_album_catalog',
    'ranking_preferences',
    'track_rating_history',
    'ranking_reviews',
  ];

  const userCols = byTable.get('users');
  const sessionCols = byTable.get('user_sessions');
  const userStateCols = byTable.get('user_state');
  const roomCols = byTable.get('rooms');
  const roomQueueCols = byTable.get('room_queue');
  const roomVoteCols = byTable.get('room_votes');
  const episodeProgressCols = byTable.get('episode_progress');
  const rankingPrefsCols = byTable.get('ranking_preferences');
  const allTablesExist = expectedTables.every((t) => byTable.has(t));
  const usersMatch =
    Boolean(userCols) && requiredUserCols.every((c) => userCols!.has(c));
  const sessionsMatch =
    Boolean(sessionCols) &&
    requiredSessionCols.every((c) => sessionCols!.has(c));
  const userStateMatch =
    Boolean(userStateCols) &&
    requiredUserStateCols.every((c) => userStateCols!.has(c));
  const roomsMatch =
    Boolean(roomCols) && requiredRoomCols.every((c) => roomCols!.has(c));
  const roomQueueMatch =
    Boolean(roomQueueCols) &&
    requiredRoomQueueCols.every((c) => roomQueueCols!.has(c));
  const roomVotesMatch =
    Boolean(roomVoteCols) &&
    requiredRoomVoteCols.every((c) => roomVoteCols!.has(c));
  const episodeProgressMatch =
    Boolean(episodeProgressCols) &&
    requiredEpisodeProgressCols.every((c) => episodeProgressCols!.has(c));
  const rankingPrefsMatch =
    Boolean(rankingPrefsCols) &&
    requiredRankingPrefsCols.every((c) => rankingPrefsCols!.has(c));

  if (
    allTablesExist &&
    usersMatch &&
    sessionsMatch &&
    userStateMatch &&
    roomsMatch &&
    roomQueueMatch &&
    roomVotesMatch &&
    episodeProgressMatch &&
    rankingPrefsMatch
  ) {
    return;
  }

  for (const stmt of POSTGRES_ADDITIVE_DDL) {
    try {
      await pool.query(stmt);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      // If SQL_USER lacks DDL rights (42501), check whether critical tables already exist
      if (code === '42501') {
        console.warn(
          '[VYBE DB] Runtime SQL user lacks DDL privileges for additive schema sync; run schema push with SQL_ADMIN_USER if tables/columns are missing:',
          formatSafeDbError(err)
        );
        break;
      }
      throw err;
    }
  }

  // Re-verify critical auth and state tables and columns
  const recheck = await pool.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name IN ('users', 'user_sessions', 'user_state', 'rooms', 'room_queue', 'room_votes', 'local_tracks', 'room_activity', 'followed_podcasts', 'saved_episodes', 'episode_progress', 'podcast_listening_events', 'podcast_video_cache', 'track_ratings', 'ranking_album_catalog', 'ranking_preferences', 'track_rating_history', 'ranking_reviews')`
  );
  const recheckMap = new Map<string, Set<string>>();
  for (const r of recheck.rows) {
    let s = recheckMap.get(r.table_name);
    if (!s) {
      s = new Set<string>();
      recheckMap.set(r.table_name, s);
    }
    s.add(r.column_name);
  }

  const missing: string[] = [];
  for (const c of requiredUserCols) {
    if (!recheckMap.get('users')?.has(c)) missing.push(`users.${c}`);
  }
  for (const c of requiredSessionCols) {
    if (!recheckMap.get('user_sessions')?.has(c)) {
      missing.push(`user_sessions.${c}`);
    }
  }
  for (const c of requiredUserStateCols) {
    if (!recheckMap.get('user_state')?.has(c)) {
      missing.push(`user_state.${c}`);
    }
  }
  for (const c of requiredRoomCols) {
    if (!recheckMap.get('rooms')?.has(c)) {
      missing.push(`rooms.${c}`);
    }
  }
  for (const c of requiredRoomQueueCols) {
    if (!recheckMap.get('room_queue')?.has(c)) {
      missing.push(`room_queue.${c}`);
    }
  }
  for (const c of requiredRoomVoteCols) {
    if (!recheckMap.get('room_votes')?.has(c)) {
      missing.push(`room_votes.${c}`);
    }
  }
  if (!recheckMap.has('local_tracks')) {
    missing.push('local_tracks');
  }
  if (!recheckMap.has('room_activity')) {
    missing.push('room_activity');
  }
  if (!recheckMap.has('followed_podcasts')) {
    missing.push('followed_podcasts');
  }
  if (!recheckMap.has('saved_episodes')) {
    missing.push('saved_episodes');
  }
  if (!recheckMap.has('episode_progress')) {
    missing.push('episode_progress');
  } else {
    for (const c of requiredEpisodeProgressCols) {
      if (!recheckMap.get('episode_progress')?.has(c)) {
        missing.push(`episode_progress.${c}`);
      }
    }
  }
  if (!recheckMap.has('podcast_listening_events')) {
    missing.push('podcast_listening_events');
  }
  if (!recheckMap.has('podcast_video_cache')) {
    missing.push('podcast_video_cache');
  }
  if (!recheckMap.has('track_ratings')) {
    missing.push('track_ratings');
  }
  if (!recheckMap.has('ranking_album_catalog')) {
    missing.push('ranking_album_catalog');
  }
  if (!recheckMap.has('ranking_preferences')) {
    missing.push('ranking_preferences');
  } else {
    for (const c of requiredRankingPrefsCols) {
      if (!recheckMap.get('ranking_preferences')?.has(c)) {
        missing.push(`ranking_preferences.${c}`);
      }
    }
  }
  if (!recheckMap.has('track_rating_history')) {
    missing.push('track_rating_history');
  }
  if (!recheckMap.has('ranking_reviews')) {
    missing.push('ranking_reviews');
  }
  if (missing.length > 0) {
    throw new Error(
      `PostgreSQL schema is missing required columns (${missing.join(', ')}). Run schema migration with admin credentials.`
    );
  }
}

function verifyAndEnsureSqliteSchema(): void {
  const active = getActiveSqliteInstance();
  if (!active) return;
  const { sqlite } = active;

  for (const ddl of SQLITE_ADDITIVE_TABLES_DDL) {
    sqlite.exec(ddl);
  }

  const getCols = (tableName: string): Set<string> => {
    const rows = sqlite
      .prepare(`PRAGMA table_info("${tableName}")`)
      .all() as Array<{ name: string }>;
    return new Set(rows.map((r) => r.name));
  };

  const userCols = getCols('users');
  if (!userCols.has('uid')) {
    sqlite.exec(`ALTER TABLE "users" ADD COLUMN "uid" TEXT`);
  }
  if (!userCols.has('auth_provider')) {
    sqlite.exec(
      `ALTER TABLE "users" ADD COLUMN "auth_provider" TEXT NOT NULL DEFAULT 'password'`
    );
  }
  if (!userCols.has('password_hash')) {
    sqlite.exec(
      `ALTER TABLE "users" ADD COLUMN "password_hash" TEXT NOT NULL DEFAULT ''`
    );
  }
  if (!userCols.has('recovery_key_hash')) {
    sqlite.exec(
      `ALTER TABLE "users" ADD COLUMN "recovery_key_hash" TEXT NOT NULL DEFAULT ''`
    );
  }
  if (!userCols.has('avatar_updated_at')) {
    sqlite.exec(
      `ALTER TABLE "users" ADD COLUMN "avatar_updated_at" INTEGER NOT NULL DEFAULT 0`
    );
  }
  sqlite.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS "users_uid_unique" ON "users" ("uid")`
  );
  sqlite.exec(`CREATE INDEX IF NOT EXISTS "idx_users_uid" ON "users" ("uid")`);
  sqlite.exec(
    `CREATE INDEX IF NOT EXISTS "idx_users_email" ON "users" ("email")`
  );

  const sessionCols = getCols('user_sessions');
  if (!sessionCols.has('last_seen_at')) {
    sqlite.exec(
      `ALTER TABLE "user_sessions" ADD COLUMN "last_seen_at" INTEGER NOT NULL DEFAULT 0`
    );
  }

  const userStateCols = getCols('user_state');
  if (!userStateCols.has('playback_queue_json')) {
    sqlite.exec(
      `ALTER TABLE "user_state" ADD COLUMN "playback_queue_json" TEXT`
    );
  }
  if (!userStateCols.has('playlist_sort_prefs_json')) {
    sqlite.exec(
      `ALTER TABLE "user_state" ADD COLUMN "playlist_sort_prefs_json" TEXT`
    );
  }
  if (!userStateCols.has('state_version')) {
    sqlite.exec(
      `ALTER TABLE "user_state" ADD COLUMN "state_version" INTEGER NOT NULL DEFAULT 0`
    );
  }

  const roomCols = getCols('rooms');
  if (!roomCols.has('fully_collaborative')) {
    sqlite.exec(
      `ALTER TABLE "rooms" ADD COLUMN "fully_collaborative" INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!roomCols.has('queue_locked')) {
    sqlite.exec(
      `ALTER TABLE "rooms" ADD COLUMN "queue_locked" INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!roomCols.has('allow_participant_remove_own')) {
    sqlite.exec(
      `ALTER TABLE "rooms" ADD COLUMN "allow_participant_remove_own" INTEGER NOT NULL DEFAULT 1`
    );
  }
  if (!roomCols.has('revision')) {
    sqlite.exec(
      `ALTER TABLE "rooms" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1`
    );
  }

  const roomQueueCols = getCols('room_queue');
  if (!roomQueueCols.has('approved_by_user_id')) {
    sqlite.exec(
      `ALTER TABLE "room_queue" ADD COLUMN "approved_by_user_id" TEXT`
    );
  }
  if (!roomQueueCols.has('updated_at')) {
    sqlite.exec(
      `ALTER TABLE "room_queue" ADD COLUMN "updated_at" INTEGER NOT NULL DEFAULT 0`
    );
  }

  const roomVoteCols = getCols('room_votes');
  if (!roomVoteCols.has('vote')) {
    sqlite.exec(
      `ALTER TABLE "room_votes" ADD COLUMN "vote" INTEGER NOT NULL DEFAULT 1`
    );
  }

  const epProgCols = getCols('episode_progress');
  if (!epProgCols.has('updated_at')) {
    sqlite.exec(
      `ALTER TABLE "episode_progress" ADD COLUMN "updated_at" INTEGER NOT NULL DEFAULT 0`
    );
  }

  const rankingPrefCols = getCols('ranking_preferences');
  if (!rankingPrefCols.has('extended_prefs_json')) {
    sqlite.exec(
      `ALTER TABLE "ranking_preferences" ADD COLUMN "extended_prefs_json" TEXT NOT NULL DEFAULT '{}'`
    );
  }
}

export async function ensureDatabaseReady(): Promise<void> {
  if (global._vybeDbReady) return;
  if (global._vybeDbReadyPromise) {
    await global._vybeDbReadyPromise;
    return;
  }

  global._vybeDbReadyPromise = (async () => {
    if (isPostgresConfigured()) {
      await verifyAndEnsurePostgresSchema();
    } else {
      verifyAndEnsureSqliteSchema();
    }
    global._vybeDbReady = true;
  })()
    .catch((err) => {
      global._vybeDbReady = false;
      throw err;
    })
    .finally(() => {
      global._vybeDbReadyPromise = undefined;
    });

  await global._vybeDbReadyPromise;
}

export interface PostgresReadOnlyProbe {
  checked: boolean;
  select1Ok: boolean;
  clientTlsEncrypted: boolean | null;
  clientTlsAuthorized: boolean | null;
  clientTlsProtocol: string | null;
  serverPgStatSsl: boolean | null;
  existingPublicTables: string[];
  missingExpectedTables: string[];
  publicIndexCount: number;
  publicForeignKeyCount: number;
  neonProjectId: string | null;
  neonBranchId: string | null;
  neonEnvKeysPresent: string[];
  error: string | null;
}

const EXPECTED_PUBLIC_TABLES = [
  'app_config',
  'episode_progress',
  'followed_podcasts',
  'google_pending_auth',
  'listening_events',
  'local_tracks',
  'mood_feedback',
  'mood_preferences',
  'password_resets',
  'playlist_usage',
  'podcast_listening_events',
  'podcast_video_cache',
  'ranking_album_catalog',
  'ranking_preferences',
  'ranking_reviews',
  'room_activity',
  'room_members',
  'room_queue',
  'room_votes',
  'rooms',
  'saved_episodes',
  'spotify_connections',
  'spotify_pending_auth',
  'track_rating_history',
  'track_ratings',
  'user_avatars',
  'user_sessions',
  'user_state',
  'users',
];

/**
 * Strictly read-only connectivity, TLS, and schema inspection probe.
 * Performs zero DDL/DML mutations and never logs or returns credentials or hostnames.
 */
export async function probePostgresReadOnly(): Promise<PostgresReadOnlyProbe> {
  const neonEnvKeysPresent = Object.keys(process.env)
    .filter((k) => /^NEON_/i.test(k) && Boolean(process.env[k]?.trim()))
    .sort();

  if (!isPostgresConfigured()) {
    return {
      checked: false,
      select1Ok: false,
      clientTlsEncrypted: null,
      clientTlsAuthorized: null,
      clientTlsProtocol: null,
      serverPgStatSsl: null,
      existingPublicTables: [],
      missingExpectedTables: [...EXPECTED_PUBLIC_TABLES],
      publicIndexCount: 0,
      publicForeignKeyCount: 0,
      neonProjectId: null,
      neonBranchId: null,
      neonEnvKeysPresent,
      error: null,
    };
  }

  interface ProbeClient {
    query: <T = Record<string, unknown>>(
      q: string
    ) => Promise<{ rows: T[] }>;
    release: () => void;
    connection?: {
      stream?: {
        encrypted?: boolean;
        authorized?: boolean;
        getProtocol?: () => string | null;
      };
    };
  }

  let client: ProbeClient | null = null;

  try {
    const acquired = (await pool.connect()) as unknown as ProbeClient | null;
    if (!acquired) {
      throw new Error('Failed to acquire PostgreSQL client from pool.');
    }
    client = acquired;

    const s1 = await client.query<{ ok: number }>('SELECT 1 AS ok');
    const select1Ok = Number(s1.rows[0]?.ok) === 1;

    const stream = client.connection?.stream;
    const clientTlsEncrypted =
      typeof stream?.encrypted === 'boolean' ? stream.encrypted : null;
    const clientTlsAuthorized =
      typeof stream?.authorized === 'boolean' ? stream.authorized : null;
    const clientTlsProtocol =
      typeof stream?.getProtocol === 'function' ? stream.getProtocol() : null;

    let serverPgStatSsl: boolean | null = null;
    try {
      const sslRes = await client.query<{ ssl: boolean }>(
        'SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid() LIMIT 1'
      );
      if (sslRes.rows[0]) {
        serverPgStatSsl = Boolean(sslRes.rows[0].ssl);
      }
    } catch {
      // pg_stat_ssl may not be readable in restricted roles
    }

    const tablesRes = await client.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_type = 'BASE TABLE'
       ORDER BY table_name`
    );
    const existingPublicTables = tablesRes.rows.map((r) => r.table_name);
    const existingSet = new Set(existingPublicTables);
    const missingExpectedTables = EXPECTED_PUBLIC_TABLES.filter(
      (t) => !existingSet.has(t)
    );

    const idxRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM pg_indexes
       WHERE schemaname = 'public'`
    );
    const publicIndexCount = Number(idxRes.rows[0]?.cnt || 0);

    const fkRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM information_schema.table_constraints
       WHERE table_schema = 'public'
         AND constraint_type = 'FOREIGN KEY'`
    );
    const publicForeignKeyCount = Number(fkRes.rows[0]?.cnt || 0);

    let neonProjectId: string | null = null;
    let neonBranchId: string | null = null;
    try {
      const neonRes = await client.query<{ name: string; setting: string }>(
        `SELECT name, setting
         FROM pg_settings
         WHERE name IN ('neon.project_id', 'neon.branch_id')`
      );
      for (const row of neonRes.rows) {
        if (row.name === 'neon.project_id') neonProjectId = row.setting;
        if (row.name === 'neon.branch_id') neonBranchId = row.setting;
      }
    } catch {
      // Optional
    }

    return {
      checked: true,
      select1Ok,
      clientTlsEncrypted,
      clientTlsAuthorized,
      clientTlsProtocol,
      serverPgStatSsl,
      existingPublicTables,
      missingExpectedTables,
      publicIndexCount,
      publicForeignKeyCount,
      neonProjectId,
      neonBranchId,
      neonEnvKeysPresent,
      error: null,
    };
  } catch (err) {
    return {
      checked: true,
      select1Ok: false,
      clientTlsEncrypted: null,
      clientTlsAuthorized: null,
      clientTlsProtocol: null,
      serverPgStatSsl: null,
      existingPublicTables: [],
      missingExpectedTables: [...EXPECTED_PUBLIC_TABLES],
      publicIndexCount: 0,
      publicForeignKeyCount: 0,
      neonProjectId: null,
      neonBranchId: null,
      neonEnvKeysPresent,
      error: formatSafeDbError(err),
    };
  } finally {
    try {
      client?.release();
    } catch {
      // ignore release failure
    }
  }
}

export * from './config.ts';
export * from './schema.ts';
