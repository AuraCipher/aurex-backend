import { pool } from '../config/database';
import {
  createMigrationTable,
  isMigrationExecuted,
  recordMigration,
} from './migration-tracker';

// Import all migrations
import * as migration001 from './migrations/001_create_users_table';
import * as migration002 from './migrations/002_create_notes_table';
import * as migration003 from './migrations/003_create_passwords_table';
import * as migration004 from './migrations/004_create_conversations';
import * as migration005 from './migrations/005_create_messages';
import * as migration006 from './migrations/006_create_user_memory';
import * as migration007 from './migrations/007_create_memory_embeddings';
import * as migration008 from './migrations/008_voice_registration';
import * as migration009 from './migrations/009_app_sessions';
import * as migration010 from './migrations/010_voice_embedding_bytes';
import * as migration011 from './migrations/011_add_profile_fields_to_users';
import * as migration012 from './migrations/012_update_passwords_table';
import * as migration013 from './migrations/013_add_voice_lock_enabled';
import * as migration014 from './migrations/014_create_voice_attempts';

// List of migrations in order
const migrations = [
  migration001,
  migration002,
  migration003,
  migration004,
  migration005,
  migration006,
  migration007,
  migration008,
  migration009,
  migration010,
  migration011,
  migration012,
  migration013,
  migration014,
];

async function runMigrations() {
  try {
    console.log('🚀 Starting database migrations...\n');

    // Create migrations tracking table
    await createMigrationTable(pool);

    let ranCount = 0;
    let skippedCount = 0;

    // Run each migration
    for (const migration of migrations) {
      const alreadyRan = await isMigrationExecuted(pool, migration.name);

      if (alreadyRan) {
        console.log(`⏭️  Skipping ${migration.name} (already executed)`);
        skippedCount++;
        continue;
      }

      console.log(`▶️  Running ${migration.name}...`);
      await migration.up(pool);
      await recordMigration(pool, migration.name);
      ranCount++;
      console.log('');
    }

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`🎉 Migration complete!`);
    console.log(`   Ran: ${ranCount} migrations`);
    console.log(`   Skipped: ${skippedCount} migrations`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    process.exit(0);
  } catch (error) {
    console.error('\n❌ Migration failed:', error);
    process.exit(1);
  }
}

// Run migrations
runMigrations();