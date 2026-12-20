-- CreateTable: mobile_auth_sessions
CREATE TABLE "mobile_auth_sessions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_name" VARCHAR(150),
    "platform" VARCHAR(32),
    "app_version" VARCHAR(50),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "last_used_at" TIMESTAMPTZ(6),
    "last_refreshed_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_reason" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mobile_auth_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mobile_auth_sessions_expires_after_created_chk" CHECK ("expires_at" > "created_at")
);

-- CreateTable: mobile_refresh_tokens
CREATE TABLE "mobile_refresh_tokens" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "generation" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_token_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mobile_refresh_tokens_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mobile_refresh_tokens_generation_nonneg_chk" CHECK ("generation" >= 0),
    CONSTRAINT "mobile_refresh_tokens_expires_after_created_chk" CHECK ("expires_at" > "created_at")
);

-- CreateIndex: mobile_auth_sessions
CREATE UNIQUE INDEX "mobile_auth_sessions_organization_id_id_key" ON "mobile_auth_sessions"("organization_id", "id");
CREATE INDEX "mobile_auth_sessions_user_id_revoked_at_expires_at_idx" ON "mobile_auth_sessions"("user_id", "revoked_at", "expires_at");
CREATE INDEX "mobile_auth_sessions_organization_id_user_id_created_at_idx" ON "mobile_auth_sessions"("organization_id", "user_id", "created_at");
CREATE INDEX "mobile_auth_sessions_expires_at_idx" ON "mobile_auth_sessions"("expires_at");

-- CreateIndex: mobile_refresh_tokens
CREATE UNIQUE INDEX "mobile_refresh_tokens_token_hash_key" ON "mobile_refresh_tokens"("token_hash");
CREATE UNIQUE INDEX "mobile_refresh_tokens_replaced_by_token_id_key" ON "mobile_refresh_tokens"("replaced_by_token_id");
CREATE INDEX "mobile_refresh_tokens_session_id_revoked_at_idx" ON "mobile_refresh_tokens"("session_id", "revoked_at");
CREATE INDEX "mobile_refresh_tokens_organization_id_session_id_idx" ON "mobile_refresh_tokens"("organization_id", "session_id");
CREATE INDEX "mobile_refresh_tokens_expires_at_idx" ON "mobile_refresh_tokens"("expires_at");

-- AddForeignKey: mobile_auth_sessions
ALTER TABLE "mobile_auth_sessions"
    ADD CONSTRAINT "mobile_auth_sessions_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mobile_auth_sessions"
    ADD CONSTRAINT "mobile_auth_sessions_organization_id_user_id_fkey"
    FOREIGN KEY ("organization_id", "user_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: mobile_refresh_tokens
ALTER TABLE "mobile_refresh_tokens"
    ADD CONSTRAINT "mobile_refresh_tokens_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mobile_refresh_tokens"
    ADD CONSTRAINT "mobile_refresh_tokens_organization_id_session_id_fkey"
    FOREIGN KEY ("organization_id", "session_id") REFERENCES "mobile_auth_sessions"("organization_id", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mobile_refresh_tokens"
    ADD CONSTRAINT "mobile_refresh_tokens_replaced_by_token_id_fkey"
    FOREIGN KEY ("replaced_by_token_id") REFERENCES "mobile_refresh_tokens"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
