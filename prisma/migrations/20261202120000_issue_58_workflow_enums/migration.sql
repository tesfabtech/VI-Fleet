-- Phase 1 of Issue #58 additive schema migration: Enum definitions.
-- Separated so PostgreSQL commits new enum values before defaults, checks, and backfills reference them.

CREATE TYPE "TransportationRequestCategory" AS ENUM (
  'NORMAL',
  'EMERGENCY',
  'EXECUTIVE',
  'FIELD_OPERATION',
  'LOGISTICS'
);

CREATE TYPE "WorkflowOwnershipType" AS ENUM (
  'SYSTEM_DEFAULT',
  'ORGANIZATION'
);

CREATE TYPE "WorkflowConfigAuditAction" AS ENUM (
  'WORKFLOW_CREATED',
  'WORKFLOW_DUPLICATED',
  'VERSION_CREATED',
  'VERSION_PUBLISHED',
  'WORKFLOW_ACTIVATED',
  'WORKFLOW_DEACTIVATED',
  'WORKFLOW_SOFT_DELETED',
  'WORKFLOW_RESTORED',
  'WORKFLOW_HARD_DELETED',
  'STAGE_SOFT_DELETED',
  'STAGE_RESTORED',
  'STAGE_HARD_DELETED'
);

ALTER TYPE "WorkflowStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "WorkflowEventType" ADD VALUE IF NOT EXISTS 'CYCLE_STARTED';
