import { loadConfig } from './config.js';
import { runMigrations } from './migrate.js';
import { buildApp } from './app.js';

const cfg = loadConfig();
if (process.env.MIGRATE_ON_START !== 'false') await runMigrations(cfg.databaseUrl, (m) => console.log(m));
const { app } = await buildApp({
  databaseUrl: cfg.databaseUrl,
  jwtSecret: cfg.jwtSecret,
  jwtExpiresIn: cfg.jwtExpiresIn,
  logger: { level: cfg.logLevel },
  offlineCheckIntervalMs: cfg.offlineCheckIntervalMs,
  offlineThresholdMinutes: cfg.offlineThresholdMinutes,
  corsOrigins: cfg.corsOrigins,
});
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    app.close().then(() => process.exit(0));
  });
}
await app.listen({ port: cfg.port, host: cfg.host });
