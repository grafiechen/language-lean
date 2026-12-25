-- Immutable plan and resource versions. The latest version is the active one.
CREATE TABLE ai_learning_version (
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('plan','resource')),
    object_id UUID NOT NULL,
    version INTEGER NOT NULL CHECK (version>0),
    payload TEXT NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(owner_id,kind,object_id,version)
);
CREATE INDEX ai_learning_recent ON ai_learning_version(owner_id,kind,recorded_at);

CREATE TABLE ai_activity (
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    event_id UUID NOT NULL,
    study_day DATE NOT NULL,
    resource_id UUID,
    payload TEXT NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(owner_id,event_id)
);
CREATE INDEX ai_activity_day ON ai_activity(owner_id,study_day,recorded_at);

CREATE TABLE ai_reading_assessment (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    attempt_id UUID NOT NULL REFERENCES ai_practice_attempt(id) ON DELETE CASCADE,
    client_id VARCHAR(100) NOT NULL,
    rubric VARCHAR(40) NOT NULL,
    advice VARCHAR(500) NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(owner_id,attempt_id,client_id,rubric)
);
CREATE INDEX ai_assessment_recent ON ai_reading_assessment(owner_id,recorded_at);

CREATE TABLE ai_learning_receipt (
    connection_id VARCHAR(100) NOT NULL REFERENCES ai_connection(id) ON DELETE CASCADE,
    request_id UUID NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    result_json TEXT NOT NULL,
    attempt_id UUID REFERENCES ai_practice_attempt(id) ON DELETE CASCADE,
    PRIMARY KEY(connection_id,request_id)
);
