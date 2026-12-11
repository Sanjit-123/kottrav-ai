import fs from 'fs';
import path from 'path';
import mongoose, { Schema } from 'mongoose';
import mingo from 'mingo';

type AnyObj = Record<string, any>;

interface PopulateSpec {
  path: string;
  select?: string | AnyObj;
  model?: string;
  populate?: PopulateSpec | PopulateSpec[] | string;
}

interface StoredModelMeta {
  name: string;
  schema: Schema;
  realModel: mongoose.Model<any>;
  uniqueIndexes: Array<{ fields: Record<string, 1 | -1>; keys: string[] }>;
}

const collections = new Map<string, AnyObj[]>();
const modelMeta = new Map<string, StoredModelMeta>();
const memoryModels = new Map<string, any>();

let installed = false;
let loadedFromDisk = false;
let deterministicSeedCounter: number | null = null;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export async function runWithDeterministicSeedIds<T>(fn: () => Promise<T>): Promise<T> {
  if (!shouldUsePureJsDb()) {
    return fn();
  }
  deterministicSeedCounter = 1;
  try {
    return await fn();
  } finally {
    deterministicSeedCounter = null;
  }
}

export function shouldUsePureJsDb(): boolean {
  if (process.env.USE_PURE_JS_DB === 'true') return true;
  if (process.env.USE_PURE_JS_DB === 'false') return false;
  if (process.env.MONGODB_URI === 'memory') return true;
  if (Boolean(process.env.VERCEL) && !process.env.MONGODB_URI) return true;
  return false;
}

function getPersistencePath(): string | null {
  if (process.env.NODE_ENV === 'test') return null;
  if (process.env.PURE_JS_DB_PATH) return process.env.PURE_JS_DB_PATH;
  if (process.env.VERCEL) return '/tmp/kottrav-purejs-db-v2.json';
  return path.resolve(__dirname, '../../.data/kottrav-purejs-db.json');
}

function isObjectIdLike(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  const anyVal = val as AnyObj;
  return (
    anyVal instanceof mongoose.Types.ObjectId ||
    anyVal._bsontype === 'ObjectId' ||
    anyVal.constructor?.name === 'ObjectId'
  );
}

function normalizeValue(val: unknown): any {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return new Date(val.getTime());
  if (val instanceof RegExp) return val;
  if (isObjectIdLike(val)) return String(val);
  if (Array.isArray(val)) return val.map((item) => normalizeValue(item));
  if (typeof val === 'object') {
    const out: AnyObj = {};
    for (const [k, v] of Object.entries(val as AnyObj)) {
      out[k] = normalizeValue(v);
    }
    return out;
  }
  return val;
}

function reviveDates(val: unknown): any {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string' && ISO_DATE_RE.test(val)) {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? val : d;
  }
  if (Array.isArray(val)) return val.map(reviveDates);
  if (typeof val === 'object') {
    const out: AnyObj = {};
    for (const [k, v] of Object.entries(val as AnyObj)) {
      out[k] = reviveDates(v);
    }
    return out;
  }
  return val;
}

function deepClone<T>(val: T): T {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return new Date(val.getTime()) as unknown as T;
  if (val instanceof RegExp) return new RegExp(val.source, val.flags) as unknown as T;
  if (isObjectIdLike(val)) return String(val) as unknown as T;
  if (Array.isArray(val)) return val.map((v) => deepClone(v)) as unknown as T;
  if (typeof val === 'object') {
    const out: AnyObj = {};
    for (const [k, v] of Object.entries(val as AnyObj)) {
      out[k] = deepClone(v);
    }
    return out as T;
  }
  return val;
}

export function loadPureJsSnapshotIfPresent(): void {
  if (loadedFromDisk) return;
  loadedFromDisk = true;
  const file = getPersistencePath();
  if (!file || !fs.existsSync(file)) return;
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as Record<string, AnyObj[]>;
    for (const [name, docs] of Object.entries(parsed)) {
      if (Array.isArray(docs)) {
        collections.set(
          name,
          docs.map((d) => reviveDates(d))
        );
      }
    }
  } catch (err) {
    console.warn('Pure-JS DB snapshot load failed, starting fresh:', (err as Error).message);
  }
}

export function resetPureJsCollections(): void {
  collections.clear();
  for (const name of modelMeta.keys()) {
    collections.set(name, []);
  }
  loadedFromDisk = true;
}

function persistToDisk(): void {
  const file = getPersistencePath();
  if (!file) return;
  try {
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const payload: Record<string, AnyObj[]> = {};
    for (const [name, docs] of collections.entries()) {
      payload[name] = docs;
    }
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload), 'utf-8');
    fs.renameSync(tmp, file);
  } catch (err) {
    console.warn('Pure-JS DB snapshot persist failed:', (err as Error).message);
  }
}

function getCollection(name: string): AnyObj[] {
  let col = collections.get(name);
  if (!col) {
    col = [];
    collections.set(name, col);
  }
  return col;
}

function getByPath(obj: AnyObj, dotPath: string): any {
  const parts = dotPath.split('.');
  let cur: any = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[p];
  }
  return cur;
}

function checkUniqueIndexes(modelName: string, doc: AnyObj, excludeId?: string): void {
  const meta = modelMeta.get(modelName);
  if (!meta || meta.uniqueIndexes.length === 0) return;
  const col = getCollection(modelName);

  for (const idx of meta.uniqueIndexes) {
    const values = idx.keys.map((k) => getByPath(doc, k));
    if (values.some((v) => v === undefined || v === null)) continue;

    const collision = col.find((existing) => {
      if (excludeId && String(existing._id) === String(excludeId)) return false;
      return idx.keys.every((k, i) => String(getByPath(existing, k)) === String(values[i]));
    });
    if (collision) {
      const err: any = new Error(
        `E11000 duplicate key error collection: ${modelName} index: ${idx.keys.join('_')}`
      );
      err.code = 11000;
      err.keyValue = Object.fromEntries(idx.keys.map((k, i) => [k, values[i]]));
      throw err;
    }
  }
}

function stripPopulatedRefs(modelName: string, doc: AnyObj): AnyObj {
  const meta = modelMeta.get(modelName);
  const copy = deepClone(doc);
  if (!meta) return copy;

  meta.schema.eachPath((p, schemaType: any) => {
    const val = copy[p];
    if (val === undefined || val === null) return;
    if (schemaType?.options?.ref && typeof val === 'object' && !(val instanceof Date) && val._id) {
      copy[p] = String(val._id);
    } else if (
      (schemaType?.caster?.options?.ref || schemaType?.options?.type?.[0]?.ref) &&
      Array.isArray(val)
    ) {
      copy[p] = val.map((item) =>
        item && typeof item === 'object' && item._id ? String(item._id) : item
      );
    }
  });
  return copy;
}

function materializeDoc(modelName: string, rawInput: AnyObj, isNew: boolean): AnyObj {
  const meta = modelMeta.get(modelName);
  if (!meta) {
    const out = normalizeValue(deepClone(rawInput));
    if (!out._id) out._id = new mongoose.Types.ObjectId().toString();
    if (isNew && !out.createdAt) out.createdAt = new Date();
    out.updatedAt = new Date();
    return out;
  }

  const cleaned = stripPopulatedRefs(modelName, rawInput);
  if (isNew && !cleaned._id && deterministicSeedCounter !== null) {
    cleaned._id = `6700000000000000${(deterministicSeedCounter++).toString(16).padStart(8, '0')}`;
  }
  const tempDoc = new meta.realModel(cleaned);
  const valErr = tempDoc.validateSync();
  if (valErr) {
    throw valErr;
  }

  const obj = tempDoc.toObject({ depopulate: true, flattenMaps: true, versionKey: false }) as AnyObj;
  const normalized = normalizeValue(obj) as AnyObj;
  if (!normalized._id) {
    normalized._id = new mongoose.Types.ObjectId().toString();
  }
  if (meta.schema.get('timestamps')) {
    if (isNew && !normalized.createdAt) {
      normalized.createdAt = new Date();
    }
    normalized.updatedAt = new Date();
  }
  return normalized;
}

function applySelect(doc: AnyObj | null, selectSpec?: string | AnyObj): AnyObj | null {
  if (!doc || !selectSpec) return doc;

  const inclusions: string[] = [];
  const exclusions: string[] = [];
  let explicitExcludeId = false;

  if (typeof selectSpec === 'string') {
    for (const token of selectSpec.trim().split(/\s+/).filter(Boolean)) {
      if (token.startsWith('-')) {
        const f = token.slice(1);
        if (f === '_id') explicitExcludeId = true;
        exclusions.push(f);
      } else {
        inclusions.push(token);
      }
    }
  } else if (typeof selectSpec === 'object') {
    for (const [k, v] of Object.entries(selectSpec)) {
      if (v === 0 || v === false) {
        if (k === '_id') explicitExcludeId = true;
        exclusions.push(k);
      } else if (v === 1 || v === true) {
        inclusions.push(k);
      }
    }
  }

  if (inclusions.length > 0) {
    const projected: AnyObj = {};
    if (!explicitExcludeId && doc._id !== undefined) {
      projected._id = doc._id;
    }
    for (const f of inclusions) {
      if (doc[f] !== undefined) {
        projected[f] = doc[f];
      }
    }
    return projected;
  }

  if (exclusions.length > 0) {
    const projected = { ...doc };
    for (const f of exclusions) {
      delete projected[f];
    }
    return projected;
  }

  return doc;
}

function resolveRefModel(modelName: string, dotPath: string, explicitModel?: string): string | null {
  if (explicitModel) return explicitModel;
  const meta = modelMeta.get(modelName);
  if (!meta) return null;
  const st: any = meta.schema.path(dotPath);
  if (!st) return null;
  return st.options?.ref || st.caster?.options?.ref || st.options?.type?.[0]?.ref || null;
}

function normalizePopulateArgs(arg1: any, arg2?: any): PopulateSpec[] {
  if (!arg1) return [];
  if (Array.isArray(arg1)) {
    return arg1.flatMap((item) => normalizePopulateArgs(item));
  }
  if (typeof arg1 === 'string') {
    return arg1
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => ({ path: p, select: arg2 }));
  }
  if (typeof arg1 === 'object' && arg1.path) {
    return [arg1 as PopulateSpec];
  }
  return [];
}

async function applyPopulate(
  docs: AnyObj[],
  modelName: string,
  specs: PopulateSpec[]
): Promise<void> {
  if (docs.length === 0 || specs.length === 0) return;

  for (const spec of specs) {
    const targetModel = resolveRefModel(modelName, spec.path, spec.model);
    if (!targetModel) continue;

    const targetCol = getCollection(targetModel);
    const byId = new Map<string, AnyObj>();
    for (const item of targetCol) {
      byId.set(String(item._id), item);
    }

    const nestedTargets: AnyObj[] = [];

    for (const doc of docs) {
      const val = doc[spec.path];
      if (val === null || val === undefined) continue;

      if (Array.isArray(val)) {
        const populatedArr = val.map((itemId) => {
          const rawId = typeof itemId === 'object' && itemId?._id ? String(itemId._id) : String(itemId);
          const found = byId.get(rawId);
          if (!found) return null;
          const cloned = deepClone(found);
          nestedTargets.push(cloned);
          return cloned;
        });
        doc[spec.path] = populatedArr;
      } else {
        const rawId = typeof val === 'object' && val?._id ? String(val._id) : String(val);
        const found = byId.get(rawId);
        if (!found) {
          doc[spec.path] = null;
        } else {
          const cloned = deepClone(found);
          nestedTargets.push(cloned);
          doc[spec.path] = cloned;
        }
      }
    }

    if (spec.populate && nestedTargets.length > 0) {
      const nestedSpecs = normalizePopulateArgs(spec.populate);
      await applyPopulate(nestedTargets, targetModel, nestedSpecs);
    }

    if (spec.select) {
      for (const doc of docs) {
        const cur = doc[spec.path];
        if (Array.isArray(cur)) {
          doc[spec.path] = cur.map((el) => applySelect(el, spec.select));
        } else if (cur && typeof cur === 'object') {
          doc[spec.path] = applySelect(cur, spec.select);
        }
      }
    }
  }
}

function parseSortSpec(sortSpec?: string | AnyObj): Array<[string, 1 | -1]> {
  if (!sortSpec) return [];
  if (typeof sortSpec === 'string') {
    return sortSpec
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((tok) => (tok.startsWith('-') ? [tok.slice(1), -1] : [tok.replace(/^\+/, ''), 1]));
  }
  return Object.entries(sortSpec).map(([k, v]) => [k, v === -1 || v === 'desc' ? -1 : 1]);
}

function compareValues(a: any, b: any): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  const va = a instanceof Date ? a.getTime() : a;
  const vb = b instanceof Date ? b.getTime() : b;
  if (va < vb) return -1;
  if (va > vb) return 1;
  return 0;
}

function sortDocs(docs: AnyObj[], sortSpec?: string | AnyObj): AnyObj[] {
  const entries = parseSortSpec(sortSpec);
  if (entries.length === 0) return docs;
  return [...docs].sort((a, b) => {
    for (const [field, dir] of entries) {
      const cmp = compareValues(getByPath(a, field), getByPath(b, field));
      if (cmp !== 0) return cmp * dir;
    }
    return 0;
  });
}

function hydrateDoc(modelName: string, data: AnyObj): AnyObj {
  const doc = deepClone(data);
  Object.defineProperties(doc, {
    id: {
      enumerable: false,
      configurable: true,
      get() {
        return String(doc._id);
      },
    },
    toObject: {
      enumerable: false,
      configurable: true,
      value: () => deepClone(doc),
    },
    toJSON: {
      enumerable: false,
      configurable: true,
      value: () => deepClone(doc),
    },
    populate: {
      enumerable: false,
      configurable: true,
      value: async (arg1: any, arg2?: any) => {
        await applyPopulate([doc], modelName, normalizePopulateArgs(arg1, arg2));
        return doc;
      },
    },
    save: {
      enumerable: false,
      configurable: true,
      value: async () => {
        const nextStored = materializeDoc(modelName, doc, false);
        checkUniqueIndexes(modelName, nextStored, String(nextStored._id));
        const col = getCollection(modelName);
        const idx = col.findIndex((item) => String(item._id) === String(nextStored._id));
        if (idx >= 0) {
          col[idx] = nextStored;
        } else {
          col.push(nextStored);
        }
        persistToDisk();
        for (const [k, v] of Object.entries(nextStored)) {
          doc[k] = deepClone(v);
        }
        return doc;
      },
    },
  });
  return doc;
}

function prepareFilter(filter: AnyObj = {}): AnyObj {
  return normalizeValue(filter) || {};
}

function splitUpdateOperators(rawUpdate: AnyObj = {}): {
  modifier: AnyObj;
  setOnInsert: AnyObj;
} {
  const normalized = normalizeValue(rawUpdate) || {};
  const modifier: AnyObj = {};
  const plain: AnyObj = {};
  let setOnInsert: AnyObj = {};

  for (const [k, v] of Object.entries(normalized)) {
    if (k === '$setOnInsert') {
      setOnInsert = { ...(v as AnyObj) };
    } else if (k.startsWith('$')) {
      modifier[k] = v;
    } else {
      plain[k] = v;
    }
  }

  if (Object.keys(plain).length > 0) {
    modifier.$set = { ...(modifier.$set || {}), ...plain };
  }

  return { modifier, setOnInsert };
}

function extractFilterSeed(filter: AnyObj): AnyObj {
  const seed: AnyObj = {};
  for (const [k, v] of Object.entries(filter)) {
    if (k.startsWith('$')) continue;
    if (v !== null && typeof v === 'object' && !(v instanceof Date) && !(v instanceof RegExp)) {
      const hasOp = Object.keys(v).some((subK) => subK.startsWith('$'));
      if (hasOp) continue;
    }
    seed[k] = deepClone(v);
  }
  return seed;
}

class PureJsQuery {
  private modelName: string;
  private mode: 'many' | 'one' | 'executeUpdate';
  private filter: AnyObj;
  private execFn?: () => Promise<AnyObj | null>;
  private selectSpec?: string | AnyObj;
  private sortSpec?: string | AnyObj;
  private limitNum?: number;
  private skipNum?: number;
  private isLean = false;
  private populates: PopulateSpec[] = [];

  constructor(
    modelName: string,
    mode: 'many' | 'one' | 'executeUpdate',
    filter: AnyObj,
    execFn?: () => Promise<AnyObj | null>
  ) {
    this.modelName = modelName;
    this.mode = mode;
    this.filter = filter;
    this.execFn = execFn;
  }

  select(spec: string | AnyObj) {
    this.selectSpec = spec;
    return this;
  }

  sort(spec: string | AnyObj) {
    this.sortSpec = spec;
    return this;
  }

  limit(n: number) {
    this.limitNum = n;
    return this;
  }

  skip(n: number) {
    this.skipNum = n;
    return this;
  }

  lean(flag = true) {
    this.isLean = flag;
    return this;
  }

  session(_session: unknown) {
    return this;
  }

  populate(arg1: any, arg2?: any) {
    this.populates.push(...normalizePopulateArgs(arg1, arg2));
    return this;
  }

  async exec(): Promise<any> {
    if (this.mode === 'executeUpdate' && this.execFn) {
      const doc = await this.execFn();
      if (!doc) return null;
      const working = [deepClone(doc)];
      if (this.populates.length > 0) {
        await applyPopulate(working, this.modelName, this.populates);
      }
      const projected = applySelect(working[0], this.selectSpec);
      if (!projected) return null;
      return this.isLean ? projected : hydrateDoc(this.modelName, projected);
    }

    const col = getCollection(this.modelName);
    const normFilter = prepareFilter(this.filter);
    let matches = mingo.find<AnyObj>(col, normFilter).all();

    if (this.sortSpec) {
      matches = sortDocs(matches, this.sortSpec);
    }
    if (this.mode === 'one') {
      if (matches.length === 0) return null;
      const single = [deepClone(matches[0])];
      if (this.populates.length > 0) {
        await applyPopulate(single, this.modelName, this.populates);
      }
      const projected = applySelect(single[0], this.selectSpec);
      if (!projected) return null;
      return this.isLean ? projected : hydrateDoc(this.modelName, projected);
    }

    if (this.skipNum && this.skipNum > 0) {
      matches = matches.slice(this.skipNum);
    }
    if (this.limitNum !== undefined && this.limitNum >= 0) {
      matches = matches.slice(0, this.limitNum);
    }

    const cloned = matches.map((m) => deepClone(m));
    if (this.populates.length > 0) {
      await applyPopulate(cloned, this.modelName, this.populates);
    }
    const projected = cloned.map((d) => applySelect(d, this.selectSpec) as AnyObj);
    return this.isLean ? projected : projected.map((d) => hydrateDoc(this.modelName, d));
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

function createMemoryModel(name: string, schema: Schema, realModel: mongoose.Model<any>) {
  const uniqueIndexes: StoredModelMeta['uniqueIndexes'] = [];
  for (const [fields, opts] of schema.indexes()) {
    if ((opts as AnyObj)?.unique) {
      uniqueIndexes.push({
        fields: fields as Record<string, 1 | -1>,
        keys: Object.keys(fields as Record<string, any>),
      });
    }
  }

  modelMeta.set(name, { name, schema, realModel, uniqueIndexes });
  if (!collections.has(name)) {
    collections.set(name, []);
  }

  function MemoryModel(this: any, rawData: AnyObj = {}) {
    const prepared = materializeDoc(name, rawData, true);
    return hydrateDoc(name, prepared);
  }

  MemoryModel.modelName = name;
  MemoryModel.schema = schema;

  MemoryModel.create = async (input: AnyObj | AnyObj[], _opts?: any) => {
    const isArr = Array.isArray(input);
    const items = isArr ? input : [input];
    const created: AnyObj[] = [];

    for (const item of items) {
      const materialized = materializeDoc(name, item, true);
      checkUniqueIndexes(name, materialized);
      getCollection(name).push(materialized);
      created.push(hydrateDoc(name, materialized));
    }

    persistToDisk();
    return isArr ? created : created[0];
  };

  MemoryModel.insertMany = async (items: AnyObj[]) => {
    return MemoryModel.create(items);
  };

  MemoryModel.find = (filter: AnyObj = {}) => new PureJsQuery(name, 'many', filter);

  MemoryModel.findOne = (filter: AnyObj = {}) => new PureJsQuery(name, 'one', filter);

  MemoryModel.findById = (id: unknown) => {
    if (id === null || id === undefined || id === '') {
      return new PureJsQuery(name, 'executeUpdate', {}, async () => null);
    }
    return new PureJsQuery(name, 'one', { _id: String(id) });
  };

  MemoryModel.countDocuments = async (filter: AnyObj = {}) => {
    const col = getCollection(name);
    return mingo.find(col, prepareFilter(filter)).all().length;
  };

  MemoryModel.exists = async (filter: AnyObj = {}) => {
    const col = getCollection(name);
    const found = mingo.find<AnyObj>(col, prepareFilter(filter)).all();
    return found.length > 0 ? { _id: found[0]._id } : null;
  };

  MemoryModel.findOneAndUpdate = (
    filter: AnyObj,
    rawUpdate: AnyObj,
    options: AnyObj = {}
  ) => {
    return new PureJsQuery(name, 'executeUpdate', filter, async () => {
      const col = getCollection(name);
      const normFilter = prepareFilter(filter);
      const { modifier, setOnInsert } = splitUpdateOperators(rawUpdate);
      const matches = mingo.find<AnyObj>(col, normFilter).all();

      if (matches.length === 0) {
        if (!options?.upsert) return null;
        const seed = {
          ...extractFilterSeed(normFilter),
          ...(setOnInsert || {}),
          ...(modifier.$set || {}),
        };
        const created = materializeDoc(name, seed, true);
        const postModifiers: AnyObj = { ...modifier };
        delete postModifiers.$set;
        if (Object.keys(postModifiers).length > 0) {
          mingo.update(created, postModifiers);
        }
        checkUniqueIndexes(name, created);
        col.push(created);
        persistToDisk();
        return options?.new || options?.returnDocument === 'after' ? created : null;
      }

      const target = matches[0];
      const before = deepClone(target);
      if (schema.get('timestamps')) {
        modifier.$set = { ...(modifier.$set || {}), updatedAt: new Date() };
      }
      if (Object.keys(modifier).length > 0) {
        mingo.update(target, modifier);
      }
      const validated = materializeDoc(name, target, false);
      checkUniqueIndexes(name, validated, String(validated._id));
      const idx = col.indexOf(target);
      if (idx >= 0) col[idx] = validated;
      persistToDisk();

      const returnNew = options?.new === true || options?.returnDocument === 'after';
      return returnNew ? validated : before;
    });
  };

  MemoryModel.findByIdAndUpdate = (id: unknown, rawUpdate: AnyObj, options: AnyObj = {}) => {
    if (id === null || id === undefined || id === '') {
      return new PureJsQuery(name, 'executeUpdate', {}, async () => null);
    }
    return MemoryModel.findOneAndUpdate({ _id: String(id) }, rawUpdate, options);
  };

  MemoryModel.updateOne = async (filter: AnyObj, rawUpdate: AnyObj, options: AnyObj = {}) => {
    const col = getCollection(name);
    const normFilter = prepareFilter(filter);
    const { modifier, setOnInsert } = splitUpdateOperators(rawUpdate);
    const matches = mingo.find<AnyObj>(col, normFilter).all();

    if (matches.length === 0) {
      if (options?.upsert) {
        const seed = {
          ...extractFilterSeed(normFilter),
          ...(setOnInsert || {}),
          ...(modifier.$set || {}),
        };
        const created = materializeDoc(name, seed, true);
        const postModifiers: AnyObj = { ...modifier };
        delete postModifiers.$set;
        if (Object.keys(postModifiers).length > 0) {
          mingo.update(created, postModifiers);
        }
        checkUniqueIndexes(name, created);
        col.push(created);
        persistToDisk();
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
      }
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
    }

    const target = matches[0];
    if (schema.get('timestamps')) {
      modifier.$set = { ...(modifier.$set || {}), updatedAt: new Date() };
    }
    if (Object.keys(modifier).length > 0) {
      mingo.update(target, modifier);
    }
    const validated = materializeDoc(name, target, false);
    checkUniqueIndexes(name, validated, String(validated._id));
    const idx = col.indexOf(target);
    if (idx >= 0) col[idx] = validated;
    persistToDisk();
    return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
  };

  MemoryModel.updateMany = async (filter: AnyObj, rawUpdate: AnyObj) => {
    const col = getCollection(name);
    const normFilter = prepareFilter(filter);
    const { modifier } = splitUpdateOperators(rawUpdate);
    const matches = mingo.find<AnyObj>(col, normFilter).all();

    if (schema.get('timestamps')) {
      modifier.$set = { ...(modifier.$set || {}), updatedAt: new Date() };
    }

    for (const target of matches) {
      if (Object.keys(modifier).length > 0) {
        mingo.update(target, modifier);
      }
      const validated = materializeDoc(name, target, false);
      const idx = col.indexOf(target);
      if (idx >= 0) col[idx] = validated;
    }

    if (matches.length > 0) {
      persistToDisk();
    }
    return { matchedCount: matches.length, modifiedCount: matches.length };
  };

  MemoryModel.deleteOne = async (filter: AnyObj = {}) => {
    const col = getCollection(name);
    const matches = mingo.find<AnyObj>(col, prepareFilter(filter)).all();
    if (matches.length === 0) return { deletedCount: 0 };
    const idx = col.indexOf(matches[0]);
    if (idx >= 0) col.splice(idx, 1);
    persistToDisk();
    return { deletedCount: 1 };
  };

  MemoryModel.deleteMany = async (filter: AnyObj = {}) => {
    const col = getCollection(name);
    const normFilter = prepareFilter(filter);
    if (Object.keys(normFilter).length === 0) {
      const count = col.length;
      collections.set(name, []);
      persistToDisk();
      return { deletedCount: count };
    }
    const matches = new Set(mingo.find<AnyObj>(col, normFilter).all());
    if (matches.size === 0) return { deletedCount: 0 };
    collections.set(
      name,
      col.filter((d) => !matches.has(d))
    );
    persistToDisk();
    return { deletedCount: matches.size };
  };

  MemoryModel.findOneAndDelete = async (filter: AnyObj = {}) => {
    const col = getCollection(name);
    const matches = mingo.find<AnyObj>(col, prepareFilter(filter)).all();
    if (matches.length === 0) return null;
    const removed = matches[0];
    const idx = col.indexOf(removed);
    if (idx >= 0) col.splice(idx, 1);
    persistToDisk();
    return hydrateDoc(name, removed);
  };

  MemoryModel.findByIdAndDelete = async (id: unknown) => {
    if (!id) return null;
    return MemoryModel.findOneAndDelete({ _id: String(id) });
  };

  MemoryModel.aggregate = async (pipeline: AnyObj[]) => {
    const col = getCollection(name);
    const normPipeline = normalizeValue(pipeline) as AnyObj[];
    return mingo.aggregate(col, normPipeline);
  };

  MemoryModel.distinct = async (field: string, filter: AnyObj = {}) => {
    const col = getCollection(name);
    const matches = mingo.find<AnyObj>(col, prepareFilter(filter)).all();
    const seen = new Set<string>();
    const out: any[] = [];
    for (const m of matches) {
      const v = getByPath(m, field);
      const key = JSON.stringify(v);
      if (v !== undefined && !seen.has(key)) {
        seen.add(key);
        out.push(v);
      }
    }
    return out;
  };

  return MemoryModel;
}

export function installPureJsMongooseIfConfigured(): boolean {
  if (!shouldUsePureJsDb()) {
    return false;
  }
  if (installed) {
    return true;
  }
  installed = true;

  const origModel = mongoose.model.bind(mongoose) as any;

  (mongoose as any).model = function patchedModel(name: string, schema?: Schema, collection?: string) {
    if (!schema) {
      return memoryModels.get(name) || origModel(name);
    }
    if (memoryModels.has(name)) {
      return memoryModels.get(name);
    }
    const realModel = origModel(name, schema, collection);
    const memModel = createMemoryModel(name, schema, realModel);
    memoryModels.set(name, memModel);
    (mongoose.models as AnyObj)[name] = memModel;
    return memModel;
  };

  return true;
}

installPureJsMongooseIfConfigured();
