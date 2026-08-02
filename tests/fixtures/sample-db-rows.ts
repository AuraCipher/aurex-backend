/**
 * Factory functions for creating sample database rows used in tests.
 */

export interface SampleUser {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  first_login_completed: boolean;
  voice_registered: boolean;
  voice_lock_enabled: boolean;
  is_admin: boolean;
  is_verified: boolean;
  date_of_birth: string | null;
  phone_number: string | null;
  created_at: Date;
  updated_at: Date;
  voice_threshold: number;
  voice_embedding_bytes?: Buffer | null;
  voice_passphrase?: string | null;
  voice_calibration_embedding_bytes?: Buffer | null;
  voice_calibration_samples?: number | null;
  voice_language?: string | null;
}

export function createSampleUser(overrides: Partial<SampleUser> = {}): SampleUser {
  return {
    id: 1,
    username: "testuser",
    email: "test@example.com",
    password_hash: "$2a$12$hashedpasswordmockvalue",
    first_name: "Test",
    last_name: "User",
    first_login_completed: true,
    voice_registered: false,
    voice_lock_enabled: false,
    is_admin: false,
    is_verified: true,
    date_of_birth: "2000-01-01",
    phone_number: "+1234567890",
    created_at: new Date("2025-01-01"),
    updated_at: new Date("2025-01-01"),
    voice_threshold: 0.65,
    voice_embedding_bytes: null,
    voice_passphrase: null,
    voice_calibration_embedding_bytes: null,
    voice_calibration_samples: null,
    voice_language: null,
    ...overrides,
  };
}

export function createAdminUser(overrides: Partial<SampleUser> = {}): SampleUser {
  return createSampleUser({
    id: 2,
    username: "admin",
    email: "admin@example.com",
    is_admin: true,
    ...overrides,
  });
}

export function createUnregisteredVoiceUser(overrides: Partial<SampleUser> = {}): SampleUser {
  return createSampleUser({
    voice_registered: false,
    voice_embedding_bytes: null,
    voice_passphrase: null,
    ...overrides,
  });
}

export function createVoiceRegisteredUser(overrides: Partial<SampleUser> = {}): SampleUser {
  return createSampleUser({
    id: 3,
    username: "voiceuser",
    email: "voice@example.com",
    voice_registered: true,
    voice_embedding_bytes: Buffer.from("base64encodedembeddingdata"),
    voice_passphrase: "my secret passphrase",
    voice_threshold: 0.65,
    ...overrides,
  });
}

export interface SampleNote {
  id: number;
  user_id: number;
  title: string;
  content: string | null;
  tags: string[];
  is_pinned: boolean;
  folder: string;
  category: string;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export function createSampleNote(overrides: Partial<SampleNote> = {}): SampleNote {
  return {
    id: 1,
    user_id: 1,
    title: "Test Note",
    content: "This is a test note content",
    tags: ["test", "sample"],
    is_pinned: false,
    folder: "General",
    category: "Note",
    deleted_at: null,
    created_at: new Date("2025-01-01"),
    updated_at: new Date("2025-01-01"),
    ...overrides,
  };
}

export interface SampleVaultEntry {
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

export function createSampleVaultEntry(overrides: Partial<SampleVaultEntry> = {}): SampleVaultEntry {
  return {
    id: 1,
    user_id: 1,
    site_name: "example.com",
    username: "johndoe",
    vault_username: "john_va",
    vault_email: "john@example.com",
    encrypted_password: "iv:authtag:ciphertext",
    confirm_password_hash: "bcrypt_hash",
    site_url: "https://example.com",
    folder: "Social",
    category: "Login",
    notes: "My account",
    vault_id: 1,
    created_at: new Date("2025-01-01"),
    updated_at: new Date("2025-01-01"),
    ...overrides,
  };
}

export interface SampleConversation {
  id: number;
  user_id: number;
  title: string;
  created_at: Date;
  updated_at: Date;
}

export function createSampleConversation(overrides: Partial<SampleConversation> = {}): SampleConversation {
  return {
    id: 1,
    user_id: 1,
    title: "Test Conversation",
    created_at: new Date("2025-01-01"),
    updated_at: new Date("2025-01-01"),
    ...overrides,
  };
}

export interface SampleMessage {
  id: number;
  conversation_id: number;
  user_id: number;
  role: "user" | "assistant";
  content: string;
  tool_used: string | null;
  created_at: Date;
}

export function createSampleMessage(overrides: Partial<SampleMessage> = {}): SampleMessage {
  return {
    id: 1,
    conversation_id: 1,
    user_id: 1,
    role: "user",
    content: "Hello world",
    tool_used: null,
    created_at: new Date("2025-01-01"),
    ...overrides,
  };
}

export interface SampleVaultContainer {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  master_username: string | null;
  master_password_hash: string | null;
  color: string;
  icon: string;
  created_at: Date;
  updated_at: Date;
}

export function createSampleVaultContainer(overrides: Partial<SampleVaultContainer> = {}): SampleVaultContainer {
  return {
    id: 1,
    user_id: 1,
    name: "My Vault",
    description: "Personal passwords",
    master_username: "master",
    master_password_hash: null,
    color: "#6C63FF",
    icon: "lock",
    created_at: new Date("2025-01-01"),
    updated_at: new Date("2025-01-01"),
    ...overrides,
  };
}

export interface SampleVoiceAttempt {
  id: number;
  user_id: number;
  success: boolean;
  voice_score: number;
  passphrase_score: number;
  transcription: string;
  attempted_at: Date;
  ip_address: string | null;
}

export function createSampleVoiceAttempt(overrides: Partial<SampleVoiceAttempt> = {}): SampleVoiceAttempt {
  return {
    id: 1,
    user_id: 1,
    success: true,
    voice_score: 0.85,
    passphrase_score: 0.92,
    transcription: "my voice passphrase",
    attempted_at: new Date("2025-01-01"),
    ip_address: "192.168.1.1",
    ...overrides,
  };
}
