import { pool } from '../shared/db/pool';
import { getLastMigration, removeMigration } from './migration-tracker';

// Import all migrations (for down functions)
import * as migration001 from './migrations/001_create_users_table';
import * as migration002 from './migrations/002_create_notes_table';
import * as migration003 from './migrations/003_create_passwords_table';
import * as migration029 from './migrations/029_better_auth_tables';

const migrations: Record<string, any> = {
  [migration001.name]: migration001,
  [migration029.name]: migration029,
  //[migration002.name]: migration002,
  //[migration003.name]: migration003,
};

async function rollback() {
  try {
    console.log('⏪ Rolling back last migration...\n');

    const lastMigration = await getLastMigration(pool);

    if (!lastMigration) {
      console.log('ℹ️  No migrations to rollback');
      process.exit(0);
    }

    console.log(`📌 Last migration: ${lastMigration}`);

    const migration = migrations[lastMigration];

    if (!migration) {
      throw new Error(`Migration ${lastMigration} not found in code`);
    }

    console.log(`▶️  Rolling back ${lastMigration}...`);
    await migration.down(pool);
    await removeMigration(pool, lastMigration);

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('✅ Rollback complete!');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    process.exit(0);
  } catch (error) {
    console.error('\n❌ Rollback failed:', error);
    process.exit(1);
  }
}

rollback();