ALTER TABLE service_reviews ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'visible';
ALTER TABLE service_reviews ADD COLUMN moderation_reason TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_review_report_reporter ON service_review_reports(review_id,reporter_user_id);
CREATE INDEX IF NOT EXISTS idx_review_reports_status_created ON service_review_reports(status,created_at);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker ON user_blocks(blocker_user_id,blocked_user_id);
