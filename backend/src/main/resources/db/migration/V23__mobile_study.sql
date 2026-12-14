CREATE TABLE mobile_study (
    user_id UUID PRIMARY KEY REFERENCES user_account(id) ON DELETE CASCADE,
    revision UUID NOT NULL,
    payload TEXT NOT NULL
);
COMMENT ON TABLE mobile_study IS '移动端四档学习快照，与旧版三档调度和公共辞书隔离';
COMMENT ON COLUMN mobile_study.user_id IS '登录账户，注销时级联删除';
COMMENT ON COLUMN mobile_study.revision IS '本次提交的唯一版本，用于断线重试和并发检测';
COMMENT ON COLUMN mobile_study.payload IS '用户私有词句、会话、复习事件和撤销审计的 JSON';
