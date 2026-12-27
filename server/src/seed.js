import { initDatabase, seedIfEmpty, getDb } from './db.js';

async function main() {
  await initDatabase();
  const res = await seedIfEmpty(getDb(), { force: true });
  console.log('[seed] Completed:', res);
  process.exit(0);
}

main().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
