CREATE TABLE ai_submission_event (
    owner_id UUID NOT NULL,
    session_id UUID NOT NULL,
    kind VARCHAR(16) NOT NULL,
    event_id UUID NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    result_id UUID NOT NULL,
    PRIMARY KEY(owner_id,kind,event_id),
    FOREIGN KEY(owner_id,session_id) REFERENCES ai_study_session(owner_id,id) ON DELETE CASCADE
);
