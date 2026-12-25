CREATE TABLE ai_session_attempt (
    owner_id UUID NOT NULL,
    session_id UUID NOT NULL,
    attempt_id UUID NOT NULL REFERENCES ai_practice_attempt(id) ON DELETE CASCADE,
    session_version INTEGER NOT NULL CHECK (session_version > 1),
    PRIMARY KEY(owner_id,session_id,attempt_id),
    FOREIGN KEY(owner_id,session_id) REFERENCES ai_study_session(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX ai_session_attempt_recent ON ai_session_attempt(owner_id,session_id,session_version DESC);
CREATE INDEX ai_session_attempt_source ON ai_session_attempt(attempt_id);
