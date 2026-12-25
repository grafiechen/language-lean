CREATE TABLE ai_practice_session (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    closed BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ai_practice_recent ON ai_practice_session(owner_id,closed,updated_at);

CREATE TABLE ai_practice_attempt (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES ai_practice_session(id) ON DELETE CASCADE,
    position_no INTEGER NOT NULL,
    target_id TEXT NOT NULL,
    prompt TEXT NOT NULL,
    expected_reading TEXT NOT NULL,
    verdict VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    UNIQUE(session_id,position_no)
);
CREATE TABLE ai_practice_receipt (
    connection_id VARCHAR(100) NOT NULL REFERENCES ai_connection(id) ON DELETE CASCADE,
    request_id UUID NOT NULL,
    session_id UUID NOT NULL REFERENCES ai_practice_session(id) ON DELETE CASCADE,
    fingerprint VARCHAR(64) NOT NULL,
    result_json TEXT NOT NULL,
    PRIMARY KEY(connection_id,request_id)
);
CREATE INDEX ai_practice_receipt_session ON ai_practice_receipt(session_id);
COMMENT ON TABLE ai_practice_attempt IS '个人练习题和出题时的参考读音，不保存用户原答，不更新 FSRS';
