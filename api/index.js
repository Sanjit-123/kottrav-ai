const { createApp } = require('../server/dist/app');
const { connectDatabase } = require('../server/dist/config/db');
const { runWithDeterministicSeedIds } = require('../server/dist/config/pureJsMongoose');
const { ensureAnalyticsSeedAccounts, seedIfEmpty } = require('../server/dist/seed/seedData');

let appInstance = null;
let bootstrapPromise = null;

async function ensureReady() {
  if (appInstance) return appInstance;
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      await connectDatabase();
      await runWithDeterministicSeedIds(async () => {
        await seedIfEmpty();
        await ensureAnalyticsSeedAccounts();
      });
      appInstance = createApp();
      return appInstance;
    })().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  return bootstrapPromise;
}

module.exports = async (req, res) => {
  try {
    const app = await ensureReady();
    return app(req, res);
  } catch (err) {
    res.status(503).json({
      error: 'Kottrav.ai API failed to initialize.',
      details: err && err.message ? err.message : String(err),
    });
  }
};
