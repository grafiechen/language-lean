CREATE TABLE practice_usage (
 user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
 request_id UUID NOT NULL,
 study_day DATE NOT NULL,
 model_name VARCHAR(160) NOT NULL,
 input_price NUMERIC(14,6) NOT NULL,
 output_price NUMERIC(14,6) NOT NULL,
 input_tokens INTEGER,
 output_tokens INTEGER,
 estimated_usd NUMERIC(18,10) NOT NULL,
 PRIMARY KEY(user_id, request_id)
);
CREATE INDEX practice_usage_day ON practice_usage(user_id,study_day);
COMMENT ON TABLE practice_usage IS '文字练习预算流水，不保存提示、答案和密钥';
COMMENT ON COLUMN practice_usage.user_id IS '授权主体';
COMMENT ON COLUMN practice_usage.request_id IS '同一账号内一次性调用标识';
COMMENT ON COLUMN practice_usage.study_day IS '东京自然日';
COMMENT ON COLUMN practice_usage.model_name IS '调用时选用的模型';
COMMENT ON COLUMN practice_usage.input_price IS '每百万输入 token 美元费率';
COMMENT ON COLUMN practice_usage.output_price IS '每百万输出 token 美元费率';
COMMENT ON COLUMN practice_usage.input_tokens IS '实际输入量，空表示未核实';
COMMENT ON COLUMN practice_usage.output_tokens IS '实际输出量，空表示未核实';
COMMENT ON COLUMN practice_usage.estimated_usd IS '预留费用或按用量结算后的估算费用';
