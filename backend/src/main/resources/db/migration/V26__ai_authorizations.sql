-- Spring Security 7.1.1 oauth2-authorization-schema.sql (Apache-2.0), PostgreSQL adaptations.
CREATE TABLE oauth2_authorization (
    id varchar(100) NOT NULL,
    registered_client_id varchar(100) NOT NULL,
    principal_name varchar(200) NOT NULL,
    authorization_grant_type varchar(100) NOT NULL,
    authorized_scopes varchar(1000) DEFAULT NULL,
    attributes text DEFAULT NULL,
    state varchar(500) DEFAULT NULL,
    authorization_code_value text DEFAULT NULL,
    authorization_code_issued_at timestamp with time zone DEFAULT NULL,
    authorization_code_expires_at timestamp with time zone DEFAULT NULL,
    authorization_code_metadata text DEFAULT NULL,
    access_token_value text DEFAULT NULL,
    access_token_issued_at timestamp with time zone DEFAULT NULL,
    access_token_expires_at timestamp with time zone DEFAULT NULL,
    access_token_metadata text DEFAULT NULL,
    access_token_type varchar(100) DEFAULT NULL,
    access_token_scopes varchar(1000) DEFAULT NULL,
    oidc_id_token_value text DEFAULT NULL,
    oidc_id_token_issued_at timestamp with time zone DEFAULT NULL,
    oidc_id_token_expires_at timestamp with time zone DEFAULT NULL,
    oidc_id_token_metadata text DEFAULT NULL,
    refresh_token_value text DEFAULT NULL,
    refresh_token_issued_at timestamp with time zone DEFAULT NULL,
    refresh_token_expires_at timestamp with time zone DEFAULT NULL,
    refresh_token_metadata text DEFAULT NULL,
    user_code_value text DEFAULT NULL,
    user_code_issued_at timestamp with time zone DEFAULT NULL,
    user_code_expires_at timestamp with time zone DEFAULT NULL,
    user_code_metadata text DEFAULT NULL,
    device_code_value text DEFAULT NULL,
    device_code_issued_at timestamp with time zone DEFAULT NULL,
    device_code_expires_at timestamp with time zone DEFAULT NULL,
    device_code_metadata text DEFAULT NULL,
    PRIMARY KEY (id)
);
CREATE INDEX oauth_owner ON oauth2_authorization(principal_name, registered_client_id);
CREATE INDEX oauth_code ON oauth2_authorization(authorization_code_value);
CREATE INDEX oauth_refresh ON oauth2_authorization(refresh_token_value);
CREATE INDEX oauth_pending ON oauth2_authorization(state);

CREATE TABLE ai_connection (
    id varchar(100) PRIMARY KEY REFERENCES oauth2_authorization(id) ON DELETE CASCADE,
    owner_id uuid NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    security_version bigint NOT NULL,
    created_at timestamp with time zone NOT NULL,
    last_used_at timestamp with time zone,
    expires_at timestamp with time zone NOT NULL
);
CREATE INDEX ai_owner ON ai_connection(owner_id, expires_at);
CREATE TABLE ai_refresh_history (
    digest varchar(64) PRIMARY KEY,
    connection_id varchar(100) NOT NULL REFERENCES ai_connection(id) ON DELETE CASCADE
);
