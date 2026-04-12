import { Pool } from 'pg';

export const name = '027_update_voice_threshold_to_65';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 027: Updating voice_threshold default to 0.65...');

  // 1. Update the column default for future users
  await pool.query(`
    ALTER TABLE users
      ALTER COLUMN voice_threshold SET DEFAULT 0.65
  `);

  // 2. Update existing users who are using the old default (0.72)
  await pool.query(`
    UPDATE users
    SET voice_threshold = 0.65
    WHERE voice_threshold = 0.72
  `);

  console.log('Migration 027: voice_threshold updated to 0.65');
}

export async function down(pool: Pool): Promise<void> {
  // Revert default to 0.72
  await pool.query(`
    ALTER TABLE users
      ALTER COLUMN voice_threshold SET DEFAULT 0.72
  `);

  // Revert users who are at 0.65 back to 0.72 (assuming they were updated by this migration)
  await pool.query(`
    UPDATE users
    SET voice_threshold = 0.72
    WHERE voice_threshold = 0.65
  `);
}
