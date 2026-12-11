import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import fs from 'fs';
import path from 'path';
import { env } from './env';

let replSet: MongoMemoryReplSet | null = null;
let transactionsSupported = false;

export function isTransactionSupported(): boolean {
  return transactionsSupported;
}

export async function connectDatabase(): Promise<void> {
  mongoose.set('strictQuery', true);

  if (process.env.FORCE_IN_MEMORY_DB !== 'true') {
    try {
      await mongoose.connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 2500,
      });
      const admin = mongoose.connection.db?.admin();
      const hello = await admin?.command({ hello: 1 }).catch(() => null);
      transactionsSupported = Boolean(hello?.setName);
      console.log(`Connected to MongoDB at ${env.mongodbUri} (transactions: ${transactionsSupported})`);
      return;
    } catch (err) {
      if (!env.useInMemoryDbFallback) {
        throw err;
      }
      console.warn('Local MongoDB not reachable, starting embedded MongoMemoryReplSet...');
    }
  }

  const dbPath =
    process.env.NODE_ENV === 'test'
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
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}
