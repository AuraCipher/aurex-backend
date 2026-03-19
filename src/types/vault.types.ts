// Represents a password row as stored in PostgreSQL
export interface VaultRow {
  id: number;
  user_id: number;
  site_name: string;
  username: string | null;
  vault_username: string | null;
  vault_email: string | null;
  encrypted_password: string;
  confirm_password_hash: string | null;
  site_url: string | null;
  folder: string;
  category: string;
  notes: string | null;
  vault_id: number | null;
  created_at: Date;
  updated_at: Date;
}

// What the list endpoint returns — NEVER includes encrypted_password
export interface VaultListItem {
  id: number;
  site_name: string;
  username: string | null;
  vault_username: string | null;
  vault_email: string | null;
  site_url: string | null;
  folder: string;
  category: string;
  vault_id: number | null;
  created_at: Date;
  updated_at: Date;
}

// Data required to create a new vault entry
export interface CreateVaultInput {
  site_name: string;
  username?: string;
  vault_username?: string;
  vault_email?: string;
  password: string; // plaintext — will be encrypted before storage
  confirm_password?: string;
  site_url?: string;
  folder?: string;
  category?: string;
  notes?: string;
  vault_id?: number;
}

// Data allowed when updating a vault entry
export interface UpdateVaultInput {
  site_name?: string;
  username?: string;
  vault_username?: string;
  vault_email?: string;
  password?: string; // plaintext — will be re-encrypted if provided
  confirm_password?: string;
  site_url?: string;
  folder?: string;
  category?: string;
  notes?: string;
  vault_id?: number;
}
