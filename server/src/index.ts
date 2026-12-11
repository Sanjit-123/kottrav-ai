import { env } from './config/env';
import { connectDatabase } from './config/db';
import { runWithDeterministicSeedIds } from './config/pureJsMongoose';
import { createApp } from './app';
import { ensureAnalyticsSeedAccounts, seedIfEmpty } from './seed/seedData';

async function bootstrap() {
  await connectDatabase();
  await runWithDeterministicSeedIds(async () => {
    await seedIfEmpty();
    await ensureAnalyticsSeedAccounts();
  });

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`Kottrav.ai API Server listening on http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Kottrav.ai server:', err);
  process.exit(1);
});
