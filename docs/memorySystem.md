Memory System Migrations — Complete Build Summary
Files Created/Modified
File	Action
004_create_conversations.ts	Created — conversations table + user_id index
005_create_messages.ts	Created — messages table + composite index + role CHECK constraint
006_create_user_memory.ts	Created — user_memory table + UNIQUE(user_id, key) + category index
007_create_memory_embeddings.ts	Created — memory_embeddings table, pgvector-aware (graceful fallback)
migrate.ts	Modified — registered all 4 new migrations
Tables Created
Table	Purpose	Key Design Decisions
conversations	Chat sessions	FK to users with ON DELETE CASCADE
messages	Individual messages	role CHECK ('user','assistant','system'), composite index on (conversation_id, created_at) for ordered history
user_memory	Procedural memory (facts about user)	UNIQUE(user_id, key) prevents duplicates, confidence float for inference quality
memory_embeddings	Semantic memory (vector search)	Created without embedding column (pgvector not installed), with clear upgrade instructions printed at migration time
Verification Results
4/4 tables exist: conversations, messages, user_memory, memory_embeddings

10 indexes confirmed:

conversations: pkey, idx_conversations_user_id
messages: pkey, idx_messages_conversation_created, idx_messages_user_id
user_memory: pkey, idx_user_memory_user_category, user_memory_user_id_key_key (unique constraint)
memory_embeddings: pkey, idx_memory_embeddings_user_id
Test insert/query passed — current_project = "MOLT - personal AI assistant" stored and retrieved for user_id=5 with confidence: 1, source: "user_stated".

pgvector Note
pgvector is not currently installed. When you install it later, the migration printed the exact 4 SQL commands needed to add the vector(384) column and HNSW index. The table works fine without it in the meantime — content is stored as plain text and can be searched with ILIKE until embeddings are ready.