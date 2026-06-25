import 'dotenv/config';
import { neonConfig } from '@neondatabase/serverless';

/**
 * Local development helper: route the Neon serverless driver through a local
 * WebSocket proxy (see the `neon-wsproxy` docker container) so the exact
 * production adapter can talk to a plain local Postgres instance.
 *
 * This only ever activates when DATABASE_URL points at localhost / 127.0.0.1,
 * so production connection paths (Neon cloud over wss) are left untouched.
 */
const connectionString = `${process.env['DATABASE_URL']}`;

if (/@(localhost|127\.0\.0\.1)[:/]/.test(connectionString)) {
  const proxyHost = process.env['NEON_WS_PROXY'] ?? 'localhost:5433';
  neonConfig.wsProxy = () => `${proxyHost}/v1`;
  neonConfig.useSecureWebSocket = false;
  neonConfig.pipelineTLS = false;
  neonConfig.pipelineConnect = false;
}
