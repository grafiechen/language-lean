CREATE TABLE ai_session_link (
    owner_id UUID NOT NULL,
    session_id UUID NOT NULL,
    kind VARCHAR(32) NOT NULL,
    event_id UUID NOT NULL,
    session_version INTEGER NOT NULL CHECK (session_version > 1),
    PRIMARY KEY(owner_id,session_id,kind,event_id),
    FOREIGN KEY(owner_id,session_id) REFERENCES ai_study_session(owner_id,id) ON DELETE CASCADE,
    FOREIGN KEY(owner_id,kind,event_id) REFERENCES ai_event(owner_id,kind,event_id) ON DELETE CASCADE
);
CREATE INDEX ai_session_link_recent ON ai_session_link(owner_id,session_id,kind,session_version DESC);
