-- Job status history: records every status change for a job application
CREATE TABLE job_status_history (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id      UUID NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_status TEXT,           -- NULL means the job was just created
  to_status   TEXT NOT NULL,
  changed_at  TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_status_history_user ON job_status_history(user_id);
CREATE INDEX idx_status_history_job  ON job_status_history(job_id);

ALTER TABLE job_status_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own status history"
  ON job_status_history FOR ALL
  USING (auth.uid() = user_id);

-- Backfill existing jobs: treat their current status as the initial state
INSERT INTO job_status_history (job_id, user_id, from_status, to_status, changed_at)
SELECT id, user_id, NULL, status, created_at
FROM job_applications;
