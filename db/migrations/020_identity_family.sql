CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL,
    email_normalized text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'deleted')),
    locale text NOT NULL DEFAULT 'zh-SG',
    timezone text NOT NULL DEFAULT 'Asia/Singapore',
    email_verified_at timestamptz,
    last_login_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (email_normalized = lower(email_normalized))
);

CREATE TABLE IF NOT EXISTS auth_identities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider text NOT NULL,
    provider_subject text NOT NULL,
    email_verified boolean NOT NULL DEFAULT false,
    profile_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(provider, provider_subject)
);

CREATE INDEX IF NOT EXISTS auth_identities_user_idx
ON auth_identities(user_id);

CREATE TABLE IF NOT EXISTS auth_challenges (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    purpose text NOT NULL CHECK (purpose IN ('sign_in', 'email_change', 'recent_auth')),
    email_normalized text NOT NULL,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    requested_ip_hash text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS auth_challenges_rate_limit_idx
ON auth_challenges(email_normalized, created_at DESC);

CREATE TABLE IF NOT EXISTS auth_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    jti_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    revoke_reason text,
    user_agent_hash text,
    ip_hash text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at),
    CHECK ((revoked_at IS NULL AND revoke_reason IS NULL) OR revoked_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS auth_sessions_active_user_idx
ON auth_sessions(user_id, expires_at DESC)
WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS families (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES users(id),
    display_name text NOT NULL,
    locale text NOT NULL DEFAULT 'zh-SG',
    timezone text NOT NULL DEFAULT 'Asia/Singapore',
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'deleting', 'deleted')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS family_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('family_owner', 'guardian', 'student', 'educator_guest')),
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('invited', 'active', 'revoked')),
    scope_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    invited_by_user_id uuid REFERENCES users(id),
    accepted_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(family_id, user_id)
);

CREATE INDEX IF NOT EXISTS family_memberships_user_idx
ON family_memberships(user_id, status);

CREATE TABLE IF NOT EXISTS family_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    email_normalized text NOT NULL,
    role text NOT NULL CHECK (role IN ('guardian', 'student', 'educator_guest')),
    scope_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    accepted_at timestamptz,
    revoked_at timestamptz,
    invited_by_user_id uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS family_invitations_family_idx
ON family_invitations(family_id, created_at DESC);

INSERT INTO schema_migrations(version) VALUES ('020_identity_family')
ON CONFLICT DO NOTHING;
