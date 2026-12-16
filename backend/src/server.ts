import { createContainer } from './container.js';
import { buildApp } from './http/app.js';
import { loadEnv } from './infrastructure/config/env.js';

const env = loadEnv();
const container = createContainer(env);
const app = await buildApp(container.appDeps);

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await container.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (error) {
  app.log.fatal(error);
  await container.close();
  process.exit(1);
}
