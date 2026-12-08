export type DatabaseMode = 'postgres' | 'sqlite-fallback';
export type PostgresConfigSource = 'database_url' | 'cloudsql' | 'none';
export type PostgresProvider =
  | 'neon'
  | 'postgres'
  | 'cloudsql'
  | 'sqlite-fallback'
  | 'unconfigured';

export interface ResolvedDatabaseUrlConfig {
  source: 'database_url';
  provider: 'neon' | 'postgres';
  connectionString: string;
  drizzleUrl: string;
  ssl: false | { rejectUnauthorized: boolean };
  tlsEnabled: boolean;
  isNeon: boolean;
}

export interface ResolvedCloudSqlConfig {
  source: 'cloudsql';
  provider: 'cloudsql';
  host: string;
  port?: number;
  user: string;
  password?: string;
  database: string;
  ssl: false;
  tlsEnabled: false;
  isNeon: false;
}

export interface ResolvedNoPostgresConfig {
  source: 'none';
  provider: 'none';
  ssl: false;
  tlsEnabled: false;
  isNeon: false;
}

export type ResolvedPostgresConfig =
  | ResolvedDatabaseUrlConfig
  | ResolvedCloudSqlConfig
  | ResolvedNoPostgresConfig;

function stripWrappingQuotes(raw: string): string {
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

function isNeonHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'neon.tech' || h.endsWith('.neon.tech');
}

/**
 * Resolves server-side PostgreSQL configuration with strict precedence:
 * 1. DATABASE_URL (preferred; Neon/PostgreSQL with TLS enabled by default)
 * 2. Cloud SQL environment variables (SQL_HOST, SQL_DB_NAME, SQL_USER)
 * 3. None (local SQLite fallback in development only; disallowed in production)
 *
 * Never includes credentials or raw connection strings in thrown error messages.
 */
export function resolvePostgresConfig(
  env: Record<string, string | undefined> = process.env
): ResolvedPostgresConfig {
  const rawDatabaseUrl = stripWrappingQuotes(env.DATABASE_URL || '');
  if (rawDatabaseUrl) {
    let parsed: URL;
    try {
      parsed = new URL(rawDatabaseUrl);
    } catch {
      throw new Error(
        'Invalid DATABASE_URL format; expected a valid postgres:// or postgresql:// URL.'
      );
    }

    if (
      (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') ||
      !parsed.hostname
    ) {
      throw new Error(
        'Invalid DATABASE_URL protocol or host; expected postgres:// or postgresql://.'
      );
    }

    const hostname = parsed.hostname.toLowerCase();
    const neon = isNeonHost(hostname);
    const loopback = isLoopbackHost(hostname);
    const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();

    let ssl: false | { rejectUnauthorized: boolean };
    let tlsEnabled: boolean;

    if (sslMode === 'disable' && !neon) {
      ssl = false;
      tlsEnabled = false;
    } else if (sslMode === 'no-verify' && !neon) {
      ssl = { rejectUnauthorized: false };
      tlsEnabled = true;
    } else if (!sslMode && loopback && !neon) {
      ssl = false;
      tlsEnabled = false;
    } else {
      // Enforce full TLS verification for Neon and remote PostgreSQL hosts
      ssl = { rejectUnauthorized: true };
      tlsEnabled = true;
    }

    const poolUrl = new URL(parsed.toString());
    const drizzleUrl = new URL(parsed.toString());

    if (tlsEnabled) {
      // Remove sslmode from the runtime Pool URL so pg uses the explicit `ssl` object
      // cleanly without pg-connection-string overriding it or emitting warnings.
      poolUrl.searchParams.delete('sslmode');
      drizzleUrl.searchParams.set(
        'sslmode',
        ssl && ssl.rejectUnauthorized ? 'verify-full' : 'no-verify'
      );
    } else {
      poolUrl.searchParams.set('sslmode', 'disable');
      drizzleUrl.searchParams.set('sslmode', 'disable');
    }

    return {
      source: 'database_url',
      provider: neon ? 'neon' : 'postgres',
      connectionString: poolUrl.toString(),
      drizzleUrl: drizzleUrl.toString(),
      ssl,
      tlsEnabled,
      isNeon: neon,
    };
  }

  const host = stripWrappingQuotes(env.SQL_HOST || '');
  const database = stripWrappingQuotes(env.SQL_DB_NAME || '');
  const user = stripWrappingQuotes(env.SQL_USER || '');

  if (host && database && user) {
    const rawPort = stripWrappingQuotes(env.SQL_PORT || '');
    const parsedPort = rawPort ? Number(rawPort) : NaN;
    return {
      source: 'cloudsql',
      provider: 'cloudsql',
      host,
      port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : undefined,
      user,
      password: env.SQL_PASSWORD,
      database,
      ssl: false,
      tlsEnabled: false,
      isNeon: false,
    };
  }

  return {
    source: 'none',
    provider: 'none',
    ssl: false,
    tlsEnabled: false,
    isNeon: false,
  };
}

export function buildPgPoolConfig(
  env: Record<string, string | undefined> = process.env
) {
  const resolved = resolvePostgresConfig(env);
  if (resolved.source === 'database_url') {
    return {
      source: resolved.source,
      provider: resolved.provider,
      tlsEnabled: resolved.tlsEnabled,
      isNeon: resolved.isNeon,
      poolConfig: {
        connectionString: resolved.connectionString,
        ssl: resolved.ssl,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
      },
    };
  }
  if (resolved.source === 'cloudsql') {
    return {
      source: resolved.source,
      provider: resolved.provider,
      tlsEnabled: false,
      isNeon: false,
      poolConfig: {
        host: resolved.host,
        port: resolved.port,
        user: resolved.user,
        password: resolved.password,
        database: resolved.database,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
      },
    };
  }
  return null;
}

export type DrizzleCredentials =
  | {
      url: string;
    }
  | {
      host: string;
      port?: number;
      user?: string;
      password?: string;
      database: string;
      ssl?: boolean | 'require' | 'allow' | 'prefer' | 'verify-full';
    };

export function resolveDrizzleCredentials(
  env: Record<string, string | undefined> = process.env
): {
  source: Exclude<PostgresConfigSource, 'none'>;
  provider: 'neon' | 'postgres' | 'cloudsql';
  tlsEnabled: boolean;
  dbCredentials: DrizzleCredentials;
} {
  const resolved = resolvePostgresConfig(env);
  if (resolved.source === 'database_url') {
    return {
      source: 'database_url',
      provider: resolved.provider,
      tlsEnabled: resolved.tlsEnabled,
      dbCredentials: {
        url: resolved.drizzleUrl,
      },
    };
  }

  const host = stripWrappingQuotes(env.SQL_HOST || '');
  const database = stripWrappingQuotes(env.SQL_DB_NAME || '');
  const user = stripWrappingQuotes(
    env.SQL_ADMIN_USER || env.SQL_USER || ''
  );
  const password = env.SQL_ADMIN_USER
    ? env.SQL_ADMIN_PASSWORD
    : env.SQL_PASSWORD;

  if (host && database && user) {
    const rawPort = stripWrappingQuotes(env.SQL_PORT || '');
    const parsedPort = rawPort ? Number(rawPort) : NaN;
    return {
      source: 'cloudsql',
      provider: 'cloudsql',
      tlsEnabled: false,
      dbCredentials: {
        host,
        port:
          Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : undefined,
        user,
        password,
        database,
        ssl: false,
      },
    };
  }

  throw new Error(
    'PostgreSQL configuration missing for Drizzle. Set DATABASE_URL (preferred, with TLS) or Cloud SQL environment variables (SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER, SQL_ADMIN_PASSWORD).'
  );
}
