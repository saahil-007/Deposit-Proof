import 'dotenv/config';
import { connectMongoDatabase } from '../config/db.ts';
import { loadConfig } from '../config/env.ts';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run tamper demo in NODE_ENV=production.');
  process.exit(1);
}

async function main() {
  const config = loadConfig();
  if (!config.mongoUri) {
    console.error('MONGODB_URI is required to run tamper demo.');
    process.exit(1);
  }

  const db = await connectMongoDatabase(config);
  try {
    const flatArg = process.argv[2];
    const flat = flatArg
      ? await db.flats.findOne({ _id: flatArg })
      : (await db.flats.findMany({}, { sort: { updatedAt: -1 }, limit: 1 }))[0];

    if (!flat) {
      console.error('No flat found in MongoDB. Run `npm run seed` first.');
      process.exit(1);
    }

    const candidates = await db.ledgerEntries.findMany(
      { flatId: flat._id, type: 'ITEM_RECORDED' },
      { sort: { seq: 1 }, limit: 1 },
    );
    const targetEntry =
      candidates[0] ??
      (await db.ledgerEntries.findMany({ flatId: flat._id }, { sort: { seq: 1 }, limit: 1 }))[0];

    if (!targetEntry) {
      console.error(`Flat ${flat._id} has no ledger entries to tamper.`);
      process.exit(1);
    }

    const mutatedPayload = {
      ...targetEntry.payload,
      notes:
        typeof targetEntry.payload.notes === 'string'
          ? `${targetEntry.payload.notes} [tampered]`
          : '[tampered]',
      condition:
        typeof targetEntry.payload.condition === 'number'
          ? targetEntry.payload.condition === 1
            ? 2
            : 1
          : targetEntry.payload.condition,
    };

    await db.ledgerEntries.updateOne(
      { _id: targetEntry._id },
      { $set: { payload: mutatedPayload } },
    );

    console.log(`Simulated tampering applied to flat "${flat.title}" (${flat._id})`);
    console.log(`Mutated entry seq #${targetEntry.seq} (${targetEntry.type}) in MongoDB.`);
    console.log('Open /flats/<id>/ledger or /verify/<shareToken> to observe verification fail.');
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('Tamper demo failed:', err);
  process.exit(1);
});
