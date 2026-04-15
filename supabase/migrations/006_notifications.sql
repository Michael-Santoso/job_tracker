-- 006_notifications.sql
-- Persistent in-app notifications for important job events
-- (interview requests, confirmed interviews, assessments, offers)

CREATE TABLE IF NOT EXISTS notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL,
    job_id      UUID REFERENCES job_applications(id) ON DELETE SET NULL,
    type        VARCHAR(30) NOT NULL,   -- interview_request | interview_scheduled | assessment | offer | applied
    title       TEXT NOT NULL,
    body        TEXT NOT NULL DEFAULT '',
    read        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS ix_notifications_user_unread ON notifications(user_id, read) WHERE read = FALSE;
