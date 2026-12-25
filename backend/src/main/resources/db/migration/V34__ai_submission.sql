CREATE TABLE ai_submission (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL,
    connection_id VARCHAR(100) NOT NULL REFERENCES ai_connection(id) ON DELETE CASCADE,
    request_id UUID NOT NULL,
    session_id UUID NOT NULL,
    session_version INTEGER NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(connection_id,request_id),
    FOREIGN KEY(owner_id,session_id) REFERENCES ai_study_session(owner_id,id) ON DELETE CASCADE
);
CREATE TABLE ai_submission_group (
    id UUID PRIMARY KEY,
    submission_id UUID NOT NULL REFERENCES ai_submission(id) ON DELETE CASCADE,
    position_no INTEGER NOT NULL CHECK(position_no BETWEEN 0 AND 19),
    group_key VARCHAR(64) NOT NULL,
    event_id UUID NOT NULL,
    result_json TEXT,
    UNIQUE(submission_id,group_key),
    UNIQUE(submission_id,event_id),
    UNIQUE(submission_id,position_no)
);
