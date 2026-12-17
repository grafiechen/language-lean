-- 不存原始令牌。保留已注销账号的 UUID 至到期，以便离线设备识别注销通知。
create table login_session (
    token_digest varchar(64) primary key,
    account_id uuid not null,
    security_version bigint not null,
    expires_at timestamp with time zone not null
);
create index login_session_expiry on login_session(expires_at);
comment on table login_session is '每次登录独立的滑动会话，不含密码或可直接登录的令牌';
comment on column login_session.token_digest is '随机登录凭证的 SHA-256 摘要';
comment on column login_session.account_id is '登录时的账号 UUID';
comment on column login_session.security_version is '改密、禁用后版本不再匹配';
comment on column login_session.expires_at is '连续 30 天无活动后失效';
