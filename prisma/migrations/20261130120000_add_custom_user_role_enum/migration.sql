-- Add CUSTOM value to legacy UserRole enum for custom-role organization users.
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'CUSTOM';
