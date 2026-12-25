CREATE TABLE ai_event (
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    kind VARCHAR(32) NOT NULL,
    event_id UUID NOT NULL,
    entity_id UUID NOT NULL,
    entity_version INTEGER,
    study_day DATE NOT NULL,
    zone_id VARCHAR(80),
    received_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fingerprint VARCHAR(64),
    key_version VARCHAR(32),
    PRIMARY KEY(owner_id,kind,event_id),
    CHECK ((fingerprint IS NULL) = (key_version IS NULL))
);
CREATE INDEX ai_event_history ON ai_event(owner_id,study_day,received_at,event_id);
-- V29 never recorded the original time zone or a keyed fingerprint.
INSERT INTO ai_event(owner_id,kind,event_id,entity_id,study_day,received_at)
SELECT owner_id,'activity',event_id,event_id,study_day,recorded_at FROM ai_activity;

CREATE TABLE ai_action_audit (
    trace_id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    action VARCHAR(32) NOT NULL,
    outcome VARCHAR(20) NOT NULL,
    duration_ms BIGINT NOT NULL CHECK (duration_ms>=0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ai_action_audit_time ON ai_action_audit(created_at);
