import 'dotenv/config';

export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  port: number;
  host: string;
  offlineCheckIntervalMs: number;
  offlineThresholdMinutes: number;
  logLevel: string;
  corsOrigins: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const isProd = env.NODE_ENV === 'production';
  const jwtSecret = env.JWT_SECRET ?? (isProd ? '' : 'dev-insecure-secret');
  if (!jwtSecret || (isProd && jwtSecret.length < 32)) {
    throw new Error('JWT_SECRET must be set (>= 32 chars) in production');
  }
  return {
    databaseUrl: env.DATABASE_URL ?? 'postgres://kinguard:kinguard@localhost:5432/kinguard',
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN ?? '7d',
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? '0.0.0.0',
    offlineCheckIntervalMs: Number(env.OFFLINE_CHECK_INTERVAL_MS ?? 60_000),
    offlineThresholdMinutes: Number(env.OFFLINE_THRESHOLD_MINUTES ?? 30),
    logLevel: env.LOG_LEVEL ?? 'info',
    corsOrigins: (env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
  };
}
