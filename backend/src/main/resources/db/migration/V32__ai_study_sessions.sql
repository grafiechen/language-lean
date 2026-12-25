CREATE TABLE ai_study_session (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    scenario VARCHAR(32) NOT NULL,
    plan_id UUID,
    resource_id UUID,
    active_key VARCHAR(128),
    state VARCHAR(16) NOT NULL CHECK(state IN ('ACTIVE','PAUSED','COMPLETED','ABANDONED')),
    version INTEGER NOT NULL CHECK(version>0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP WITH TIME ZONE,
    UNIQUE(owner_id,id),
    UNIQUE(owner_id,active_key),
    CHECK ((state IN ('ACTIVE','PAUSED') AND active_key IS NOT NULL AND ended_at IS NULL)
        OR (state IN ('COMPLETED','ABANDONED') AND active_key IS NULL AND ended_at IS NOT NULL))
);
CREATE INDEX ai_study_recent ON ai_study_session(owner_id,updated_at,id);
