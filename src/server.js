// Entrypoint: load config, start the app, shut down cleanly on SIGTERM/SIGINT (OpenShift
// and k3s send SIGTERM on rollout; closing the DB flushes the SQLite WAL).
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { configProblems } from './config-check.js';
import { createLogger } from './log.js';

const log = createLogger();
const config = loadConfig();
const problems = configProblems(config);
if (problems.length) {
  for (const problem of problems) log.error('not starting: invalid configuration', { problem });
  process.exit(1);
}
if (!config.sessionSecretFromEnv) log.warn('SESSION_SECRET is not set: sessions end on every restart');
if (!config.oidc.issuer && !config.devLogin) log.warn('OIDC_ISSUER/OIDC_CLIENT_ID not set: nobody can sign in to the web UI');
if (config.devLogin) log.warn('DEV_LOGIN is on: anyone can sign in as any name. Never enable it outside local development');

const app = createApp(config, log);
const address = await app.start();
log.info('swimlane listening', { address: address.address, port: address.port, dataDir: config.dataDir });

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    log.info('shutting down', { signal });
    await app.stop();
    process.exit(0);
  });
}
