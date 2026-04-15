CREATE TABLE research_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id      UUID REFERENCES job_applications(id) ON DELETE CASCADE,  -- NULL = general (untagged)
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL,
  source      TEXT NOT NULL DEFAULT 'llm',   -- 'llm' | 'web' | 'both'
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_research_messages_user  ON research_messages(user_id);
CREATE INDEX idx_research_messages_job   ON research_messages(job_id);

ALTER TABLE research_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own research messages"
  ON research_messages FOR ALL
  USING (auth.uid() = user_id);
