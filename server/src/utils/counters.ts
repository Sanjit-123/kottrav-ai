import { ClientSession, Model } from 'mongoose';

export async function generateSequenceCode(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: Model<any>,
  organizationId: string,
  prefix: string,
  fieldName: string,
  session?: ClientSession | null
): Promise<string> {
  const countQ = model.countDocuments({ organizationId });
  if (session) countQ.session(session);
  const count = await countQ;
  let seq = count + 1;

  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
    const existsQ = model.exists({ organizationId, [fieldName]: candidate });
    if (session) existsQ.session(session);
    const exists = await existsQ;
    if (!exists) {
      return candidate;
    }
    seq += 1;
  }

  return `${prefix}-${Date.now().toString().slice(-6)}`;
}
