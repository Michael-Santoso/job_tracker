-- 007_resume_notes_events.sql

-- Add resume storage to user preferences
ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS resume_text TEXT;

-- Ensure notes has updated_at (may already exist)
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
