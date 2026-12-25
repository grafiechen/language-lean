CREATE TABLE generation_pool (pool VARCHAR(16) PRIMARY KEY);
INSERT INTO generation_pool(pool) VALUES ('standard'), ('mini');

CREATE TABLE generation_usage (
    request_id UUID PRIMARY KEY,
    user_id UUID REFERENCES user_account(id) ON DELETE SET NULL,
    pool VARCHAR(16) NOT NULL REFERENCES generation_pool(pool),
    utc_day DATE NOT NULL,
    model_name VARCHAR(100) NOT NULL,
    tokens BIGINT NOT NULL CHECK (tokens > 0),
    settled BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX generation_usage_day ON generation_usage(pool, utc_day);
COMMENT ON TABLE generation_usage IS '共享项目额度预留与结算，不保存学习内容';
