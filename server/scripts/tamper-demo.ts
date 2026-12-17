import 'dotenv/config';
import { openDatabase } from '../config/db.ts';
import { loadConfig } from '../config/env.ts';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run tamper demo in NODE_ENV=production.');
  process.exit(1);
}

const config = loadConfig();
const db = openDatabase(config.dbPath);

try {
  const flatArg = process.argv[2];
  const flat = flatArg
    ? (db.prepare('SELECT id, title FROM flats WHERE id = ?').get(flatArg) as
        | { id: string; title: string }
        | undefined)
    : (db
        .prepare('SELECT id, title FROM flats ORDER BY updated_at DESC LIMIT 1')
        .get() as { id: string; title: string } | undefined);

  if (!flat) {
    console.error('No flat found in database. Run `npm run seed` first.');
    process.exit(1);
  }

  const targetEntry = db
    .prepare(
      `SELECT id, seq, type, payload_json
       FROM ledger_entries
       WHERE flat_id = ? AND type = 'ITEM_RECORDED'
       ORDER BY seq ASC
       LIMIT 1`,
    )
    .get(flat.id) as { id: string; seq: number; type: string; payload_json: string } | undefined;

  const fallbackEntry =
    targetEntry ??
    (db
      .prepare('SELECT id, seq, type, payload_json FROM ledger_entries WHERE flat_id = ? ORDER BY seq ASC LIMIT 1')
      .get(flat.id) as { id: string; seq: number; type: string; payload_json: string } | undefined);

  if (!fallbackEntry) {
    console.error(`Flat ${flat.id} has no ledger entries to tamper.`);
    process.exit(1);
  }

  const parsed = JSON.parse(fallbackEntry.payload_json) as Record<string, unknown>;
  const mutatedPayload = {
    ...parsed,
    notes: typeof parsed.notes === 'string' ? `${parsed.notes} [tampered]` : '[tampered]',
    condition: typeof parsed.condition === 'number' ? (parsed.condition === 1 ? 2 : 1) : parsed.condition,
  };

  db.exec('DROP TRIGGER IF EXISTS prevent_ledger_update;');
  db.prepare('UPDATE ledger_entries SET payload_json = ? WHERE id = ?').run(
    JSON.stringify(mutatedPayload),
    fallbackEntry.id,
  );
  db.exec(`
    CREATE TRIGGER prevent_ledger_update
    BEFORE UPDATE ON ledger_entries
    BEGIN
      SELECT RAISE(ABORT, 'ledger_entries are append-only and cannot be updated');
    END;
  `);

  console.log(`Simulated tampering applied to flat "${flat.title}" (${flat.id})`);
  console.log(`Mutated entry seq #${fallbackEntry.seq} (${fallbackEntry.type}).`);
  console.log('Open /flats/<id>/ledger or /verify/<shareToken> to observe verification fail at this sequence.');
} finally {
  db.close();
}
