// Represents a password row as stored in PostgreSQL
export interface VaultRow {
  id: number;
  user_id: number;
  site_name: string;
  username: string | null;
  encrypted_password: string;
  site_url: string | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

// What the list endpoint returns — NEVER includes encrypted_password
export interface VaultListItem {
  id: number;
  site_name: string;
  username: string | null;
  site_url: string | null;
  created_at: Date;
  updated_at: Date;
}

// Data required to create a new vault entry
export interface CreateVaultInput {
  site_name: string;
  username?: string;
  password: string; // plaintext — will be encrypted before storage
  site_url?: string;
  notes?: string;
}

// Data allowed when updating a vault entry
export interface UpdateVaultInput {
  site_name?: string;
  username?: string;
  password?: string; // plaintext — will be re-encrypted if provided
  site_url?: string;
  notes?: string;
}
