-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('SUPER_ADMIN', 'ADMIN');
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED');
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'ENDED', 'TERMINATED_BY_ADMIN', 'TIMED_OUT');
CREATE TYPE "ActorType" AS ENUM ('ADMIN', 'DEVICE', 'SYSTEM');
CREATE TYPE "AuditSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateTable
CREATE TABLE "admins" (
    "id" UUID NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" VARCHAR(120) NOT NULL DEFAULT 'REMOTS Administrator',
    "role" "AdminRole" NOT NULL DEFAULT 'SUPER_ADMIN',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "token_family" UUID NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "device_key" VARCHAR(128) NOT NULL,
    "device_name" VARCHAR(120) NOT NULL,
    "manufacturer" VARCHAR(80) NOT NULL,
    "model" VARCHAR(80) NOT NULL,
    "android_version" VARCHAR(32) NOT NULL,
    "app_version" VARCHAR(32) NOT NULL,
    "public_fingerprint" VARCHAR(256),
    "is_online" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_blocked" BOOLEAN NOT NULL DEFAULT false,
    "last_active_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "registered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "device_sessions" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "token_family" UUID NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "ip_address" VARCHAR(64),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "device_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "connection_codes" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "code_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "connection_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "connection_requests" (
    "id" UUID NOT NULL,
    "connection_code_id" UUID NOT NULL,
    "controller_device_id" UUID NOT NULL,
    "target_device_id" UUID NOT NULL,
    "requested_capabilities" TEXT[] DEFAULT ARRAY['SCREEN_SHARE']::TEXT[],
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "nonce" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "responded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "connection_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "remote_sessions" (
    "id" UUID NOT NULL,
    "connection_request_id" UUID NOT NULL,
    "controller_device_id" UUID NOT NULL,
    "target_device_id" UUID NOT NULL,
    "granted_capabilities" TEXT[] DEFAULT ARRAY['SCREEN_SHARE']::TEXT[],
    "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "ended_by" VARCHAR(64),
    "end_reason" VARCHAR(255),
    CONSTRAINT "remote_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "device_permissions" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "media_projection_granted" BOOLEAN NOT NULL DEFAULT false,
    "accessibility_enabled" BOOLEAN NOT NULL DEFAULT false,
    "notifications_enabled" BOOLEAN NOT NULL DEFAULT false,
    "foreground_service_ready" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "device_permissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "blocked_devices" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "blocked_by_admin_id" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMP(3),
    "blocked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unblocked_at" TIMESTAMP(3),
    CONSTRAINT "blocked_devices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "connection_logs" (
    "id" UUID NOT NULL,
    "session_id" UUID,
    "controller_device_id" UUID NOT NULL,
    "target_device_id" UUID NOT NULL,
    "approval_status" "RequestStatus" NOT NULL,
    "duration_seconds" INTEGER NOT NULL DEFAULT 0,
    "result" VARCHAR(120) NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "connection_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_type" "ActorType" NOT NULL,
    "actor_id" VARCHAR(64),
    "admin_id" UUID,
    "device_id" UUID,
    "action" VARCHAR(120) NOT NULL,
    "severity" "AuditSeverity" NOT NULL DEFAULT 'INFO',
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "app_settings" (
    "key" VARCHAR(100) NOT NULL,
    "value" TEXT NOT NULL,
    "description" VARCHAR(255),
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- Indexes
CREATE UNIQUE INDEX "admins_username_key" ON "admins"("username");
CREATE UNIQUE INDEX "admin_sessions_refresh_token_hash_key" ON "admin_sessions"("refresh_token_hash");
CREATE INDEX "admin_sessions_admin_id_revoked_at_idx" ON "admin_sessions"("admin_id", "revoked_at");
CREATE INDEX "admin_sessions_token_family_idx" ON "admin_sessions"("token_family");
CREATE UNIQUE INDEX "devices_device_key_key" ON "devices"("device_key");
CREATE INDEX "devices_is_online_is_blocked_is_active_idx" ON "devices"("is_online", "is_blocked", "is_active");
CREATE INDEX "devices_last_active_at_idx" ON "devices"("last_active_at");
CREATE UNIQUE INDEX "device_sessions_refresh_token_hash_key" ON "device_sessions"("refresh_token_hash");
CREATE INDEX "device_sessions_device_id_revoked_at_idx" ON "device_sessions"("device_id", "revoked_at");
CREATE INDEX "device_sessions_token_family_idx" ON "device_sessions"("token_family");
CREATE UNIQUE INDEX "connection_codes_code_hash_key" ON "connection_codes"("code_hash");
CREATE INDEX "connection_codes_device_id_is_revoked_expires_at_idx" ON "connection_codes"("device_id", "is_revoked", "expires_at");
CREATE UNIQUE INDEX "connection_requests_nonce_key" ON "connection_requests"("nonce");
CREATE INDEX "connection_requests_target_device_id_status_idx" ON "connection_requests"("target_device_id", "status");
CREATE INDEX "connection_requests_controller_device_id_status_idx" ON "connection_requests"("controller_device_id", "status");
CREATE UNIQUE INDEX "remote_sessions_connection_request_id_key" ON "remote_sessions"("connection_request_id");
CREATE INDEX "remote_sessions_status_started_at_idx" ON "remote_sessions"("status", "started_at");
CREATE INDEX "remote_sessions_controller_device_id_status_idx" ON "remote_sessions"("controller_device_id", "status");
CREATE INDEX "remote_sessions_target_device_id_status_idx" ON "remote_sessions"("target_device_id", "status");
CREATE UNIQUE INDEX "device_permissions_device_id_key" ON "device_permissions"("device_id");
CREATE INDEX "blocked_devices_device_id_is_active_idx" ON "blocked_devices"("device_id", "is_active");
CREATE INDEX "connection_logs_created_at_idx" ON "connection_logs"("created_at");
CREATE INDEX "connection_logs_controller_device_id_target_device_id_idx" ON "connection_logs"("controller_device_id", "target_device_id");
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");
CREATE INDEX "audit_logs_action_severity_idx" ON "audit_logs"("action", "severity");

-- Foreign Keys
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "device_sessions" ADD CONSTRAINT "device_sessions_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "connection_codes" ADD CONSTRAINT "connection_codes_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "connection_requests" ADD CONSTRAINT "connection_requests_connection_code_id_fkey" FOREIGN KEY ("connection_code_id") REFERENCES "connection_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "connection_requests" ADD CONSTRAINT "connection_requests_controller_device_id_fkey" FOREIGN KEY ("controller_device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "connection_requests" ADD CONSTRAINT "connection_requests_target_device_id_fkey" FOREIGN KEY ("target_device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "remote_sessions" ADD CONSTRAINT "remote_sessions_connection_request_id_fkey" FOREIGN KEY ("connection_request_id") REFERENCES "connection_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "remote_sessions" ADD CONSTRAINT "remote_sessions_controller_device_id_fkey" FOREIGN KEY ("controller_device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "remote_sessions" ADD CONSTRAINT "remote_sessions_target_device_id_fkey" FOREIGN KEY ("target_device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "device_permissions" ADD CONSTRAINT "device_permissions_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "blocked_devices" ADD CONSTRAINT "blocked_devices_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "blocked_devices" ADD CONSTRAINT "blocked_devices_blocked_by_admin_id_fkey" FOREIGN KEY ("blocked_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "connection_logs" ADD CONSTRAINT "connection_logs_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "remote_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "connection_logs" ADD CONSTRAINT "connection_logs_controller_device_id_fkey" FOREIGN KEY ("controller_device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "connection_logs" ADD CONSTRAINT "connection_logs_target_device_id_fkey" FOREIGN KEY ("target_device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
