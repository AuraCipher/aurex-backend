// Represents a note row as stored in PostgreSQL
export interface NoteRow {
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

// Data required to insert a new note
export interface CreateNoteInput {
  title: string;
  content?: string;
  tags?: string[];
  folder?: string;
  category?: string;
}

// Data allowed when updating a note
export interface UpdateNoteInput {
  title?: string;
  content?: string;
  tags?: string[];
  is_pinned?: boolean;
  folder?: string;
  category?: string;
}
