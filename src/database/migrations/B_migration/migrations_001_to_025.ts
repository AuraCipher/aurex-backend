/**
 * AUREX — PRODUCTION SCHEMA v1.0 (migrations 001–025 merged)
 *
 * This file is the canonical merged schema for production deployment.
 * It represents the clean, correct database design as of migration 025.
 *
 * BACKUP NOTE: The original individual migration files (001–025) are
 * preserved untouched in the parent migrations/ folder as permanent backup.
 * Do NOT delete them. Do NOT modify them.
 *
 * FUTURE MERGES: When migrations 026–050 accumulate, create:
 *   B_migration/migrations_026_to_050.ts
 * following the same pattern.
 *
 * ENGINE: WeSpeaker ResNet221 (256-dim float32 embeddings stored as BYTEA)
 */

import { Pool } from 'pg';

export async function up(pool: Pool): Promise<void> {
  console.log('📦 Aurex production schema v1.0 — applying...');

  // 1. Extensions
  await pool.query(`
    DO $$ BEGIN
      CREATE EXTENSION IF NOT EXISTS vector;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pgvector not available, skipping. memory_embeddings will lack embedding column.';
    END $$;
  `);

  // 2. Users table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id                              SERIAL PRIMARY KEY,
      first_name                      VARCHAR(100),
      last_name                       VARCHAR(100),
      username                        VARCHAR(50) UNIQUE NOT NULL,
      email                           VARCHAR(255) UNIQUE NOT NULL,
      password_hash                   VARCHAR(255) NOT NULL,
      date_of_birth                   DATE,
      phone_number                    VARCHAR(20),

      -- Account status
      is_active                       BOOLEAN DEFAULT true,
      is_verified                     BOOLEAN DEFAULT false,
      is_admin                        BOOLEAN DEFAULT false,

      -- Session status
      is_online                       BOOLEAN DEFAULT false,
      last_seen_at                    TIMESTAMPTZ,

      -- Onboarding
      first_login_completed           BOOLEAN DEFAULT FALSE,

      -- Timestamps
      last_login_at                   TIMESTAMPTZ,
      created_at                      TIMESTAMPTZ DEFAULT NOW(),
      updated_at                      TIMESTAMPTZ DEFAULT NOW(),

      -- Voice auth — registration state
      voice_registered                BOOLEAN DEFAULT FALSE,
      voice_registered_at             TIMESTAMPTZ,
      voice_lock_enabled              BOOLEAN NOT NULL DEFAULT FALSE,
      voice_registration_device       TEXT,
      voice_language                  VARCHAR(10) DEFAULT 'en',

      -- Voice auth — passphrase
      voice_passphrase                TEXT,

      -- Voice auth — embeddings
      voice_embedding_bytes           BYTEA,

      -- Temporary embedding during 4-step registration
      voice_calibration_embedding_bytes BYTEA,

      -- Sample counters
      voice_calibration_samples       INTEGER DEFAULT 0,
      voice_passphrase_samples        INTEGER DEFAULT 0,

      -- Per-user adaptive similarity threshold
      voice_threshold                 FLOAT DEFAULT 0.65
    );

    CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
  `);

  // 3. Notes table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notes (
      id          SERIAL PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title       VARCHAR(255) NOT NULL,
      content     TEXT,
      tags        TEXT[] DEFAULT '{}',
      is_pinned   BOOLEAN DEFAULT false,
      folder      VARCHAR(100) DEFAULT 'General',
      category    VARCHAR(100) DEFAULT 'Note',
      copied_from INTEGER REFERENCES notes(id) ON DELETE SET NULL,
      deleted_at  TIMESTAMPTZ DEFAULT NULL,
      created_at  TIMESTAMPTZ DEFAULT NOW(),
      updated_at  TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_notes_user_id ON notes(user_id);
    CREATE INDEX IF NOT EXISTS idx_notes_active ON notes(user_id) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_notes_search ON notes
      USING gin(to_tsvector('english', coalesce(title,'') || ' ' || coalesce(content,'')));
  `);

  // 4. Conversations table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversations (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title      VARCHAR(500),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);
  `);

  // 5. Messages table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id              SERIAL PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role            VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content         TEXT NOT NULL,
      tool_used       VARCHAR(100),
      created_at      TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
      ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id);
  `);

  // 6. User_memory table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_memory (
      id                SERIAL PRIMARY KEY,
      user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category          VARCHAR(100) NOT NULL,
      key               VARCHAR(200) NOT NULL,
      value             TEXT NOT NULL,
      confidence        FLOAT DEFAULT 1.0,
      source            VARCHAR(100),
      last_confirmed_at TIMESTAMPTZ DEFAULT NOW(),
      created_at        TIMESTAMPTZ DEFAULT NOW(),
      updated_at        TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (user_id, key)
    );
    CREATE INDEX IF NOT EXISTS idx_user_memory_user_category
      ON user_memory(user_id, category);
  `);

  // 7. Memory_embeddings table
  await pool.query(`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
        CREATE TABLE IF NOT EXISTS memory_embeddings (
          id           SERIAL PRIMARY KEY,
          user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          source_type  VARCHAR(50) NOT NULL,
          source_id    INTEGER,
          content      TEXT NOT NULL,
          embedding    vector(384),
          created_at   TIMESTAMPTZ DEFAULT NOW()
        );
      ELSE
        CREATE TABLE IF NOT EXISTS memory_embeddings (
          id           SERIAL PRIMARY KEY,
          user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          source_type  VARCHAR(50) NOT NULL,
          source_id    INTEGER,
          content      TEXT NOT NULL,
          created_at   TIMESTAMPTZ DEFAULT NOW()
        );
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS idx_memory_embeddings_user_id
      ON memory_embeddings(user_id);
  `);

  // 8. App_sessions table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_sessions (
      id             SERIAL PRIMARY KEY,
      user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opened_at      TIMESTAMPTZ DEFAULT NOW(),
      voice_verified BOOLEAN DEFAULT FALSE,
      voice_score    FLOAT,
      device_info    TEXT,
      ip_address     TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_app_sessions_user_id ON app_sessions(user_id);
  `);

  // 9. Vaults table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vaults (
      id                  SERIAL PRIMARY KEY,
      user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name                VARCHAR(255) NOT NULL,
      description         TEXT,
      master_username     VARCHAR(255),
      master_password_hash VARCHAR(255),
      color               VARCHAR(20) DEFAULT '#6C63FF',
      icon                VARCHAR(50) DEFAULT 'lock',
      created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_vaults_user_id ON vaults(user_id);
  `);

  // 10. Passwords table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS passwords (
      id                    SERIAL PRIMARY KEY,
      user_id               INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vault_id              INTEGER REFERENCES vaults(id) ON DELETE SET NULL,
      site_name             VARCHAR(255) NOT NULL,

      -- VAULT identity field
      vault_username        VARCHAR(255),

      -- Credential fields
      username              VARCHAR(255),
      vault_email           VARCHAR(255),

      encrypted_password    TEXT NOT NULL,
      confirm_password_hash VARCHAR(255),

      site_url              VARCHAR(2048),
      folder                VARCHAR(255) DEFAULT 'Uncategorized',
      category              VARCHAR(255) DEFAULT 'Login',
      notes                 TEXT,
      copied_from           INTEGER REFERENCES passwords(id) ON DELETE SET NULL,
      created_at            TIMESTAMPTZ DEFAULT NOW(),
      updated_at            TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_passwords_user_id ON passwords(user_id);
    CREATE INDEX IF NOT EXISTS idx_passwords_site_name ON passwords(user_id, site_name);
    CREATE INDEX IF NOT EXISTS idx_passwords_vault_id ON passwords(vault_id);
  `);

  // 11. Vault_folders table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vault_folders (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vault_id   INTEGER REFERENCES vaults(id) ON DELETE CASCADE,
      name       VARCHAR(100) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // 12. Vault_categories table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vault_categories (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vault_id   INTEGER REFERENCES vaults(id) ON DELETE CASCADE,
      name       VARCHAR(100) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // 13. Voice_registrations table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS voice_registrations (
      id                  SERIAL PRIMARY KEY,
      user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      registered_at       TIMESTAMPTZ DEFAULT NOW(),
      device_info         TEXT,
      sample_duration_ms  INTEGER,
      passphrase_used     TEXT,
      status              TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending','processing','completed','failed')),
      failure_reason      TEXT,
      engine              VARCHAR(50) DEFAULT 'wespeaker-resnet221',
      calibration_samples INTEGER DEFAULT 0,
      passphrase_samples  INTEGER DEFAULT 0,
      language            VARCHAR(10) DEFAULT 'en',
      created_at          TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_voice_registrations_user_id
      ON voice_registrations(user_id);
  `);

  // 14. Voice_attempts table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS voice_attempts (
      id               SERIAL PRIMARY KEY,
      user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      success          BOOLEAN NOT NULL DEFAULT FALSE,
      voice_score      DECIMAL(5,4),
      passphrase_score DECIMAL(5,4),
      transcription    TEXT,
      ip_address       VARCHAR(45)
    );
    CREATE INDEX IF NOT EXISTS idx_voice_attempts_user_id ON voice_attempts(user_id);
  `);

  console.log('✅ Aurex production schema v1.0 complete');
}
