import './pureJsMongoose';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { env } from './env';
import {
  installPureJsMongooseIfConfigured,
  loadPureJsSnapshotIfPresent,
  resetPureJsCollections,
  shouldUsePureJsDb,
} from './pureJsMongoose';

let replSet: any = null;
let transactionsSupported = false;
let connectPromise: Promise<void> | null = null;

export function isTransactionSupported(): boolean {
  return transactionsSupported;
}

export async function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    if (installPureJsMongooseIfConfigured()) {
      loadPureJsSnapshotIfPresent();
      transactionsSupported = false;
      console.log('Connected to pure-JS in-memory/JSON datastore (MongoDB-free mode)');
      return;
    }

    mongoose.set('strictQuery', true);

    if (process.env.FORCE_IN_MEMORY_DB !== 'true') {
      try {
        await mongoose.connect(env.mongodbUri, {
          serverSelectionTimeoutMS: env.isVercel ? 6000 : 2500,
        });
        const admin = mongoose.connection.db?.admin();
        const hello = await admin?.command({ hello: 1 }).catch(() => null);
        transactionsSupported = Boolean(hello?.setName);
        console.log(`Connected to MongoDB at ${env.mongodbUri} (transactions: ${transactionsSupported})`);
        return;
      } catch (err) {
        if (!env.useInMemoryDbFallback) {
          connectPromise = null;
          throw new Error(
            `MongoDB connection failed. Configure MONGODB_URI in environment variables. (${(err as Error).message})`
          );
        }
        console.warn('Local MongoDB not reachable, starting embedded MongoMemoryReplSet...');
      }
    }

    const { MongoMemoryReplSet } = await import('mongodb-memory-server');

    const dbPath =
      process.env.NODE_ENV === 'test' || env.isVercel
        ? undefined
        : path.resolve(__dirname, '../../.data/mongodb-repl');

    if (dbPath && !fs.existsSync(dbPath)) {
      fs.mkdirSync(dbPath, { recursive: true });
    }

    replSet = await MongoMemoryReplSet.create({
      replSet: {
        count: 1,
        storageEngine: 'wiredTiger',
        ...(dbPath ? { dbPath } : {}),
      },
    });

    const uri = replSet.getUri('kottrav_ai');
    await mongoose.connect(uri);
    transactionsSupported = true;
    console.log(`Connected to embedded MongoMemoryReplSet (${uri})`);
  })();

  return connectPromise;
}

export async function disconnectDatabase(): Promise<void> {
  connectPromise = null;
  if (shouldUsePureJsDb()) {
    resetPureJsCollections();
    return;
  }
  await mongoose.disconnect();
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}
