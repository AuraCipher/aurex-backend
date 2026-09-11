import { pool } from '../shared/db/pool';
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
import * as migration015 from './migrations/015_create_vaults_table';
import * as migration016 from './migrations/016_create_folders_table';
import * as migration017 from './migrations/017_create_categories_table';
import * as migration018 from './migrations/018_add_vault_id_to_passwords';
import * as migration019 from './migrations/019_add_folder_category_to_notes';
import * as migration020 from './migrations/020_add_copy_source_to_notes';
import * as migration021 from './migrations/021_add_copy_source_to_passwords';
import * as migration022 from './migrations/022_add_is_admin_to_users';
import * as migration023 from './migrations/023_voice_speechbrain_schema';
import * as migration024 from './migrations/024_add_calibration_embedding_bytes';
import * as migration025 from './migrations/025_add_voice_threshold';
import * as migration026 from './migrations/026_db_cleanup';
import * as migration027 from './migrations/027_update_voice_threshold_to_65';
import * as migration028 from './migrations/028_service_auth_nonces';
import * as migration029 from './migrations/029_better_auth_tables';
import * as migration030 from './migrations/030_registration_security';
import * as migration031 from './migrations/031_registration_sessions';
import * as migration032 from './migrations/032_phone_unique_for_verified';
import * as migration033 from './migrations/033_device_memory_security';
import * as migration034 from './migrations/034_device_fp';
import * as migration035 from './migrations/035_DeviceSessionLinks';
import * as migration036 from './migrations/036_recovery_tokens';
import * as migration037 from './migrations/037_admin_step_ups';
import * as migration038 from './migrations/038_username_case_insensitive_unique';
import * as migration039 from './migrations/039_phase_d_risk_scoring';
import * as migration040 from './migrations/040_phone_intelligence_cache';
import * as migration041 from './migrations/041_user_activity_log';
import * as migration042 from './migrations/042_voice_note_columns';
import * as mergedSchema from './migrations/B_migration/migrations_001_to_025';

// Define the name for the merged migration to match the production logic
const mergedMigration = {
  name: 'migrations_001_to_025',
  up: mergedSchema.up
};

// Check for production migration mode
const isProduction = process.env.AUREX_MIGRATION_MODE === 'production';

// List of migrations in order
const migrations = isProduction
  ? [
      // Fresh install: one merged schema file then 026+
      mergedMigration,
      migration026,
      migration027,
      migration028,
      migration029,
      migration030,
      migration031,
      migration032,
      migration033,
      migration034,
      migration035,
      migration036,
      migration037,
      migration038,
      migration039,
      migration040,
      migration041,
      migration042,
    ]
  : [
      // Dev/existing install: all individual files then 026+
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
      migration015,
      migration016,
      migration017,
      migration018,
      migration019,
      migration020,
      migration021,
      migration022,
      migration023,
      migration024,
      migration025,
      migration026,
      migration027,
      migration028,
      migration029,
      migration030,
      migration031,
      migration032,
      migration033,
      migration034,
      migration035,
      migration036,
      migration037,
      migration038,
      migration039,
      migration040,
      migration041,
      migration042,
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