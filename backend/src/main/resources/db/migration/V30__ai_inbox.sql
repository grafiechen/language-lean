CREATE TABLE ai_inbox_batch (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    request_key VARCHAR(64) NOT NULL,
    content_digest VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at TIMESTAMP WITH TIME ZONE,
    decision_digest VARCHAR(64),
    UNIQUE(owner_id,request_key)
);
CREATE INDEX ai_inbox_pending ON ai_inbox_batch(owner_id,decided_at,created_at);

CREATE TABLE ai_inbox_item (
    id UUID PRIMARY KEY,
    batch_id UUID NOT NULL REFERENCES ai_inbox_batch(id) ON DELETE CASCADE,
    position_no INTEGER NOT NULL CHECK(position_no BETWEEN 0 AND 99),
    proposal TEXT,
    state VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','ADDED','LINKED','EXISTING','IGNORED','ARCHIVED')),
    knowledge_id UUID,
    UNIQUE(batch_id,position_no)
);
COMMENT ON TABLE ai_inbox_item IS '插件收件条目，网页确认后清除原建议，仅保留决定和词条引用';
