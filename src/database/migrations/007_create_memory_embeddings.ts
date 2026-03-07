import { Pool } from 'pg';

export const name = '007_create_memory_embeddings';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating memory_embeddings table...');

  // Check if pgvector extension is available in this PostgreSQL installation
  const extensionCheck = await pool.query(`
    SELECT name FROM pg_available_extensions WHERE name = 'vector'
  `);
  const pgvectorAvailable = extensionCheck.rows.length > 0;

  if (pgvectorAvailable) {
    // Enable pgvector — needed for the vector column type and similarity operators
    await pool.query(`CREATE EXTENSION IF NOT EXISTS vector`);
    console.log('  ✅ pgvector extension enabled');
  } else {
    console.log('  ⚠️  pgvector NOT installed — table will be created without embedding column.');
    console.log('     To install pgvector later:');
    console.log('     1. Install: sudo apt install postgresql-16-pgvector  (or your PG version)');
    console.log('     2. Then run: CREATE EXTENSION vector;');
    console.log('     3. Then run: ALTER TABLE memory_embeddings ADD COLUMN embedding vector(384);');
    console.log('     4. Then run: CREATE INDEX idx_memory_embeddings_hnsw ON memory_embeddings');
    console.log('        USING hnsw (embedding vector_cosine_ops);');
  }

  // Semantic memory — stores text chunks and their vector embeddings.
  // source_type tells us where the text came from (message, note, idea, memory_fact).
  // source_id links back to the original row so we can look up full context.
  // embedding is nullable so the table works even without pgvector installed.
  if (pgvectorAvailable) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS memory_embeddings (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source_type VARCHAR(50) NOT NULL,
        source_id INTEGER,
        content TEXT NOT NULL,
        embedding vector(384),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);
  } else {
    // Without pgvector: create table without vector column — can be added later
    await pool.query(`
      CREATE TABLE IF NOT EXISTS memory_embeddings (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source_type VARCHAR(50) NOT NULL,
        source_id INTEGER,
        content TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);
  }

  // Fast lookup by user for retrieving all embeddings to search
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_memory_embeddings_user_id
    ON memory_embeddings(user_id)
  `);

  // HNSW index for fast approximate nearest-neighbor search — only if pgvector is available
  if (pgvectorAvailable) {
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_memory_embeddings_hnsw
      ON memory_embeddings USING hnsw (embedding vector_cosine_ops)
    `);
    console.log('  ✅ HNSW vector index created');
  }

  console.log('✅ Memory embeddings table created with indexes');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping memory_embeddings table...');
  await pool.query(`DROP TABLE IF EXISTS memory_embeddings CASCADE`);
  console.log('✅ Memory embeddings table dropped');
}
