--
-- PostgreSQL database dump
--

\restrict qs3aTWJmqe2R3WiCjwl5wBjBF5fjQz8wgEPjew1lPHTXLYcfEgxt32WBfbxglSx

-- Dumped from database version 17.11
-- Dumped by pg_dump version 17.11

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: AlertSeverity; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."AlertSeverity" AS ENUM (
    'INFO',
    'WARNING',
    'CRITICAL'
);


ALTER TYPE public."AlertSeverity" OWNER TO postgres;

--
-- Name: AlertStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."AlertStatus" AS ENUM (
    'OPEN',
    'ACKNOWLEDGED',
    'RESOLVED'
);


ALTER TYPE public."AlertStatus" OWNER TO postgres;

--
-- Name: ApprovalCertificateDomain; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ApprovalCertificateDomain" AS ENUM (
    'FUEL_REQUEST',
    'MAINTENANCE_REQUEST'
);


ALTER TYPE public."ApprovalCertificateDomain" OWNER TO postgres;

--
-- Name: ApprovalCertificateMode; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ApprovalCertificateMode" AS ENUM (
    'HUMAN_APPROVAL',
    'OPTIONAL_STAGE_SKIPPED',
    'AUTO_APPROVED'
);


ALTER TYPE public."ApprovalCertificateMode" OWNER TO postgres;

--
-- Name: ApprovalDecisionType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ApprovalDecisionType" AS ENUM (
    'APPROVE',
    'REJECT',
    'REQUEST_CHANGES',
    'SKIP'
);


ALTER TYPE public."ApprovalDecisionType" OWNER TO postgres;

--
-- Name: ArchiveAction; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ArchiveAction" AS ENUM (
    'SOFT_DELETE',
    'RESTORE',
    'HARD_DELETE'
);


ALTER TYPE public."ArchiveAction" OWNER TO postgres;

--
-- Name: ArchiveEntityType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ArchiveEntityType" AS ENUM (
    'USER',
    'DEPARTMENT',
    'CUSTOM_ROLE'
);


ALTER TYPE public."ArchiveEntityType" OWNER TO postgres;

--
-- Name: ChargingSourceType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ChargingSourceType" AS ENUM (
    'ORGANIZATION_STATION',
    'PUBLIC_STATION',
    'HOME_REIMBURSEMENT',
    'FREE_CHARGING',
    'OTHER'
);


ALTER TYPE public."ChargingSourceType" OWNER TO postgres;

--
-- Name: CostReportStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."CostReportStatus" AS ENUM (
    'SUBMITTED',
    'VERIFIED',
    'RETURNED',
    'REJECTED',
    'DRAFT'
);


ALTER TYPE public."CostReportStatus" OWNER TO postgres;

--
-- Name: DepartmentStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."DepartmentStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE'
);


ALTER TYPE public."DepartmentStatus" OWNER TO postgres;

--
-- Name: DepartmentUserApplicationStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."DepartmentUserApplicationStatus" AS ENUM (
    'PENDING',
    'UNDER_REVIEW',
    'APPROVED',
    'REJECTED'
);


ALTER TYPE public."DepartmentUserApplicationStatus" OWNER TO postgres;

--
-- Name: DriverStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."DriverStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED'
);


ALTER TYPE public."DriverStatus" OWNER TO postgres;

--
-- Name: DriverUnavailabilityType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."DriverUnavailabilityType" AS ENUM (
    'LEAVE',
    'SUSPENSION',
    'OTHER'
);


ALTER TYPE public."DriverUnavailabilityType" OWNER TO postgres;

--
-- Name: EnergyAuditAction; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."EnergyAuditAction" AS ENUM (
    'CREATED',
    'UPDATED',
    'SOFT_DELETED',
    'REQUEST_CREATED',
    'REQUEST_APPROVED',
    'REQUEST_REJECTED',
    'REQUEST_CANCELLED',
    'REQUEST_FULFILLED'
);


ALTER TYPE public."EnergyAuditAction" OWNER TO postgres;

--
-- Name: EnergyCategory; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."EnergyCategory" AS ENUM (
    'FUEL',
    'ELECTRICITY'
);


ALTER TYPE public."EnergyCategory" OWNER TO postgres;

--
-- Name: EnergyMeasurementUnit; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."EnergyMeasurementUnit" AS ENUM (
    'LITERS',
    'KWH'
);


ALTER TYPE public."EnergyMeasurementUnit" OWNER TO postgres;

--
-- Name: EnergyRequestStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."EnergyRequestStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED',
    'FULFILLED',
    'CANCELLED'
);


ALTER TYPE public."EnergyRequestStatus" OWNER TO postgres;

--
-- Name: EnergyType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."EnergyType" AS ENUM (
    'PETROL',
    'DIESEL',
    'ELECTRICITY'
);


ALTER TYPE public."EnergyType" OWNER TO postgres;

--
-- Name: ExpenditureEvidenceCategory; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ExpenditureEvidenceCategory" AS ENUM (
    'RECEIPT',
    'BEFORE_IMAGE',
    'AFTER_IMAGE',
    'WORK_REPORT',
    'SUPPORTING_DOCUMENT'
);


ALTER TYPE public."ExpenditureEvidenceCategory" OWNER TO postgres;

--
-- Name: ExpenditureReportDomain; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ExpenditureReportDomain" AS ENUM (
    'FUEL_PURCHASE_REPORT',
    'MAINTENANCE_COST_REPORT'
);


ALTER TYPE public."ExpenditureReportDomain" OWNER TO postgres;

--
-- Name: ExpenditureVerificationAction; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ExpenditureVerificationAction" AS ENUM (
    'VERIFY',
    'RETURN',
    'REJECT'
);


ALTER TYPE public."ExpenditureVerificationAction" OWNER TO postgres;

--
-- Name: FuelRequestStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."FuelRequestStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'PURCHASED',
    'REJECTED',
    'FULFILLED',
    'CANCELLED',
    'CHANGES_REQUESTED'
);


ALTER TYPE public."FuelRequestStatus" OWNER TO postgres;

--
-- Name: FuelRequestType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."FuelRequestType" AS ENUM (
    'TRIP_BASED',
    'DAILY_OPERATION'
);


ALTER TYPE public."FuelRequestType" OWNER TO postgres;

--
-- Name: FuelType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."FuelType" AS ENUM (
    'PETROL',
    'DIESEL',
    'ELECTRICITY'
);


ALTER TYPE public."FuelType" OWNER TO postgres;

--
-- Name: GPSConnectionStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GPSConnectionStatus" AS ENUM (
    'UNKNOWN',
    'ONLINE',
    'STALE',
    'DISCONNECTED'
);


ALTER TYPE public."GPSConnectionStatus" OWNER TO postgres;

--
-- Name: GPSDeviceAuditAction; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GPSDeviceAuditAction" AS ENUM (
    'DEVICE_REGISTERED',
    'DEVICE_BOUND',
    'DEVICE_UNBOUND',
    'PRIMARY_CHANGED',
    'MANUAL_OVERRIDE_SET',
    'MANUAL_OVERRIDE_CLEARED',
    'AUTO_FAILOVER',
    'PRIMARY_RECOVERED',
    'TOKEN_ROTATED',
    'DEVICE_DEACTIVATED',
    'DEVICE_ACTIVATED',
    'DEVICE_SOFT_DELETED',
    'CONFIG_UPDATED',
    'SUPPORT_DIAGNOSTIC_VIEWED'
);


ALTER TYPE public."GPSDeviceAuditAction" OWNER TO postgres;

--
-- Name: GPSDeviceStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GPSDeviceStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'OFFLINE'
);


ALTER TYPE public."GPSDeviceStatus" OWNER TO postgres;

--
-- Name: GPSSourceRecoveryPolicy; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GPSSourceRecoveryPolicy" AS ENUM (
    'MANUAL',
    'AUTO_AFTER_HEALTHY'
);


ALTER TYPE public."GPSSourceRecoveryPolicy" OWNER TO postgres;

--
-- Name: GPSSourceType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GPSSourceType" AS ENUM (
    'HARDWARE',
    'OEM',
    'SMARTPHONE',
    'SIMULATOR'
);


ALTER TYPE public."GPSSourceType" OWNER TO postgres;

--
-- Name: GeofenceEventType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GeofenceEventType" AS ENUM (
    'ENTRY',
    'EXIT'
);


ALTER TYPE public."GeofenceEventType" OWNER TO postgres;

--
-- Name: GeofencePositionStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GeofencePositionStatus" AS ENUM (
    'UNKNOWN',
    'INSIDE',
    'OUTSIDE'
);


ALTER TYPE public."GeofencePositionStatus" OWNER TO postgres;

--
-- Name: GeofencePurpose; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GeofencePurpose" AS ENUM (
    'OPERATIONAL',
    'RESTRICTED'
);


ALTER TYPE public."GeofencePurpose" OWNER TO postgres;

--
-- Name: GeofenceRestrictionRule; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GeofenceRestrictionRule" AS ENUM (
    'NO_ENTRY',
    'NO_EXIT'
);


ALTER TYPE public."GeofenceRestrictionRule" OWNER TO postgres;

--
-- Name: GeofenceStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GeofenceStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE'
);


ALTER TYPE public."GeofenceStatus" OWNER TO postgres;

--
-- Name: GeofenceVehicleScope; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."GeofenceVehicleScope" AS ENUM (
    'ALL_ORGANIZATION_VEHICLES',
    'SELECTED_VEHICLES'
);


ALTER TYPE public."GeofenceVehicleScope" OWNER TO postgres;

--
-- Name: JourneyType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."JourneyType" AS ENUM (
    'ONE_WAY',
    'ROUND_TRIP',
    'MULTI_STOP',
    'DIFFERENT_RETURN_LOCATION'
);


ALTER TYPE public."JourneyType" OWNER TO postgres;

--
-- Name: LocationDataSource; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."LocationDataSource" AS ENUM (
    'PREDEFINED',
    'ORGANIZATION',
    'EXTERNAL'
);


ALTER TYPE public."LocationDataSource" OWNER TO postgres;

--
-- Name: LocationType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."LocationType" AS ENUM (
    'REGION',
    'ZONE',
    'CITY',
    'TOWN',
    'DESTINATION',
    'DEPOT',
    'OFFICE',
    'WAREHOUSE',
    'PROJECT_SITE',
    'OTHER'
);


ALTER TYPE public."LocationType" OWNER TO postgres;

--
-- Name: MaintenanceEventConfirmationStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."MaintenanceEventConfirmationStatus" AS ENUM (
    'PENDING_CONFIRMATION',
    'CONFIRMED',
    'REJECTED'
);


ALTER TYPE public."MaintenanceEventConfirmationStatus" OWNER TO postgres;

--
-- Name: MaintenanceExecutionEventType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."MaintenanceExecutionEventType" AS ENUM (
    'STARTED',
    'FINISHED'
);


ALTER TYPE public."MaintenanceExecutionEventType" OWNER TO postgres;

--
-- Name: MaintenanceExecutionStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."MaintenanceExecutionStatus" AS ENUM (
    'APPROVED',
    'SCHEDULED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED'
);


ALTER TYPE public."MaintenanceExecutionStatus" OWNER TO postgres;

--
-- Name: MaintenanceRequestStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."MaintenanceRequestStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED',
    'COMPLETED',
    'CANCELLED',
    'CHANGES_REQUESTED'
);


ALTER TYPE public."MaintenanceRequestStatus" OWNER TO postgres;

--
-- Name: MaintenanceStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."MaintenanceStatus" AS ENUM (
    'SCHEDULED',
    'COMPLETED',
    'CANCELLED'
);


ALTER TYPE public."MaintenanceStatus" OWNER TO postgres;

--
-- Name: MaintenanceType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."MaintenanceType" AS ENUM (
    'PREVENTIVE',
    'CORRECTIVE',
    'INSPECTION',
    'OTHER'
);


ALTER TYPE public."MaintenanceType" OWNER TO postgres;

--
-- Name: MaintenanceUrgency; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."MaintenanceUrgency" AS ENUM (
    'LOW',
    'MEDIUM',
    'HIGH',
    'URGENT'
);


ALTER TYPE public."MaintenanceUrgency" OWNER TO postgres;

--
-- Name: OperationalLifecycleStage; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."OperationalLifecycleStage" AS ENUM (
    'APPROVAL_PENDING',
    'AWAITING_OPERATIONAL_AUTH',
    'READY_FOR_EXECUTION',
    'IN_EXECUTION',
    'AWAITING_EVIDENCE',
    'EVIDENCE_SUBMITTED',
    'EVIDENCE_RETURNED',
    'EVIDENCE_VERIFIED',
    'REPORTING_PENDING',
    'CLOSED',
    'CANCELLED',
    'REJECTED'
);


ALTER TYPE public."OperationalLifecycleStage" OWNER TO postgres;

--
-- Name: OperationalResponsibilityType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."OperationalResponsibilityType" AS ENUM (
    'EVIDENCE_VERIFICATION',
    'PREVENTIVE_AUTHORIZATION',
    'REPORT_RECIPIENT'
);


ALTER TYPE public."OperationalResponsibilityType" OWNER TO postgres;

--
-- Name: OrganizationApplicationStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."OrganizationApplicationStatus" AS ENUM (
    'PENDING',
    'UNDER_REVIEW',
    'APPROVED',
    'REJECTED'
);


ALTER TYPE public."OrganizationApplicationStatus" OWNER TO postgres;

--
-- Name: OrganizationPaymentStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."OrganizationPaymentStatus" AS ENUM (
    'NOT_REQUIRED',
    'PENDING',
    'PAID',
    'FAILED',
    'REFUNDED'
);


ALTER TYPE public."OrganizationPaymentStatus" OWNER TO postgres;

--
-- Name: OrganizationStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."OrganizationStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED'
);


ALTER TYPE public."OrganizationStatus" OWNER TO postgres;

--
-- Name: OrganizationType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."OrganizationType" AS ENUM (
    'PRIVATE_COMPANY',
    'GOVERNMENT',
    'NGO',
    'OTHER'
);


ALTER TYPE public."OrganizationType" OWNER TO postgres;

--
-- Name: PermissionOverrideAction; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."PermissionOverrideAction" AS ENUM (
    'GRANT',
    'REVOKE'
);


ALTER TYPE public."PermissionOverrideAction" OWNER TO postgres;

--
-- Name: PreventiveOccurrenceStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."PreventiveOccurrenceStatus" AS ENUM (
    'DUE',
    'AWAITING_AUTHORIZATION',
    'AUTHORIZED',
    'DEFERRED',
    'CANCELLED',
    'IN_EXECUTION',
    'COMPLETED'
);


ALTER TYPE public."PreventiveOccurrenceStatus" OWNER TO postgres;

--
-- Name: PurchaseReportStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."PurchaseReportStatus" AS ENUM (
    'SUBMITTED',
    'VERIFIED',
    'RETURNED',
    'REJECTED',
    'DRAFT'
);


ALTER TYPE public."PurchaseReportStatus" OWNER TO postgres;

--
-- Name: PushDeliveryStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."PushDeliveryStatus" AS ENUM (
    'PENDING',
    'TICKET_ACCEPTED',
    'DELIVERED',
    'FAILED_RETRYABLE',
    'FAILED_PERMANENT'
);


ALTER TYPE public."PushDeliveryStatus" OWNER TO postgres;

--
-- Name: PushDevicePlatform; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."PushDevicePlatform" AS ENUM (
    'ANDROID',
    'IOS'
);


ALTER TYPE public."PushDevicePlatform" OWNER TO postgres;

--
-- Name: ReportDeliveryAttemptOutcome; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ReportDeliveryAttemptOutcome" AS ENUM (
    'SUCCEEDED',
    'FAILED_RETRYABLE',
    'FAILED_PERMANENT'
);


ALTER TYPE public."ReportDeliveryAttemptOutcome" OWNER TO postgres;

--
-- Name: ReportDistributionChannel; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ReportDistributionChannel" AS ENUM (
    'IN_APP'
);


ALTER TYPE public."ReportDistributionChannel" OWNER TO postgres;

--
-- Name: ReportDistributionStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."ReportDistributionStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'DELIVERED',
    'FAILED_RETRYABLE',
    'FAILED_PERMANENT'
);


ALTER TYPE public."ReportDistributionStatus" OWNER TO postgres;

--
-- Name: RoleAssignmentStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."RoleAssignmentStatus" AS ENUM (
    'PENDING_VERIFICATION',
    'ACTIVE',
    'INACTIVE',
    'REVOKED'
);


ALTER TYPE public."RoleAssignmentStatus" OWNER TO postgres;

--
-- Name: RolePermissionAuditAction; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."RolePermissionAuditAction" AS ENUM (
    'GRANT',
    'REVOKE',
    'RESTORE_DEFAULT'
);


ALTER TYPE public."RolePermissionAuditAction" OWNER TO postgres;

--
-- Name: RoleScopeAllowed; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."RoleScopeAllowed" AS ENUM (
    'ORGANIZATION_ONLY',
    'DEPARTMENT_ONLY',
    'ORGANIZATION_OR_DEPARTMENT'
);


ALTER TYPE public."RoleScopeAllowed" OWNER TO postgres;

--
-- Name: RoleStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."RoleStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE'
);


ALTER TYPE public."RoleStatus" OWNER TO postgres;

--
-- Name: RoleType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."RoleType" AS ENUM (
    'BUILT_IN',
    'CUSTOM'
);


ALTER TYPE public."RoleType" OWNER TO postgres;

--
-- Name: SmartphoneTrackingEndReason; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."SmartphoneTrackingEndReason" AS ENUM (
    'TRIP_COMPLETED',
    'TRIP_CANCELLED',
    'TRIP_REASSIGNED',
    'PERMISSION_DENIED',
    'DRIVER_STOPPED',
    'EXPIRED',
    'SUPERSEDED_BY_NEW_DEVICE'
);


ALTER TYPE public."SmartphoneTrackingEndReason" OWNER TO postgres;

--
-- Name: SmartphoneTrackingSessionStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."SmartphoneTrackingSessionStatus" AS ENUM (
    'ACTIVE',
    'PAUSED',
    'ENDED'
);


ALTER TYPE public."SmartphoneTrackingSessionStatus" OWNER TO postgres;

--
-- Name: StageApprovalPolicy; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."StageApprovalPolicy" AS ENUM (
    'ANY_ONE',
    'ALL'
);


ALTER TYPE public."StageApprovalPolicy" OWNER TO postgres;

--
-- Name: StageApproverType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."StageApproverType" AS ENUM (
    'USER',
    'ROLE'
);


ALTER TYPE public."StageApproverType" OWNER TO postgres;

--
-- Name: StageInstanceStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."StageInstanceStatus" AS ENUM (
    'PENDING',
    'IN_PROGRESS',
    'APPROVED',
    'REJECTED',
    'CHANGES_REQUESTED',
    'SKIPPED',
    'CANCELLED'
);


ALTER TYPE public."StageInstanceStatus" OWNER TO postgres;

--
-- Name: TransportationRequestCategory; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TransportationRequestCategory" AS ENUM (
    'NORMAL',
    'EMERGENCY',
    'EXECUTIVE',
    'FIELD_OPERATION',
    'LOGISTICS',
    'FUEL_REQUEST',
    'MAINTENANCE_REQUEST'
);


ALTER TYPE public."TransportationRequestCategory" OWNER TO postgres;

--
-- Name: TransportationRequestStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TransportationRequestStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED',
    'CANCELLED',
    'CHANGES_REQUESTED',
    'UNFULFILLABLE'
);


ALTER TYPE public."TransportationRequestStatus" OWNER TO postgres;

--
-- Name: TripCompletionOutcome; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TripCompletionOutcome" AS ENUM (
    'SUCCESSFUL',
    'COMPLETED_WITH_ISSUES',
    'NOT_COMPLETED'
);


ALTER TYPE public."TripCompletionOutcome" OWNER TO postgres;

--
-- Name: TripCompletionReviewStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TripCompletionReviewStatus" AS ENUM (
    'PENDING_REVIEW',
    'APPROVED',
    'NEEDS_CLARIFICATION'
);


ALTER TYPE public."TripCompletionReviewStatus" OWNER TO postgres;

--
-- Name: TripEvidenceType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TripEvidenceType" AS ENUM (
    'START_ODOMETER_PHOTO',
    'COMPLETION_ODOMETER_PHOTO',
    'OTHER'
);


ALTER TYPE public."TripEvidenceType" OWNER TO postgres;

--
-- Name: TripInterruptionCategory; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TripInterruptionCategory" AS ENUM (
    'VEHICLE_BREAKDOWN',
    'ACCIDENT_OR_INCIDENT',
    'ROAD_BLOCKED',
    'WEATHER_CONDITIONS',
    'DRIVER_UNAVAILABLE',
    'PASSENGER_OR_CARGO_ISSUE',
    'OTHER'
);


ALTER TYPE public."TripInterruptionCategory" OWNER TO postgres;

--
-- Name: TripInterruptionDecision; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TripInterruptionDecision" AS ENUM (
    'RESUME',
    'REASSIGN',
    'CANCEL',
    'COMPLETE'
);


ALTER TYPE public."TripInterruptionDecision" OWNER TO postgres;

--
-- Name: TripInterruptionReportStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TripInterruptionReportStatus" AS ENUM (
    'PENDING_REVIEW',
    'IN_REVIEW',
    'RESOLVED'
);


ALTER TYPE public."TripInterruptionReportStatus" OWNER TO postgres;

--
-- Name: TripStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TripStatus" AS ENUM (
    'SCHEDULED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED'
);


ALTER TYPE public."TripStatus" OWNER TO postgres;

--
-- Name: UserRole; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."UserRole" AS ENUM (
    'SYSTEM_ADMINISTRATOR',
    'ORGANIZATION_ADMINISTRATOR',
    'VICE_ORGANIZATION_ADMINISTRATOR',
    'TRANSPORT_MANAGER',
    'VICE_TRANSPORT_MANAGER',
    'DEPARTMENT_USER',
    'DRIVER',
    'CUSTOM'
);


ALTER TYPE public."UserRole" OWNER TO postgres;

--
-- Name: UserStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."UserStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED'
);


ALTER TYPE public."UserStatus" OWNER TO postgres;

--
-- Name: VehicleAvailability; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VehicleAvailability" AS ENUM (
    'AVAILABLE',
    'ASSIGNED',
    'UNAVAILABLE'
);


ALTER TYPE public."VehicleAvailability" OWNER TO postgres;

--
-- Name: VehicleEventSeverity; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VehicleEventSeverity" AS ENUM (
    'INFO',
    'MEDIUM',
    'CRITICAL'
);


ALTER TYPE public."VehicleEventSeverity" OWNER TO postgres;

--
-- Name: VehicleEventStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VehicleEventStatus" AS ENUM (
    'ACTIVE',
    'RESOLVED',
    'DISMISSED',
    'ESCALATED'
);


ALTER TYPE public."VehicleEventStatus" OWNER TO postgres;

--
-- Name: VehicleEventType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VehicleEventType" AS ENUM (
    'PROLONGED_IDLE',
    'UNUSUAL_STOP',
    'EXTENDED_INACTIVITY',
    'SPEED_THRESHOLD_VIOLATION',
    'GPS_OFFLINE_ALERT'
);


ALTER TYPE public."VehicleEventType" OWNER TO postgres;

--
-- Name: VehicleMovementStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VehicleMovementStatus" AS ENUM (
    'UNKNOWN',
    'MOVING',
    'STATIONARY'
);


ALTER TYPE public."VehicleMovementStatus" OWNER TO postgres;

--
-- Name: VehiclePowertrainType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VehiclePowertrainType" AS ENUM (
    'PETROL',
    'DIESEL',
    'HYBRID',
    'PLUGIN_HYBRID',
    'ELECTRIC'
);


ALTER TYPE public."VehiclePowertrainType" OWNER TO postgres;

--
-- Name: VehicleStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VehicleStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'MAINTENANCE'
);


ALTER TYPE public."VehicleStatus" OWNER TO postgres;

--
-- Name: VehicleTrackingStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VehicleTrackingStatus" AS ENUM (
    'UNTRACKED',
    'LIVE',
    'STALE',
    'DISCONNECTED'
);


ALTER TYPE public."VehicleTrackingStatus" OWNER TO postgres;

--
-- Name: VerificationStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."VerificationStatus" AS ENUM (
    'PENDING',
    'VERIFIED',
    'RETURNED',
    'REJECTED'
);


ALTER TYPE public."VerificationStatus" OWNER TO postgres;

--
-- Name: WorkflowConfigAuditAction; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."WorkflowConfigAuditAction" AS ENUM (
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
    'STAGE_HARD_DELETED',
    'FINAL_RESPONSIBLE_ROLE_UPDATED'
);


ALTER TYPE public."WorkflowConfigAuditAction" OWNER TO postgres;

--
-- Name: WorkflowEventType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."WorkflowEventType" AS ENUM (
    'WORKFLOW_CREATED',
    'WORKFLOW_UPDATED',
    'VERSION_CREATED',
    'VERSION_PUBLISHED',
    'VERSION_ARCHIVED',
    'INSTANCE_STARTED',
    'STAGE_ENTERED',
    'DECISION_RECORDED',
    'STAGE_COMPLETED',
    'STAGE_SKIPPED',
    'CHANGES_REQUESTED',
    'REQUEST_RESUBMITTED',
    'INSTANCE_APPROVED',
    'INSTANCE_REJECTED',
    'INSTANCE_CANCELLED',
    'CYCLE_STARTED',
    'FINAL_RESPONSIBILITY_ENTERED',
    'FINAL_RESPONSIBILITY_DECISION_RECORDED',
    'FINAL_RESPONSIBILITY_APPROVED',
    'FINAL_RESPONSIBILITY_REJECTED',
    'FINAL_RESPONSIBILITY_NO_ELIGIBLE_USERS'
);


ALTER TYPE public."WorkflowEventType" OWNER TO postgres;

--
-- Name: WorkflowInstanceStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."WorkflowInstanceStatus" AS ENUM (
    'PENDING',
    'IN_PROGRESS',
    'APPROVED',
    'REJECTED',
    'CHANGES_REQUESTED',
    'CANCELLED',
    'FINAL_RESPONSIBILITY_PENDING'
);


ALTER TYPE public."WorkflowInstanceStatus" OWNER TO postgres;

--
-- Name: WorkflowOwnershipType; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."WorkflowOwnershipType" AS ENUM (
    'SYSTEM_DEFAULT',
    'ORGANIZATION'
);


ALTER TYPE public."WorkflowOwnershipType" OWNER TO postgres;

--
-- Name: WorkflowStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."WorkflowStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'DRAFT'
);


ALTER TYPE public."WorkflowStatus" OWNER TO postgres;

--
-- Name: WorkflowVersionStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."WorkflowVersionStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'ARCHIVED'
);


ALTER TYPE public."WorkflowVersionStatus" OWNER TO postgres;

--
-- Name: prevent_approval_certificate_mutation(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.prevent_approval_certificate_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Approval certificates are immutable and cannot be updated or deleted.';
END;
$$;


ALTER FUNCTION public.prevent_approval_certificate_mutation() OWNER TO postgres;

--
-- Name: protect_approval_workflow_cycle_identity(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.protect_approval_workflow_cycle_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
    OR NEW.instance_id IS DISTINCT FROM OLD.instance_id
    OR NEW.workflow_version_id IS DISTINCT FROM OLD.workflow_version_id
    OR NEW.cycle_number IS DISTINCT FROM OLD.cycle_number
    OR NEW.started_by_id IS DISTINCT FROM OLD.started_by_id
    OR NEW.started_at IS DISTINCT FROM OLD.started_at
    OR NEW.resubmission_comment IS DISTINCT FROM OLD.resubmission_comment THEN
    RAISE EXCEPTION 'Approval workflow cycle identity fields are immutable.'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.request_snapshot IS NOT NULL
    AND NEW.request_snapshot IS DISTINCT FROM OLD.request_snapshot THEN
    RAISE EXCEPTION 'Approval workflow cycle request_snapshot is immutable once populated.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.protect_approval_workflow_cycle_identity() OWNER TO postgres;

--
-- Name: protect_issued_work_order_snapshot(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.protect_issued_work_order_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF OLD.work_order_snapshot IS NOT NULL THEN
    IF NEW.work_order_number IS DISTINCT FROM OLD.work_order_number
      OR NEW.work_order_snapshot IS DISTINCT FROM OLD.work_order_snapshot
      OR NEW.work_order_issued_at IS DISTINCT FROM OLD.work_order_issued_at
      OR NEW.work_order_issued_by_id IS DISTINCT FROM OLD.work_order_issued_by_id
      OR NEW.authorized_by_id IS DISTINCT FROM OLD.authorized_by_id
      OR NEW.authorized_by_role_id IS DISTINCT FROM OLD.authorized_by_role_id
      OR NEW.authorized_at IS DISTINCT FROM OLD.authorized_at THEN
      RAISE EXCEPTION 'Issued preventive work-order snapshot and authorization fields are immutable.'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION public.protect_issued_work_order_snapshot() OWNER TO postgres;

--
-- Name: provision_organization_built_in_roles(uuid); Type: FUNCTION; Schema: public; Owner: vifleet_rbac_provisioner
--

CREATE FUNCTION public.provision_organization_built_in_roles(p_organization_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_role_id UUID;
  v_default_count INT;
  v_policy_protected INT;
  v_policy_customizable INT;
  rec_check RECORD;
  rec_role RECORD;
  rec_perm RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'Organization % not found', p_organization_id;
  END IF;

  -- Validate exact canonical default counts (145) before any writes.
  FOR rec_check IN
    SELECT * FROM (VALUES
      ('org-admin', 27),
      ('vice-org-admin', 22),
      ('transport-manager', 42),
      ('vice-transport-manager', 42),
      ('department-user', 3),
      ('driver', 9)
    ) AS expected(slug, expected_count)
  LOOP
    SELECT COUNT(*) INTO v_default_count
    FROM built_in_role_default_permissions d
    JOIN permissions perm ON perm.id = d.permission_id
    WHERE d.role_slug = rec_check.slug
      AND perm.is_platform_only = FALSE;

    IF v_default_count <> rec_check.expected_count THEN
      RAISE EXCEPTION
        'Cannot provision built-in roles: canonical baseline for % has % permissions, expected %',
        rec_check.slug, v_default_count, rec_check.expected_count;
    END IF;
  END LOOP;

  -- Validate aggregate policy table counts (41 protected / 107 customizable).
  SELECT
    COUNT(*) FILTER (WHERE p.is_default = TRUE AND p.is_customizable = FALSE),
    COUNT(*) FILTER (WHERE p.is_customizable = TRUE)
    INTO v_policy_protected, v_policy_customizable
  FROM built_in_role_permission_policies p
  JOIN permissions perm ON perm.id = p.permission_id
  WHERE perm.is_platform_only = FALSE;

  IF v_policy_protected <> 41 OR v_policy_customizable <> 107 THEN
    RAISE EXCEPTION
      'Cannot provision built-in roles: policy table has % protected / % customizable, expected 41 / 107',
      v_policy_protected, v_policy_customizable;
  END IF;

  FOR rec_role IN
    SELECT * FROM (VALUES
      ('Organization Administrator', 'org-admin', 'Full administrative access to organization resources, settings, and role management.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed"),
      ('Vice Organization Administrator', 'vice-org-admin', 'Administrative support with operational delegation, excluding role and permission management.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed"),
      ('Transport Manager', 'transport-manager', 'Full management of fleet operations, vehicles, drivers, requests, trips, and maintenance.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed"),
      ('Vice Transport Manager', 'vice-transport-manager', 'Operational fleet management assisting the Transport Manager with matching baseline operational access.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed"),
      ('Department User', 'department-user', 'Department-scoped member who submits and tracks transportation requests.', 'DEPARTMENT_ONLY'::"RoleScopeAllowed"),
      ('Driver', 'driver', 'Assigned vehicle operator who views trips, records trip progress, and reports incidents.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed")
    ) AS t(name, slug, description, scope_allowed)
  LOOP
    INSERT INTO organization_roles (
      id, organization_id, name, slug, description, role_type, status, scope_allowed, is_system_role, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(), p_organization_id, rec_role.name, rec_role.slug, rec_role.description, 'BUILT_IN', 'ACTIVE', rec_role.scope_allowed, TRUE, NOW(), NOW()
    )
    ON CONFLICT (organization_id, lower(slug)) WHERE deleted_at IS NULL
    DO UPDATE SET
      description = EXCLUDED.description,
      updated_at = NOW()
    RETURNING id INTO v_role_id;

    IF v_role_id IS NULL THEN
      SELECT id INTO v_role_id FROM organization_roles
      WHERE organization_id = p_organization_id AND lower(slug) = lower(rec_role.slug) AND deleted_at IS NULL;
    END IF;

    -- Insert canonical defaults unless customizable and explicitly REVOKEd.
    FOR rec_perm IN
      SELECT p.permission_id AS id
      FROM built_in_role_permission_policies p
      JOIN permissions perm ON perm.id = p.permission_id
      WHERE p.role_slug = rec_role.slug
        AND p.is_default = TRUE
        AND perm.is_platform_only = FALSE
        AND (
          p.is_customizable = FALSE
          OR NOT EXISTS (
            SELECT 1 FROM role_permission_overrides o
            WHERE o.organization_id = p_organization_id
              AND o.role_id = v_role_id
              AND o.permission_id = p.permission_id
              AND o.action = 'REVOKE'
          )
        )
    LOOP
      INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
      VALUES (gen_random_uuid(), p_organization_id, v_role_id, rec_perm.id, TRUE, NOW())
      ON CONFLICT (role_id, permission_id) DO NOTHING;
    END LOOP;

    -- Insert policy-eligible default-off permissions that have an explicit GRANT override.
    FOR rec_perm IN
      SELECT p.permission_id AS id
      FROM built_in_role_permission_policies p
      JOIN permissions perm ON perm.id = p.permission_id
      JOIN role_permission_overrides o
        ON o.organization_id = p_organization_id
       AND o.role_id = v_role_id
       AND o.permission_id = p.permission_id
       AND o.action = 'GRANT'
      WHERE p.role_slug = rec_role.slug
        AND p.is_default = FALSE
        AND p.is_customizable = TRUE
        AND perm.is_platform_only = FALSE
    LOOP
      INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
      VALUES (gen_random_uuid(), p_organization_id, v_role_id, rec_perm.id, FALSE, NOW())
      ON CONFLICT (role_id, permission_id) DO NOTHING;
    END LOOP;
  END LOOP;

  PERFORM provision_organization_system_default_workflow(p_organization_id);
END;
$$;


ALTER FUNCTION public.provision_organization_built_in_roles(p_organization_id uuid) OWNER TO vifleet_rbac_provisioner;

--
-- Name: provision_organization_system_default_workflow(uuid); Type: FUNCTION; Schema: public; Owner: vifleet_rbac_provisioner
--

CREATE FUNCTION public.provision_organization_system_default_workflow(p_organization_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_existing_id UUID;
  v_workflow_id UUID;
  v_version_id UUID;
  v_stage_id UUID;
  v_org_admin_role_id UUID;
  v_vice_admin_role_id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('sys_default_wf:' || p_organization_id::text));

  IF NOT EXISTS (SELECT 1 FROM organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'Organization % not found', p_organization_id;
  END IF;

  SELECT id INTO v_existing_id
  FROM approval_workflows
  WHERE organization_id = p_organization_id
    AND workflow_type = 'TRANSPORTATION_REQUEST'
    AND ownership_type = 'SYSTEM_DEFAULT'
    AND deleted_at IS NULL;

  IF v_existing_id IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT id INTO v_org_admin_role_id
  FROM organization_roles
  WHERE organization_id = p_organization_id
    AND lower(slug) = 'org-admin'
    AND deleted_at IS NULL
  LIMIT 1;

  SELECT id INTO v_vice_admin_role_id
  FROM organization_roles
  WHERE organization_id = p_organization_id
    AND lower(slug) = 'vice-org-admin'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_org_admin_role_id IS NULL THEN
    RAISE EXCEPTION 'Built-in org-admin role must exist before provisioning system default workflow for organization %', p_organization_id;
  END IF;

  v_workflow_id := gen_random_uuid();
  v_version_id := gen_random_uuid();
  v_stage_id := gen_random_uuid();

  INSERT INTO approval_workflows (
    id,
    organization_id,
    name,
    description,
    workflow_type,
    ownership_type,
    is_system_default,
    category,
    status,
    current_version_id,
    created_at,
    updated_at
  )
  VALUES (
    v_workflow_id,
    p_organization_id,
    'VI-Fleet System Default Workflow',
    'Protected baseline workflow maintained by VI-Fleet. Active automatically when no customized NORMAL workflow is active.',
    'TRANSPORTATION_REQUEST',
    'SYSTEM_DEFAULT',
    TRUE,
    NULL,
    'DRAFT',
    NULL,
    NOW(),
    NOW()
  );

  INSERT INTO approval_workflow_versions (
    id,
    organization_id,
    workflow_id,
    version_number,
    status,
    restrict_to_initiating_roles,
    published_at,
    created_at,
    updated_at
  )
  VALUES (
    v_version_id,
    p_organization_id,
    v_workflow_id,
    1,
    'DRAFT',
    FALSE,
    NULL,
    NOW(),
    NOW()
  );

  INSERT INTO approval_workflow_stages (
    id,
    organization_id,
    version_id,
    name,
    description,
    stage_order,
    is_optional,
    approval_policy,
    required_permission_code,
    created_at,
    updated_at
  )
  VALUES (
    v_stage_id,
    p_organization_id,
    v_version_id,
    'Organization Approval',
    'Protected system default review stage prior to Transport Manager dispatch handover.',
    1,
    FALSE,
    'ANY_ONE',
    'requests:approve',
    NOW(),
    NOW()
  );

  INSERT INTO approval_stage_approvers (
    id,
    organization_id,
    stage_id,
    approver_type,
    role_id,
    created_at
  )
  VALUES (
    gen_random_uuid(),
    p_organization_id,
    v_stage_id,
    'ROLE',
    v_org_admin_role_id,
    NOW()
  );

  IF v_vice_admin_role_id IS NOT NULL THEN
    INSERT INTO approval_stage_approvers (
      id,
      organization_id,
      stage_id,
      approver_type,
      role_id,
      created_at
    )
    VALUES (
      gen_random_uuid(),
      p_organization_id,
      v_stage_id,
      'ROLE',
      v_vice_admin_role_id,
      NOW()
    );
  END IF;

  UPDATE approval_workflow_versions
  SET status = 'PUBLISHED',
      published_at = NOW(),
      updated_at = NOW()
  WHERE id = v_version_id;

  UPDATE approval_workflows
  SET current_version_id = v_version_id,
      status = 'ACTIVE',
      updated_at = NOW()
  WHERE id = v_workflow_id;
END;
$$;


ALTER FUNCTION public.provision_organization_system_default_workflow(p_organization_id uuid) OWNER TO vifleet_rbac_provisioner;

--
-- Name: reject_immutable_row_mutation(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.reject_immutable_row_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Rows in table "%" are immutable and cannot be %d.', TG_TABLE_NAME, lower(TG_OP)
    USING ERRCODE = '23514';
END;
$$;


ALTER FUNCTION public.reject_immutable_row_mutation() OWNER TO postgres;

--
-- Name: sync_built_in_role_effective_permissions(uuid, uuid); Type: FUNCTION; Schema: public; Owner: vifleet_rbac_provisioner
--

CREATE FUNCTION public.sync_built_in_role_effective_permissions(p_organization_id uuid, p_role_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_role_slug VARCHAR(100);
  v_role_type "RoleType";
BEGIN
  SELECT slug, role_type
    INTO v_role_slug, v_role_type
  FROM organization_roles
  WHERE id = p_role_id
    AND organization_id = p_organization_id
    AND deleted_at IS NULL;

  IF v_role_slug IS NULL THEN
    RAISE EXCEPTION 'Role % not found in organization %', p_role_id, p_organization_id;
  END IF;

  IF v_role_type <> 'BUILT_IN' THEN
    RAISE EXCEPTION 'sync_built_in_role_effective_permissions only supports BUILT_IN roles';
  END IF;

  -- Remove any row that is NOT authorized by canonical policy + eligible override.
  DELETE FROM role_permissions rp
  WHERE rp.organization_id = p_organization_id
    AND rp.role_id = p_role_id
    AND NOT EXISTS (
      SELECT 1
      FROM (
        -- Protected defaults (ALWAYS effective, cannot be revoked)
        SELECT p.permission_id
        FROM built_in_role_permission_policies p
        JOIN permissions perm ON perm.id = p.permission_id
        WHERE p.role_slug = v_role_slug
          AND p.is_default = TRUE
          AND p.is_customizable = FALSE
          AND perm.is_platform_only = FALSE
        UNION
        -- Customizable defaults without an explicit REVOKE override
        SELECT p.permission_id
        FROM built_in_role_permission_policies p
        JOIN permissions perm ON perm.id = p.permission_id
        WHERE p.role_slug = v_role_slug
          AND p.is_default = TRUE
          AND p.is_customizable = TRUE
          AND perm.is_platform_only = FALSE
          AND NOT EXISTS (
            SELECT 1 FROM role_permission_overrides o
            WHERE o.organization_id = p_organization_id
              AND o.role_id = p_role_id
              AND o.permission_id = p.permission_id
              AND o.action = 'REVOKE'
          )
        UNION
        -- Eligible default-off permissions with an explicit GRANT override
        SELECT p.permission_id
        FROM built_in_role_permission_policies p
        JOIN permissions perm ON perm.id = p.permission_id
        JOIN role_permission_overrides o
          ON o.organization_id = p_organization_id
         AND o.role_id = p_role_id
         AND o.permission_id = p.permission_id
         AND o.action = 'GRANT'
        WHERE p.role_slug = v_role_slug
          AND p.is_default = FALSE
          AND p.is_customizable = TRUE
          AND perm.is_platform_only = FALSE
      ) desired
      WHERE desired.permission_id = rp.permission_id
    );

  -- Ensure protected and non-revoked customizable defaults are present (is_baseline = TRUE).
  INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
  SELECT gen_random_uuid(), p_organization_id, p_role_id, p.permission_id, TRUE, NOW()
  FROM built_in_role_permission_policies p
  JOIN permissions perm ON perm.id = p.permission_id
  WHERE p.role_slug = v_role_slug
    AND p.is_default = TRUE
    AND perm.is_platform_only = FALSE
    AND (
      p.is_customizable = FALSE
      OR NOT EXISTS (
        SELECT 1 FROM role_permission_overrides o
        WHERE o.organization_id = p_organization_id
          AND o.role_id = p_role_id
          AND o.permission_id = p.permission_id
          AND o.action = 'REVOKE'
      )
    )
  ON CONFLICT (role_id, permission_id)
  DO UPDATE SET is_baseline = TRUE
  WHERE role_permissions.is_baseline IS DISTINCT FROM TRUE;

  -- Ensure eligible default-off permissions with GRANT override are present (is_baseline = FALSE).
  INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
  SELECT gen_random_uuid(), p_organization_id, p_role_id, p.permission_id, FALSE, NOW()
  FROM built_in_role_permission_policies p
  JOIN permissions perm ON perm.id = p.permission_id
  JOIN role_permission_overrides o
    ON o.organization_id = p_organization_id
   AND o.role_id = p_role_id
   AND o.permission_id = p.permission_id
   AND o.action = 'GRANT'
  WHERE p.role_slug = v_role_slug
    AND p.is_default = FALSE
    AND p.is_customizable = TRUE
    AND perm.is_platform_only = FALSE
  ON CONFLICT (role_id, permission_id)
  DO UPDATE SET is_baseline = FALSE
  WHERE role_permissions.is_baseline IS DISTINCT FROM FALSE;
END;
$$;


ALTER FUNCTION public.sync_built_in_role_effective_permissions(p_organization_id uuid, p_role_id uuid) OWNER TO vifleet_rbac_provisioner;

--
-- Name: trg_protect_approval_workflow_integrity(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_approval_workflow_integrity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_has_published_or_instances BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (NEW.ownership_type = 'SYSTEM_DEFAULT' OR NEW.is_system_default = TRUE)
       AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'System default workflows can only be provisioned by VI-Fleet system provisioning'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF (OLD.ownership_type = 'SYSTEM_DEFAULT' OR OLD.is_system_default = TRUE)
       AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'Protected system default workflow cannot be deleted'
        USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.ownership_type <> NEW.ownership_type OR OLD.is_system_default <> NEW.is_system_default THEN
      RAISE EXCEPTION 'Cannot convert workflow ownership between SYSTEM_DEFAULT and ORGANIZATION'
        USING ERRCODE = '23514';
    END IF;

    IF (OLD.ownership_type = 'SYSTEM_DEFAULT' OR OLD.is_system_default = TRUE)
       AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      IF NEW.organization_id <> OLD.organization_id
         OR NEW.name <> OLD.name
         OR (NEW.description IS DISTINCT FROM OLD.description)
         OR NEW.workflow_type <> OLD.workflow_type
         OR (NEW.category IS DISTINCT FROM OLD.category)
         OR NEW.status <> OLD.status
         OR (NEW.current_version_id IS DISTINCT FROM OLD.current_version_id)
         OR (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
         OR (NEW.deleted_by_id IS DISTINCT FROM OLD.deleted_by_id) THEN
        RAISE EXCEPTION 'Protected system default workflow cannot be modified, deactivated, or deleted'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    IF (NEW.category IS DISTINCT FROM OLD.category OR NEW.workflow_type <> OLD.workflow_type) THEN
      SELECT (
        EXISTS (
          SELECT 1 FROM approval_workflow_versions
          WHERE workflow_id = OLD.id AND status IN ('PUBLISHED', 'ARCHIVED')
        )
        OR EXISTS (
          SELECT 1 FROM approval_workflow_instances
          WHERE workflow_id = OLD.id
        )
      ) INTO v_has_published_or_instances;

      IF v_has_published_or_instances THEN
        RAISE EXCEPTION 'Cannot change category or workflow type once a workflow has published versions or instances'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_protect_approval_workflow_integrity() OWNER TO postgres;

--
-- Name: trg_protect_built_in_organization_roles(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_built_in_organization_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.role_type = 'BUILT_IN' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'Built-in roles can only be provisioned by trusted system provisioning';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.role_type = 'BUILT_IN' THEN
      RAISE EXCEPTION 'Built-in roles cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.role_type <> NEW.role_type THEN
      RAISE EXCEPTION 'Cannot convert between role types (BUILT_IN and CUSTOM)';
    END IF;

    IF OLD.role_type = 'BUILT_IN' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      IF NEW.organization_id <> OLD.organization_id OR
         NEW.name <> OLD.name OR
         NEW.slug <> OLD.slug OR
         NEW.scope_allowed <> OLD.scope_allowed OR
         NEW.is_system_role <> OLD.is_system_role OR
         (NEW.created_by_id IS DISTINCT FROM OLD.created_by_id) OR
         NEW.status <> OLD.status OR
         (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at) THEN
        RAISE EXCEPTION 'Built-in organization roles are immutable and cannot be modified, deactivated, or soft-deleted';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_protect_built_in_organization_roles() OWNER TO postgres;

--
-- Name: trg_protect_permission_classification(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_permission_classification() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM role_permissions WHERE permission_id = OLD.id) THEN
      RAISE EXCEPTION 'Cannot delete permission that is assigned to organization roles';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.is_platform_only = TRUE AND OLD.is_platform_only = FALSE THEN
      IF EXISTS (SELECT 1 FROM role_permissions WHERE permission_id = NEW.id) THEN
        RAISE EXCEPTION 'Cannot reclassify permission as platform-only while assigned to organization roles';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_protect_permission_classification() OWNER TO postgres;

--
-- Name: trg_protect_published_approver_modifications(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_published_approver_modifications() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_version_status "WorkflowVersionStatus";
  v_ownership "WorkflowOwnershipType";
  v_stage_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_stage_id := OLD.stage_id;
  ELSE
    v_stage_id := NEW.stage_id;
  END IF;

  SELECT v."status", w."ownership_type"
    INTO v_version_status, v_ownership
  FROM "approval_workflow_stages" s
  JOIN "approval_workflow_versions" v ON v."id" = s."version_id"
  JOIN "approval_workflows" w ON w."id" = v."workflow_id"
  WHERE s."id" = v_stage_id;

  IF v_ownership = 'SYSTEM_DEFAULT' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Protected system default stage approvers cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF v_version_status IS NOT NULL AND v_version_status != 'DRAFT' THEN
    RAISE EXCEPTION 'Immutable workflow: Cannot % approvers on a % workflow version', TG_OP, v_version_status
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;


ALTER FUNCTION public.trg_protect_published_approver_modifications() OWNER TO postgres;

--
-- Name: trg_protect_published_initiating_role_modifications(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_published_initiating_role_modifications() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_version_status "WorkflowVersionStatus";
  v_ownership "WorkflowOwnershipType";
  v_version_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_version_id := OLD.version_id;
  ELSE
    v_version_id := NEW.version_id;
  END IF;

  SELECT v."status", w."ownership_type"
    INTO v_version_status, v_ownership
  FROM "approval_workflow_versions" v
  JOIN "approval_workflows" w ON w."id" = v."workflow_id"
  WHERE v."id" = v_version_id;

  IF v_ownership = 'SYSTEM_DEFAULT' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Protected system default initiating roles cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF v_version_status IS NOT NULL AND v_version_status != 'DRAFT' THEN
    RAISE EXCEPTION 'Immutable workflow: Cannot % initiating roles on a % workflow version', TG_OP, v_version_status
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;


ALTER FUNCTION public.trg_protect_published_initiating_role_modifications() OWNER TO postgres;

--
-- Name: trg_protect_published_stage_modifications(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_published_stage_modifications() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_version_status "WorkflowVersionStatus";
  v_ownership "WorkflowOwnershipType";
  v_version_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_version_id := OLD.version_id;
  ELSE
    v_version_id := NEW.version_id;
  END IF;

  SELECT v."status", w."ownership_type"
    INTO v_version_status, v_ownership
  FROM "approval_workflow_versions" v
  JOIN "approval_workflows" w ON w."id" = v."workflow_id"
  WHERE v."id" = v_version_id;

  IF v_ownership = 'SYSTEM_DEFAULT' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Protected system default stages cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF v_version_status IS NOT NULL AND v_version_status != 'DRAFT' THEN
    RAISE EXCEPTION 'Immutable workflow: Cannot % stages on a % workflow version', TG_OP, v_version_status
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;


ALTER FUNCTION public.trg_protect_published_stage_modifications() OWNER TO postgres;

--
-- Name: trg_protect_role_permission_audit_events(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_role_permission_audit_events() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'role_permission_audit_events is append-only; % operations are prohibited', TG_OP;
END;
$$;


ALTER FUNCTION public.trg_protect_role_permission_audit_events() OWNER TO postgres;

--
-- Name: trg_protect_workflow_instance_pinned_version(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_workflow_instance_pinned_version() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_has_stage_instances BOOLEAN;
BEGIN
  IF OLD.workflow_version_id IS DISTINCT FROM NEW.workflow_version_id THEN
    SELECT EXISTS (
      SELECT 1 FROM approval_stage_instances
      WHERE instance_id = OLD.id AND organization_id = OLD.organization_id
    ) INTO v_has_stage_instances;

    IF v_has_stage_instances THEN
      RAISE EXCEPTION 'Cannot modify pinned workflow version of workflow instance % after stage instances have been created',
        OLD.id
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_protect_workflow_instance_pinned_version() OWNER TO postgres;

--
-- Name: trg_protect_workflow_version_immutability(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_protect_workflow_version_immutability() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_ownership "WorkflowOwnershipType";
BEGIN
  SELECT ownership_type INTO v_ownership
  FROM "approval_workflows"
  WHERE id = OLD.workflow_id;

  IF v_ownership = 'SYSTEM_DEFAULT' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Protected system default workflow versions cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('PUBLISHED', 'ARCHIVED') AND NEW.status = 'DRAFT' THEN
    RAISE EXCEPTION 'Immutable workflow version: Cannot revert a % version back to DRAFT', OLD.status
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Immutable workflow version: Cannot modify an ARCHIVED workflow version'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'PUBLISHED' AND NEW.status = 'PUBLISHED' THEN
    IF OLD.version_number != NEW.version_number
       OR OLD.workflow_id != NEW.workflow_id
       OR OLD.organization_id != NEW.organization_id
       OR OLD.restrict_to_initiating_roles != NEW.restrict_to_initiating_roles THEN
      RAISE EXCEPTION 'Immutable workflow version: Cannot modify version configuration of a PUBLISHED version'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_protect_workflow_version_immutability() OWNER TO postgres;

--
-- Name: trg_validate_built_in_role_default_permission(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_validate_built_in_role_default_permission() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_is_platform_only BOOLEAN;
  v_allow_change BOOLEAN;
BEGIN
  v_allow_change := COALESCE(
    current_setting('vifleet.allow_canonical_baseline_change', true) = 'on',
    FALSE
  );

  IF TG_OP = 'DELETE' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be deleted outside a controlled migration';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be modified outside a controlled migration';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be inserted outside a controlled migration';
    END IF;
  END IF;

  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only IS NULL THEN
    RAISE EXCEPTION 'Permission % does not exist in catalog', NEW.permission_id;
  END IF;

  IF v_is_platform_only IS TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be added to built-in role defaults';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_validate_built_in_role_default_permission() OWNER TO postgres;

--
-- Name: trg_validate_built_in_role_permission_policy(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_validate_built_in_role_permission_policy() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_is_platform_only BOOLEAN;
  v_allow_change BOOLEAN;
BEGIN
  v_allow_change := COALESCE(
    current_setting('vifleet.allow_canonical_baseline_change', true) = 'on',
    FALSE
  );

  IF TG_OP IN ('INSERT', 'UPDATE', 'DELETE') AND v_allow_change IS NOT TRUE THEN
    RAISE EXCEPTION 'Built-in role permission policies cannot be modified outside a controlled migration';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only IS NULL THEN
    RAISE EXCEPTION 'Permission % does not exist in catalog', NEW.permission_id;
  END IF;

  IF v_is_platform_only IS TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be added to built-in role policies';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_validate_built_in_role_permission_policy() OWNER TO postgres;

--
-- Name: trg_validate_role_permission_modifications(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_validate_role_permission_modifications() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_role_type "RoleType";
  v_old_role_type "RoleType";
  v_is_platform_only BOOLEAN;
  v_role_org_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT role_type INTO v_role_type FROM organization_roles WHERE id = OLD.role_id;
    IF v_role_type = 'BUILT_IN' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'Permissions of built-in roles cannot be removed or modified';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT role_type INTO v_old_role_type FROM organization_roles WHERE id = OLD.role_id;
    SELECT role_type INTO v_role_type FROM organization_roles WHERE id = NEW.role_id;
    IF (v_old_role_type = 'BUILT_IN' OR v_role_type = 'BUILT_IN') AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'Permissions of built-in roles cannot be modified';
    END IF;
  END IF;

  SELECT role_type, organization_id INTO v_role_type, v_role_org_id
  FROM organization_roles
  WHERE id = NEW.role_id;

  IF TG_OP = 'INSERT' AND v_role_type = 'BUILT_IN' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Cannot add permissions to built-in roles outside trusted provisioning';
  END IF;

  IF NEW.organization_id <> v_role_org_id THEN
    RAISE EXCEPTION 'RolePermission organization_id must match OrganizationRole organization_id';
  END IF;

  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only = TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be assigned to organization roles';
  END IF;

  IF v_role_type = 'CUSTOM' AND NEW.is_baseline = TRUE THEN
    RAISE EXCEPTION 'Custom role permission associations cannot have is_baseline = TRUE';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_validate_role_permission_modifications() OWNER TO postgres;

--
-- Name: trg_validate_role_permission_override(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_validate_role_permission_override() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_role_type "RoleType";
  v_role_slug VARCHAR(100);
  v_role_org_id UUID;
  v_deleted_at TIMESTAMPTZ(6);
  v_is_platform_only BOOLEAN;
  v_is_customizable BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Allow deleting overrides during restore-default or role cleanup,
    -- while keeping tenant/role integrity explicit.
    SELECT organization_id INTO v_role_org_id
    FROM organization_roles
    WHERE id = OLD.role_id;

    IF v_role_org_id IS NOT NULL AND v_role_org_id <> OLD.organization_id THEN
      RAISE EXCEPTION 'Override organization_id does not match OrganizationRole organization_id';
    END IF;
    RETURN OLD;
  END IF;

  -- Verify role exists, belongs to organization, is non-deleted, and is BUILT_IN.
  SELECT role_type, slug, organization_id, deleted_at
    INTO v_role_type, v_role_slug, v_role_org_id, v_deleted_at
  FROM organization_roles
  WHERE id = NEW.role_id;

  IF v_role_slug IS NULL THEN
    RAISE EXCEPTION 'Role % does not exist', NEW.role_id;
  END IF;

  IF v_role_org_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'Override organization_id must match OrganizationRole organization_id';
  END IF;

  IF v_deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot create or update override for deleted role %', NEW.role_id;
  END IF;

  IF v_role_type <> 'BUILT_IN' THEN
    RAISE EXCEPTION 'Role permission overrides are only allowed for BUILT_IN roles';
  END IF;

  -- Verify permission exists and is NOT platform-only.
  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only IS NULL THEN
    RAISE EXCEPTION 'Permission % does not exist in catalog', NEW.permission_id;
  END IF;

  IF v_is_platform_only = TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be overridden on organization roles';
  END IF;

  -- Verify (role_slug, permission_id) is explicitly eligible and customizable in DB policy.
  SELECT is_customizable INTO v_is_customizable
  FROM built_in_role_permission_policies
  WHERE role_slug = v_role_slug
    AND permission_id = NEW.permission_id;

  IF v_is_customizable IS NULL THEN
    RAISE EXCEPTION 'Permission % is not eligible for built-in role %', NEW.permission_id, v_role_slug;
  END IF;

  IF v_is_customizable <> TRUE THEN
    RAISE EXCEPTION 'Protected permission % cannot be overridden on built-in role %', NEW.permission_id, v_role_slug;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_validate_role_permission_override() OWNER TO postgres;

--
-- Name: trg_validate_stage_instance_version(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_validate_stage_instance_version() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_instance_version_id UUID;
  v_instance_org_id UUID;
  v_stage_version_id UUID;
  v_stage_org_id UUID;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.instance_id IS NOT DISTINCT FROM OLD.instance_id
     AND NEW.stage_id IS NOT DISTINCT FROM OLD.stage_id
     AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id THEN
    RETURN NEW;
  END IF;

  SELECT workflow_version_id, organization_id
    INTO v_instance_version_id, v_instance_org_id
  FROM approval_workflow_instances
  WHERE id = NEW.instance_id AND organization_id = NEW.organization_id
  FOR SHARE;

  IF v_instance_version_id IS NULL THEN
    RAISE EXCEPTION 'Parent workflow instance % does not exist in organization %',
      NEW.instance_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  SELECT version_id, organization_id
    INTO v_stage_version_id, v_stage_org_id
  FROM approval_workflow_stages
  WHERE id = NEW.stage_id AND organization_id = NEW.organization_id;

  IF v_stage_version_id IS NULL THEN
    RAISE EXCEPTION 'Referenced stage % does not exist in organization %',
      NEW.stage_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  IF v_instance_version_id != v_stage_version_id THEN
    RAISE EXCEPTION 'Stage version mismatch: stage % belongs to version %, but parent instance % is pinned to version %',
      NEW.stage_id, v_stage_version_id, NEW.instance_id, v_instance_version_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_validate_stage_instance_version() OWNER TO postgres;

--
-- Name: trg_validate_user_role_assignment(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_validate_user_role_assignment() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_user_org_id UUID;
  v_user_status "UserStatus";
  v_user_deleted_at TIMESTAMPTZ;
  v_user_role "UserRole";
  v_user_dept_id UUID;

  v_role_org_id UUID;
  v_role_status "RoleStatus";
  v_role_deleted_at TIMESTAMPTZ;
  v_role_scope "RoleScopeAllowed";
  v_role_slug VARCHAR;

  v_dept_org_id UUID;
  v_dept_status "DepartmentStatus";
  v_dept_deleted_at TIMESTAMPTZ;
BEGIN
  -- 1. Validate User
  SELECT organization_id, status, deleted_at, role, department_id
    INTO v_user_org_id, v_user_status, v_user_deleted_at, v_user_role, v_user_dept_id
    FROM users WHERE id = NEW.user_id;

  IF v_user_org_id IS NULL OR v_user_org_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'User does not belong to the assignment organization';
  END IF;

  IF v_user_role = 'SYSTEM_ADMINISTRATOR' THEN
    RAISE EXCEPTION 'System Administrator users cannot be assigned organization roles';
  END IF;

  -- 2. Validate Role
  SELECT organization_id, status, deleted_at, scope_allowed, slug
    INTO v_role_org_id, v_role_status, v_role_deleted_at, v_role_scope, v_role_slug
    FROM organization_roles WHERE id = NEW.role_id;

  IF v_role_org_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'Role does not belong to the assignment organization';
  END IF;

  -- 3. Scope validation
  IF v_role_scope = 'ORGANIZATION_ONLY' AND NEW.department_id IS NOT NULL THEN
    RAISE EXCEPTION 'Role % only permits organization-wide scope (department_id must be NULL)', v_role_slug;
  END IF;

  IF v_role_scope = 'DEPARTMENT_ONLY' AND NEW.department_id IS NULL THEN
    RAISE EXCEPTION 'Role % requires department scope (department_id cannot be NULL)', v_role_slug;
  END IF;

  IF v_role_slug = 'department-user' AND NEW.department_id IS NULL THEN
    RAISE EXCEPTION 'Department User role requires a specific department scope';
  END IF;

  -- 4. Validate Department if department_id is set
  IF NEW.department_id IS NOT NULL THEN
    SELECT organization_id, status, deleted_at
      INTO v_dept_org_id, v_dept_status, v_dept_deleted_at
      FROM departments WHERE id = NEW.department_id;

    IF v_dept_org_id IS NULL OR v_dept_org_id <> NEW.organization_id THEN
      RAISE EXCEPTION 'Department does not belong to the assignment organization';
    END IF;
  END IF;

  -- 5. Terminal state protection: REVOKED assignments cannot be reactivated or modified in status
  IF TG_OP = 'UPDATE' AND OLD.status = 'REVOKED' AND NEW.status <> 'REVOKED' THEN
    RAISE EXCEPTION 'Cannot reactivate or modify the status of a permanently revoked role assignment';
  END IF;

  -- 6. PENDING_VERIFICATION Assignment Preconditions:
  IF NEW.status = 'PENDING_VERIFICATION' THEN
    IF v_user_deleted_at IS NOT NULL OR v_user_status = 'SUSPENDED' THEN
      RAISE EXCEPTION 'Cannot create or set pending role assignment for a suspended or deleted user';
    END IF;

    IF v_role_deleted_at IS NOT NULL OR v_role_status <> 'ACTIVE' THEN
      RAISE EXCEPTION 'Cannot create or set pending role assignment for an inactive or deleted role';
    END IF;

    IF NEW.department_id IS NOT NULL THEN
      IF v_dept_deleted_at IS NOT NULL OR v_dept_status <> 'ACTIVE' THEN
        RAISE EXCEPTION 'Cannot create or set pending role assignment for an inactive or deleted department';
      END IF;
    END IF;
  END IF;

  -- 7. ACTIVE Assignment Preconditions:
  -- Only enforce active entity checks when the assignment is or becomes ACTIVE.
  IF NEW.status = 'ACTIVE' THEN
    IF v_user_deleted_at IS NOT NULL OR v_user_status <> 'ACTIVE' THEN
      RAISE EXCEPTION 'Cannot activate role assignment for an inactive or deleted user';
    END IF;

    IF v_role_deleted_at IS NOT NULL OR v_role_status <> 'ACTIVE' THEN
      RAISE EXCEPTION 'Cannot activate role assignment for an inactive or deleted role';
    END IF;

    IF NEW.department_id IS NOT NULL THEN
      IF v_dept_deleted_at IS NOT NULL OR v_dept_status <> 'ACTIVE' THEN
        RAISE EXCEPTION 'Cannot activate role assignment for an inactive or deleted department';
      END IF;
    END IF;

    -- Driver profile check: active driver role assignment requires active driver profile
    IF v_role_slug = 'driver' THEN
      IF NOT EXISTS (
        SELECT 1 FROM drivers
        WHERE user_id = NEW.user_id
          AND organization_id = NEW.organization_id
          AND deleted_at IS NULL
      ) THEN
        RAISE EXCEPTION 'Active Driver role assignment requires an active driver profile linked to the user';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.trg_validate_user_role_assignment() OWNER TO postgres;

--
-- Name: validate_expenditure_evidence_revision_integrity(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.validate_expenditure_evidence_revision_integrity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  rev_domain "ExpenditureReportDomain";
  rev_fuel_id UUID;
  rev_maint_id UUID;
BEGIN
  -- Once attached to a revision, the evidence row cannot be modified or deleted.
  IF TG_OP = 'DELETE' THEN
    IF OLD.revision_id IS NOT NULL THEN
      RAISE EXCEPTION 'Submitted revision evidence "%" is immutable and cannot be deleted.', OLD.id
        USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.revision_id IS NOT NULL THEN
    RAISE EXCEPTION 'Submitted revision evidence "%" is immutable and cannot be modified.', OLD.id
      USING ERRCODE = '23514';
  END IF;

  -- Legacy / draft evidence with no revision remains unrestricted.
  IF NEW.revision_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT domain, fuel_purchase_report_id, maintenance_cost_report_id
  INTO rev_domain, rev_fuel_id, rev_maint_id
  FROM "expenditure_report_revisions"
  WHERE id = NEW.revision_id
    AND organization_id = NEW.organization_id;

  IF rev_domain IS NULL THEN
    RAISE EXCEPTION 'Referenced revision "%" does not exist in organization "%".',
      NEW.revision_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  IF rev_domain = 'FUEL_PURCHASE_REPORT' THEN
    IF NEW.entity_type <> 'fuel_purchase_report' OR NEW.entity_id::text <> rev_fuel_id::text THEN
      RAISE EXCEPTION 'Evidence entity (% / %) does not match Fuel revision parent (%).',
        NEW.entity_type, NEW.entity_id, rev_fuel_id
        USING ERRCODE = '23514';
    END IF;
  ELSIF rev_domain = 'MAINTENANCE_COST_REPORT' THEN
    IF NEW.entity_type <> 'maintenance_cost_report' OR NEW.entity_id::text <> rev_maint_id::text THEN
      RAISE EXCEPTION 'Evidence entity (% / %) does not match Maintenance revision parent (%).',
        NEW.entity_type, NEW.entity_id, rev_maint_id
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.validate_expenditure_evidence_revision_integrity() OWNER TO postgres;

--
-- Name: validate_maint_part_revision_domain(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.validate_maint_part_revision_domain() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  rev_domain "ExpenditureReportDomain";
BEGIN
  SELECT domain INTO rev_domain
  FROM "expenditure_report_revisions"
  WHERE id = NEW.revision_id
    AND organization_id = NEW.organization_id;

  IF rev_domain IS NULL THEN
    RAISE EXCEPTION 'Referenced revision "%" does not exist in organization "%".',
      NEW.revision_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  IF rev_domain <> 'MAINTENANCE_COST_REPORT' THEN
    RAISE EXCEPTION 'Maintenance part item can only reference a MAINTENANCE_COST_REPORT revision (got "%").',
      rev_domain
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION public.validate_maint_part_revision_domain() OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: _ExpenditureEvidenceFuelPurchaseReport; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public."_ExpenditureEvidenceFuelPurchaseReport" (
    "A" uuid NOT NULL,
    "B" uuid NOT NULL
);


ALTER TABLE public."_ExpenditureEvidenceFuelPurchaseReport" OWNER TO postgres;

--
-- Name: _ExpenditureEvidenceMaintenanceCostReport; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public."_ExpenditureEvidenceMaintenanceCostReport" (
    "A" uuid NOT NULL,
    "B" uuid NOT NULL
);


ALTER TABLE public."_ExpenditureEvidenceMaintenanceCostReport" OWNER TO postgres;

--
-- Name: _prisma_migrations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public._prisma_migrations (
    id character varying(36) NOT NULL,
    checksum character varying(64) NOT NULL,
    finished_at timestamp with time zone,
    migration_name character varying(255) NOT NULL,
    logs text,
    rolled_back_at timestamp with time zone,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_steps_count integer DEFAULT 0 NOT NULL
);


ALTER TABLE public._prisma_migrations OWNER TO postgres;

--
-- Name: alerts; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.alerts (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid,
    driver_id uuid,
    trip_id uuid,
    geofence_id uuid,
    alert_type character varying(100) NOT NULL,
    severity public."AlertSeverity" DEFAULT 'INFO'::public."AlertSeverity" NOT NULL,
    title character varying(200) NOT NULL,
    message text NOT NULL,
    status public."AlertStatus" DEFAULT 'OPEN'::public."AlertStatus" NOT NULL,
    occurred_at timestamp(6) with time zone NOT NULL,
    acknowledged_at timestamp(6) with time zone,
    resolved_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    recipient_user_id uuid,
    entity_type character varying(100),
    entity_id character varying(100),
    action_url character varying(500),
    idempotency_key character varying(255),
    read_at timestamp(6) with time zone
);


ALTER TABLE public.alerts OWNER TO postgres;

--
-- Name: approval_certificates; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_certificates (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    domain public."ApprovalCertificateDomain" NOT NULL,
    fuel_request_id uuid,
    maintenance_request_id uuid,
    workflow_instance_id uuid NOT NULL,
    workflow_cycle_id uuid NOT NULL,
    cycle_number integer NOT NULL,
    version_number integer NOT NULL,
    certificate_number character varying(80) NOT NULL,
    approval_mode public."ApprovalCertificateMode" NOT NULL,
    certificate_snapshot jsonb NOT NULL,
    issued_by_id uuid,
    issued_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT approval_certs_domain_target_chk CHECK ((((domain = 'FUEL_REQUEST'::public."ApprovalCertificateDomain") AND (fuel_request_id IS NOT NULL) AND (maintenance_request_id IS NULL)) OR ((domain = 'MAINTENANCE_REQUEST'::public."ApprovalCertificateDomain") AND (maintenance_request_id IS NOT NULL) AND (fuel_request_id IS NULL)))),
    CONSTRAINT approval_certs_human_issuer_chk CHECK (((approval_mode <> 'HUMAN_APPROVAL'::public."ApprovalCertificateMode") OR (issued_by_id IS NOT NULL))),
    CONSTRAINT approval_certs_positive_nums_chk CHECK (((version_number >= 1) AND (cycle_number >= 1)))
);


ALTER TABLE public.approval_certificates OWNER TO postgres;

--
-- Name: approval_decisions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_decisions (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    instance_id uuid NOT NULL,
    stage_instance_id uuid NOT NULL,
    approver_id uuid NOT NULL,
    decision_type public."ApprovalDecisionType" NOT NULL,
    comment text,
    decided_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    cycle_number integer DEFAULT 1 NOT NULL,
    matched_role_id uuid,
    approver_name_snapshot character varying(200),
    matched_role_name_snapshot character varying(150)
);


ALTER TABLE public.approval_decisions OWNER TO postgres;

--
-- Name: approval_stage_approvers; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_stage_approvers (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    approver_type public."StageApproverType" NOT NULL,
    user_id uuid,
    role_id uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT approval_stage_approvers_target_check CHECK ((((approver_type = 'USER'::public."StageApproverType") AND (user_id IS NOT NULL) AND (role_id IS NULL)) OR ((approver_type = 'ROLE'::public."StageApproverType") AND (role_id IS NOT NULL) AND (user_id IS NULL))))
);


ALTER TABLE public.approval_stage_approvers OWNER TO postgres;

--
-- Name: approval_stage_instances; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_stage_instances (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    instance_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    stage_order integer NOT NULL,
    iteration integer DEFAULT 1 NOT NULL,
    status public."StageInstanceStatus" DEFAULT 'PENDING'::public."StageInstanceStatus" NOT NULL,
    entered_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    completed_at timestamp(6) with time zone,
    decision_summary text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    cycle_id uuid,
    cycle_number integer DEFAULT 1 NOT NULL
);


ALTER TABLE public.approval_stage_instances OWNER TO postgres;

--
-- Name: approval_workflow_cycles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_workflow_cycles (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    instance_id uuid NOT NULL,
    workflow_version_id uuid NOT NULL,
    cycle_number integer NOT NULL,
    status public."WorkflowInstanceStatus" DEFAULT 'IN_PROGRESS'::public."WorkflowInstanceStatus" NOT NULL,
    started_by_id uuid NOT NULL,
    started_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    completed_at timestamp(6) with time zone,
    resubmission_comment text,
    request_snapshot jsonb,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.approval_workflow_cycles OWNER TO postgres;

--
-- Name: approval_workflow_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_workflow_events (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    instance_id uuid NOT NULL,
    stage_instance_id uuid,
    event_type public."WorkflowEventType" NOT NULL,
    actor_id uuid,
    from_status text,
    to_status text,
    details jsonb,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.approval_workflow_events OWNER TO postgres;

--
-- Name: approval_workflow_initiating_roles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_workflow_initiating_roles (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    version_id uuid NOT NULL,
    role_id uuid NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.approval_workflow_initiating_roles OWNER TO postgres;

--
-- Name: approval_workflow_instances; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_workflow_instances (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    workflow_id uuid NOT NULL,
    workflow_version_id uuid NOT NULL,
    entity_type character varying(100) NOT NULL,
    entity_id character varying(100) NOT NULL,
    department_id uuid,
    requester_id uuid NOT NULL,
    current_stage_id uuid,
    status public."WorkflowInstanceStatus" DEFAULT 'PENDING'::public."WorkflowInstanceStatus" NOT NULL,
    started_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    completed_at timestamp(6) with time zone,
    cancellation_reason text,
    cancelled_by_id uuid,
    cancelled_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    category public."TransportationRequestCategory",
    initiating_role_id uuid,
    current_cycle_number integer DEFAULT 1 NOT NULL,
    final_responsible_role_id uuid,
    final_responsibility_entered_at timestamp(6) with time zone,
    final_decision_by_id uuid,
    final_decision_type public."ApprovalDecisionType",
    final_decision_comment text,
    final_decision_at timestamp(6) with time zone,
    final_responsibility_blocked_reason text,
    evidence_verification_role_id uuid,
    CONSTRAINT wf_inst_final_decision_consistency_chk CHECK ((((final_decision_at IS NULL) AND (final_decision_by_id IS NULL) AND (final_decision_type IS NULL)) OR ((final_decision_at IS NOT NULL) AND (final_decision_by_id IS NOT NULL) AND (final_decision_type IS NOT NULL) AND (final_decision_type = ANY (ARRAY['APPROVE'::public."ApprovalDecisionType", 'REJECT'::public."ApprovalDecisionType"])))))
);


ALTER TABLE public.approval_workflow_instances OWNER TO postgres;

--
-- Name: approval_workflow_stages; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_workflow_stages (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    version_id uuid NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    stage_order integer NOT NULL,
    is_optional boolean DEFAULT false NOT NULL,
    approval_policy public."StageApprovalPolicy" DEFAULT 'ANY_ONE'::public."StageApprovalPolicy" NOT NULL,
    required_permission_code character varying(100),
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_by_id uuid,
    deleted_at timestamp(6) with time zone
);


ALTER TABLE public.approval_workflow_stages OWNER TO postgres;

--
-- Name: approval_workflow_versions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_workflow_versions (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    workflow_id uuid NOT NULL,
    version_number integer NOT NULL,
    status public."WorkflowVersionStatus" DEFAULT 'DRAFT'::public."WorkflowVersionStatus" NOT NULL,
    published_at timestamp(6) with time zone,
    published_by_id uuid,
    archived_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    restrict_to_initiating_roles boolean DEFAULT false NOT NULL,
    final_responsible_role_id uuid,
    evidence_verification_role_id uuid
);


ALTER TABLE public.approval_workflow_versions OWNER TO postgres;

--
-- Name: approval_workflows; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_workflows (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    workflow_type character varying(100) NOT NULL,
    status public."WorkflowStatus" DEFAULT 'DRAFT'::public."WorkflowStatus" NOT NULL,
    current_version_id uuid,
    created_by_id uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    ownership_type public."WorkflowOwnershipType" DEFAULT 'ORGANIZATION'::public."WorkflowOwnershipType" NOT NULL,
    is_system_default boolean DEFAULT false NOT NULL,
    category public."TransportationRequestCategory",
    duplicated_from_workflow_id uuid,
    deleted_by_id uuid,
    CONSTRAINT approval_workflows_active_requires_published_check CHECK (((status <> 'ACTIVE'::public."WorkflowStatus") OR (current_version_id IS NOT NULL))),
    CONSTRAINT approval_workflows_ownership_category_check CHECK ((((ownership_type = 'SYSTEM_DEFAULT'::public."WorkflowOwnershipType") AND (is_system_default = true) AND (category IS NULL)) OR ((ownership_type = 'ORGANIZATION'::public."WorkflowOwnershipType") AND (is_system_default = false)))),
    CONSTRAINT approval_workflows_transport_category_required_check CHECK ((((workflow_type)::text <> 'TRANSPORTATION_REQUEST'::text) OR (ownership_type = 'SYSTEM_DEFAULT'::public."WorkflowOwnershipType") OR (category IS NOT NULL)))
);


ALTER TABLE public.approval_workflows OWNER TO postgres;

--
-- Name: archive_audit_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.archive_audit_events (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    entity_type public."ArchiveEntityType" NOT NULL,
    entity_id uuid NOT NULL,
    action public."ArchiveAction" NOT NULL,
    actor_id uuid,
    actor_label character varying(150) NOT NULL,
    entity_label character varying(200) NOT NULL,
    reason text,
    metadata jsonb,
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.archive_audit_events OWNER TO postgres;

--
-- Name: built_in_role_default_permissions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.built_in_role_default_permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    role_slug character varying(100) NOT NULL,
    permission_id uuid NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT built_in_role_default_permissions_role_slug_check CHECK (((role_slug)::text = ANY ((ARRAY['org-admin'::character varying, 'vice-org-admin'::character varying, 'transport-manager'::character varying, 'vice-transport-manager'::character varying, 'department-user'::character varying, 'driver'::character varying])::text[])))
);


ALTER TABLE public.built_in_role_default_permissions OWNER TO postgres;

--
-- Name: built_in_role_permission_policies; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.built_in_role_permission_policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    role_slug character varying(100) NOT NULL,
    permission_id uuid NOT NULL,
    is_default boolean NOT NULL,
    is_customizable boolean NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT built_in_role_permission_policies_meaningful_check CHECK (((is_default = true) OR (is_customizable = true))),
    CONSTRAINT built_in_role_permission_policies_role_slug_check CHECK (((role_slug)::text = ANY ((ARRAY['org-admin'::character varying, 'vice-org-admin'::character varying, 'transport-manager'::character varying, 'vice-transport-manager'::character varying, 'department-user'::character varying, 'driver'::character varying])::text[])))
);


ALTER TABLE public.built_in_role_permission_policies OWNER TO postgres;

--
-- Name: department_registration_links; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.department_registration_links (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    created_by_id uuid NOT NULL,
    token_hash character varying(255) NOT NULL,
    expires_at timestamp(6) with time zone,
    revoked_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    token_encrypted text
);


ALTER TABLE public.department_registration_links OWNER TO postgres;

--
-- Name: department_user_applications; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.department_user_applications (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    department_id uuid NOT NULL,
    first_name character varying(150) NOT NULL,
    middle_name character varying(150) NOT NULL,
    last_name character varying(150) NOT NULL,
    email character varying(255) NOT NULL,
    phone character varying(30),
    status public."DepartmentUserApplicationStatus" DEFAULT 'PENDING'::public."DepartmentUserApplicationStatus" NOT NULL,
    review_notes text,
    reviewed_by_id uuid,
    reviewed_at timestamp(6) with time zone,
    created_user_id uuid,
    submitted_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.department_user_applications OWNER TO postgres;

--
-- Name: departments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.departments (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    status public."DepartmentStatus" DEFAULT 'ACTIVE'::public."DepartmentStatus" NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    deleted_by_id uuid
);


ALTER TABLE public.departments OWNER TO postgres;

--
-- Name: driver_unavailabilities; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.driver_unavailabilities (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    start_at timestamp(6) with time zone NOT NULL,
    end_at timestamp(6) with time zone NOT NULL,
    type public."DriverUnavailabilityType" DEFAULT 'LEAVE'::public."DriverUnavailabilityType" NOT NULL,
    reason text NOT NULL,
    created_by_id uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    CONSTRAINT driver_unavailabilities_end_after_start_check CHECK ((end_at > start_at))
);


ALTER TABLE public.driver_unavailabilities OWNER TO postgres;

--
-- Name: drivers; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.drivers (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid,
    first_name character varying(100) NOT NULL,
    last_name character varying(100) NOT NULL,
    phone character varying(30),
    license_number character varying(100) NOT NULL,
    license_expiry_date date,
    status public."DriverStatus" DEFAULT 'ACTIVE'::public."DriverStatus" NOT NULL,
    notes text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    preferred_vehicle_id uuid
);


ALTER TABLE public.drivers OWNER TO postgres;

--
-- Name: email_verification_tokens; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.email_verification_tokens (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    token_hash character varying(255) NOT NULL,
    expires_at timestamp(6) with time zone NOT NULL,
    consumed_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.email_verification_tokens OWNER TO postgres;

--
-- Name: energy_audit_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.energy_audit_events (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    entity_type character varying(50) NOT NULL,
    usage_record_id uuid,
    energy_request_id uuid,
    action public."EnergyAuditAction" NOT NULL,
    actor_id uuid,
    actor_label character varying(150) NOT NULL,
    reason text,
    previous_values jsonb,
    new_values jsonb,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.energy_audit_events OWNER TO postgres;

--
-- Name: energy_requests; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.energy_requests (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    energy_category public."EnergyCategory" NOT NULL,
    energy_type public."EnergyType" NOT NULL,
    requested_quantity numeric(12,3) NOT NULL,
    measurement_unit public."EnergyMeasurementUnit" NOT NULL,
    estimated_unit_price numeric(12,4),
    estimated_total_cost numeric(14,2),
    request_date timestamp(6) with time zone NOT NULL,
    purpose character varying(300) NOT NULL,
    charging_source_type public."ChargingSourceType",
    notes text,
    requested_by_id uuid NOT NULL,
    reviewed_by_id uuid,
    approval_date timestamp(6) with time zone,
    rejection_reason text,
    cancellation_reason text,
    status public."EnergyRequestStatus" DEFAULT 'PENDING'::public."EnergyRequestStatus" NOT NULL,
    idempotency_key character varying(150),
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    CONSTRAINT energy_requests_category_type_unit_chk CHECK ((((energy_category = 'FUEL'::public."EnergyCategory") AND (energy_type = ANY (ARRAY['PETROL'::public."EnergyType", 'DIESEL'::public."EnergyType"])) AND (measurement_unit = 'LITERS'::public."EnergyMeasurementUnit")) OR ((energy_category = 'ELECTRICITY'::public."EnergyCategory") AND (energy_type = 'ELECTRICITY'::public."EnergyType") AND (measurement_unit = 'KWH'::public."EnergyMeasurementUnit")))),
    CONSTRAINT energy_requests_estimated_total_cost_chk CHECK (((estimated_total_cost IS NULL) OR (estimated_total_cost >= (0)::numeric))),
    CONSTRAINT energy_requests_estimated_unit_price_chk CHECK (((estimated_unit_price IS NULL) OR (estimated_unit_price >= (0)::numeric))),
    CONSTRAINT energy_requests_requested_quantity_chk CHECK ((requested_quantity > (0)::numeric))
);


ALTER TABLE public.energy_requests OWNER TO postgres;

--
-- Name: energy_usage_records; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.energy_usage_records (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    transaction_date timestamp(6) with time zone NOT NULL,
    quantity numeric(12,3) NOT NULL,
    unit_price numeric(12,4) DEFAULT 0 NOT NULL,
    total_cost numeric(14,2) DEFAULT 0 NOT NULL,
    odometer numeric(12,2),
    station_provider character varying(200),
    receipt_number character varying(100),
    notes text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    energy_request_id uuid,
    trip_id uuid,
    energy_category public."EnergyCategory" NOT NULL,
    energy_type public."EnergyType" NOT NULL,
    measurement_unit public."EnergyMeasurementUnit" NOT NULL,
    is_zero_cost boolean DEFAULT false NOT NULL,
    odometer_correction_reason text,
    charging_source_type public."ChargingSourceType",
    charging_session_duration_minutes integer,
    payment_reference character varying(150),
    receipt_storage_key character varying(500),
    receipt_file_name character varying(255),
    receipt_mime_type character varying(100),
    receipt_size_bytes integer,
    recorded_by_id uuid,
    updated_by_id uuid,
    idempotency_key character varying(150),
    is_full_tank boolean DEFAULT false NOT NULL,
    CONSTRAINT energy_usage_records_category_type_unit_chk CHECK ((((energy_category = 'FUEL'::public."EnergyCategory") AND (energy_type = ANY (ARRAY['PETROL'::public."EnergyType", 'DIESEL'::public."EnergyType"])) AND (measurement_unit = 'LITERS'::public."EnergyMeasurementUnit")) OR ((energy_category = 'ELECTRICITY'::public."EnergyCategory") AND (energy_type = 'ELECTRICITY'::public."EnergyType") AND (measurement_unit = 'KWH'::public."EnergyMeasurementUnit")))),
    CONSTRAINT energy_usage_records_duration_chk CHECK (((charging_session_duration_minutes IS NULL) OR (charging_session_duration_minutes >= 0))),
    CONSTRAINT energy_usage_records_quantity_chk CHECK ((quantity > (0)::numeric)),
    CONSTRAINT energy_usage_records_total_cost_chk CHECK ((total_cost >= (0)::numeric)),
    CONSTRAINT energy_usage_records_unit_price_chk CHECK ((unit_price >= (0)::numeric))
);


ALTER TABLE public.energy_usage_records OWNER TO postgres;

--
-- Name: COLUMN energy_usage_records.is_full_tank; Type: COMMENT; Schema: public; Owner: postgres
--

COMMENT ON COLUMN public.energy_usage_records.is_full_tank IS 'Whether this refueling/charging was a full-to-full tank, used for consumption interval analysis';


--
-- Name: expenditure_evidence; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.expenditure_evidence (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    entity_type character varying(50) NOT NULL,
    entity_id uuid NOT NULL,
    storage_key character varying(500) NOT NULL,
    file_name character varying(255) NOT NULL,
    mime_type character varying(100) NOT NULL,
    size_bytes integer NOT NULL,
    uploaded_by_id uuid NOT NULL,
    uploaded_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    category public."ExpenditureEvidenceCategory" DEFAULT 'RECEIPT'::public."ExpenditureEvidenceCategory" NOT NULL,
    revision_id uuid
);


ALTER TABLE public.expenditure_evidence OWNER TO postgres;

--
-- Name: expenditure_report_delivery_attempts; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.expenditure_report_delivery_attempts (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    distribution_id uuid NOT NULL,
    attempt_number integer NOT NULL,
    outcome public."ReportDeliveryAttemptOutcome" NOT NULL,
    error_message text,
    alert_id uuid,
    metadata jsonb,
    attempted_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT exp_rep_att_number_positive_chk CHECK ((attempt_number >= 1))
);


ALTER TABLE public.expenditure_report_delivery_attempts OWNER TO postgres;

--
-- Name: expenditure_report_distributions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.expenditure_report_distributions (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    report_id uuid NOT NULL,
    recipient_user_id uuid NOT NULL,
    recipient_name_snapshot character varying(200),
    recipient_role_id uuid NOT NULL,
    recipient_role_name_snapshot character varying(150),
    channel public."ReportDistributionChannel" DEFAULT 'IN_APP'::public."ReportDistributionChannel" NOT NULL,
    is_required boolean DEFAULT true NOT NULL,
    status public."ReportDistributionStatus" DEFAULT 'PENDING'::public."ReportDistributionStatus" NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    next_retry_at timestamp(6) with time zone,
    lease_until timestamp(6) with time zone,
    last_error text,
    alert_id uuid,
    alert_idempotency_key character varying(255) NOT NULL,
    delivered_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT exp_rep_dist_attempt_nonneg_chk CHECK (((attempt_count >= 0) AND (max_attempts >= 1) AND (attempt_count <= max_attempts))),
    CONSTRAINT exp_rep_dist_delivered_at_chk CHECK (((status <> 'DELIVERED'::public."ReportDistributionStatus") OR ((delivered_at IS NOT NULL) AND (alert_id IS NOT NULL))))
);


ALTER TABLE public.expenditure_report_distributions OWNER TO postgres;

--
-- Name: expenditure_report_revisions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.expenditure_report_revisions (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    domain public."ExpenditureReportDomain" NOT NULL,
    fuel_purchase_report_id uuid,
    maintenance_cost_report_id uuid,
    revision_number integer NOT NULL,
    payload_snapshot jsonb NOT NULL,
    idempotency_key character varying(255),
    submitted_by_id uuid NOT NULL,
    submitted_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT exp_rev_domain_parent_chk CHECK ((((domain = 'FUEL_PURCHASE_REPORT'::public."ExpenditureReportDomain") AND (fuel_purchase_report_id IS NOT NULL) AND (maintenance_cost_report_id IS NULL)) OR ((domain = 'MAINTENANCE_COST_REPORT'::public."ExpenditureReportDomain") AND (maintenance_cost_report_id IS NOT NULL) AND (fuel_purchase_report_id IS NULL)))),
    CONSTRAINT exp_rev_number_positive_chk CHECK ((revision_number >= 1))
);


ALTER TABLE public.expenditure_report_revisions OWNER TO postgres;

--
-- Name: expenditure_verification_decisions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.expenditure_verification_decisions (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    action public."ExpenditureVerificationAction" NOT NULL,
    decided_by_id uuid NOT NULL,
    decided_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reason text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT exp_ver_dec_reason_chk CHECK (((action = 'VERIFY'::public."ExpenditureVerificationAction") OR ((reason IS NOT NULL) AND (btrim(reason) <> ''::text))))
);


ALTER TABLE public.expenditure_verification_decisions OWNER TO postgres;

--
-- Name: expenditure_verification_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.expenditure_verification_reports (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    domain public."ExpenditureReportDomain" NOT NULL,
    decision_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    fuel_purchase_report_id uuid,
    maintenance_cost_report_id uuid,
    report_number character varying(80) NOT NULL,
    report_snapshot jsonb NOT NULL,
    generated_by_id uuid NOT NULL,
    generated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT exp_ver_reports_domain_parent_chk CHECK ((((domain = 'FUEL_PURCHASE_REPORT'::public."ExpenditureReportDomain") AND (fuel_purchase_report_id IS NOT NULL) AND (maintenance_cost_report_id IS NULL)) OR ((domain = 'MAINTENANCE_COST_REPORT'::public."ExpenditureReportDomain") AND (maintenance_cost_report_id IS NOT NULL) AND (fuel_purchase_report_id IS NULL))))
);


ALTER TABLE public.expenditure_verification_reports OWNER TO postgres;

--
-- Name: fuel_prices; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.fuel_prices (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    fuel_type public."FuelType" NOT NULL,
    price_per_liter numeric(10,4) NOT NULL,
    source character varying(100) NOT NULL,
    source_region character varying(100),
    source_country character varying(100),
    effective_from timestamp(6) with time zone NOT NULL,
    effective_to timestamp(6) with time zone,
    is_current boolean DEFAULT false NOT NULL,
    fetched_at timestamp(6) with time zone,
    fetch_error character varying(1000),
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    currency character varying(10) DEFAULT 'ETB'::character varying NOT NULL,
    notes character varying(1000)
);


ALTER TABLE public.fuel_prices OWNER TO postgres;

--
-- Name: fuel_purchase_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.fuel_purchase_reports (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    fuel_request_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    fuel_record_id uuid,
    actual_liters numeric(10,3) NOT NULL,
    actual_unit_price numeric(10,4) NOT NULL,
    actual_total_cost numeric(12,2) NOT NULL,
    actual_odometer numeric(12,2),
    transaction_date timestamp(6) with time zone NOT NULL,
    station_provider character varying(200),
    receipt_number character varying(100),
    payment_reference character varying(200),
    status public."PurchaseReportStatus" DEFAULT 'SUBMITTED'::public."PurchaseReportStatus" NOT NULL,
    submitted_by_id uuid NOT NULL,
    submitted_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    verified_by_id uuid,
    verified_at timestamp(6) with time zone,
    verification_status public."VerificationStatus" DEFAULT 'PENDING'::public."VerificationStatus" NOT NULL,
    verification_notes character varying(1000),
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    supplier_phone character varying(50),
    current_revision_number integer DEFAULT 0 NOT NULL,
    CONSTRAINT fpr_current_rev_nonneg_chk CHECK ((current_revision_number >= 0))
);


ALTER TABLE public.fuel_purchase_reports OWNER TO postgres;

--
-- Name: fuel_records; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.fuel_records (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    fuel_type public."FuelType" NOT NULL,
    quantity_liters numeric(10,3) NOT NULL,
    unit_price numeric(10,4),
    odometer numeric(12,2),
    transaction_date timestamp(6) with time zone NOT NULL,
    station_provider character varying(200),
    receipt_number character varying(100),
    payment_reference character varying(200),
    is_full_tank boolean DEFAULT false NOT NULL,
    recorded_by_id uuid NOT NULL,
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    "totalCost" numeric(12,2) NOT NULL
);


ALTER TABLE public.fuel_records OWNER TO postgres;

--
-- Name: fuel_requests; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.fuel_requests (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    driver_id uuid,
    trip_id uuid,
    request_type public."FuelRequestType" NOT NULL,
    fuel_type public."FuelType" NOT NULL,
    estimated_liters numeric(10,3) NOT NULL,
    estimated_unit_price numeric(10,4),
    estimated_total_cost numeric(12,2) NOT NULL,
    purpose character varying(200) NOT NULL,
    requested_date timestamp(6) with time zone NOT NULL,
    status public."FuelRequestStatus" DEFAULT 'PENDING'::public."FuelRequestStatus" NOT NULL,
    approved_by_id uuid,
    approved_at timestamp(6) with time zone,
    rejection_reason character varying(500),
    requested_by_id uuid NOT NULL,
    idempotency_key character varying(255),
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    current_odometer numeric(12,2),
    distance_km numeric(12,2),
    consumption_rate numeric(12,4),
    consumption_rate_source character varying(100),
    calculation_snapshot jsonb,
    purchase_action_at timestamp(6) with time zone,
    purchase_action_by_id uuid,
    purchase_action_by_user_id uuid,
    lifecycle_stage public."OperationalLifecycleStage"
);


ALTER TABLE public.fuel_requests OWNER TO postgres;

--
-- Name: geofence_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.geofence_events (
    id bigint NOT NULL,
    organization_id uuid NOT NULL,
    geofence_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    gps_location_id bigint,
    event_type public."GeofenceEventType" NOT NULL,
    occurred_at timestamp(6) with time zone NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    violation_type public."GeofenceRestrictionRule",
    is_inferred_pass_through boolean DEFAULT false NOT NULL,
    idempotency_key character varying(255)
);


ALTER TABLE public.geofence_events OWNER TO postgres;

--
-- Name: geofence_events_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.geofence_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.geofence_events_id_seq OWNER TO postgres;

--
-- Name: geofence_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.geofence_events_id_seq OWNED BY public.geofence_events.id;


--
-- Name: geofence_vehicle_assignments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.geofence_vehicle_assignments (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    geofence_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.geofence_vehicle_assignments OWNER TO postgres;

--
-- Name: geofence_vehicle_states; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.geofence_vehicle_states (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    geofence_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    position_status public."GeofencePositionStatus" DEFAULT 'UNKNOWN'::public."GeofencePositionStatus" NOT NULL,
    last_evaluated_at timestamp(6) with time zone,
    last_evaluated_lat numeric(10,7),
    last_evaluated_lng numeric(10,7),
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.geofence_vehicle_states OWNER TO postgres;

--
-- Name: geofences; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.geofences (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    geometry jsonb NOT NULL,
    status public."GeofenceStatus" DEFAULT 'ACTIVE'::public."GeofenceStatus" NOT NULL,
    created_by_id uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    purpose public."GeofencePurpose" DEFAULT 'OPERATIONAL'::public."GeofencePurpose" NOT NULL,
    restriction_rule public."GeofenceRestrictionRule",
    vehicle_scope public."GeofenceVehicleScope" DEFAULT 'ALL_ORGANIZATION_VEHICLES'::public."GeofenceVehicleScope" NOT NULL,
    alert_on_entry boolean DEFAULT true NOT NULL,
    alert_on_exit boolean DEFAULT true NOT NULL,
    violation_alert_enabled boolean DEFAULT true NOT NULL,
    violation_alert_severity public."AlertSeverity" DEFAULT 'CRITICAL'::public."AlertSeverity" NOT NULL,
    CONSTRAINT geofences_purpose_restriction_rule_chk CHECK ((((purpose = 'RESTRICTED'::public."GeofencePurpose") AND (restriction_rule IS NOT NULL)) OR ((purpose = 'OPERATIONAL'::public."GeofencePurpose") AND (restriction_rule IS NULL))))
);


ALTER TABLE public.geofences OWNER TO postgres;

--
-- Name: gps_device_audit_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.gps_device_audit_events (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    gps_device_id uuid,
    vehicle_id uuid,
    actor_id uuid,
    actor_label character varying(150) NOT NULL,
    action public."GPSDeviceAuditAction" NOT NULL,
    reason text,
    metadata jsonb,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.gps_device_audit_events OWNER TO postgres;

--
-- Name: gps_devices; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.gps_devices (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid,
    device_identifier character varying(150) NOT NULL,
    device_model character varying(100),
    status public."GPSDeviceStatus" DEFAULT 'INACTIVE'::public."GPSDeviceStatus" NOT NULL,
    installed_at timestamp(6) with time zone,
    last_seen_at timestamp(6) with time zone,
    notes text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    source_type public."GPSSourceType" DEFAULT 'HARDWARE'::public."GPSSourceType" NOT NULL,
    connection_status public."GPSConnectionStatus" DEFAULT 'UNKNOWN'::public."GPSConnectionStatus" NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    priority integer DEFAULT 100 NOT NULL,
    auto_failover_enabled boolean DEFAULT true NOT NULL,
    recovery_policy public."GPSSourceRecoveryPolicy" DEFAULT 'MANUAL'::public."GPSSourceRecoveryPolicy" NOT NULL,
    stale_threshold_seconds integer DEFAULT 180 NOT NULL,
    consecutive_healthy_pings integer DEFAULT 0 NOT NULL,
    auth_token_hash character varying(255),
    auth_token_prefix character varying(16),
    last_location_at timestamp(6) with time zone,
    last_disconnected_at timestamp(6) with time zone,
    last_latitude numeric(10,7),
    last_longitude numeric(10,7),
    CONSTRAINT gps_devices_persistent_source_type_check CHECK ((source_type <> 'SMARTPHONE'::public."GPSSourceType")),
    CONSTRAINT gps_devices_stale_threshold_check CHECK (((stale_threshold_seconds >= 10) AND (stale_threshold_seconds <= 86400)))
);


ALTER TABLE public.gps_devices OWNER TO postgres;

--
-- Name: gps_locations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.gps_locations (
    id bigint NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    gps_device_id uuid,
    latitude numeric(10,7) NOT NULL,
    longitude numeric(10,7) NOT NULL,
    altitude numeric(10,2),
    accuracy numeric(10,2),
    speed numeric(10,2),
    heading numeric(6,2),
    odometer numeric(12,2),
    ignition_status boolean,
    recorded_at timestamp(6) with time zone NOT NULL,
    received_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    source_type public."GPSSourceType" DEFAULT 'HARDWARE'::public."GPSSourceType" NOT NULL,
    trip_id uuid,
    tracking_session_id uuid,
    is_moving boolean,
    idempotency_key character varying(150)
);


ALTER TABLE public.gps_locations OWNER TO postgres;

--
-- Name: gps_locations_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.gps_locations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.gps_locations_id_seq OWNER TO postgres;

--
-- Name: gps_locations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.gps_locations_id_seq OWNED BY public.gps_locations.id;


--
-- Name: locations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.locations (
    id uuid NOT NULL,
    organization_id uuid,
    name character varying(200) NOT NULL,
    alternative_names text,
    region character varying(100),
    zone character varying(100),
    country_code character varying(10) DEFAULT 'ET'::character varying NOT NULL,
    latitude numeric(10,7),
    longitude numeric(10,7),
    place_id character varying(200),
    location_type public."LocationType" DEFAULT 'DESTINATION'::public."LocationType" NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    data_source public."LocationDataSource" DEFAULT 'PREDEFINED'::public."LocationDataSource" NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.locations OWNER TO postgres;

--
-- Name: maintenance_cost_report_parts; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.maintenance_cost_report_parts (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    part_name character varying(200) NOT NULL,
    part_number character varying(100),
    quantity numeric(10,3) NOT NULL,
    unit_price numeric(12,2) NOT NULL,
    total_price numeric(12,2) NOT NULL,
    notes character varying(500),
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT maint_cost_parts_quantity_pos_chk CHECK ((quantity > (0)::numeric)),
    CONSTRAINT maint_cost_parts_total_price_nonneg_chk CHECK ((total_price >= (0)::numeric)),
    CONSTRAINT maint_cost_parts_unit_price_nonneg_chk CHECK ((unit_price >= (0)::numeric))
);


ALTER TABLE public.maintenance_cost_report_parts OWNER TO postgres;

--
-- Name: maintenance_cost_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.maintenance_cost_reports (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    maintenance_request_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    maintenance_record_id uuid,
    actual_cost numeric(12,2) NOT NULL,
    service_provider character varying(200),
    service_date timestamp(6) with time zone NOT NULL,
    odometer numeric(12,2),
    description text,
    status public."CostReportStatus" DEFAULT 'SUBMITTED'::public."CostReportStatus" NOT NULL,
    submitted_by_id uuid NOT NULL,
    submitted_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    verified_by_id uuid,
    verified_at timestamp(6) with time zone,
    verification_status public."VerificationStatus" DEFAULT 'PENDING'::public."VerificationStatus" NOT NULL,
    verification_notes character varying(1000),
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    parts_cost numeric(12,2),
    labour_cost numeric(12,2),
    other_charges numeric(12,2),
    service_provider_phone character varying(50),
    work_report text,
    days_in_garage integer,
    current_revision_number integer DEFAULT 0 NOT NULL,
    CONSTRAINT mcr_current_rev_nonneg_chk CHECK ((current_revision_number >= 0)),
    CONSTRAINT mcr_days_in_garage_nonneg_chk CHECK (((days_in_garage IS NULL) OR (days_in_garage >= 0)))
);


ALTER TABLE public.maintenance_cost_reports OWNER TO postgres;

--
-- Name: maintenance_execution_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.maintenance_execution_events (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    maintenance_request_id uuid NOT NULL,
    occurrence_id uuid,
    event_type public."MaintenanceExecutionEventType" NOT NULL,
    confirmation_status public."MaintenanceEventConfirmationStatus" DEFAULT 'PENDING_CONFIRMATION'::public."MaintenanceEventConfirmationStatus" NOT NULL,
    reported_by_id uuid NOT NULL,
    reported_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    confirmed_by_id uuid,
    confirmed_at timestamp(6) with time zone,
    rejection_reason text,
    odometer numeric(12,2),
    notes text,
    idempotency_key character varying(255),
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT mee_confirmation_consistency_chk CHECK ((((confirmation_status = 'PENDING_CONFIRMATION'::public."MaintenanceEventConfirmationStatus") AND (confirmed_at IS NULL) AND (confirmed_by_id IS NULL)) OR ((confirmation_status = ANY (ARRAY['CONFIRMED'::public."MaintenanceEventConfirmationStatus", 'REJECTED'::public."MaintenanceEventConfirmationStatus"])) AND (confirmed_at IS NOT NULL) AND (confirmed_by_id IS NOT NULL)))),
    CONSTRAINT mee_rejection_reason_chk CHECK (((confirmation_status <> 'REJECTED'::public."MaintenanceEventConfirmationStatus") OR ((rejection_reason IS NOT NULL) AND (btrim(rejection_reason) <> ''::text))))
);


ALTER TABLE public.maintenance_execution_events OWNER TO postgres;

--
-- Name: maintenance_records; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.maintenance_records (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    maintenance_type public."MaintenanceType" NOT NULL,
    title character varying(200) NOT NULL,
    description text,
    maintenance_date date NOT NULL,
    odometer numeric(12,2),
    cost numeric(12,2),
    service_provider character varying(200),
    status public."MaintenanceStatus" DEFAULT 'COMPLETED'::public."MaintenanceStatus" NOT NULL,
    notes text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    reported_by_id uuid,
    reported_at timestamp(6) with time zone
);


ALTER TABLE public.maintenance_records OWNER TO postgres;

--
-- Name: maintenance_requests; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.maintenance_requests (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    maintenance_type public."MaintenanceType" NOT NULL,
    title character varying(200) NOT NULL,
    description text,
    estimated_cost numeric(12,2),
    requested_date timestamp(6) with time zone NOT NULL,
    preferred_service_date timestamp(6) with time zone,
    status public."MaintenanceRequestStatus" DEFAULT 'PENDING'::public."MaintenanceRequestStatus" NOT NULL,
    requested_by_id uuid NOT NULL,
    approved_by_id uuid,
    approved_at timestamp(6) with time zone,
    rejection_reason character varying(500),
    linked_schedule_id uuid,
    linked_record_id uuid,
    idempotency_key character varying(255),
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    execution_status public."MaintenanceExecutionStatus" DEFAULT 'APPROVED'::public."MaintenanceExecutionStatus" NOT NULL,
    issue_category character varying(100),
    urgency public."MaintenanceUrgency" DEFAULT 'MEDIUM'::public."MaintenanceUrgency" NOT NULL,
    odometer numeric(12,2),
    scheduled_date timestamp(6) with time zone,
    workshop character varying(200),
    assigned_personnel_id uuid,
    scheduling_notes character varying(1000),
    beneficiary_id uuid,
    driver_id uuid,
    lifecycle_stage public."OperationalLifecycleStage"
);


ALTER TABLE public.maintenance_requests OWNER TO postgres;

--
-- Name: maintenance_schedule_occurrences; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.maintenance_schedule_occurrences (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    schedule_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    maintenance_type public."MaintenanceType" NOT NULL,
    cycle_key character varying(120) NOT NULL,
    cycle_sequence integer DEFAULT 1 NOT NULL,
    status public."PreventiveOccurrenceStatus" DEFAULT 'DUE'::public."PreventiveOccurrenceStatus" NOT NULL,
    due_date date,
    due_odometer numeric(12,2),
    detected_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    resolved_driver_id uuid,
    driver_resolved_at timestamp(6) with time zone,
    authorized_by_role_id uuid,
    authorized_by_id uuid,
    authorized_at timestamp(6) with time zone,
    authorization_notes text,
    deferred_reason text,
    maintenance_request_id uuid,
    schedule_snapshot jsonb,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    driver_resolution_status character varying(40),
    driver_resolution_note character varying(500),
    deferred_by_id uuid,
    deferred_at timestamp(6) with time zone,
    postponed_due_date date,
    work_order_number character varying(60),
    work_order_snapshot jsonb,
    work_order_issued_at timestamp(6) with time zone,
    work_order_issued_by_id uuid,
    CONSTRAINT mso_auth_consistency_chk CHECK ((((authorized_at IS NULL) AND (authorized_by_id IS NULL)) OR ((authorized_at IS NOT NULL) AND (authorized_by_id IS NOT NULL)))),
    CONSTRAINT mso_cycle_key_nonempty_chk CHECK ((btrim((cycle_key)::text) <> ''::text)),
    CONSTRAINT mso_cycle_sequence_positive_chk CHECK ((cycle_sequence >= 1)),
    CONSTRAINT mso_deferral_consistency_chk CHECK ((((deferred_at IS NULL) AND (deferred_by_id IS NULL)) OR ((deferred_at IS NOT NULL) AND (deferred_by_id IS NOT NULL)))),
    CONSTRAINT mso_driver_resolved_chk CHECK (((resolved_driver_id IS NULL) OR (driver_resolved_at IS NOT NULL))),
    CONSTRAINT mso_work_order_consistency_chk CHECK ((((work_order_number IS NULL) AND (work_order_issued_at IS NULL) AND (work_order_issued_by_id IS NULL)) OR ((work_order_number IS NOT NULL) AND (work_order_issued_at IS NOT NULL) AND (work_order_issued_by_id IS NOT NULL))))
);


ALTER TABLE public.maintenance_schedule_occurrences OWNER TO postgres;

--
-- Name: maintenance_schedules; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.maintenance_schedules (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    maintenance_type public."MaintenanceType" NOT NULL,
    title character varying(200) NOT NULL,
    description text,
    interval_km numeric(12,2),
    interval_days integer,
    last_service_date date,
    last_service_odometer numeric(12,2),
    next_service_date date,
    next_service_odometer numeric(12,2),
    status public."MaintenanceStatus" DEFAULT 'SCHEDULED'::public."MaintenanceStatus" NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    driver_id uuid,
    is_recurring boolean DEFAULT false NOT NULL,
    current_cycle_sequence integer DEFAULT 1 NOT NULL,
    CONSTRAINT ms_current_cycle_sequence_positive_chk CHECK ((current_cycle_sequence >= 1))
);


ALTER TABLE public.maintenance_schedules OWNER TO postgres;

--
-- Name: mobile_auth_sessions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.mobile_auth_sessions (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    device_id character varying(255) NOT NULL,
    device_name character varying(255),
    device_model character varying(255),
    os_version character varying(100),
    app_version character varying(50),
    fcm_token character varying(500),
    last_ip_address character varying(100),
    last_activity_at timestamp(6) with time zone,
    expires_at timestamp(6) with time zone NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revoked_at timestamp(6) with time zone,
    revoked_reason character varying(255),
    geofence_enabled boolean DEFAULT true NOT NULL,
    geofence_violated boolean DEFAULT false NOT NULL
);


ALTER TABLE public.mobile_auth_sessions OWNER TO postgres;

--
-- Name: mobile_refresh_tokens; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.mobile_refresh_tokens (
    id uuid NOT NULL,
    session_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    token_hash character varying(255) NOT NULL,
    expires_at timestamp(6) with time zone NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    used_at timestamp(6) with time zone,
    revoked_at timestamp(6) with time zone,
    revoked_reason character varying(255),
    replaced_by uuid
);


ALTER TABLE public.mobile_refresh_tokens OWNER TO postgres;

--
-- Name: operational_responsibility_configs; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.operational_responsibility_configs (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    responsibility_type public."OperationalResponsibilityType" NOT NULL,
    role_id uuid NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    updated_by_id uuid,
    notes character varying(500),
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.operational_responsibility_configs OWNER TO postgres;

--
-- Name: organization_applications; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.organization_applications (
    id uuid NOT NULL,
    organization_name character varying(150) NOT NULL,
    contact_email character varying(255) NOT NULL,
    phone character varying(30),
    description text,
    status public."OrganizationApplicationStatus" DEFAULT 'PENDING'::public."OrganizationApplicationStatus" NOT NULL,
    payment_status public."OrganizationPaymentStatus" DEFAULT 'NOT_REQUIRED'::public."OrganizationPaymentStatus" NOT NULL,
    review_notes text,
    reviewed_by_id uuid,
    reviewed_at timestamp(6) with time zone,
    organization_id uuid,
    submitted_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    city character varying(100),
    country character varying(100),
    "departmentCount" integer,
    "estimatedFleetSize" character varying(50),
    "officialDocumentFileName" character varying(255),
    "officialDocumentKey" character varying(500),
    "officialDocumentMimeType" character varying(100),
    "officialDocumentSize" integer,
    "organizationType" public."OrganizationType",
    region character varying(100),
    "streetAddress" character varying(255),
    website character varying(255),
    application_number character varying(32) NOT NULL,
    rejection_reason text,
    previous_application_id uuid,
    official_document_hash character varying(64)
);


ALTER TABLE public.organization_applications OWNER TO postgres;

--
-- Name: organization_invitations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.organization_invitations (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_by_id uuid NOT NULL,
    token_hash character varying(255) NOT NULL,
    expires_at timestamp(6) with time zone NOT NULL,
    consumed_at timestamp(6) with time zone,
    revoked_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.organization_invitations OWNER TO postgres;

--
-- Name: organization_locations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.organization_locations (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(200) NOT NULL,
    description text,
    address text,
    latitude numeric(10,7),
    longitude numeric(10,7),
    place_id character varying(200),
    location_category character varying(100),
    is_active boolean DEFAULT true NOT NULL,
    created_by_id uuid NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.organization_locations OWNER TO postgres;

--
-- Name: organization_monitoring_configs; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.organization_monitoring_configs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    prolonged_idle_threshold_minutes integer DEFAULT 15 NOT NULL,
    max_idle_before_stop_minutes integer DEFAULT 5 NOT NULL,
    idle_continuity_window_minutes integer DEFAULT 10 NOT NULL,
    max_idle_duration_before_inactive_hours integer DEFAULT 2 NOT NULL,
    inactive_threshold_hours integer DEFAULT 24 NOT NULL,
    stop_duration_threshold_minutes integer DEFAULT 10 NOT NULL,
    unusual_stop_duration_minutes integer DEFAULT 60 NOT NULL,
    offline_alert_threshold_minutes integer DEFAULT 30 NOT NULL,
    min_data_duration_for_state_minutes integer DEFAULT 5 NOT NULL,
    speed_threshold_kmh integer,
    speed_violation_duration_seconds integer DEFAULT 10 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.organization_monitoring_configs OWNER TO postgres;

--
-- Name: organization_roles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.organization_roles (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(150) NOT NULL,
    slug character varying(100) NOT NULL,
    description text,
    role_type public."RoleType" DEFAULT 'CUSTOM'::public."RoleType" NOT NULL,
    status public."RoleStatus" DEFAULT 'ACTIVE'::public."RoleStatus" NOT NULL,
    scope_allowed public."RoleScopeAllowed" DEFAULT 'ORGANIZATION_ONLY'::public."RoleScopeAllowed" NOT NULL,
    is_system_role boolean DEFAULT false NOT NULL,
    created_by_id uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    deleted_by_id uuid,
    CONSTRAINT organization_roles_built_in_check CHECK ((((role_type = 'BUILT_IN'::public."RoleType") AND (is_system_role = true)) OR ((role_type = 'CUSTOM'::public."RoleType") AND (is_system_role = false))))
);


ALTER TABLE public.organization_roles OWNER TO postgres;

--
-- Name: organization_status_history; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.organization_status_history (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    previous_status public."OrganizationStatus" NOT NULL,
    new_status public."OrganizationStatus" NOT NULL,
    changed_by_id uuid NOT NULL,
    reason text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT organization_status_history_status_changed_chk CHECK ((previous_status <> new_status))
);


ALTER TABLE public.organization_status_history OWNER TO postgres;

--
-- Name: organizations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.organizations (
    id uuid NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    status public."OrganizationStatus" DEFAULT 'ACTIVE'::public."OrganizationStatus" NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    code character varying(20),
    contact_email character varying(255),
    phone character varying(30),
    city character varying(100),
    country character varying(100),
    "departmentCount" integer,
    "estimatedFleetSize" character varying(50),
    "organizationType" public."OrganizationType",
    region character varying(100),
    "streetAddress" character varying(255),
    website character varying(255),
    currency character varying(10) DEFAULT 'ETB'::character varying NOT NULL,
    small_vehicle_consumption_l_per_100km numeric(8,3) DEFAULT 10 NOT NULL,
    large_vehicle_consumption_l_per_100km numeric(8,3) DEFAULT 15 NOT NULL,
    fuel_reserve_percent numeric(5,2) DEFAULT 0 NOT NULL,
    fuel_settings_updated_by_id uuid
);


ALTER TABLE public.organizations OWNER TO postgres;

--
-- Name: password_reset_tokens; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.password_reset_tokens (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    token_hash character varying(255) NOT NULL,
    expires_at timestamp(6) with time zone NOT NULL,
    used_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.password_reset_tokens OWNER TO postgres;

--
-- Name: permissions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.permissions (
    id uuid NOT NULL,
    code character varying(100) NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    category character varying(100) NOT NULL,
    is_platform_only boolean DEFAULT false NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.permissions OWNER TO postgres;

--
-- Name: push_deliveries; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.push_deliveries (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    alert_id uuid NOT NULL,
    registration_id uuid NOT NULL,
    recipient_user_id uuid NOT NULL,
    status public."PushDeliveryStatus" DEFAULT 'PENDING'::public."PushDeliveryStatus" NOT NULL,
    expo_ticket_id character varying(255),
    expo_error_code character varying(100),
    last_error character varying(500),
    attempt_count integer DEFAULT 0 NOT NULL,
    next_retry_at timestamp(6) with time zone,
    sent_at timestamp(6) with time zone,
    receipt_checked_at timestamp(6) with time zone,
    delivered_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT push_deliveries_attempt_count_nonneg_chk CHECK ((attempt_count >= 0))
);


ALTER TABLE public.push_deliveries OWNER TO postgres;

--
-- Name: push_device_registrations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.push_device_registrations (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    mobile_session_id uuid,
    expo_push_token character varying(255) NOT NULL,
    platform public."PushDevicePlatform" NOT NULL,
    device_name character varying(150),
    app_version character varying(50),
    is_active boolean DEFAULT true NOT NULL,
    last_registered_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deactivated_at timestamp(6) with time zone,
    deactivation_reason character varying(100),
    last_error character varying(500),
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.push_device_registrations OWNER TO postgres;

--
-- Name: role_permission_audit_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.role_permission_audit_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    actor_id uuid,
    role_id uuid NOT NULL,
    role_slug character varying(100) NOT NULL,
    permission_id uuid,
    permission_code character varying(100) NOT NULL,
    action public."RolePermissionAuditAction" NOT NULL,
    previous_effective boolean NOT NULL,
    new_effective boolean NOT NULL,
    batch_id uuid,
    metadata jsonb,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.role_permission_audit_events OWNER TO postgres;

--
-- Name: role_permission_overrides; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.role_permission_overrides (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL,
    action public."PermissionOverrideAction" NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.role_permission_overrides OWNER TO postgres;

--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.role_permissions (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL,
    is_baseline boolean DEFAULT false NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.role_permissions OWNER TO postgres;

--
-- Name: route_snapshots; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.route_snapshots (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    trip_id uuid,
    journey_type public."JourneyType" NOT NULL,
    origin character varying(200) NOT NULL,
    destination character varying(200) NOT NULL,
    origin_place_id character varying(200),
    destination_place_id character varying(200),
    intermediate_stops jsonb,
    leg_distances jsonb,
    total_distance_km numeric(12,2) NOT NULL,
    coordinates jsonb,
    provider character varying(100) NOT NULL,
    calculated_at timestamp(6) with time zone NOT NULL,
    is_superseded boolean DEFAULT false NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.route_snapshots OWNER TO postgres;

--
-- Name: smartphone_tracking_sessions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.smartphone_tracking_sessions (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    trip_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    user_id uuid NOT NULL,
    client_device_label character varying(150),
    client_session_key character varying(100),
    status public."SmartphoneTrackingSessionStatus" DEFAULT 'ACTIVE'::public."SmartphoneTrackingSessionStatus" NOT NULL,
    started_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_ping_at timestamp(6) with time zone,
    ended_at timestamp(6) with time zone,
    end_reason public."SmartphoneTrackingEndReason",
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.smartphone_tracking_sessions OWNER TO postgres;

--
-- Name: transportation_requests; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.transportation_requests (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    department_id uuid NOT NULL,
    requested_by_id uuid NOT NULL,
    reviewed_by_id uuid,
    purpose character varying(200) NOT NULL,
    description text NOT NULL,
    origin character varying(255) NOT NULL,
    destination character varying(255) NOT NULL,
    passenger_count integer NOT NULL,
    requested_start timestamp(6) with time zone NOT NULL,
    requested_end timestamp(6) with time zone NOT NULL,
    special_requirements text,
    notes text,
    status public."TransportationRequestStatus" DEFAULT 'PENDING'::public."TransportationRequestStatus" NOT NULL,
    reviewed_at timestamp(6) with time zone,
    rejection_reason text,
    cancellation_reason text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    category public."TransportationRequestCategory" DEFAULT 'NORMAL'::public."TransportationRequestCategory" NOT NULL,
    origin_country_name text,
    origin_country_code character varying(2),
    origin_place_id text,
    origin_latitude numeric(10,7),
    origin_longitude numeric(10,7),
    destination_country_name text,
    destination_country_code character varying(2),
    destination_place_id text,
    destination_latitude numeric(10,7),
    destination_longitude numeric(10,7),
    estimated_distance_km numeric(12,2),
    distance_source text,
    route_provider text,
    route_calculated_at timestamp(6) with time zone
);


ALTER TABLE public.transportation_requests OWNER TO postgres;

--
-- Name: trip_completion_report_revisions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trip_completion_report_revisions (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    completion_report_id uuid NOT NULL,
    revision_number integer NOT NULL,
    submitted_by_driver_id uuid NOT NULL,
    outcome public."TripCompletionOutcome" NOT NULL,
    description text,
    submitted_end_odometer numeric(12,2),
    odometer_unavailable_reason text,
    submitted_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.trip_completion_report_revisions OWNER TO postgres;

--
-- Name: trip_completion_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trip_completion_reports (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    trip_id uuid NOT NULL,
    submitted_by_driver_id uuid NOT NULL,
    outcome public."TripCompletionOutcome" NOT NULL,
    description text,
    submitted_end_odometer numeric(12,2),
    odometer_unavailable_reason text,
    review_status public."TripCompletionReviewStatus" DEFAULT 'PENDING_REVIEW'::public."TripCompletionReviewStatus" NOT NULL,
    reviewed_by_id uuid,
    reviewed_at timestamp(6) with time zone,
    review_notes text,
    submitted_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    resubmitted_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.trip_completion_reports OWNER TO postgres;

--
-- Name: trip_evidence; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trip_evidence (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    trip_id uuid NOT NULL,
    uploaded_by_id uuid NOT NULL,
    evidence_type public."TripEvidenceType" NOT NULL,
    storage_key character varying(500) NOT NULL,
    original_file_name character varying(255),
    mime_type character varying(100) NOT NULL,
    file_size_bytes integer NOT NULL,
    odometer_reading numeric(12,2),
    uploaded_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.trip_evidence OWNER TO postgres;

--
-- Name: trip_interruption_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trip_interruption_reports (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    trip_id uuid NOT NULL,
    reported_by_driver_id uuid NOT NULL,
    category public."TripInterruptionCategory" NOT NULL,
    description text NOT NULL,
    status public."TripInterruptionReportStatus" DEFAULT 'PENDING_REVIEW'::public."TripInterruptionReportStatus" NOT NULL,
    manager_decision public."TripInterruptionDecision",
    resolution_notes text,
    reviewed_by_id uuid,
    reviewed_at timestamp(6) with time zone,
    resolved_at timestamp(6) with time zone,
    reported_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.trip_interruption_reports OWNER TO postgres;

--
-- Name: trip_status_history; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trip_status_history (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    trip_id uuid NOT NULL,
    changed_by_id uuid NOT NULL,
    previous_status public."TripStatus",
    new_status public."TripStatus" NOT NULL,
    reason text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.trip_status_history OWNER TO postgres;

--
-- Name: trip_tracking_summaries; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trip_tracking_summaries (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    trip_id uuid NOT NULL,
    point_count integer DEFAULT 0 NOT NULL,
    first_recorded_at timestamp(6) with time zone,
    last_recorded_at timestamp(6) with time zone,
    start_latitude numeric(10,7),
    start_longitude numeric(10,7),
    end_latitude numeric(10,7),
    end_longitude numeric(10,7),
    gps_distance_km numeric(12,2),
    max_speed_kmh numeric(10,2),
    avg_speed_kmh numeric(10,2),
    moving_duration_seconds integer DEFAULT 0 NOT NULL,
    stationary_duration_seconds integer DEFAULT 0 NOT NULL,
    route_geometry jsonb,
    source_types_used public."GPSSourceType"[] NOT NULL,
    finalized_at timestamp(6) with time zone,
    expires_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.trip_tracking_summaries OWNER TO postgres;

--
-- Name: trips; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trips (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    transportation_request_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    scheduled_start timestamp(6) with time zone NOT NULL,
    scheduled_end timestamp(6) with time zone NOT NULL,
    actual_start timestamp(6) with time zone,
    actual_end timestamp(6) with time zone,
    status public."TripStatus" DEFAULT 'SCHEDULED'::public."TripStatus" NOT NULL,
    start_odometer numeric(12,2),
    end_odometer numeric(12,2),
    distance_km numeric(12,2),
    notes text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    distance_source text,
    route_provider text,
    distance_calculated_at timestamp(6) with time zone
);


ALTER TABLE public.trips OWNER TO postgres;

--
-- Name: user_role_assignments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.user_role_assignments (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL,
    department_id uuid,
    status public."RoleAssignmentStatus" DEFAULT 'ACTIVE'::public."RoleAssignmentStatus" NOT NULL,
    assigned_by_id uuid,
    assigned_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revoked_by_id uuid,
    revoked_at timestamp(6) with time zone,
    revocation_reason text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT user_role_assignments_revocation_check CHECK ((((status = 'REVOKED'::public."RoleAssignmentStatus") AND (revoked_at IS NOT NULL) AND (revocation_reason IS NOT NULL)) OR ((status <> 'REVOKED'::public."RoleAssignmentStatus") AND (revoked_at IS NULL) AND (revocation_reason IS NULL))))
);


ALTER TABLE public.user_role_assignments OWNER TO postgres;

--
-- Name: users; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.users (
    id uuid NOT NULL,
    organization_id uuid,
    department_id uuid,
    email character varying(255),
    password_hash text,
    phone character varying(30),
    profile_picture_url text,
    role public."UserRole" NOT NULL,
    status public."UserStatus" DEFAULT 'ACTIVE'::public."UserStatus" NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    first_name character varying(150),
    last_name character varying(150),
    middle_name character varying(150),
    pending_email character varying(255),
    deleted_by_id uuid,
    CONSTRAINT users_role_scope_check CHECK ((((role = 'SYSTEM_ADMINISTRATOR'::public."UserRole") AND (organization_id IS NULL) AND (department_id IS NULL)) OR ((role = 'DEPARTMENT_USER'::public."UserRole") AND (organization_id IS NOT NULL) AND (department_id IS NOT NULL)) OR ((role = 'CUSTOM'::public."UserRole") AND (organization_id IS NOT NULL)) OR ((role <> ALL (ARRAY['SYSTEM_ADMINISTRATOR'::public."UserRole", 'DEPARTMENT_USER'::public."UserRole", 'CUSTOM'::public."UserRole"])) AND (organization_id IS NOT NULL) AND (department_id IS NULL))))
);


ALTER TABLE public.users OWNER TO postgres;

--
-- Name: vehicle_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.vehicle_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    event_type public."VehicleEventType" NOT NULL,
    status public."VehicleEventStatus" DEFAULT 'ACTIVE'::public."VehicleEventStatus" NOT NULL,
    started_at timestamp(6) with time zone NOT NULL,
    detected_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    ended_at timestamp(6) with time zone,
    acknowledged_at timestamp(6) with time zone,
    acknowledged_by_id uuid,
    dismissed_at timestamp(6) with time zone,
    dismissed_by_id uuid,
    dismissed_reason text,
    start_latitude numeric(10,7),
    start_longitude numeric(10,7),
    end_latitude numeric(10,7),
    end_longitude numeric(10,7),
    duration_minutes integer,
    max_idle_minutes integer,
    max_speed_kmh numeric(10,2),
    threshold_used jsonb,
    trip_id uuid,
    gps_device_id uuid,
    source_type public."GPSSourceType",
    evidence_summary text,
    metadata jsonb,
    alert_id uuid,
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    severity public."VehicleEventSeverity" NOT NULL
);


ALTER TABLE public.vehicle_events OWNER TO postgres;

--
-- Name: vehicle_tracking_states; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.vehicle_tracking_states (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    active_source_type public."GPSSourceType",
    active_gps_device_id uuid,
    is_fallback_active boolean DEFAULT false NOT NULL,
    manual_override_device_id uuid,
    manual_override_by_id uuid,
    manual_override_at timestamp(6) with time zone,
    manual_override_reason text,
    primary_recovered_pending boolean DEFAULT false NOT NULL,
    tracking_status public."VehicleTrackingStatus" DEFAULT 'UNTRACKED'::public."VehicleTrackingStatus" NOT NULL,
    movement_status public."VehicleMovementStatus" DEFAULT 'UNKNOWN'::public."VehicleMovementStatus" NOT NULL,
    latitude numeric(10,7),
    longitude numeric(10,7),
    speed numeric(10,2),
    heading numeric(6,2),
    altitude numeric(10,2),
    accuracy numeric(10,2),
    ignition_status boolean,
    last_recorded_at timestamp(6) with time zone,
    last_received_at timestamp(6) with time zone,
    active_trip_id uuid,
    updated_at timestamp(6) with time zone NOT NULL
);


ALTER TABLE public.vehicle_tracking_states OWNER TO postgres;

--
-- Name: vehicles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.vehicles (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    registration_number character varying(50) NOT NULL,
    vin character varying(17),
    make character varying(100),
    model character varying(100),
    year integer,
    color character varying(50),
    vehicle_type character varying(100),
    status public."VehicleStatus" DEFAULT 'ACTIVE'::public."VehicleStatus" NOT NULL,
    availability public."VehicleAvailability" DEFAULT 'AVAILABLE'::public."VehicleAvailability" NOT NULL,
    fuel_type character varying(50),
    seating_capacity integer,
    current_odometer numeric(12,2),
    notes text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    deleted_at timestamp(6) with time zone,
    powertrain_type public."VehiclePowertrainType",
    battery_capacity_kwh numeric(10,2),
    tank_capacity_liters numeric(10,2),
    expected_fuel_consumption_km_per_liter numeric(6,2),
    expected_electricity_kwh_per_100km numeric(6,2),
    consumption_deviation_threshold_percent integer DEFAULT 20,
    last_service_odometer numeric(12,2),
    next_service_odometer numeric(12,2),
    remaining_mileage numeric(12,2),
    remaining_mileage_percentage numeric(6,2),
    service_mileage numeric(12,2),
    CONSTRAINT vehicles_battery_capacity_kwh_chk CHECK (((battery_capacity_kwh IS NULL) OR (battery_capacity_kwh > (0)::numeric))),
    CONSTRAINT vehicles_tank_capacity_liters_chk CHECK (((tank_capacity_liters IS NULL) OR (tank_capacity_liters > (0)::numeric)))
);


ALTER TABLE public.vehicles OWNER TO postgres;

--
-- Name: COLUMN vehicles.expected_fuel_consumption_km_per_liter; Type: COMMENT; Schema: public; Owner: postgres
--

COMMENT ON COLUMN public.vehicles.expected_fuel_consumption_km_per_liter IS 'Expected fuel consumption baseline in km/L for this vehicle';


--
-- Name: COLUMN vehicles.expected_electricity_kwh_per_100km; Type: COMMENT; Schema: public; Owner: postgres
--

COMMENT ON COLUMN public.vehicles.expected_electricity_kwh_per_100km IS 'Expected electricity consumption baseline in kWh/100km for this vehicle';


--
-- Name: COLUMN vehicles.consumption_deviation_threshold_percent; Type: COMMENT; Schema: public; Owner: postgres
--

COMMENT ON COLUMN public.vehicles.consumption_deviation_threshold_percent IS 'Configurable deviation threshold percent for abnormal consumption flagging';


--
-- Name: workflow_config_audit_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.workflow_config_audit_events (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    workflow_id uuid,
    version_id uuid,
    stage_id uuid,
    action public."WorkflowConfigAuditAction" NOT NULL,
    actor_id uuid,
    actor_label character varying(150) NOT NULL,
    entity_label character varying(200) NOT NULL,
    reason text,
    metadata jsonb,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.workflow_config_audit_events OWNER TO postgres;

--
-- Name: geofence_events id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_events ALTER COLUMN id SET DEFAULT nextval('public.geofence_events_id_seq'::regclass);


--
-- Name: gps_locations id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_locations ALTER COLUMN id SET DEFAULT nextval('public.gps_locations_id_seq'::regclass);


--
-- Data for Name: _ExpenditureEvidenceFuelPurchaseReport; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."_ExpenditureEvidenceFuelPurchaseReport" ("A", "B") FROM stdin;
\.


--
-- Data for Name: _ExpenditureEvidenceMaintenanceCostReport; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."_ExpenditureEvidenceMaintenanceCostReport" ("A", "B") FROM stdin;
\.


--
-- Data for Name: _prisma_migrations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public._prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count) FROM stdin;
b0e72f47-8a40-4e15-ab14-ea56f48f9b23	d93e1451060803bf9ee917c21f8e3183f34ca8e74da42b737cfcd607b4b59740	2026-12-18 17:13:21.738784+03	20261113093306_add_driver_preferred_vehicle	\N	\N	2026-12-18 17:13:18.547415+03	1
98269c88-4a3f-4aa7-af6f-540663b96959	490d3f302cc907dceafcf15d28d03ba5f1821fd2743da5062f55e457760a8c9f	2026-11-06 10:59:32.647641+03	20260912141131_init	\N	\N	2026-11-06 10:59:31.937116+03	1
5b8cb796-342a-4ff7-9bfe-5f2088d9c46f	642dc6ab56145020d15662ba310c45eae2a42e87dc6407b449b03768d8bd7854	2026-11-06 10:59:32.679129+03	20261019134813_email_case_insensitive	\N	\N	2026-11-06 10:59:32.658259+03	1
6d6d7746-19ec-48a1-a909-784e47a77649	9501e2e65820d13ee9d1bc1be7fb0bae6c422439a641395a0a9e2512ea1c8508	2026-12-18 17:18:15.096994+03	20261130120000_add_custom_user_role_enum	\N	\N	2026-12-18 17:18:15.081797+03	1
81ed467d-a9f0-449f-bdf7-837386c2afcb	3e33ca442692267af0b09bbf6c81d640bdc43d8406ef597cde4370cce6248bd6	2026-11-06 10:59:32.709892+03	20261020030113_split_user_name_fields	\N	\N	2026-11-06 10:59:32.68582+03	1
567aa574-0f01-4cac-a761-c42ea0baf363	9f5cece9a7ebf99c6f293f7b4f1d53a3d4b30e2f025de5f1a5443c12384c386b	2026-12-18 17:13:23.633061+03	20261116120841_add_driver_trip_workflow	\N	\N	2026-12-18 17:13:21.758498+03	1
690fc43a-ae58-4826-9cea-f764db6958cc	2dd122dc1f36f0127cdc199732b8a148d116a00643dc57a5001a3caa703d5796	2026-11-06 10:59:32.729454+03	20261020050000_user_role_scope_check	\N	\N	2026-11-06 10:59:32.711117+03	1
0bb3f805-24fd-4493-811d-fde6473d9ef2	3384e09ef6c65853115d022a588d6507a285faf19e246fb33c17f86a39a8d900	2026-11-06 10:59:32.84174+03	20261020090000_organization_onboarding	\N	\N	2026-11-06 10:59:32.734934+03	1
c45e8ca0-0214-4ed6-a232-450a5c71c82f	ed9a187ea9a1de59f7de7d49c6dd3bc988411608a8bfadd21376bff0e04ba473	2026-11-06 10:59:32.890898+03	20261021082103_administrator_email_verification	\N	\N	2026-11-06 10:59:32.847508+03	1
dda6ec52-596d-47de-9b9e-7572c98e8d2d	923353b1b1ad72039891e9fe44bcefdb8ca6e4cefb7019c2c1827c30f49f3930	2026-12-18 17:13:23.699137+03	20261120210524_add_organization_registration_fields	\N	\N	2026-12-18 17:13:23.640799+03	1
4f0b5014-0f6d-4d1e-990b-6ad07b1b4b91	21450f472599fb461930702f10b35dd7caab7a850d5a62779b94b38cd195eaf6	2026-11-06 10:59:32.911597+03	20261021091503_allow_incomplete_invited_users	\N	\N	2026-11-06 10:59:32.895986+03	1
1b998917-61dd-4ed4-a999-83898adee127	9b72a7429c2c1d1520d994c0dbdc9e1b726c3104baed9f0ba3c2b62400158545	2026-11-06 10:59:33.036649+03	20261022144404_department_user_onboarding	\N	\N	2026-11-06 10:59:32.916639+03	1
73afe925-02a2-47af-b449-02a7f0bb20c7	4a6a95d6c9dc80ac32b99b68c8dea6f6807d58f8a3342d14b9ad6445604db6d7	\N	20261122173043_organization_rbac_foundation	\N	2026-12-18 17:18:05.016294+03	2026-12-18 17:13:23.708223+03	0
fea72a23-ad46-4a57-9534-240c660e5d0b	b90906e982f5083b9b2d7b7a156ba19b238f534f66d63567cfb75c22a031169f	2026-11-06 10:59:33.067568+03	20261024023042_persist_department_registration_tokens	\N	\N	2026-11-06 10:59:33.041961+03	1
db995029-b0e6-41da-b0d5-4adf00681fa4	4a6a95d6c9dc80ac32b99b68c8dea6f6807d58f8a3342d14b9ad6445604db6d7	2026-12-18 17:18:05.077171+03	20261122173043_organization_rbac_foundation		\N	2026-12-18 17:18:05.077171+03	0
4376170b-4953-40c9-8a7b-b6c07bfc9a22	639da2e3a226fd8ee975f6c87f256b2cb15273c422c751eeb2655554776992db	2026-11-06 10:59:33.135909+03	20261024043815_add_transport_invitations	\N	\N	2026-11-06 10:59:33.072852+03	1
beed737e-4d0f-4dc3-a1cb-e21dc87c1621	f1183b358f5b124b4e39ca0795c25c320ed879db4b4c5580125159f58276f445	2026-11-06 10:59:33.178071+03	20261024062706_remove_transport_invitation	\N	\N	2026-11-06 10:59:33.141224+03	1
ddedfc9d-5ede-466b-a77a-3ebfe774f5af	5aea3f6bc7e75dbc4d156416d3c4e03573374af388ccb300065c79ac08056bcb	2026-12-18 17:18:17.172837+03	20261207120000_issue_13_gps_enums	\N	\N	2026-12-18 17:18:17.077371+03	1
ca3c42da-341a-4ea6-a228-a3e9e9e9780b	ebafb6be7c01d116d21b38c545980a9997d0271ace5a6424c3f98ccb5a280f23	2026-11-06 10:59:33.221913+03	20261024092724_add_password_reset_tokens	\N	\N	2026-11-06 10:59:33.183396+03	1
360cb8ad-3cc3-46c7-8ea1-92e41129b4f6	01f25e674f91e05b7dd0ed5c70badd6027728c59333a0f40df3dba9082e728af	2026-12-18 17:18:15.268458+03	20261130120100_update_users_role_scope_check_for_custom	\N	\N	2026-12-18 17:18:15.102058+03	1
15a6d6a2-d80f-40bd-9c6d-7ba55163a3de	7210e60dc746106567794b0756e74d97307e46e725250218737d1548a923ec80	2026-12-18 17:18:14.920148+03	20261123135521_configurable_approval_workflow_engine	\N	\N	2026-12-18 17:18:10.96921+03	1
4f83f45a-3319-46b0-9ce3-e5655c8cd869	008e3e511dec1c8c15f74c976433c32439977332665740dfbd0052b3444367e5	2026-12-18 17:18:14.986924+03	20261123174500_workflow_version_ownership_and_integrity	\N	\N	2026-12-18 17:18:14.926582+03	1
62f894d4-be3a-4707-975f-d6c93d32b9a5	1239895bcf27e4f5fd99f4bec68a91cdedea65268a1591d5fee8e01cd89d399b	2026-12-18 17:18:16.932267+03	20261205120000_requests_delete_permission	\N	\N	2026-12-18 17:18:16.665804+03	1
16c6ca1a-351a-4736-92a6-95db87d38207	1020a158d5228f4a9d447250b6bf4d03f36c7a154196791a86707e7c07e9bde9	2026-12-18 17:18:15.010802+03	20261123183000_stage_instance_trigger_concurrency_and_hardening	\N	\N	2026-12-18 17:18:14.991872+03	1
e23b095d-4554-4d79-bf1b-9ce72cf7f1e9	2306937dadb72ffac26c36c3158bb08982ca125e9492e17898024139160bbfd4	2026-12-18 17:18:15.862328+03	20261201120000_archive_lifecycle_and_permissions	\N	\N	2026-12-18 17:18:15.273865+03	1
6ae99200-024b-4fa6-b8a4-3c545556b770	a5c03ddf5c8b122ef2a0a89c602c95e4ade830f1669a18d7721ccd47164508fb	2026-12-18 17:18:15.076439+03	20261124063000_issue_48_workflow_request_integration	\N	\N	2026-12-18 17:18:15.016333+03	1
416149a1-1ad4-4058-86ce-a82ed30d53dc	7e5961fdff6386918efabc0b08f7b9c9586680d9e3e71abfa1f0acc3fbe7a96d	2026-12-18 17:18:15.93521+03	20261202120000_issue_58_workflow_enums	\N	\N	2026-12-18 17:18:15.877103+03	1
912d9c46-3639-4ebc-b8be-09d785d4ad35	28b38e754a22a31037b401c6c3f67aeeb64b2c928a9921178b42dad20816363a	2026-12-18 17:18:16.965611+03	20261206120000_issue_64_enums	\N	\N	2026-12-18 17:18:16.942352+03	1
ea92132e-3975-4e10-ae80-d7d57877abbc	594e7d30291c5a70ba0ca63b4db09e5786f2884bac851d8104f00d00ec93af52	2026-12-18 17:18:16.656029+03	20261202120100_issue_58_category_workflows_and_lifecycle	\N	\N	2026-12-18 17:18:15.936672+03	1
614a6314-199f-4808-9ca0-650dc41f16d1	7fd9ad6521e893ed7115436ddac484c0484432336f9f3653bb4f6f3a30057031	2026-12-18 17:18:17.996462+03	20261207120200_issue_13_active_trip_uniqueness	\N	\N	2026-12-18 17:18:17.970845+03	1
ddf93c91-034a-4609-a43a-ef56f320bfcb	74b7f701beff1b836080128d90118a9b20c0c0c7fc24b7218ad6490bf1f5478d	2026-12-18 17:18:17.07147+03	20261206120100_issue_64_driver_unavailabilities	\N	\N	2026-12-18 17:18:16.970885+03	1
329169be-72f5-4aa2-91e4-a2e4abdae403	34962bb60a03b5a1a278dea59b88cd1923036eba3059550bea024ba74c28c58c	2026-12-18 17:18:17.964725+03	20261207120100_issue_13_gps_tracking_foundation	\N	\N	2026-12-18 17:18:17.198894+03	1
ab0fcfad-9462-4f25-b15e-613762b16235	3688690481638069e4898a74c140e495c4b24d1aaf02985eed48906a83fe885b	2026-12-18 17:18:18.606709+03	20261218120000_energy_management_enums	\N	\N	2026-12-18 17:18:18.490757+03	1
4f9433af-00b4-4de5-831e-e215e1763c89	60fe1b698a19da71328ca667e55f335a0684807a2430e97a6b7fdd8b10bd0fc7	2026-12-18 17:18:18.485026+03	20261215004000_operational_geofencing	\N	\N	2026-12-18 17:18:18.014268+03	1
a1ab3391-573f-4299-a99a-b8b5647491f9	6ed868e35a144d444f3baa6c544ecabf5cd29898501e260a2d1a277b3255b1fb	2026-12-18 17:18:19.253598+03	20261218120100_energy_management_tables_and_rbac	\N	\N	2026-12-18 17:18:18.612858+03	1
a7c87adc-bee2-4794-8366-da789ca60f61	9d9089cb28ff97e613ac05dc443bebdf912a90400a551bd86c09896664a2bbda	2026-12-18 23:43:54.44431+03	20261218234139_energy_consumption_intelligence	\N	\N	2026-12-18 23:43:54.04974+03	1
c46d4d45-9b14-4f4d-bc38-68923546b55d	e9a0d305a27f96d24e6edd333d0880c07199cfcc646359e838c67dd5f4c47f3e	\N	20261219010710_add_fuel_maintenance_workflow	A migration failed to apply. New migrations cannot be applied before the error is recovered from. Read more about how to resolve migration issues in a production database: https://pris.ly/d/migrate-resolve\n\nMigration name: 20261219010710_add_fuel_maintenance_workflow\n\nDatabase error code: 42830\n\nDatabase error:\nERROR: there is no unique constraint matching given keys for referenced table "maintenance_schedules"\n\nDbError { severity: "ERROR", parsed_severity: Some(Error), code: SqlState(E42830), message: "there is no unique constraint matching given keys for referenced table \\"maintenance_schedules\\"", detail: None, hint: None, position: None, where_: None, schema: None, table: None, column: None, datatype: None, constraint: None, file: Some("tablecmds.c"), line: Some(12183), routine: Some("transformFkeyCheckAttrs") }\n\n   0: sql_schema_connector::apply_migration::apply_script\n           with migration_name="20261219010710_add_fuel_maintenance_workflow"\n             at schema-engine\\connectors\\sql-schema-connector\\src\\apply_migration.rs:113\n   1: schema_commands::commands::apply_migrations::Applying migration\n           with migration_name="20261219010710_add_fuel_maintenance_workflow"\n             at schema-engine\\commands\\src\\commands\\apply_migrations.rs:95\n   2: schema_core::state::ApplyMigrations\n             at schema-engine\\core\\src\\state.rs:255	2026-12-19 01:26:36.282253+03	2026-12-19 01:08:58.252227+03	0
5badb689-1c24-4e8d-8bd7-1d13a57fce20	6aada8d7e545426911a415cece9fb82b10411f93c2c16f0a932b38cf0186c9c6	2026-12-19 01:28:09.665986+03	20261219010710_add_fuel_maintenance_workflow	\N	\N	2026-12-19 01:28:06.571981+03	1
f4406818-b087-4ee0-bd63-497e3ef71246	789f357d26b264069dcf938047a87c8b549afb2bac9652a24eedc3e31bf6ccc1	2026-12-19 02:59:09.015693+03	20261219025336_seed_fuel_maintenance_permissions	\N	\N	2026-12-19 02:59:08.306186+03	1
bf40dd02-fba6-4a8d-85b4-de28b7bf438a	3040b31d60adddc5ab6487c1c8c78728b239cba3e503fdb6a2a73a10f98205a1	2026-12-20 03:47:29.917841+03	20261220000000_dynamic_fuel_requests	\N	\N	2026-12-20 03:47:29.491336+03	1
1f91a35e-477d-4a68-ad1f-04f5b39107f5	bb7112a0271ba762f535800acfc0a0fffe1295275b2af423f7ab8f32dfda16c4	2026-12-19 15:36:50.386326+03	20261219120000_location_and_route_models	\N	\N	2026-12-19 15:36:49.848379+03	1
69b7ece9-667a-4073-9f4f-f6a440220abb	0962188fa49c0b89600d64914cfe1cb527869476c846ffc52b210450950ed907	2026-12-19 22:50:21.423723+03	20261219220000_add_currency_to_organization_and_fuel_price	\N	\N	2026-12-19 22:50:20.954963+03	1
43067652-7064-4bab-9c3f-a74aac4ce721	0bf3162fa011bba4a0e42ab9fb23cf80d7f48f0bcb28dfbfe22f03cbe3a12cb7	2026-12-20 15:18:19.451949+03	20261220150000_fuel_configuration_defaults_and_audit	\N	\N	2026-12-20 15:18:18.895833+03	1
048fe312-e2a6-4c33-8e04-342e41a34093	cb1ebcdca834a3ba0b824a5e3ac8ce491a86c6e6827e5d015c798ccc7fba6d57	2026-12-19 23:09:32.739364+03	20261219230000_add_maintenance_execution_and_cost_breakdown	\N	\N	2026-12-19 23:09:32.364999+03	1
cf95cd26-317e-43e3-a434-67163116093d	5f493d32390b6e5231576cfc6bf9a94f04da874b102a53e92285f0562cfa64f2	2026-12-20 04:48:46.282431+03	20261220030000_maintenance_request_driver	\N	\N	2026-12-20 04:48:45.855657+03	1
e8a25a7e-c731-44ff-bee9-34429298c037	595fb35814e722602e648b68784cab9ebd284f57b223c2f3cffc603ffadb5d37	2026-12-19 23:40:09.445924+03	20261219233848_add_notes_to_fuel_price	\N	\N	2026-12-19 23:40:09.325683+03	1
3c5063c8-c1bd-464d-ade0-94946874a6a6	2b42ad469242b6a3ce1f616d32e2fe840c025dede3e54fd5f3a73038d1a33397	2026-12-19 23:58:35.995324+03	20261219235714_add_maintenance_request_enhancements	\N	\N	2026-12-19 23:58:34.273873+03	1
7350ec89-ee43-422c-a8cf-ce6e46707e51	22ec6bbbae8fb5f029484daeb828a9c96af3546aaac8fcc8fded7b8391f4b5ba	2026-12-20 13:45:51.245947+03	20261220131500_smart_request_routes	\N	\N	2026-12-20 13:45:50.918105+03	1
309f73be-4f69-48b2-a8de-79954d9833a6	2809a6464e6e40cb66c9052e27f16fae015acb134a77578d295502ad6e8785d5	2026-12-20 13:53:25.174079+03	20261220140000_ethiopia_regions_and_cities	\N	\N	2026-12-20 13:53:24.958795+03	1
89393f44-3c08-4248-8aef-93f1ad7725df	cd8649721a0493c76e106061d871c6fef79d4f1a984e38942bbce377b51a053e	2026-12-20 14:00:44.446763+03	20261220140500_expand_ethiopia_location_catalogue	\N	\N	2026-12-20 14:00:44.372913+03	1
d7bf2b1b-19e5-4577-a3cc-4121303f7657	28931d1cee3f010eb4b779b1e98ed833c3c57a8a5d1f7d138b24f06dc9ddbaa3	2026-12-20 14:11:05.350626+03	20261220142000_fuel_trip_calculation_settings	\N	\N	2026-12-20 14:11:05.319477+03	1
166cebb4-697e-4cfe-b2ff-d5628e25c03b	bc9897c602e96b2c6fa9ebbf0d09638e193d9ebe14980b4da3b35cb6d696ddab	2026-12-20 14:28:46.634539+03	20261220143500_fuel_consumption_defaults	\N	\N	2026-12-20 14:28:46.444603+03	1
23c5ee34-88bb-4da8-822c-a6d15d5c7bf9	50c2c058f74fe5f10d070ae686e9ce515e05fdb467729e6476876b2e1b5d2893	\N	20261220161000_driver_fuel_request_permissions	A migration failed to apply. New migrations cannot be applied before the error is recovered from. Read more about how to resolve migration issues in a production database: https://pris.ly/d/migrate-resolve\n\nMigration name: 20261220161000_driver_fuel_request_permissions\n\nDatabase error code: P0001\n\nDatabase error:\nERROR: Cannot add permissions to built-in roles outside trusted provisioning\n\nDbError { severity: "ERROR", parsed_severity: Some(Error), code: SqlState(EP0001), message: "Cannot add permissions to built-in roles outside trusted provisioning", detail: None, hint: None, position: None, where_: Some("PL/pgSQL function trg_validate_role_permission_modifications() line 28 at RAISE"), schema: None, table: None, column: None, datatype: None, constraint: None, file: Some("pl_exec.c"), line: Some(3911), routine: Some("exec_stmt_raise") }\n\n   0: sql_schema_connector::apply_migration::apply_script\n           with migration_name="20261220161000_driver_fuel_request_permissions"\n             at schema-engine\\connectors\\sql-schema-connector\\src\\apply_migration.rs:113\n   1: schema_commands::commands::apply_migrations::Applying migration\n           with migration_name="20261220161000_driver_fuel_request_permissions"\n             at schema-engine\\commands\\src\\commands\\apply_migrations.rs:95\n   2: schema_core::state::ApplyMigrations\n             at schema-engine\\core\\src\\state.rs:255	2026-12-20 16:52:58.603295+03	2026-12-20 16:51:24.592181+03	0
b6e1ede7-096b-4c67-962a-760cca330485	f866fb7d1b7402b9f292b5f96c17d204245f0773711ca8feec52d014c5ad7353	\N	20261220161000_driver_fuel_request_permissions	A migration failed to apply. New migrations cannot be applied before the error is recovered from. Read more about how to resolve migration issues in a production database: https://pris.ly/d/migrate-resolve\n\nMigration name: 20261220161000_driver_fuel_request_permissions\n\nDatabase error code: P0001\n\nDatabase error:\nERROR: Cannot add permissions to built-in roles outside trusted provisioning\n\nDbError { severity: "ERROR", parsed_severity: Some(Error), code: SqlState(EP0001), message: "Cannot add permissions to built-in roles outside trusted provisioning", detail: None, hint: None, position: None, where_: Some("PL/pgSQL function trg_validate_role_permission_modifications() line 28 at RAISE"), schema: None, table: None, column: None, datatype: None, constraint: None, file: Some("pl_exec.c"), line: Some(3911), routine: Some("exec_stmt_raise") }\n\n   0: sql_schema_connector::apply_migration::apply_script\n           with migration_name="20261220161000_driver_fuel_request_permissions"\n             at schema-engine\\connectors\\sql-schema-connector\\src\\apply_migration.rs:113\n   1: schema_commands::commands::apply_migrations::Applying migration\n           with migration_name="20261220161000_driver_fuel_request_permissions"\n             at schema-engine\\commands\\src\\commands\\apply_migrations.rs:95\n   2: schema_core::state::ApplyMigrations\n             at schema-engine\\core\\src\\state.rs:255	2026-12-20 16:54:14.833181+03	2026-12-20 16:53:26.265118+03	0
dad691fe-f8ac-43b5-9fde-0db075660467	f4c3bbe61f19cd2d16dc60922662a8fd3fe540697931bc96ae10f6c1664075e5	2026-12-20 16:54:42.652281+03	20261220161000_driver_fuel_request_permissions	\N	\N	2026-12-20 16:54:41.863056+03	1
e914ef7a-3909-4f56-9656-10c801bb52c4	0d3e090b90b73e40a7de53dcfb5ca923f8d4ad0cadd0d515d1e5dce5c2d34ef5	2026-12-21 16:50:12.342457+03	20261221000100_backfill_purchased_status	\N	\N	2026-12-21 16:50:12.160134+03	1
cc6d84a1-cab1-4aa0-97a6-ed01c56543a6	72bc17a8218ee953bf372399969f7b0fda8aa91b12d25a38ff2041fdee5fa9bc	2026-12-20 17:43:25.298588+03	20261220162000_rollback_driver_fuel_request_permissions	\N	\N	2026-12-20 17:43:25.056074+03	1
dae6051f-d6fa-43a8-ad69-1f1905d5ee3c	672aaa2db685429c6f63a2e4ac24aa4f2d3cb259c67e3075f987524228a8a19f	2026-12-20 17:43:25.599178+03	20261220163000_driver_fuel_purchase_action	\N	\N	2026-12-20 17:43:25.304203+03	1
b1668772-a8bb-4057-9444-a6928a37552e	fc698d0b4d13428f435527e368084cd52d81c1125b281da01f05a4944758bd3a	2026-12-21 02:03:59.434261+03	20261221000000_add_purchased_fuel_status	\N	\N	2026-12-21 02:03:58.77464+03	1
2a93896e-0d38-46ad-bd97-5e209edb5c64	cf4d91e8544bb7853d287f1ee9f4559c9b9e79816df3cf523646413201b2bee1	2026-12-22 01:27:24.722783+03	20261222000000_maintenance_schedule_driver	\N	\N	2026-12-22 01:27:24.446962+03	1
2746bb31-0e34-4603-b882-bbdb6fe199d6	d2d27ed164f03e5eb5cc830855e75d74c83407d9f2adad6da5eaa93539289b2d	2026-12-22 21:50:47.334342+03	20261219171000_mobile_auth_sessions		\N	2026-12-22 21:50:47.334342+03	0
d5c407aa-6186-4383-a234-0d15f45d87c4	8067dd84563a6761a938b473f9fd64b9e19c90220d9e64e8e30d2e142a280976	2026-12-23 16:40:28.747571+03	20261222_add_vehicle_monitoring	\N	\N	2026-12-23 16:40:27.64986+03	1
c3b9e9aa-6382-455d-8220-2162f91a419f	f93b81452a9e20e746513e90edec805bee03817ab25da37aaa41449f3424ab30	2026-12-28 23:02:08.943898+03	20261221080000_push_notifications	\N	\N	2026-12-28 23:02:08.113291+03	1
8c8d6742-dd7c-40f3-84e4-19c523c7cef6	c3352f1ff78a9ccf3b6837df8af9eae75c1af87882007f3d6dd27d0810ef95e9	\N	20261223170000_add_vehicle_maintenance_mileage_columns	A migration failed to apply. New migrations cannot be applied before the error is recovered from. Read more about how to resolve migration issues in a production database: https://pris.ly/d/migrate-resolve\n\nMigration name: 20261223170000_add_vehicle_maintenance_mileage_columns\n\nDatabase error code: 42701\n\nDatabase error:\nERROR: column "last_service_odometer" of relation "vehicles" already exists\n\nDbError { severity: "ERROR", parsed_severity: Some(Error), code: SqlState(E42701), message: "column \\"last_service_odometer\\" of relation \\"vehicles\\" already exists", detail: None, hint: None, position: None, where_: None, schema: None, table: None, column: None, datatype: None, constraint: None, file: Some("tablecmds.c"), line: Some(7490), routine: Some("check_for_column_name_collision") }\n\n   0: sql_schema_connector::apply_migration::apply_script\n           with migration_name="20261223170000_add_vehicle_maintenance_mileage_columns"\n             at schema-engine\\connectors\\sql-schema-connector\\src\\apply_migration.rs:113\n   1: schema_commands::commands::apply_migrations::Applying migration\n           with migration_name="20261223170000_add_vehicle_maintenance_mileage_columns"\n             at schema-engine\\commands\\src\\commands\\apply_migrations.rs:95\n   2: schema_core::state::ApplyMigrations\n             at schema-engine\\core\\src\\state.rs:255	2026-12-28 23:02:37.847042+03	2026-12-28 23:02:08.949399+03	0
fdcfc8ca-e2d6-4f67-8638-bd2f6d863261	c3352f1ff78a9ccf3b6837df8af9eae75c1af87882007f3d6dd27d0810ef95e9	2026-12-28 23:02:37.882494+03	20261223170000_add_vehicle_maintenance_mileage_columns		\N	2026-12-28 23:02:37.882494+03	0
360361e1-0323-42b3-9c24-1a0e51c5187e	86a3c451f2ff087c22036928b16051a702ab6b43b50f369e811e2a1d833a7653	2026-12-31 22:25:27.204681+03	20261228163000_issue_83_final_responsibility_enums	\N	\N	2026-12-31 22:25:27.189834+03	1
10c3bf3e-bf11-43f6-85cf-fcda77776d3b	1310bafb2d0b83c69c5860d50f2ffc96f69555e419a5de69b6574a4bf7f442a8	2026-12-31 22:25:26.25404+03	20261225190000_add_changes_requested_operational_statuses	\N	\N	2026-12-31 22:25:25.806822+03	1
cb70fc98-c042-4020-84cf-71c2b25349b4	739b617f7a6758c810db6bce98283781eff01d97f5aa6f3c1abe82a53a4f8b95	2026-12-31 22:25:26.715522+03	20261226212000_built_in_role_default_permissions	\N	\N	2026-12-31 22:25:26.25982+03	1
080fa49f-fa46-4a51-9315-608622be7538	e91059bddafe4261a665313723833f50775c5d403f57db16922a1f6418eb1912	2026-12-31 22:25:30.157989+03	20261229160100_issue_87_task3_evidence_schema	\N	\N	2026-12-31 22:25:29.505953+03	1
d2ab3078-4991-4c57-bd62-b121294baca1	a756267d536afab7d9554bf92ffdc903605459286d5de6d490837171d978eaae	2026-12-31 22:25:26.735683+03	20261227112000_add_rejected_verification_status	\N	\N	2026-12-31 22:25:26.720471+03	1
0bc146ca-5679-4521-b1ad-9c751c7fc43a	df8b7d7573b95fdbbc167ae59af7cdc1aab85bde62d911f7dfbe3887b671b189	2026-12-31 22:25:27.275207+03	20261228163100_issue_83_final_responsibility_schema	\N	\N	2026-12-31 22:25:27.205656+03	1
75fb69c0-149d-4129-b715-19bca49b1942	b9685c386e407b8bfb98664ade63dbf9cb5909d250a802f00995c88d767dbffe	2026-12-31 22:25:26.785208+03	20261227112500_add_fuel_purchase_action_by_user	\N	\N	2026-12-31 22:25:26.736593+03	1
4a5941d7-2b4d-4e86-b4bf-0dd689d61d0e	c21ced65f326f00245a214f8b61cf5f095a536846bb82f16327647d7bd64e8f9	2026-12-31 22:25:27.155816+03	20261227132000_phase_5_rbac_overrides_and_audit	\N	\N	2026-12-31 22:25:26.791094+03	1
514755a4-3299-4e77-bb92-2385d6051493	1ed50b88977ac46e5b818723c0d433ffb9c6c511aab389287c893b3560494eb9	2026-12-31 22:25:29.292776+03	20261229100000_issue_87_fix_composite_fk_restrict	\N	\N	2026-12-31 22:25:28.434154+03	1
a6c13d17-51bc-4591-8f85-6a3775ce370b	be11c4bfdc67ced206c82ad3bfee49ccfc668760c4fa377109248371583ad617	2026-12-31 22:25:27.184707+03	20261227214000_fix_phase_5_policy_trigger_null_safety	\N	\N	2026-12-31 22:25:27.162332+03	1
58e60532-9bdc-431f-883e-522a4441a20f	d6d5e4bd686dc8394d85582f43000093605a9548f8b5a4d0f56481f9273bb7ba	2026-12-31 22:25:27.323649+03	20261228231500_issue_85_application_tracking	\N	\N	2026-12-31 22:25:27.276095+03	1
3a8dccda-0e9f-4fc1-81fd-7a7421d5755d	312ef3167e2f70d2459de1d6f184aa483fca9a4ca6466e86b8b9b7a438ed5324	2026-12-31 22:25:27.630177+03	20261228234000_add_organization_suspended_status_and_audit	\N	\N	2026-12-31 22:25:27.33059+03	1
bc6385ec-96f0-4768-85b5-75e0cd22394b	d48bd2d90a7078cc90ce0fb1db4f40d58f09dde8e120d36cbb5f8740f3831f3d	2026-12-31 22:25:29.366934+03	20261229110000_issue_87_task2_execution_and_work_orders	\N	\N	2026-12-31 22:25:29.303182+03	1
6c86cb82-0c1c-4729-89c7-3a075362f56c	717cd91745c20e2494672aef00529cc5269cdfaa8533e16ed8c54406a717729e	2026-12-31 22:25:27.801449+03	20261229010500_issue_85_resubmission_link	\N	\N	2026-12-31 22:25:27.636417+03	1
18cf46b2-e881-46af-8641-caf1543087a8	cbb32b8e4678c47c091f0abe3db46d2971ce2efd913b8818f2cd6f903f09ccb4	2026-12-31 22:25:27.98303+03	20261229093000_issue_87_lifecycle_foundation_enums	\N	\N	2026-12-31 22:25:27.807467+03	1
82f2dac5-3adc-4f72-b7ab-9954fc78c92c	73d10e45bd74c43cb6152f3739586ecc3ea00a6e196ae444f8b6e03dbbfe166a	2026-12-31 22:25:30.473982+03	20261229190000_issue_87_task4_2_distribution_enums	\N	\N	2026-12-31 22:25:30.453764+03	1
1ce3840b-e824-4430-9e97-f0f9621bebb6	0192f05e15cf1924f091d53225f4d8eb0cacf0ca93b00a372acbb5c57b0d085d	2026-12-31 22:25:28.428052+03	20261229093100_issue_87_lifecycle_foundation_schema	\N	\N	2026-12-31 22:25:27.989732+03	1
5234a10a-0679-487c-87f8-5eb2cffe82fd	aa48da39b55445c906da03f1a052ffa2795d819a6c8a3c2561e28e067e69af63	2026-12-31 22:25:29.410429+03	20261229114500_issue_86_active_email_partial_unique_idx	\N	\N	2026-12-31 22:25:29.376863+03	1
ba1b7a2a-3434-4c4d-9435-49c63bb5e461	cf23428749beae2a0cd25401372c30ec947e657eb0a4b33e89671435421af07f	2026-12-31 22:25:30.362428+03	20261229170000_issue_87_task3_immutability_triggers	\N	\N	2026-12-31 22:25:30.304526+03	1
ea4c6e45-a40b-4f33-913c-8101144369dc	dc79f077c27b292e8f7271a80bcae6fdc32d1946b95898ffa54f3cca1a89c390	2026-12-31 22:25:29.50486+03	20261229160000_issue_87_task3_evidence_enums	\N	\N	2026-12-31 22:25:29.483996+03	1
0bba8735-e0b0-4550-9826-e2fc3065d4c3	13401d848dedc43fd90262011e1e2fa711e6577462bbcbebde912a204bd74833	2026-12-31 22:25:30.447915+03	20261229180000_issue_87_task4_1_verification_reports	\N	\N	2026-12-31 22:25:30.363183+03	1
eff59334-577a-419c-8c32-c3bb5578d3f0	7fbdbb554a22ffae88a0e6602224583a1d5211c8e4c91fb1c79eb3846ddb5c80	2026-12-31 22:25:30.605797+03	20261230180000_issue_87_approval_certificates	\N	\N	2026-12-31 22:25:30.559631+03	1
77026039-e472-4eda-9cb2-9776e5dacc58	395d4c16bbafe5031f5b6532ec0c1711ed4ff8719f7b5c09f1d1702066da18bc	2026-12-31 22:25:30.553331+03	20261229190100_issue_87_task4_2_distribution_schema	\N	\N	2026-12-31 22:25:30.48089+03	1
\.


--
-- Data for Name: alerts; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.alerts (id, organization_id, vehicle_id, driver_id, trip_id, geofence_id, alert_type, severity, title, message, status, occurred_at, acknowledged_at, resolved_at, created_at, updated_at, deleted_at, recipient_user_id, entity_type, entity_id, action_url, idempotency_key, read_at) FROM stdin;
643ca995-0b9a-4e1f-9b71-5ea9905d37a0	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	WORKFLOW_STAGE_ENTERED	INFO	Approval Required: software	Cycle 1 • Stage 1 (Organization Approval) is awaiting your review decision.	OPEN	2026-12-20 00:07:31.352+03	\N	\N	2026-12-20 00:07:31.392+03	2026-12-20 00:07:31.392+03	\N	00a40f65-26a3-4b00-b821-d9bda932cd91	TRANSPORTATION_REQUEST	d58503d1-21ff-46ea-9ab3-07c10cfaddd7	/approvals/e212b477-67b8-45d1-ab91-1036297af6d5	wf:e212b477-67b8-45d1-ab91-1036297af6d5:c1:si:0e2d2c17-db12-4306-af20-93cf46128e0f:enter:00a40f65-26a3-4b00-b821-d9bda932cd91	\N
2e71b6ff-a9b6-4598-8024-061375f2cd44	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	WORKFLOW_REQUEST_APPROVED	INFO	Request Approved: software	All approval stages completed (Cycle 1). Handed over to the Transport Manager for scheduling and dispatch.	OPEN	2026-12-20 00:12:39.141+03	\N	\N	2026-12-20 00:12:39.145+03	2026-12-20 00:12:39.145+03	\N	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	TRANSPORTATION_REQUEST	d58503d1-21ff-46ea-9ab3-07c10cfaddd7	/department/requests/d58503d1-21ff-46ea-9ab3-07c10cfaddd7	wf:e212b477-67b8-45d1-ab91-1036297af6d5:approved:req:1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N
2f99f487-9654-4fe9-bd93-605c7a0077a6	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	REQUEST_APPROVED_FOR_DISPATCH	INFO	Approved for Dispatch: software	Test Org Admin completed final workflow approval for software (hossana → hawassa, 1 pax).	OPEN	2026-12-20 00:12:39.328+03	\N	\N	2026-12-20 00:12:39.332+03	2026-12-20 00:12:39.332+03	\N	0d97da4c-3985-48e1-97ef-d8f7c135674d	TRANSPORTATION_REQUEST	d58503d1-21ff-46ea-9ab3-07c10cfaddd7	/transport/trips/schedule/d58503d1-21ff-46ea-9ab3-07c10cfaddd7	wf:e212b477-67b8-45d1-ab91-1036297af6d5:handover:tm:0d97da4c-3985-48e1-97ef-d8f7c135674d	\N
ac882347-87a0-44c1-8808-b36d7e7706db	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	WORKFLOW_REQUEST_APPROVED	INFO	Request Approved — Ready for Scheduling: software	Test Org Admin completed final approval for software (hossana → hawassa, 1 pax). Handed over to the Transport Manager for driver & vehicle assignment.	OPEN	2026-12-20 00:12:39.391+03	\N	\N	2026-12-20 00:12:39.394+03	2026-12-20 00:12:39.394+03	\N	00a40f65-26a3-4b00-b821-d9bda932cd91	TRANSPORTATION_REQUEST	d58503d1-21ff-46ea-9ab3-07c10cfaddd7	/organization/requests/d58503d1-21ff-46ea-9ab3-07c10cfaddd7	wf:e212b477-67b8-45d1-ab91-1036297af6d5:approved:admin:00a40f65-26a3-4b00-b821-d9bda932cd91	\N
d24b5f27-389f-4866-b7e2-a05591503e3c	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	62d5461b-eb98-42e1-849b-914e2d1ff5be	\N	TRIP_SCHEDULED	INFO	Trip Scheduled: software	silla vera boje assigned AA-12346 and driver silla boje for software (hossana → hawassa).	OPEN	2026-12-20 00:43:38.851+03	\N	\N	2026-12-20 00:43:39.333+03	2026-12-20 00:43:39.333+03	\N	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	TRIP	62d5461b-eb98-42e1-849b-914e2d1ff5be	/department/requests/d58503d1-21ff-46ea-9ab3-07c10cfaddd7	trip:62d5461b-eb98-42e1-849b-914e2d1ff5be:sched:1797727418851:req:1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N
608f1f08-160b-4f02-a94d-86d00a5e1d97	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	62d5461b-eb98-42e1-849b-914e2d1ff5be	\N	TRIP_ASSIGNED_TO_DRIVER	INFO	New Trip Assignment: software	silla vera boje assigned you vehicle AA-12346 for hossana → hawassa (Dec 20, 2026, 6:05 AM – Dec 20, 2026, 9:05 AM).	OPEN	2026-12-20 00:43:38.851+03	\N	\N	2026-12-20 00:43:39.333+03	2026-12-20 00:43:39.333+03	\N	d18ee1ea-ec69-4785-8e77-96673123f140	TRIP	62d5461b-eb98-42e1-849b-914e2d1ff5be	/driver/trips/62d5461b-eb98-42e1-849b-914e2d1ff5be	trip:62d5461b-eb98-42e1-849b-914e2d1ff5be:sched:1797727418851:drv:d18ee1ea-ec69-4785-8e77-96673123f140	\N
742e0d9f-d6e2-40b6-abf8-c669f16a95ae	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	WORKFLOW_STAGE_ENTERED	INFO	Approval Required: software	Cycle 1 • Stage 1 (Organization Approval) is awaiting your review decision.	OPEN	2026-12-20 11:04:00.611+03	\N	\N	2026-12-20 11:04:00.62+03	2026-12-20 11:04:00.62+03	\N	00a40f65-26a3-4b00-b821-d9bda932cd91	TRANSPORTATION_REQUEST	37e236e5-fa22-4661-bf48-b4a0c0e02abd	/approvals/485c691d-99f4-4f4e-9cc8-515c5460b7cd	wf:485c691d-99f4-4f4e-9cc8-515c5460b7cd:c1:si:2cdb5158-86fc-49de-b9bc-60de4c74f285:enter:00a40f65-26a3-4b00-b821-d9bda932cd91	\N
26ec154f-b710-4d6c-9b5c-d00bc902e436	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	WORKFLOW_REQUEST_APPROVED	INFO	Request Approved: software	All approval stages completed (Cycle 1). Handed over to the Transport Manager for scheduling and dispatch.	OPEN	2026-12-20 11:16:14.648+03	\N	\N	2026-12-20 11:16:14.656+03	2026-12-20 11:16:14.656+03	\N	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	TRANSPORTATION_REQUEST	37e236e5-fa22-4661-bf48-b4a0c0e02abd	/department/requests/37e236e5-fa22-4661-bf48-b4a0c0e02abd	wf:485c691d-99f4-4f4e-9cc8-515c5460b7cd:approved:req:1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N
f522a0f5-ea5d-4b6f-a04e-d4f32ace6216	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	REQUEST_APPROVED_FOR_DISPATCH	INFO	Approved for Dispatch: software	Test Org Admin completed final workflow approval for software (Hosaena → Addis Ababa, 4 pax).	OPEN	2026-12-20 11:16:14.695+03	\N	\N	2026-12-20 11:16:14.697+03	2026-12-20 11:16:14.697+03	\N	0d97da4c-3985-48e1-97ef-d8f7c135674d	TRANSPORTATION_REQUEST	37e236e5-fa22-4661-bf48-b4a0c0e02abd	/transport/trips/schedule/37e236e5-fa22-4661-bf48-b4a0c0e02abd	wf:485c691d-99f4-4f4e-9cc8-515c5460b7cd:handover:tm:0d97da4c-3985-48e1-97ef-d8f7c135674d	\N
646b3dc3-dd4a-4044-92f6-742b2cfe0be3	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	WORKFLOW_REQUEST_APPROVED	INFO	Request Approved — Ready for Scheduling: software	Test Org Admin completed final approval for software (Hosaena → Addis Ababa, 4 pax). Handed over to the Transport Manager for driver & vehicle assignment.	OPEN	2026-12-20 11:16:14.717+03	\N	\N	2026-12-20 11:16:14.719+03	2026-12-20 11:16:14.719+03	\N	00a40f65-26a3-4b00-b821-d9bda932cd91	TRANSPORTATION_REQUEST	37e236e5-fa22-4661-bf48-b4a0c0e02abd	/organization/requests/37e236e5-fa22-4661-bf48-b4a0c0e02abd	wf:485c691d-99f4-4f4e-9cc8-515c5460b7cd:approved:admin:00a40f65-26a3-4b00-b821-d9bda932cd91	\N
f2a49870-4e21-432c-896e-b6dc2cc20c50	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	05d6ba00-7301-4c9e-8f7e-37b31d420b3c	\N	TRIP_SCHEDULED	INFO	Trip Scheduled: software	silla vera boje assigned AA-12346 and driver silla boje for software (Hosaena → Addis Ababa).	OPEN	2026-12-20 11:18:31.065+03	\N	\N	2026-12-20 11:18:31.661+03	2026-12-20 11:18:31.661+03	\N	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	TRIP	05d6ba00-7301-4c9e-8f7e-37b31d420b3c	/department/requests/37e236e5-fa22-4661-bf48-b4a0c0e02abd	trip:05d6ba00-7301-4c9e-8f7e-37b31d420b3c:sched:1797765511065:req:1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N
0df3df67-54e6-4c26-b070-1c85db3f555d	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	05d6ba00-7301-4c9e-8f7e-37b31d420b3c	\N	TRIP_ASSIGNED_TO_DRIVER	INFO	New Trip Assignment: software	silla vera boje assigned you vehicle AA-12346 for Hosaena → Addis Ababa (Dec 20, 2026, 5:02 PM – Dec 20, 2026, 8:02 PM).	OPEN	2026-12-20 11:18:31.065+03	\N	\N	2026-12-20 11:18:31.661+03	2026-12-20 11:18:31.661+03	\N	d18ee1ea-ec69-4785-8e77-96673123f140	TRIP	05d6ba00-7301-4c9e-8f7e-37b31d420b3c	/driver/trips/05d6ba00-7301-4c9e-8f7e-37b31d420b3c	trip:05d6ba00-7301-4c9e-8f7e-37b31d420b3c:sched:1797765511065:drv:d18ee1ea-ec69-4785-8e77-96673123f140	\N
116bf021-b31f-4487-99e7-f61f3125fd2c	b7ad2009-3270-486e-b516-a7e34b65330f	\N	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	\N	\N	DRIVER_FUEL_REQUEST_COMPLETED	INFO	Driver completed fuel request	Driver silla vera boje completed fuel request 0EB7B6AD.	OPEN	2026-12-20 21:22:59.082+03	\N	\N	2026-12-20 21:22:59.925+03	2026-12-20 21:22:59.925+03	\N	0d97da4c-3985-48e1-97ef-d8f7c135674d	FUEL_REQUEST	0eb7b6ad-b7f0-4edf-9ec2-95923865eafc	/transport/fuel/requests/0eb7b6ad-b7f0-4edf-9ec2-95923865eafc	\N	\N
8e8f20b8-c800-46e8-8f79-b29a184c7ad7	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	62d5461b-eb98-42e1-849b-914e2d1ff5be	\N	TRIP_DISPATCH_CANCELLED	WARNING	Trip Cancelled: software	silla vera boje cancelled trip for hossana → hawassa (Vehicle AA-12346). Reason: dreert. Request returned to Awaiting Dispatch (vehicle: ASSIGNED).	OPEN	2026-12-21 12:23:48.671+03	\N	\N	2026-12-21 12:23:48.978+03	2026-12-21 12:23:48.978+03	\N	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	TRANSPORTATION_REQUEST	d58503d1-21ff-46ea-9ab3-07c10cfaddd7	/department/requests/d58503d1-21ff-46ea-9ab3-07c10cfaddd7	trip:62d5461b-eb98-42e1-849b-914e2d1ff5be:cancel:1797855828671:req	\N
0c5808d7-6b54-4cc5-bfbc-23c239da625f	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	62d5461b-eb98-42e1-849b-914e2d1ff5be	\N	TRIP_SCHEDULED	INFO	Trip Scheduled: software	silla vera boje assigned AA-12346 and driver silla boje for software (hossana → hawassa).	OPEN	2026-12-21 12:34:17.174+03	\N	\N	2026-12-21 12:34:17.384+03	2026-12-21 12:34:17.384+03	\N	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	TRIP	62d5461b-eb98-42e1-849b-914e2d1ff5be	/department/requests/d58503d1-21ff-46ea-9ab3-07c10cfaddd7	trip:62d5461b-eb98-42e1-849b-914e2d1ff5be:sched:1797856457174:req:1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N
77aae31d-aaff-4c73-bb9a-cbb11232e2be	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	62d5461b-eb98-42e1-849b-914e2d1ff5be	\N	TRIP_ASSIGNED_TO_DRIVER	INFO	New Trip Assignment: software	silla vera boje assigned you vehicle AA-12346 for hossana → hawassa (Dec 22, 2026, 7:06 AM – Dec 23, 2026, 9:05 AM).	OPEN	2026-12-21 12:34:17.174+03	\N	\N	2026-12-21 12:34:17.384+03	2026-12-21 12:34:17.384+03	\N	d18ee1ea-ec69-4785-8e77-96673123f140	TRIP	62d5461b-eb98-42e1-849b-914e2d1ff5be	/driver/trips/62d5461b-eb98-42e1-849b-914e2d1ff5be	trip:62d5461b-eb98-42e1-849b-914e2d1ff5be:sched:1797856457174:drv:d18ee1ea-ec69-4785-8e77-96673123f140	\N
2ec4f82a-97cb-4f5e-b514-f4fe4d138fbf	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	d9625dc2-98d4-4789-af70-fdd201b861a4	62d5461b-eb98-42e1-849b-914e2d1ff5be	\N	TRIP_SCHEDULED	INFO	Trip Scheduled: software	silla vera boje assigned AA-12346 and driver silla boje for software (hossana → hawassa).	OPEN	2026-12-21 12:44:17.882+03	\N	\N	2026-12-21 12:44:18.207+03	2026-12-21 12:44:18.207+03	\N	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	TRIP	62d5461b-eb98-42e1-849b-914e2d1ff5be	/department/requests/d58503d1-21ff-46ea-9ab3-07c10cfaddd7	trip:62d5461b-eb98-42e1-849b-914e2d1ff5be:sched:1797857057882:req:1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N
ae42ff68-9137-4abb-87ca-364d9492fc09	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	d9625dc2-98d4-4789-af70-fdd201b861a4	62d5461b-eb98-42e1-849b-914e2d1ff5be	\N	TRIP_ASSIGNED_TO_DRIVER	INFO	New Trip Assignment: software	silla vera boje assigned you vehicle AA-12346 for hossana → hawassa (Dec 22, 2026, 7:06 AM – Dec 23, 2026, 9:05 AM).	OPEN	2026-12-21 12:44:17.882+03	\N	\N	2026-12-21 12:44:18.207+03	2026-12-21 12:44:18.207+03	\N	1835c64b-469f-49ed-879d-e4fd72cf4ed6	TRIP	62d5461b-eb98-42e1-849b-914e2d1ff5be	/driver/trips/62d5461b-eb98-42e1-849b-914e2d1ff5be	trip:62d5461b-eb98-42e1-849b-914e2d1ff5be:sched:1797857057882:drv:1835c64b-469f-49ed-879d-e4fd72cf4ed6	\N
7a22cf21-9f37-4010-9e43-fb2f5e5751c6	b7ad2009-3270-486e-b516-a7e34b65330f	bfa34e2b-946c-470e-a08e-1a7c21e6bb0d	\N	\N	\N	DRIVER_FUEL_REQUEST_PURCHASED	INFO	Fuel purchase confirmed	silla vera boje confirmed the fuel purchase for request F0453903.	OPEN	2026-12-21 14:29:46.263+03	\N	\N	2026-12-21 14:29:46.298+03	2026-12-21 14:29:46.298+03	\N	0d97da4c-3985-48e1-97ef-d8f7c135674d	FUEL_REQUEST	f0453903-28c1-49dc-a016-fc453d2085d8	/transport/fuel/requests/f0453903-28c1-49dc-a016-fc453d2085d8	fuel-request-purchased:f0453903-28c1-49dc-a016-fc453d2085d8	\N
419cc3ea-bc1c-4ba3-8d7a-43c73fd761ee	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	MAINTENANCE_REQUEST_SUBMITTED	INFO	Maintenance Request Submitted: rertert	Your maintenance request for vehicle AA-12346 has been submitted and is awaiting review.	ACKNOWLEDGED	2026-12-21 19:57:35.437+03	2026-12-24 11:38:47.553+03	\N	2026-12-21 19:57:35.465+03	2026-12-24 11:38:47.613+03	\N	0d97da4c-3985-48e1-97ef-d8f7c135674d	MAINTENANCE_REQUEST	f4c71b33-42d7-4ed5-9733-5d7e3e2067ba	/transport/maintenance/requests/f4c71b33-42d7-4ed5-9733-5d7e3e2067ba	mr:f4c71b33-42d7-4ed5-9733-5d7e3e2067ba:submitted:0d97da4c-3985-48e1-97ef-d8f7c135674d	2026-12-24 11:38:47.553+03
\.


--
-- Data for Name: approval_certificates; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_certificates (id, organization_id, domain, fuel_request_id, maintenance_request_id, workflow_instance_id, workflow_cycle_id, cycle_number, version_number, certificate_number, approval_mode, certificate_snapshot, issued_by_id, issued_at, created_at) FROM stdin;
\.


--
-- Data for Name: approval_decisions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_decisions (id, organization_id, instance_id, stage_instance_id, approver_id, decision_type, comment, decided_at, created_at, cycle_number, matched_role_id, approver_name_snapshot, matched_role_name_snapshot) FROM stdin;
95030a31-67e1-4c96-8e3e-a67e39fab579	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	0e2d2c17-db12-4306-af20-93cf46128e0f	00a40f65-26a3-4b00-b821-d9bda932cd91	APPROVE	\N	2026-12-20 00:12:38.069+03	2026-12-20 00:12:38.075+03	1	39041774-3c6f-4e19-bcda-33d99ed4983a	\N	\N
93ebe3d8-1e49-45b5-b435-ef31694269f6	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	2cdb5158-86fc-49de-b9bc-60de4c74f285	00a40f65-26a3-4b00-b821-d9bda932cd91	APPROVE	\N	2026-12-20 11:16:14.308+03	2026-12-20 11:16:14.32+03	1	39041774-3c6f-4e19-bcda-33d99ed4983a	\N	\N
\.


--
-- Data for Name: approval_stage_approvers; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_stage_approvers (id, organization_id, stage_id, approver_type, user_id, role_id, created_at) FROM stdin;
197d2eea-e89f-4f64-adbf-0734f6a6e76a	b7ad2009-3270-486e-b516-a7e34b65330f	f9ad7c90-4a5e-4820-933e-a2fc39a502a8	ROLE	\N	39041774-3c6f-4e19-bcda-33d99ed4983a	2026-12-18 17:18:15.947759+03
bd9ae32a-d054-45a5-ac4d-75fff75dac74	b7ad2009-3270-486e-b516-a7e34b65330f	f9ad7c90-4a5e-4820-933e-a2fc39a502a8	ROLE	\N	30375d82-50da-40e9-9108-13f0a7211b32	2026-12-18 17:18:15.947759+03
\.


--
-- Data for Name: approval_stage_instances; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_stage_instances (id, organization_id, instance_id, stage_id, stage_order, iteration, status, entered_at, completed_at, decision_summary, created_at, updated_at, cycle_id, cycle_number) FROM stdin;
0e2d2c17-db12-4306-af20-93cf46128e0f	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	f9ad7c90-4a5e-4820-933e-a2fc39a502a8	1	1	APPROVED	2026-12-20 00:07:31.08+03	2026-12-20 00:12:38.069+03	Approved by 00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-20 00:07:31.08+03	2026-12-20 00:12:38.129+03	90141876-0f41-4411-9168-b15fcbb34bcf	1
2cdb5158-86fc-49de-b9bc-60de4c74f285	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	f9ad7c90-4a5e-4820-933e-a2fc39a502a8	1	1	APPROVED	2026-12-20 11:03:59.507+03	2026-12-20 11:16:14.308+03	Approved by 00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-20 11:03:59.507+03	2026-12-20 11:16:14.375+03	8cb64d53-42da-48a1-839a-91632ef7b36d	1
\.


--
-- Data for Name: approval_workflow_cycles; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_workflow_cycles (id, organization_id, instance_id, workflow_version_id, cycle_number, status, started_by_id, started_at, completed_at, resubmission_comment, request_snapshot, created_at, updated_at) FROM stdin;
90141876-0f41-4411-9168-b15fcbb34bcf	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	5df20ce6-6e65-4213-8e87-203bb6167c78	1	APPROVED	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	2026-12-20 00:07:31.046+03	2026-12-20 00:12:38.186+03	\N	{"notes": null, "origin": "hossana", "purpose": "software", "category": "NORMAL", "description": "sdfgnhnh gghghfhfgh  ghhfghgfhfg", "destination": "hawassa", "requestedEnd": "2026-12-20T06:05:00.000Z", "passengerCount": 1, "requestedStart": "2026-12-20T03:05:00.000Z"}	2026-12-20 00:07:31.046+03	2026-12-20 00:12:38.258+03
8cb64d53-42da-48a1-839a-91632ef7b36d	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	5df20ce6-6e65-4213-8e87-203bb6167c78	1	APPROVED	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	2026-12-20 11:03:59.48+03	2026-12-20 11:16:14.411+03	\N	{"notes": null, "origin": "Hosaena", "purpose": "software", "category": "NORMAL", "description": "the current state should form thios one", "destination": "Addis Ababa", "requestedEnd": "2026-12-20T17:02:00.000Z", "originPlaceId": "96fa272f-61b8-4ffb-b002-e3d06bad2aaf", "routeProvider": "OSRM", "distanceSource": "MAP_CALCULATED", "originLatitude": 7.55, "passengerCount": 4, "requestedStart": "2026-12-20T14:02:00.000Z", "originLongitude": 37.85, "originCountryCode": "ET", "originCountryName": "Ethiopia", "routeCalculatedAt": "2026-12-20T11:03:58.886Z", "destinationPlaceId": "a050e078-7595-4757-9142-f04312b6c9cb", "destinationLatitude": 9.03, "estimatedDistanceKm": 229.87, "destinationLongitude": 38.74, "destinationCountryCode": "ET", "destinationCountryName": "Ethiopia"}	2026-12-20 11:03:59.48+03	2026-12-20 11:16:14.434+03
\.


--
-- Data for Name: approval_workflow_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_workflow_events (id, organization_id, instance_id, stage_instance_id, event_type, actor_id, from_status, to_status, details, created_at) FROM stdin;
df194667-9d95-4b99-95a9-b77942e49e2d	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	\N	INSTANCE_STARTED	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N	IN_PROGRESS	{"category": "NORMAL", "entityId": "d58503d1-21ff-46ea-9ab3-07c10cfaddd7", "entityType": "TRANSPORTATION_REQUEST", "workflowId": "f50c3cd2-233a-4686-813c-7472a8457fe2", "cycleNumber": 1, "departmentId": "adbe7c00-4ac4-4014-aadf-b85091513d47", "workflowName": "VI-Fleet System Default Workflow", "ownershipType": "SYSTEM_DEFAULT", "versionNumber": 1}	2026-12-20 00:07:31.147+03
c1cb380b-dfce-4eb7-af7e-1a51872b9d61	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	\N	CYCLE_STARTED	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N	IN_PROGRESS	{"cycleId": "90141876-0f41-4411-9168-b15fcbb34bcf", "cycleNumber": 1, "workflowVersionId": "5df20ce6-6e65-4213-8e87-203bb6167c78"}	2026-12-20 00:07:31.197+03
24930d39-5f6b-4c15-baa8-09158251c3ff	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	0e2d2c17-db12-4306-af20-93cf46128e0f	STAGE_ENTERED	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N	IN_PROGRESS	{"stageId": "f9ad7c90-4a5e-4820-933e-a2fc39a502a8", "stageName": "Organization Approval", "stageOrder": 1, "cycleNumber": 1}	2026-12-20 00:07:31.207+03
4e6a453b-f973-4425-a9a7-b7495156337f	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	0e2d2c17-db12-4306-af20-93cf46128e0f	DECISION_RECORDED	00a40f65-26a3-4b00-b821-d9bda932cd91	IN_PROGRESS	IN_PROGRESS	{"comment": null, "decisionId": "95030a31-67e1-4c96-8e3e-a67e39fab579", "cycleNumber": 1, "decisionType": "APPROVE", "matchedRoleId": "39041774-3c6f-4e19-bcda-33d99ed4983a"}	2026-12-20 00:12:38.119+03
5b593c82-b438-40ac-b7cb-fcbb6e44f590	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	0e2d2c17-db12-4306-af20-93cf46128e0f	STAGE_COMPLETED	00a40f65-26a3-4b00-b821-d9bda932cd91	IN_PROGRESS	APPROVED	{"policy": "ANY_ONE", "approvedBy": "00a40f65-26a3-4b00-b821-d9bda932cd91", "cycleNumber": 1, "matchedRoleId": "39041774-3c6f-4e19-bcda-33d99ed4983a"}	2026-12-20 00:12:38.156+03
a79ac2d1-317e-4bf8-9b32-86220edaedd6	b7ad2009-3270-486e-b516-a7e34b65330f	e212b477-67b8-45d1-ab91-1036297af6d5	\N	INSTANCE_APPROVED	00a40f65-26a3-4b00-b821-d9bda932cd91	IN_PROGRESS	APPROVED	{"completedAt": "2026-12-20T00:12:38.186Z", "cycleNumber": 1}	2026-12-20 00:12:38.27+03
39ace090-f773-44a4-a0f7-d13cc7f32827	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	\N	INSTANCE_STARTED	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N	IN_PROGRESS	{"category": "NORMAL", "entityId": "37e236e5-fa22-4661-bf48-b4a0c0e02abd", "entityType": "TRANSPORTATION_REQUEST", "workflowId": "f50c3cd2-233a-4686-813c-7472a8457fe2", "cycleNumber": 1, "departmentId": "adbe7c00-4ac4-4014-aadf-b85091513d47", "workflowName": "VI-Fleet System Default Workflow", "ownershipType": "SYSTEM_DEFAULT", "versionNumber": 1}	2026-12-20 11:04:00.517+03
ef7644bd-f335-41c2-903f-f44c3afdbebb	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	\N	CYCLE_STARTED	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N	IN_PROGRESS	{"cycleId": "8cb64d53-42da-48a1-839a-91632ef7b36d", "cycleNumber": 1, "workflowVersionId": "5df20ce6-6e65-4213-8e87-203bb6167c78"}	2026-12-20 11:04:00.527+03
42458ed8-ef9d-44ac-96bc-772e6a71fdc9	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	2cdb5158-86fc-49de-b9bc-60de4c74f285	STAGE_ENTERED	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N	IN_PROGRESS	{"stageId": "f9ad7c90-4a5e-4820-933e-a2fc39a502a8", "stageName": "Organization Approval", "stageOrder": 1, "cycleNumber": 1}	2026-12-20 11:04:00.53+03
ac6a15c5-59ad-4636-9591-d6d9e3bef956	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	2cdb5158-86fc-49de-b9bc-60de4c74f285	DECISION_RECORDED	00a40f65-26a3-4b00-b821-d9bda932cd91	IN_PROGRESS	IN_PROGRESS	{"comment": null, "decisionId": "93ebe3d8-1e49-45b5-b435-ef31694269f6", "cycleNumber": 1, "decisionType": "APPROVE", "matchedRoleId": "39041774-3c6f-4e19-bcda-33d99ed4983a"}	2026-12-20 11:16:14.339+03
12845514-96b9-43d2-9963-7084ff1189dc	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	2cdb5158-86fc-49de-b9bc-60de4c74f285	STAGE_COMPLETED	00a40f65-26a3-4b00-b821-d9bda932cd91	IN_PROGRESS	APPROVED	{"policy": "ANY_ONE", "approvedBy": "00a40f65-26a3-4b00-b821-d9bda932cd91", "cycleNumber": 1, "matchedRoleId": "39041774-3c6f-4e19-bcda-33d99ed4983a"}	2026-12-20 11:16:14.397+03
d6f6daad-6e83-4bf5-8c89-c21237e4e418	b7ad2009-3270-486e-b516-a7e34b65330f	485c691d-99f4-4f4e-9cc8-515c5460b7cd	\N	INSTANCE_APPROVED	00a40f65-26a3-4b00-b821-d9bda932cd91	IN_PROGRESS	APPROVED	{"completedAt": "2026-12-20T11:16:14.411Z", "cycleNumber": 1}	2026-12-20 11:16:14.454+03
\.


--
-- Data for Name: approval_workflow_initiating_roles; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_workflow_initiating_roles (id, organization_id, version_id, role_id, created_at) FROM stdin;
\.


--
-- Data for Name: approval_workflow_instances; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_workflow_instances (id, organization_id, workflow_id, workflow_version_id, entity_type, entity_id, department_id, requester_id, current_stage_id, status, started_at, completed_at, cancellation_reason, cancelled_by_id, cancelled_at, created_at, updated_at, category, initiating_role_id, current_cycle_number, final_responsible_role_id, final_responsibility_entered_at, final_decision_by_id, final_decision_type, final_decision_comment, final_decision_at, final_responsibility_blocked_reason, evidence_verification_role_id) FROM stdin;
e212b477-67b8-45d1-ab91-1036297af6d5	b7ad2009-3270-486e-b516-a7e34b65330f	f50c3cd2-233a-4686-813c-7472a8457fe2	5df20ce6-6e65-4213-8e87-203bb6167c78	TRANSPORTATION_REQUEST	d58503d1-21ff-46ea-9ab3-07c10cfaddd7	adbe7c00-4ac4-4014-aadf-b85091513d47	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N	APPROVED	2026-12-20 00:07:30.977+03	2026-12-20 00:12:38.186+03	\N	\N	\N	2026-12-20 00:07:30.977+03	2026-12-20 00:12:38.262+03	NORMAL	41d12613-47a1-475c-b52a-ba8586dba40e	1	\N	\N	\N	\N	\N	\N	\N	\N
485c691d-99f4-4f4e-9cc8-515c5460b7cd	b7ad2009-3270-486e-b516-a7e34b65330f	f50c3cd2-233a-4686-813c-7472a8457fe2	5df20ce6-6e65-4213-8e87-203bb6167c78	TRANSPORTATION_REQUEST	37e236e5-fa22-4661-bf48-b4a0c0e02abd	adbe7c00-4ac4-4014-aadf-b85091513d47	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	\N	APPROVED	2026-12-20 11:03:59.47+03	2026-12-20 11:16:14.411+03	\N	\N	\N	2026-12-20 11:03:59.47+03	2026-12-20 11:16:14.447+03	NORMAL	41d12613-47a1-475c-b52a-ba8586dba40e	1	\N	\N	\N	\N	\N	\N	\N	\N
\.


--
-- Data for Name: approval_workflow_stages; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_workflow_stages (id, organization_id, version_id, name, description, stage_order, is_optional, approval_policy, required_permission_code, created_at, updated_at, deleted_by_id, deleted_at) FROM stdin;
f9ad7c90-4a5e-4820-933e-a2fc39a502a8	b7ad2009-3270-486e-b516-a7e34b65330f	5df20ce6-6e65-4213-8e87-203bb6167c78	Organization Approval	Protected system default review stage prior to Transport Manager dispatch handover.	1	f	ANY_ONE	requests:approve	2026-12-18 17:18:15.947759+03	2026-12-18 17:18:15.947759+03	\N	\N
\.


--
-- Data for Name: approval_workflow_versions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_workflow_versions (id, organization_id, workflow_id, version_number, status, published_at, published_by_id, archived_at, created_at, updated_at, restrict_to_initiating_roles, final_responsible_role_id, evidence_verification_role_id) FROM stdin;
5df20ce6-6e65-4213-8e87-203bb6167c78	b7ad2009-3270-486e-b516-a7e34b65330f	f50c3cd2-233a-4686-813c-7472a8457fe2	1	PUBLISHED	2026-12-18 17:18:15.947759+03	\N	\N	2026-12-18 17:18:15.947759+03	2026-12-18 17:18:15.947759+03	f	\N	\N
\.


--
-- Data for Name: approval_workflows; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.approval_workflows (id, organization_id, name, description, workflow_type, status, current_version_id, created_by_id, created_at, updated_at, deleted_at, ownership_type, is_system_default, category, duplicated_from_workflow_id, deleted_by_id) FROM stdin;
f50c3cd2-233a-4686-813c-7472a8457fe2	b7ad2009-3270-486e-b516-a7e34b65330f	VI-Fleet System Default Workflow	Protected baseline workflow maintained by VI-Fleet. Active automatically when no customized NORMAL workflow is active.	TRANSPORTATION_REQUEST	ACTIVE	5df20ce6-6e65-4213-8e87-203bb6167c78	\N	2026-12-18 17:18:15.947759+03	2026-12-18 17:18:15.947759+03	\N	SYSTEM_DEFAULT	t	\N	\N	\N
\.


--
-- Data for Name: archive_audit_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.archive_audit_events (id, organization_id, entity_type, entity_id, action, actor_id, actor_label, entity_label, reason, metadata, created_at) FROM stdin;
\.


--
-- Data for Name: built_in_role_default_permissions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.built_in_role_default_permissions (id, role_slug, permission_id, created_at) FROM stdin;
1f3bb880-0bc2-4557-bff8-438a40b76c43	org-admin	ad2f7df5-53be-497c-9650-694bf253e690	2026-12-31 22:25:26.267001+03
50f1d2fa-95bb-4e5a-947d-a7e93558554c	org-admin	86989dce-2070-4249-82f9-4e67828c4504	2026-12-31 22:25:26.267001+03
dfd70eed-3f08-41e9-a4b3-9a20ac3ec608	org-admin	0e406a8d-2a52-42bb-b8ee-8556fc03284b	2026-12-31 22:25:26.267001+03
21ce2c6a-e6fb-42f3-aa71-5666f8eb1a6a	org-admin	58fda970-fe4d-41e0-952a-d1a0e5a192c5	2026-12-31 22:25:26.267001+03
0cb7dd34-8a87-47c1-a565-044ead90bdd4	org-admin	bac3cab0-e985-4dd7-98c9-439cd29d5555	2026-12-31 22:25:26.267001+03
8a350b0e-a253-4b85-b730-d406128de38a	org-admin	84477f65-7a7a-433f-877b-3f59e93b0b35	2026-12-31 22:25:26.267001+03
6ff2caa3-8252-4b09-b834-8280ac8852d3	org-admin	25cc18a6-f4fa-4f58-9606-58aae5e82592	2026-12-31 22:25:26.267001+03
655adb18-0b6f-4c98-868b-a5796dffbd6b	org-admin	c07e1e16-3043-48b6-b839-1a36eff2b927	2026-12-31 22:25:26.267001+03
97d2d06d-7343-41aa-a4dc-bcc7bccbeddc	org-admin	a785a626-aeef-4cf5-a26f-bc3072cf1392	2026-12-31 22:25:26.267001+03
c22e2725-357a-4c29-b9bb-25f814e8e6d7	org-admin	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	2026-12-31 22:25:26.267001+03
98b57906-4bdc-4a87-b020-c247d699f0de	org-admin	f81597f6-efa2-43cf-8b54-2127e8228e02	2026-12-31 22:25:26.267001+03
43056700-8e0d-4e4e-b661-9e3b491c03be	org-admin	867a8b6e-d931-4e58-8be6-c3789e4c4f05	2026-12-31 22:25:26.267001+03
23ed2ff0-33a4-482f-bb56-21df58995cc1	org-admin	c6c7be4c-e702-437d-ae82-1a7bb16291da	2026-12-31 22:25:26.267001+03
2e59cacc-bd15-484e-a13a-df641cb312d7	org-admin	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	2026-12-31 22:25:26.267001+03
a9ba6751-64af-4261-ad1d-57830eb31ffd	org-admin	2ca1a714-29b7-47c9-8ff2-257d106c16eb	2026-12-31 22:25:26.267001+03
37ced71f-eebe-46bd-be4c-6941dba9ced9	org-admin	398a9f13-9393-4f30-93f5-e17ceb1ca469	2026-12-31 22:25:26.267001+03
d63a094c-8812-4f45-88d8-4611b392a388	org-admin	6eedd06f-402f-4671-9b92-e864eae6a344	2026-12-31 22:25:26.267001+03
207bae7f-f093-4493-bdbd-8aff7cf0fd9b	org-admin	907df177-d694-4db5-88f1-391b4e6b13db	2026-12-31 22:25:26.267001+03
a6adab05-b5ef-4d23-90a5-abe97b480075	org-admin	2821cd3f-a899-48a9-8a54-7135b646aa9b	2026-12-31 22:25:26.267001+03
30789de8-4a2a-42fb-81a9-42ad39f30a75	org-admin	457becd8-874e-4465-a40c-936a5c67974e	2026-12-31 22:25:26.267001+03
98f8982b-908f-45dc-ab59-33b8fb846bee	org-admin	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	2026-12-31 22:25:26.267001+03
2e16c43d-5bcc-4b29-ae67-653140ec972f	org-admin	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	2026-12-31 22:25:26.267001+03
6a975add-3a37-4211-8218-a10332b49b8a	org-admin	bf337d2f-8665-41ec-9cf8-82d71b01471a	2026-12-31 22:25:26.267001+03
888bcfb1-b751-4067-b3af-c81bc570923a	org-admin	9148eff5-fee9-4c17-8341-864544254350	2026-12-31 22:25:26.267001+03
2dc88b43-baea-46d5-aaa7-b1a521b6a1f5	org-admin	b56bdc42-b337-4491-b03f-b654ca0657c2	2026-12-31 22:25:26.267001+03
08dc0546-1f24-4fb7-b678-41c27ea4cb8b	org-admin	9cce28b0-916b-47a5-80d0-e9d29679c772	2026-12-31 22:25:26.267001+03
f34788a6-24c7-4961-9fd5-42a3dc1b2084	org-admin	09a5224c-129c-4f9b-bda4-359d7d3a6a88	2026-12-31 22:25:26.267001+03
21d58d8e-37b2-40a4-aa89-feb07e274a4d	vice-org-admin	ad2f7df5-53be-497c-9650-694bf253e690	2026-12-31 22:25:26.267001+03
77cd8b9d-d331-4d17-926b-46079d27403d	vice-org-admin	58fda970-fe4d-41e0-952a-d1a0e5a192c5	2026-12-31 22:25:26.267001+03
9223f4c1-96cb-464d-bcc6-b8764166e17b	vice-org-admin	bac3cab0-e985-4dd7-98c9-439cd29d5555	2026-12-31 22:25:26.267001+03
661e0c3f-34d9-409c-8616-4f8cc9fb54da	vice-org-admin	84477f65-7a7a-433f-877b-3f59e93b0b35	2026-12-31 22:25:26.267001+03
f1d7bcdf-5355-4060-97a0-1c536541118e	vice-org-admin	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	2026-12-31 22:25:26.267001+03
84951f27-2862-425d-b98d-821c22fc3e2f	vice-org-admin	f81597f6-efa2-43cf-8b54-2127e8228e02	2026-12-31 22:25:26.267001+03
8e2b5fe4-8284-484f-8c89-ad1a9fdcbbb5	vice-org-admin	867a8b6e-d931-4e58-8be6-c3789e4c4f05	2026-12-31 22:25:26.267001+03
d83523ba-b1ea-42e4-9ef5-4896724ab745	vice-org-admin	c6c7be4c-e702-437d-ae82-1a7bb16291da	2026-12-31 22:25:26.267001+03
5b62b9dd-97ee-491e-a578-97de1965cd33	vice-org-admin	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	2026-12-31 22:25:26.267001+03
664983c5-6f5f-461a-bb7a-10d4c3336909	vice-org-admin	2ca1a714-29b7-47c9-8ff2-257d106c16eb	2026-12-31 22:25:26.267001+03
1a4eb1f3-959f-4275-8d5b-767a14926aac	vice-org-admin	398a9f13-9393-4f30-93f5-e17ceb1ca469	2026-12-31 22:25:26.267001+03
3f6d79a5-bb4c-487b-b60a-b3cfa4d3826a	vice-org-admin	6eedd06f-402f-4671-9b92-e864eae6a344	2026-12-31 22:25:26.267001+03
9d1a2263-9dba-4ef9-be81-cafc40022744	vice-org-admin	907df177-d694-4db5-88f1-391b4e6b13db	2026-12-31 22:25:26.267001+03
90034587-11fa-48d7-9bbf-f7e8172c4bad	vice-org-admin	2821cd3f-a899-48a9-8a54-7135b646aa9b	2026-12-31 22:25:26.267001+03
92bb7260-66ee-458c-85ea-362eeda61361	vice-org-admin	457becd8-874e-4465-a40c-936a5c67974e	2026-12-31 22:25:26.267001+03
72c1a022-0908-4f80-a70c-ccfe02f9c0d3	vice-org-admin	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	2026-12-31 22:25:26.267001+03
e5fe8839-10a2-47f9-b2aa-d661a8cbfc82	vice-org-admin	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	2026-12-31 22:25:26.267001+03
c1ded285-f750-4b5b-8adb-75a68ddede6c	vice-org-admin	bf337d2f-8665-41ec-9cf8-82d71b01471a	2026-12-31 22:25:26.267001+03
02fae7a6-dcfb-49c9-91ac-72b06306cc0b	vice-org-admin	9148eff5-fee9-4c17-8341-864544254350	2026-12-31 22:25:26.267001+03
efaa85dc-d6b2-4eed-a346-0c4a11db9c8d	vice-org-admin	b56bdc42-b337-4491-b03f-b654ca0657c2	2026-12-31 22:25:26.267001+03
fc637e26-98ec-4efa-bba3-5eb7367d6ef7	vice-org-admin	9cce28b0-916b-47a5-80d0-e9d29679c772	2026-12-31 22:25:26.267001+03
419166d1-5cac-4072-ab38-32bc6bea94dc	vice-org-admin	09a5224c-129c-4f9b-bda4-359d7d3a6a88	2026-12-31 22:25:26.267001+03
24862e01-2e11-4090-b36a-78aa66967b26	transport-manager	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	2026-12-31 22:25:26.267001+03
e18b41f9-9b31-4461-bee8-6178181f8f36	transport-manager	2562a7d4-0e4a-4c6e-8864-f4ae988369e3	2026-12-31 22:25:26.267001+03
2b1de506-a53e-4583-ba05-c5ab13adaf04	transport-manager	c8325568-2a53-4d6a-963a-3c82a1d4f649	2026-12-31 22:25:26.267001+03
e1a6d9a9-3901-44a4-9a57-ace10fb7d1ee	transport-manager	f81597f6-efa2-43cf-8b54-2127e8228e02	2026-12-31 22:25:26.267001+03
c290417f-6afa-41ad-92a9-0c3fce925f13	transport-manager	fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	2026-12-31 22:25:26.267001+03
b775c044-0fab-4240-91e9-e08a368683af	transport-manager	b53c1f45-1b61-46a6-815f-0d91803acbb5	2026-12-31 22:25:26.267001+03
6023ec1d-7a79-4dc7-8682-cfb159e2b2e7	transport-manager	867a8b6e-d931-4e58-8be6-c3789e4c4f05	2026-12-31 22:25:26.267001+03
a4aa452f-b39d-419a-8743-22fc4f2b5055	transport-manager	c6c7be4c-e702-437d-ae82-1a7bb16291da	2026-12-31 22:25:26.267001+03
421a38f2-d21a-435c-a1e6-cd3a22ff3468	transport-manager	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	2026-12-31 22:25:26.267001+03
7a105f54-e550-4763-a838-4a8e33b512ac	transport-manager	2ca1a714-29b7-47c9-8ff2-257d106c16eb	2026-12-31 22:25:26.267001+03
ffafdd0d-0607-41c2-97f1-c7743ec137a0	transport-manager	1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	2026-12-31 22:25:26.267001+03
aa74a364-a7ca-4060-ab31-7c4021001987	transport-manager	93ebaef5-dcaa-499c-b5c8-04585a5f09d6	2026-12-31 22:25:26.267001+03
e382519d-07dc-4abe-b0d9-4853d6abb110	transport-manager	b276d70e-5667-4d62-9c56-1968aa29a1ea	2026-12-31 22:25:26.267001+03
b9507944-daed-41f7-8817-0441a8654c1a	transport-manager	395d8327-2b11-48c8-9fcb-e7be4f352b62	2026-12-31 22:25:26.267001+03
f8fbde54-a493-4977-9c6c-ada2238c0004	transport-manager	c42c1cdd-e99a-4e8c-9f41-73b825917b38	2026-12-31 22:25:26.267001+03
e29182db-81f3-4ec7-b271-268792e24bbb	transport-manager	09a5224c-129c-4f9b-bda4-359d7d3a6a88	2026-12-31 22:25:26.267001+03
fda6e6e1-e908-4580-9f71-77e8765cb274	transport-manager	ad2f7df5-53be-497c-9650-694bf253e690	2026-12-31 22:25:26.267001+03
7eebf057-3c66-476e-9389-22854045a157	transport-manager	8edc2cf5-c99b-4993-b582-e850a566e0fd	2026-12-31 22:25:26.267001+03
eb1bd8ce-787d-4f31-aa4f-469b12f74d77	transport-manager	44af188d-045c-4b7c-af62-f34bdae208a6	2026-12-31 22:25:26.267001+03
f03fd2e1-4fb1-4e49-83db-729b1c168416	transport-manager	c810adee-e282-4586-8c2f-9b928beee605	2026-12-31 22:25:26.267001+03
8ce610ef-720a-4fbd-8ea5-f88c612c5760	transport-manager	398a9f13-9393-4f30-93f5-e17ceb1ca469	2026-12-31 22:25:26.267001+03
b13df881-170f-4993-b59e-750a82828748	transport-manager	296ba058-9b74-4882-9dbd-1f6185755bd9	2026-12-31 22:25:26.267001+03
73c8e5ef-973d-488a-aae3-e24fdbca4000	transport-manager	c6570dcf-3b29-4678-a7be-babc2491816f	2026-12-31 22:25:26.267001+03
75295613-faa9-46e1-8596-bcca526774b4	transport-manager	8efcb7a5-e497-464d-9699-196c9cebb651	2026-12-31 22:25:26.267001+03
a5c22f77-2b0e-4e0d-8327-43e6ec5beb24	transport-manager	c9b990fd-1528-45e0-8d74-9555358a893f	2026-12-31 22:25:26.267001+03
c634d7f4-1342-4a89-b0a6-9891cc346437	transport-manager	9bb21e18-aac4-49b8-bca7-1feaa5815617	2026-12-31 22:25:26.267001+03
43cddcee-3463-4fa7-b397-3bebee5a0423	transport-manager	6eedd06f-402f-4671-9b92-e864eae6a344	2026-12-31 22:25:26.267001+03
e8a5dabd-c6c1-46b5-a362-93becdd76981	transport-manager	907df177-d694-4db5-88f1-391b4e6b13db	2026-12-31 22:25:26.267001+03
8fa99be8-b208-44fa-b3c0-132fa12c7885	transport-manager	2821cd3f-a899-48a9-8a54-7135b646aa9b	2026-12-31 22:25:26.267001+03
46806459-56e6-4284-83e5-b589215b561d	transport-manager	9d934439-2d7f-4f82-9f5a-f00f6796240a	2026-12-31 22:25:26.267001+03
5946b57e-d315-427c-8c69-4e948a38a75c	transport-manager	457becd8-874e-4465-a40c-936a5c67974e	2026-12-31 22:25:26.267001+03
6583f68e-48e1-49f7-b39c-93ad27dedc78	transport-manager	2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	2026-12-31 22:25:26.267001+03
708f5546-9044-4a46-8d81-11e2067d9e3d	transport-manager	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	2026-12-31 22:25:26.267001+03
c282ba42-5dd5-452b-b62c-fd23a180ebf5	transport-manager	f28300c9-06d1-442b-aae9-1701603f2caf	2026-12-31 22:25:26.267001+03
0fb73db3-8d2e-4c42-b491-7c4d62d0593c	transport-manager	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	2026-12-31 22:25:26.267001+03
94c4fa8d-f563-4f4e-ad1d-f0c8aa29b723	transport-manager	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	2026-12-31 22:25:26.267001+03
341517ec-5d48-47a4-95ff-a471fd249f28	transport-manager	bf337d2f-8665-41ec-9cf8-82d71b01471a	2026-12-31 22:25:26.267001+03
b37aa74c-ab5d-40fe-96fd-dbd8aa5f0c14	transport-manager	9148eff5-fee9-4c17-8341-864544254350	2026-12-31 22:25:26.267001+03
72889dea-7fde-4a0f-b10f-4e92f18215e2	transport-manager	59e7812e-7541-4a1f-9ff8-cae40820bb84	2026-12-31 22:25:26.267001+03
fec8afb3-68fd-4807-a74b-160c36f29afc	transport-manager	b56bdc42-b337-4491-b03f-b654ca0657c2	2026-12-31 22:25:26.267001+03
fa2e1624-0dd5-43df-be5c-501f193d3ba8	transport-manager	9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	2026-12-31 22:25:26.267001+03
5d962a41-a3c8-4171-8214-6e9cbe3cb8d2	transport-manager	9cce28b0-916b-47a5-80d0-e9d29679c772	2026-12-31 22:25:26.267001+03
7c43369d-c144-4379-97a6-16fcf8899485	vice-transport-manager	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	2026-12-31 22:25:26.267001+03
4d92168d-3935-4d84-a04d-14f3b740d284	vice-transport-manager	2562a7d4-0e4a-4c6e-8864-f4ae988369e3	2026-12-31 22:25:26.267001+03
74f0f920-b235-40a6-aa6c-f8603ef8fd70	vice-transport-manager	c8325568-2a53-4d6a-963a-3c82a1d4f649	2026-12-31 22:25:26.267001+03
2a720dd4-3547-489a-afdb-d9e973832f70	vice-transport-manager	f81597f6-efa2-43cf-8b54-2127e8228e02	2026-12-31 22:25:26.267001+03
67aa1fd8-5ef3-4b3b-af55-1a63cb4f1fe7	vice-transport-manager	fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	2026-12-31 22:25:26.267001+03
79191924-4c40-405b-9605-9ffebb05d5c9	vice-transport-manager	b53c1f45-1b61-46a6-815f-0d91803acbb5	2026-12-31 22:25:26.267001+03
897fb2f1-3b7f-4cf3-a84e-b5abb28743a5	vice-transport-manager	867a8b6e-d931-4e58-8be6-c3789e4c4f05	2026-12-31 22:25:26.267001+03
e4d597e7-fdaf-4e30-8ccd-a81ea5da32c9	vice-transport-manager	c6c7be4c-e702-437d-ae82-1a7bb16291da	2026-12-31 22:25:26.267001+03
f907a912-07b4-433d-954a-4fc5c3a8ec4d	vice-transport-manager	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	2026-12-31 22:25:26.267001+03
46160556-b72d-4493-ae38-3a495c557133	vice-transport-manager	2ca1a714-29b7-47c9-8ff2-257d106c16eb	2026-12-31 22:25:26.267001+03
6504c707-a776-4e86-9153-d3c92f61f584	vice-transport-manager	1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	2026-12-31 22:25:26.267001+03
959ef600-0b5e-402f-9eec-f3f783bd002d	vice-transport-manager	93ebaef5-dcaa-499c-b5c8-04585a5f09d6	2026-12-31 22:25:26.267001+03
46cdeb7c-3015-473c-b542-34d6fb046a8b	vice-transport-manager	b276d70e-5667-4d62-9c56-1968aa29a1ea	2026-12-31 22:25:26.267001+03
dd408664-7eb4-4a41-ab86-4fb204fff7a8	vice-transport-manager	395d8327-2b11-48c8-9fcb-e7be4f352b62	2026-12-31 22:25:26.267001+03
a0ed2940-60b3-4922-9ce0-24e2f77a6f1a	vice-transport-manager	c42c1cdd-e99a-4e8c-9f41-73b825917b38	2026-12-31 22:25:26.267001+03
0223a6aa-b51f-4e29-b7a3-3d0fd94992d4	vice-transport-manager	09a5224c-129c-4f9b-bda4-359d7d3a6a88	2026-12-31 22:25:26.267001+03
ef0729e8-ece3-47e0-8579-7ce2175a500b	vice-transport-manager	ad2f7df5-53be-497c-9650-694bf253e690	2026-12-31 22:25:26.267001+03
68220f34-b5f0-4c3b-8272-2d35a0f2074d	vice-transport-manager	8edc2cf5-c99b-4993-b582-e850a566e0fd	2026-12-31 22:25:26.267001+03
05993922-564d-4d13-85a9-d563145b5e97	vice-transport-manager	44af188d-045c-4b7c-af62-f34bdae208a6	2026-12-31 22:25:26.267001+03
6497ce8f-fdb3-4551-a7e9-16c77c6271fd	vice-transport-manager	c810adee-e282-4586-8c2f-9b928beee605	2026-12-31 22:25:26.267001+03
4f04a65b-3d66-4f7f-8d5c-53400db93b8f	vice-transport-manager	398a9f13-9393-4f30-93f5-e17ceb1ca469	2026-12-31 22:25:26.267001+03
5c579b0e-87b6-4311-a6b0-1b10af08be72	vice-transport-manager	296ba058-9b74-4882-9dbd-1f6185755bd9	2026-12-31 22:25:26.267001+03
859b502b-2713-43a8-a4aa-1ab0f0336003	vice-transport-manager	c6570dcf-3b29-4678-a7be-babc2491816f	2026-12-31 22:25:26.267001+03
3021d4ea-d670-4b44-8b2f-108945c39dc3	vice-transport-manager	8efcb7a5-e497-464d-9699-196c9cebb651	2026-12-31 22:25:26.267001+03
66a4810d-bd96-4982-8647-c72faee75677	vice-transport-manager	c9b990fd-1528-45e0-8d74-9555358a893f	2026-12-31 22:25:26.267001+03
317e8e79-5148-4067-8a4b-cf512aec65a4	vice-transport-manager	9bb21e18-aac4-49b8-bca7-1feaa5815617	2026-12-31 22:25:26.267001+03
5dd29823-bd25-4275-9755-e672f15d4e53	vice-transport-manager	6eedd06f-402f-4671-9b92-e864eae6a344	2026-12-31 22:25:26.267001+03
b19af1c2-a171-467e-8e1f-bfe0a3a6ed41	vice-transport-manager	907df177-d694-4db5-88f1-391b4e6b13db	2026-12-31 22:25:26.267001+03
8dbb9955-207e-4bdc-b6f8-aee45485ee59	vice-transport-manager	2821cd3f-a899-48a9-8a54-7135b646aa9b	2026-12-31 22:25:26.267001+03
61571b22-f250-46e3-86b6-5f090f0f6c9c	vice-transport-manager	9d934439-2d7f-4f82-9f5a-f00f6796240a	2026-12-31 22:25:26.267001+03
8d610e68-642d-48c2-b863-2699dc77f0d5	vice-transport-manager	457becd8-874e-4465-a40c-936a5c67974e	2026-12-31 22:25:26.267001+03
8d52cfd3-8a5c-4d4c-9b31-7e64e0c635e9	vice-transport-manager	2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	2026-12-31 22:25:26.267001+03
bdbd7e77-1445-446b-bcb3-64c66bcbc1b2	vice-transport-manager	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	2026-12-31 22:25:26.267001+03
3735e3be-ae9e-46e6-85b6-fcb35504bb4a	vice-transport-manager	f28300c9-06d1-442b-aae9-1701603f2caf	2026-12-31 22:25:26.267001+03
e0c9a90f-2f50-422e-bb2f-808451c75cf3	vice-transport-manager	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	2026-12-31 22:25:26.267001+03
b6dd933d-2bc5-4a01-a88d-0716bc67a010	vice-transport-manager	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	2026-12-31 22:25:26.267001+03
5422d4f8-95c4-447f-a515-194bb9a14242	vice-transport-manager	bf337d2f-8665-41ec-9cf8-82d71b01471a	2026-12-31 22:25:26.267001+03
8771901f-18a4-4916-be21-79ead47adef7	vice-transport-manager	9148eff5-fee9-4c17-8341-864544254350	2026-12-31 22:25:26.267001+03
da3d0de3-60a2-4eb3-b936-0c593f2a1a69	vice-transport-manager	59e7812e-7541-4a1f-9ff8-cae40820bb84	2026-12-31 22:25:26.267001+03
f702bdde-0f48-4303-90a3-653819b7cdbe	vice-transport-manager	b56bdc42-b337-4491-b03f-b654ca0657c2	2026-12-31 22:25:26.267001+03
75d9466b-fee5-431c-a704-03720c0482ee	vice-transport-manager	9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	2026-12-31 22:25:26.267001+03
0f8870ff-6296-4f61-93cd-daa7b75d292f	vice-transport-manager	9cce28b0-916b-47a5-80d0-e9d29679c772	2026-12-31 22:25:26.267001+03
b5f5b4cd-bd83-4740-85cf-41aea7500eb9	department-user	867a8b6e-d931-4e58-8be6-c3789e4c4f05	2026-12-31 22:25:26.267001+03
3d6af2d5-b51a-453f-9ef3-febb07bca971	department-user	f2f4fb88-15b0-41ce-9132-414bc7ab91fa	2026-12-31 22:25:26.267001+03
88365960-b94c-49d6-877d-a916e57d69d8	department-user	a04c49d8-62b2-484f-a070-4a2eebaff08f	2026-12-31 22:25:26.267001+03
f49fd5de-5a23-42f0-addc-cd0ade1bab32	driver	2ca1a714-29b7-47c9-8ff2-257d106c16eb	2026-12-31 22:25:26.267001+03
c4b0c29a-face-484d-9e9d-42c6e96ed6a9	driver	c810adee-e282-4586-8c2f-9b928beee605	2026-12-31 22:25:26.267001+03
21067e4e-1fe7-472d-a1bc-8f5f077d8cb8	driver	9bb21e18-aac4-49b8-bca7-1feaa5815617	2026-12-31 22:25:26.267001+03
81f67cdb-f790-4de6-a300-388f95725331	driver	6eedd06f-402f-4671-9b92-e864eae6a344	2026-12-31 22:25:26.267001+03
0e539455-999d-41e8-9871-0018df2b17f4	driver	9d934439-2d7f-4f82-9f5a-f00f6796240a	2026-12-31 22:25:26.267001+03
8086dc80-165c-4e17-baac-7b833378f0a0	driver	457becd8-874e-4465-a40c-936a5c67974e	2026-12-31 22:25:26.267001+03
acdb66fc-cef5-481e-965c-ebc99b581e98	driver	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	2026-12-31 22:25:26.267001+03
9562c428-4c1a-4179-8416-4df842160eb6	driver	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	2026-12-31 22:25:26.267001+03
361fc91d-48fa-4fea-bcea-418779b97b58	driver	59e7812e-7541-4a1f-9ff8-cae40820bb84	2026-12-31 22:25:26.267001+03
\.


--
-- Data for Name: built_in_role_permission_policies; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.built_in_role_permission_policies (id, role_slug, permission_id, is_default, is_customizable, created_at) FROM stdin;
189f8426-6626-4d1a-96c2-5653dbbb7921	org-admin	ad2f7df5-53be-497c-9650-694bf253e690	t	f	2026-12-31 22:25:26.799067+03
d52cdb73-fc03-4085-9090-0752116c366a	org-admin	86989dce-2070-4249-82f9-4e67828c4504	t	f	2026-12-31 22:25:26.799067+03
58c65ce9-2d27-4951-a429-633c84ac34a1	org-admin	0e406a8d-2a52-42bb-b8ee-8556fc03284b	t	f	2026-12-31 22:25:26.799067+03
149c04e5-0ca4-4a8d-be9e-b720f0a657bb	org-admin	58fda970-fe4d-41e0-952a-d1a0e5a192c5	t	f	2026-12-31 22:25:26.799067+03
6b746429-21d3-461b-8a7f-930707ffc6fa	org-admin	bac3cab0-e985-4dd7-98c9-439cd29d5555	t	f	2026-12-31 22:25:26.799067+03
006d7045-7619-4855-a215-b67204815e68	org-admin	84477f65-7a7a-433f-877b-3f59e93b0b35	t	t	2026-12-31 22:25:26.799067+03
514901cd-939c-436b-a330-9f29f4e6c024	org-admin	25cc18a6-f4fa-4f58-9606-58aae5e82592	t	t	2026-12-31 22:25:26.799067+03
ac384ab4-9d8b-43e7-aff8-f9aa01ff70c6	org-admin	c07e1e16-3043-48b6-b839-1a36eff2b927	t	t	2026-12-31 22:25:26.799067+03
3075cb30-c665-4d1f-94e2-32a770d83c98	org-admin	a785a626-aeef-4cf5-a26f-bc3072cf1392	t	t	2026-12-31 22:25:26.799067+03
26e64f0d-eac8-4b23-97ad-b1719d06582d	org-admin	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	t	t	2026-12-31 22:25:26.799067+03
4307743a-b29b-469a-b719-cb773cbb27f5	org-admin	f81597f6-efa2-43cf-8b54-2127e8228e02	t	t	2026-12-31 22:25:26.799067+03
2f5efc59-4985-4f78-998e-4d1caab9cd60	org-admin	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	t	2026-12-31 22:25:26.799067+03
6f02daa9-dfae-4837-a199-b01947d1fa93	org-admin	c6c7be4c-e702-437d-ae82-1a7bb16291da	t	t	2026-12-31 22:25:26.799067+03
f9b49dcb-1645-4194-9897-85fe04575884	org-admin	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	t	t	2026-12-31 22:25:26.799067+03
22959e27-b3cc-4790-ba4d-789fb35cfaa7	org-admin	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	t	2026-12-31 22:25:26.799067+03
227ddbf8-34ff-40cb-8d5a-e2b358ab4730	org-admin	398a9f13-9393-4f30-93f5-e17ceb1ca469	t	t	2026-12-31 22:25:26.799067+03
00c5bba7-4551-4e6f-8cc2-52755237ab54	org-admin	6eedd06f-402f-4671-9b92-e864eae6a344	t	t	2026-12-31 22:25:26.799067+03
3d461aa1-2a68-4499-99f7-d5e5529ec4c9	org-admin	907df177-d694-4db5-88f1-391b4e6b13db	t	t	2026-12-31 22:25:26.799067+03
3aff6a3f-73b4-4eb8-8967-8bfd5c17ba3b	org-admin	2821cd3f-a899-48a9-8a54-7135b646aa9b	t	t	2026-12-31 22:25:26.799067+03
fa63bc00-5248-493c-93ab-37a79af9cf70	org-admin	457becd8-874e-4465-a40c-936a5c67974e	t	t	2026-12-31 22:25:26.799067+03
bc2e06cd-d611-4377-bc8e-6848962367e7	org-admin	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	t	t	2026-12-31 22:25:26.799067+03
93d3eb77-13a8-4908-94af-fba9d3df9a25	org-admin	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	t	2026-12-31 22:25:26.799067+03
235419ce-e00b-49f9-a6f3-5331f8a4d646	org-admin	bf337d2f-8665-41ec-9cf8-82d71b01471a	t	t	2026-12-31 22:25:26.799067+03
c444ae13-3915-4163-9618-cff77930011f	org-admin	9148eff5-fee9-4c17-8341-864544254350	t	t	2026-12-31 22:25:26.799067+03
6441a1ce-df80-4778-99f8-b73033f96fb8	org-admin	b56bdc42-b337-4491-b03f-b654ca0657c2	t	t	2026-12-31 22:25:26.799067+03
535944c9-bb22-4274-b786-8165b6c85dd7	org-admin	9cce28b0-916b-47a5-80d0-e9d29679c772	t	t	2026-12-31 22:25:26.799067+03
97262ace-d610-4c93-8039-3118965ac2ae	org-admin	09a5224c-129c-4f9b-bda4-359d7d3a6a88	t	t	2026-12-31 22:25:26.799067+03
f07973c0-c2d8-42e9-87d6-65839024c4f3	vice-org-admin	ad2f7df5-53be-497c-9650-694bf253e690	t	f	2026-12-31 22:25:26.799067+03
9a266642-dd05-42c1-b6f3-9ca5a89321e9	vice-org-admin	58fda970-fe4d-41e0-952a-d1a0e5a192c5	t	f	2026-12-31 22:25:26.799067+03
387df164-04c7-454b-9c80-eddaa928a107	vice-org-admin	bac3cab0-e985-4dd7-98c9-439cd29d5555	t	f	2026-12-31 22:25:26.799067+03
f044f01b-bd81-42fb-a8fa-f0750cb1120d	vice-org-admin	84477f65-7a7a-433f-877b-3f59e93b0b35	t	t	2026-12-31 22:25:26.799067+03
c43eb464-51af-4416-9fe0-a58aa9b6e110	vice-org-admin	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	t	t	2026-12-31 22:25:26.799067+03
e8ff00a5-713e-4104-adb7-68db14771670	vice-org-admin	f81597f6-efa2-43cf-8b54-2127e8228e02	t	t	2026-12-31 22:25:26.799067+03
6cce3613-b09a-4784-9777-8e8ff20b58bd	vice-org-admin	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	t	2026-12-31 22:25:26.799067+03
86fed8e6-6959-44e3-927c-1135bb16d5e0	vice-org-admin	c6c7be4c-e702-437d-ae82-1a7bb16291da	t	t	2026-12-31 22:25:26.799067+03
42904f5b-20b8-4b7a-a813-7c49ddf870ec	vice-org-admin	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	t	t	2026-12-31 22:25:26.799067+03
90aeab39-2c16-4ef5-9da3-8a357e2b159f	vice-org-admin	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	t	2026-12-31 22:25:26.799067+03
2e2882e3-5f84-4790-9536-ef406aacf594	vice-org-admin	398a9f13-9393-4f30-93f5-e17ceb1ca469	t	t	2026-12-31 22:25:26.799067+03
09f9dda6-8987-4845-a13a-d3b62b74dcfd	vice-org-admin	6eedd06f-402f-4671-9b92-e864eae6a344	t	t	2026-12-31 22:25:26.799067+03
5c6bec41-ed16-416d-a090-4683be29e47b	vice-org-admin	907df177-d694-4db5-88f1-391b4e6b13db	t	t	2026-12-31 22:25:26.799067+03
00624c5f-4a98-45d6-a4cb-721f307f282f	vice-org-admin	2821cd3f-a899-48a9-8a54-7135b646aa9b	t	t	2026-12-31 22:25:26.799067+03
76920814-b65e-4791-9939-9c10dac6eec1	vice-org-admin	457becd8-874e-4465-a40c-936a5c67974e	t	t	2026-12-31 22:25:26.799067+03
7e3a57cf-350e-49e9-b371-f20f5820ccd8	vice-org-admin	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	t	t	2026-12-31 22:25:26.799067+03
702ba133-63d8-4ba6-8290-b4df499982b7	vice-org-admin	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	t	2026-12-31 22:25:26.799067+03
3963b772-e01f-4de6-892f-5aaecd781279	vice-org-admin	bf337d2f-8665-41ec-9cf8-82d71b01471a	t	t	2026-12-31 22:25:26.799067+03
95f4caab-ee02-4db1-8741-d1f74d546a33	vice-org-admin	9148eff5-fee9-4c17-8341-864544254350	t	t	2026-12-31 22:25:26.799067+03
74f2a28b-ce2e-4627-bf55-72396c41034e	vice-org-admin	b56bdc42-b337-4491-b03f-b654ca0657c2	t	t	2026-12-31 22:25:26.799067+03
daa9b548-9845-4d27-94fe-6727defbab83	vice-org-admin	9cce28b0-916b-47a5-80d0-e9d29679c772	t	t	2026-12-31 22:25:26.799067+03
f0d28deb-e9f5-441d-91d9-32b7f40985b8	vice-org-admin	09a5224c-129c-4f9b-bda4-359d7d3a6a88	t	t	2026-12-31 22:25:26.799067+03
dc7a12e6-a38f-45cc-b25a-a83574a3c8b1	transport-manager	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	t	f	2026-12-31 22:25:26.799067+03
fb9679d7-44cf-4f40-abc9-029f962dc3eb	transport-manager	2562a7d4-0e4a-4c6e-8864-f4ae988369e3	t	f	2026-12-31 22:25:26.799067+03
09bda73e-a58b-45aa-8ca2-87af2832d852	transport-manager	c8325568-2a53-4d6a-963a-3c82a1d4f649	t	f	2026-12-31 22:25:26.799067+03
38422b11-cf3b-4f70-86d1-241ec0198b88	transport-manager	f81597f6-efa2-43cf-8b54-2127e8228e02	t	f	2026-12-31 22:25:26.799067+03
10ef593d-b6ef-4b4d-a0eb-0ef01eb36c75	transport-manager	fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	t	f	2026-12-31 22:25:26.799067+03
26ac77a5-ea6b-4698-8f24-ff102fa08536	transport-manager	b53c1f45-1b61-46a6-815f-0d91803acbb5	t	f	2026-12-31 22:25:26.799067+03
196e2f06-efaf-40d2-a38b-5e0afb59a601	transport-manager	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	f	2026-12-31 22:25:26.799067+03
bd75adc0-49d7-410e-8bd9-ab3aa55a02c5	transport-manager	c6c7be4c-e702-437d-ae82-1a7bb16291da	t	f	2026-12-31 22:25:26.799067+03
1c11c584-c3bf-45d5-a825-0d5cdc8a40d5	transport-manager	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	t	f	2026-12-31 22:25:26.799067+03
f7e05f5f-6390-4d2c-8158-57e642b6c51d	transport-manager	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	f	2026-12-31 22:25:26.799067+03
3f25edd2-6693-45a3-b2e7-ae17fce44202	transport-manager	1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	t	f	2026-12-31 22:25:26.799067+03
63c5c1ef-bb91-4446-8a17-868e9f452c29	transport-manager	93ebaef5-dcaa-499c-b5c8-04585a5f09d6	t	f	2026-12-31 22:25:26.799067+03
957fe6fa-0724-42ea-a08b-0a2f57f3837c	transport-manager	b276d70e-5667-4d62-9c56-1968aa29a1ea	t	f	2026-12-31 22:25:26.799067+03
e9948f6a-dc25-4168-81fb-50a0f55d4063	transport-manager	395d8327-2b11-48c8-9fcb-e7be4f352b62	t	f	2026-12-31 22:25:26.799067+03
d1de5def-5db8-4c11-9ae1-2003e8dda3c7	transport-manager	c42c1cdd-e99a-4e8c-9f41-73b825917b38	t	f	2026-12-31 22:25:26.799067+03
5bfd2342-a337-4351-9182-97bfec9bdaee	transport-manager	09a5224c-129c-4f9b-bda4-359d7d3a6a88	t	f	2026-12-31 22:25:26.799067+03
bfd2a169-337a-4a75-b2a7-73f6cb5ca8eb	transport-manager	ad2f7df5-53be-497c-9650-694bf253e690	t	t	2026-12-31 22:25:26.799067+03
d31f7463-9288-476e-8015-e4b4326fd893	transport-manager	8edc2cf5-c99b-4993-b582-e850a566e0fd	t	t	2026-12-31 22:25:26.799067+03
cb63ec9c-4806-4a6f-8e8c-75374db46a8a	transport-manager	44af188d-045c-4b7c-af62-f34bdae208a6	t	t	2026-12-31 22:25:26.799067+03
cec2f021-5580-44f1-8d13-57635eefd0e2	transport-manager	c810adee-e282-4586-8c2f-9b928beee605	t	t	2026-12-31 22:25:26.799067+03
db7e1e9c-a432-4314-adec-484137af84d9	transport-manager	398a9f13-9393-4f30-93f5-e17ceb1ca469	t	t	2026-12-31 22:25:26.799067+03
a1a59693-373a-447c-9ac8-3d9ad9326a76	transport-manager	296ba058-9b74-4882-9dbd-1f6185755bd9	t	t	2026-12-31 22:25:26.799067+03
05f55276-fad9-4e4e-8eae-d5d00327dea6	transport-manager	c6570dcf-3b29-4678-a7be-babc2491816f	t	t	2026-12-31 22:25:26.799067+03
55c8b83d-fd48-45a7-8a78-dd23346dd598	transport-manager	8efcb7a5-e497-464d-9699-196c9cebb651	t	t	2026-12-31 22:25:26.799067+03
3445bac9-1782-4f67-b65e-8dd529062770	transport-manager	c9b990fd-1528-45e0-8d74-9555358a893f	t	t	2026-12-31 22:25:26.799067+03
388e16b9-ac9b-4561-afa7-df48909aa951	transport-manager	9bb21e18-aac4-49b8-bca7-1feaa5815617	t	t	2026-12-31 22:25:26.799067+03
5cdf427b-5be2-4278-bc56-db2669fb90a8	transport-manager	6eedd06f-402f-4671-9b92-e864eae6a344	t	t	2026-12-31 22:25:26.799067+03
de249ab9-e7a5-4cd7-a1c8-39d39599ac01	transport-manager	907df177-d694-4db5-88f1-391b4e6b13db	t	t	2026-12-31 22:25:26.799067+03
bca0c750-8b1e-4759-bfff-f9250ef7ee4e	transport-manager	2821cd3f-a899-48a9-8a54-7135b646aa9b	t	t	2026-12-31 22:25:26.799067+03
810cac69-d5bb-4317-a604-f174e1f2a0af	transport-manager	9d934439-2d7f-4f82-9f5a-f00f6796240a	t	t	2026-12-31 22:25:26.799067+03
fa73638a-7412-4255-9ad3-0e71bfe1a9dc	transport-manager	457becd8-874e-4465-a40c-936a5c67974e	t	t	2026-12-31 22:25:26.799067+03
6d4ebd1c-94c2-4e32-901d-628a575eef5a	transport-manager	2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	t	t	2026-12-31 22:25:26.799067+03
9608e27a-35ef-4871-998e-7b5eb23a69ba	transport-manager	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	t	t	2026-12-31 22:25:26.799067+03
33bf6ad2-8561-42bb-81f4-e0aa052b1956	transport-manager	f28300c9-06d1-442b-aae9-1701603f2caf	t	t	2026-12-31 22:25:26.799067+03
2f6ddbc1-5ef1-4468-afd3-490c752bbead	transport-manager	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	t	t	2026-12-31 22:25:26.799067+03
bec4000a-48cf-4156-b814-8cb5615ca343	transport-manager	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	t	2026-12-31 22:25:26.799067+03
b958cc93-84ec-42a2-bf4a-e1e89f4b0783	transport-manager	bf337d2f-8665-41ec-9cf8-82d71b01471a	t	t	2026-12-31 22:25:26.799067+03
d474cf42-96e3-4af7-8cf1-d7f54f8c88a7	transport-manager	9148eff5-fee9-4c17-8341-864544254350	t	t	2026-12-31 22:25:26.799067+03
ab8dae28-0ec5-4dd6-94d1-0733228b1a31	transport-manager	59e7812e-7541-4a1f-9ff8-cae40820bb84	t	t	2026-12-31 22:25:26.799067+03
e2ded60d-e02f-44fb-9146-9416c3622415	transport-manager	b56bdc42-b337-4491-b03f-b654ca0657c2	t	t	2026-12-31 22:25:26.799067+03
721a613a-a962-4f9d-a4cc-cdf3107b4cac	transport-manager	9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	t	t	2026-12-31 22:25:26.799067+03
e9dd5171-917a-4571-8186-d6fe486b3a37	transport-manager	9cce28b0-916b-47a5-80d0-e9d29679c772	t	t	2026-12-31 22:25:26.799067+03
4de1c392-699b-43f2-85e9-603bff47b955	vice-transport-manager	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	t	f	2026-12-31 22:25:26.799067+03
ce29d42a-3a92-4f25-ba2b-1972b569413d	vice-transport-manager	2562a7d4-0e4a-4c6e-8864-f4ae988369e3	t	f	2026-12-31 22:25:26.799067+03
3b83f0a6-85f0-44a8-a8f1-cb5992582553	vice-transport-manager	c8325568-2a53-4d6a-963a-3c82a1d4f649	t	f	2026-12-31 22:25:26.799067+03
9d06c224-c084-4536-b5dd-21b0c8d20bb6	vice-transport-manager	f81597f6-efa2-43cf-8b54-2127e8228e02	t	f	2026-12-31 22:25:26.799067+03
0878897c-050a-4961-8ada-c8e354a4b028	vice-transport-manager	fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	t	f	2026-12-31 22:25:26.799067+03
eee3ef5f-835e-46b8-ab34-1f70096492d6	vice-transport-manager	b53c1f45-1b61-46a6-815f-0d91803acbb5	t	f	2026-12-31 22:25:26.799067+03
2ae66ac7-89b2-416f-9977-10af9be6caf6	vice-transport-manager	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	f	2026-12-31 22:25:26.799067+03
9c51fd93-4222-4873-a5ac-6fa8d4fa0793	vice-transport-manager	c6c7be4c-e702-437d-ae82-1a7bb16291da	t	f	2026-12-31 22:25:26.799067+03
1f960a2e-2edd-4866-8f77-d4ae13d7df31	vice-transport-manager	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	t	f	2026-12-31 22:25:26.799067+03
12f035ec-d71c-416b-944a-5330d15c9cd3	vice-transport-manager	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	f	2026-12-31 22:25:26.799067+03
a1fa77ef-9fe8-4119-a659-fd8f1fa17310	vice-transport-manager	1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	t	f	2026-12-31 22:25:26.799067+03
71b3068f-0233-4573-8597-514f9299eee5	vice-transport-manager	93ebaef5-dcaa-499c-b5c8-04585a5f09d6	t	f	2026-12-31 22:25:26.799067+03
8f31138c-27f3-4ea7-972b-65eac51e5e6f	vice-transport-manager	b276d70e-5667-4d62-9c56-1968aa29a1ea	t	t	2026-12-31 22:25:26.799067+03
ef502d2e-0574-4217-8760-cb50fee686d7	vice-transport-manager	395d8327-2b11-48c8-9fcb-e7be4f352b62	t	t	2026-12-31 22:25:26.799067+03
7c8fb94a-1824-4363-a9e2-858d5c9fa8d8	vice-transport-manager	c42c1cdd-e99a-4e8c-9f41-73b825917b38	t	t	2026-12-31 22:25:26.799067+03
ebf9d3be-a843-4ad4-bc2b-6105c2f428d4	vice-transport-manager	09a5224c-129c-4f9b-bda4-359d7d3a6a88	t	t	2026-12-31 22:25:26.799067+03
72d44e12-d1be-45d9-800e-e62956510449	vice-transport-manager	ad2f7df5-53be-497c-9650-694bf253e690	t	t	2026-12-31 22:25:26.799067+03
2663883f-bf4a-493a-a814-d318523a2b18	vice-transport-manager	8edc2cf5-c99b-4993-b582-e850a566e0fd	t	t	2026-12-31 22:25:26.799067+03
2c238c9c-91ba-4b80-a15b-a08672fdcf82	vice-transport-manager	44af188d-045c-4b7c-af62-f34bdae208a6	t	t	2026-12-31 22:25:26.799067+03
07f1aa30-ac43-4357-b1dc-3b299c43d1ac	vice-transport-manager	c810adee-e282-4586-8c2f-9b928beee605	t	t	2026-12-31 22:25:26.799067+03
a9b04191-add2-47fe-96ac-7b88d65e8e13	vice-transport-manager	398a9f13-9393-4f30-93f5-e17ceb1ca469	t	t	2026-12-31 22:25:26.799067+03
d8aedb73-f034-48f2-8539-88d221b61b84	vice-transport-manager	296ba058-9b74-4882-9dbd-1f6185755bd9	t	t	2026-12-31 22:25:26.799067+03
dd62e2e8-76ec-41c4-ac14-818ad275e189	vice-transport-manager	c6570dcf-3b29-4678-a7be-babc2491816f	t	t	2026-12-31 22:25:26.799067+03
28eb2416-1884-4781-8b6b-8181139385b9	vice-transport-manager	8efcb7a5-e497-464d-9699-196c9cebb651	t	t	2026-12-31 22:25:26.799067+03
68f891dc-47bf-4425-af24-fca25eebd6dd	vice-transport-manager	c9b990fd-1528-45e0-8d74-9555358a893f	t	t	2026-12-31 22:25:26.799067+03
a4d0a9a5-a696-4d7d-b51b-307d1df6a551	vice-transport-manager	9bb21e18-aac4-49b8-bca7-1feaa5815617	t	t	2026-12-31 22:25:26.799067+03
c7104ea7-f981-4f45-a5ef-dff133af70e2	vice-transport-manager	6eedd06f-402f-4671-9b92-e864eae6a344	t	t	2026-12-31 22:25:26.799067+03
de1b83da-5fd2-4255-8089-3f180a94d489	vice-transport-manager	907df177-d694-4db5-88f1-391b4e6b13db	t	t	2026-12-31 22:25:26.799067+03
805cc35c-c3f1-4eaf-be64-4b1ec5e3fd49	vice-transport-manager	2821cd3f-a899-48a9-8a54-7135b646aa9b	t	t	2026-12-31 22:25:26.799067+03
1162fb00-10c8-4c23-99a7-cc497d0b9b68	vice-transport-manager	9d934439-2d7f-4f82-9f5a-f00f6796240a	t	t	2026-12-31 22:25:26.799067+03
9dc50443-5375-4d4e-9863-0559d9aaa4f4	vice-transport-manager	457becd8-874e-4465-a40c-936a5c67974e	t	t	2026-12-31 22:25:26.799067+03
8cc1b260-e9a4-4fa5-b0d3-e89bb1ff0a4a	vice-transport-manager	2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	t	t	2026-12-31 22:25:26.799067+03
9b2a54bb-07b7-49b8-82a1-44f01a6a02eb	vice-transport-manager	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	t	t	2026-12-31 22:25:26.799067+03
11aff1a1-796c-4758-bc84-578b0423a43f	vice-transport-manager	f28300c9-06d1-442b-aae9-1701603f2caf	t	t	2026-12-31 22:25:26.799067+03
d5cdf28a-ca70-403c-b23b-562ed1f7ab94	vice-transport-manager	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	t	t	2026-12-31 22:25:26.799067+03
e2bfc067-43ec-4351-9f89-35af31972e28	vice-transport-manager	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	t	2026-12-31 22:25:26.799067+03
831ef74b-8f54-4522-a5ae-890f5f43daab	vice-transport-manager	bf337d2f-8665-41ec-9cf8-82d71b01471a	t	t	2026-12-31 22:25:26.799067+03
098e4c94-eeda-41ff-9534-a1c367082942	vice-transport-manager	9148eff5-fee9-4c17-8341-864544254350	t	t	2026-12-31 22:25:26.799067+03
d3fcefa7-81ff-475e-bfcd-c50dfabf9efa	vice-transport-manager	59e7812e-7541-4a1f-9ff8-cae40820bb84	t	t	2026-12-31 22:25:26.799067+03
22c25217-f201-435f-aed8-d2e7c0c034d7	vice-transport-manager	b56bdc42-b337-4491-b03f-b654ca0657c2	t	t	2026-12-31 22:25:26.799067+03
f0dc6685-de32-4e2d-9c8b-9f0bea67fed0	vice-transport-manager	9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	t	t	2026-12-31 22:25:26.799067+03
6f9b551e-d0fc-4a43-bb63-8eae61598c52	vice-transport-manager	9cce28b0-916b-47a5-80d0-e9d29679c772	t	t	2026-12-31 22:25:26.799067+03
587db610-2881-4719-9b02-ddbd02a7d8cd	department-user	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	f	2026-12-31 22:25:26.799067+03
f0caced1-23cc-4307-b380-91bc1771336d	department-user	f2f4fb88-15b0-41ce-9132-414bc7ab91fa	t	f	2026-12-31 22:25:26.799067+03
6827b981-4610-44ba-891c-b9f6ed155aa6	department-user	a04c49d8-62b2-484f-a070-4a2eebaff08f	t	f	2026-12-31 22:25:26.799067+03
d63ab943-f6de-41ed-adad-da2cc1eea964	driver	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	f	2026-12-31 22:25:26.799067+03
b555d061-5953-44e8-ad6b-d8b029d67788	driver	c810adee-e282-4586-8c2f-9b928beee605	t	f	2026-12-31 22:25:26.799067+03
27954b6d-1aee-449c-96ec-6e9e2f921c4c	driver	9bb21e18-aac4-49b8-bca7-1feaa5815617	t	t	2026-12-31 22:25:26.799067+03
1ae5d268-0abc-494c-adeb-684348e0e40c	driver	6eedd06f-402f-4671-9b92-e864eae6a344	t	t	2026-12-31 22:25:26.799067+03
11572089-95bb-4a60-8db8-5b78ab7f8930	driver	9d934439-2d7f-4f82-9f5a-f00f6796240a	t	t	2026-12-31 22:25:26.799067+03
6431affd-a773-482e-adc6-2a08d32e90b7	driver	457becd8-874e-4465-a40c-936a5c67974e	t	t	2026-12-31 22:25:26.799067+03
9df27167-7996-44aa-bb9f-f6128c3f0eec	driver	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	t	t	2026-12-31 22:25:26.799067+03
16daa833-941c-444b-a406-98c697c20fac	driver	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	t	2026-12-31 22:25:26.799067+03
46e80e8b-4e74-4e2b-9b1e-bea3555f33b6	driver	59e7812e-7541-4a1f-9ff8-cae40820bb84	t	t	2026-12-31 22:25:26.799067+03
6502daf4-c9b0-420f-b34b-4c49f142fbcd	vice-org-admin	25cc18a6-f4fa-4f58-9606-58aae5e82592	f	t	2026-12-31 22:25:26.799067+03
f7538fdc-9276-45d7-9cd2-f4d05dfa8aa1	vice-org-admin	c07e1e16-3043-48b6-b839-1a36eff2b927	f	t	2026-12-31 22:25:26.799067+03
e9d08c17-635d-44b2-89b3-51f6598adc0e	vice-org-admin	a785a626-aeef-4cf5-a26f-bc3072cf1392	f	t	2026-12-31 22:25:26.799067+03
\.


--
-- Data for Name: department_registration_links; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.department_registration_links (id, organization_id, created_by_id, token_hash, expires_at, revoked_at, created_at, token_encrypted) FROM stdin;
6cfd7097-7c97-49ce-b113-2df4cf1df932	b7ad2009-3270-486e-b516-a7e34b65330f	00a40f65-26a3-4b00-b821-d9bda932cd91	525cab109ae5cb12554afe106ddfe9885da615369352a1e836ca2ff5eb11d32c	\N	\N	2026-12-19 16:37:08.241+03	RMukXGnajwqQl_lR.Nb84mEfO1VrQOF1tXzORSw.UQhGD6ux2xtE_WuYVdOQN9edqO2FOzj12ql2Lv8ixlDdm58qyl2EZbwG25h36Gsx6m6_Cus0BxZBK4KcBLHb7Q
\.


--
-- Data for Name: department_user_applications; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.department_user_applications (id, organization_id, department_id, first_name, middle_name, last_name, email, phone, status, review_notes, reviewed_by_id, reviewed_at, created_user_id, submitted_at, created_at, updated_at) FROM stdin;
3cb30222-aad3-45e3-b1a4-1b941b5a84e1	b7ad2009-3270-486e-b516-a7e34b65330f	adbe7c00-4ac4-4014-aadf-b85091513d47	vera	roll	boju	verasila12129@gmail.com	\N	APPROVED	\N	00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-19 16:44:49.639+03	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	2026-12-19 16:44:11.064+03	2026-12-19 16:44:11.064+03	2026-12-19 16:44:49.651+03
\.


--
-- Data for Name: departments; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.departments (id, organization_id, name, description, status, created_at, updated_at, deleted_at, deleted_by_id) FROM stdin;
b0dbf7d6-a996-43d8-9ec8-c2c87fe17b17	311308cd-a5ca-428a-b19f-56848c70763b	Operations	Operations department - trip and vehicle management	ACTIVE	2026-12-19 14:43:25.146+03	2026-12-19 14:43:25.146+03	\N	\N
a051fd4e-6e44-4a23-9861-196482698e3e	311308cd-a5ca-428a-b19f-56848c70763b	Finance	Finance department - fuel and cost verification	ACTIVE	2026-12-19 14:43:25.168+03	2026-12-19 14:43:25.168+03	\N	\N
ece63011-fe63-4fde-8eba-d7e3f1068162	311308cd-a5ca-428a-b19f-56848c70763b	Maintenance	Maintenance department - vehicle service and repair	ACTIVE	2026-12-19 14:43:25.176+03	2026-12-19 14:43:25.176+03	\N	\N
e4fff0fb-cb97-455b-aafc-ff1efc78686f	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	Operations	Operations department - trip and vehicle management	ACTIVE	2026-12-19 14:45:06.911+03	2026-12-19 14:45:06.911+03	\N	\N
a212de27-28c8-4022-9e53-af457e2984a2	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	Finance	Finance department - fuel and cost verification	ACTIVE	2026-12-19 14:45:06.924+03	2026-12-19 14:45:06.924+03	\N	\N
f9c0f1eb-9f70-4b0c-851f-9756a1d989ce	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	Maintenance	Maintenance department - vehicle service and repair	ACTIVE	2026-12-19 14:45:06.931+03	2026-12-19 14:45:06.931+03	\N	\N
2274857e-9576-4428-87d9-141f96223fd0	a2662459-aec0-4ba3-9f45-582712cb3282	Operations	Operations department - trip and vehicle management	ACTIVE	2026-12-19 14:45:20.959+03	2026-12-19 14:45:20.959+03	\N	\N
c39c3465-7155-4bbf-9142-975b29de9917	a2662459-aec0-4ba3-9f45-582712cb3282	Finance	Finance department - fuel and cost verification	ACTIVE	2026-12-19 14:45:21.093+03	2026-12-19 14:45:21.093+03	\N	\N
b3370019-7256-40df-8271-9340dfec96d7	a2662459-aec0-4ba3-9f45-582712cb3282	Maintenance	Maintenance department - vehicle service and repair	ACTIVE	2026-12-19 14:45:21.227+03	2026-12-19 14:45:21.227+03	\N	\N
f8edd1d4-1e8f-4a29-8aa8-1f364eb7ede4	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	Operations	Operations department - trip and vehicle management	ACTIVE	2026-12-19 14:46:08.672+03	2026-12-19 14:46:08.672+03	\N	\N
7a61bfe2-492e-40d5-b63e-88048009c93b	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	Finance	Finance department - fuel and cost verification	ACTIVE	2026-12-19 14:46:08.739+03	2026-12-19 14:46:08.739+03	\N	\N
8869e090-9922-4b3c-8efe-688b6d48b0de	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	Maintenance	Maintenance department - vehicle service and repair	ACTIVE	2026-12-19 14:46:08.745+03	2026-12-19 14:46:08.745+03	\N	\N
2bebd23b-0843-435a-ae0d-c7d4c25e60e9	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	Operations	Operations department - trip and vehicle management	ACTIVE	2026-12-19 14:46:22.493+03	2026-12-19 14:46:22.493+03	\N	\N
5b68b662-e00e-4ef2-9a42-fa1e94cd3c46	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	Finance	Finance department - fuel and cost verification	ACTIVE	2026-12-19 14:46:22.679+03	2026-12-19 14:46:22.679+03	\N	\N
d404cee8-d586-4f79-8cf9-1be9b0b08642	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	Maintenance	Maintenance department - vehicle service and repair	ACTIVE	2026-12-19 14:46:22.885+03	2026-12-19 14:46:22.885+03	\N	\N
d02441ee-6254-4fa0-8cf2-a1719dc512c4	3ed81199-4d48-438b-a05b-56f103d3d608	Operations	Operations department - trip and vehicle management	ACTIVE	2026-12-19 14:47:05.829+03	2026-12-19 14:47:05.829+03	\N	\N
7c0c8b5f-c7a1-4bbc-8988-394160a58498	3ed81199-4d48-438b-a05b-56f103d3d608	Finance	Finance department - fuel and cost verification	ACTIVE	2026-12-19 14:47:05.899+03	2026-12-19 14:47:05.899+03	\N	\N
5a46674f-d295-4748-b6fe-a19231fc1b0b	3ed81199-4d48-438b-a05b-56f103d3d608	Maintenance	Maintenance department - vehicle service and repair	ACTIVE	2026-12-19 14:47:05.909+03	2026-12-19 14:47:05.909+03	\N	\N
adbe7c00-4ac4-4014-aadf-b85091513d47	b7ad2009-3270-486e-b516-a7e34b65330f	software	\N	ACTIVE	2026-12-19 16:36:04.008+03	2026-12-19 16:36:04.008+03	\N	\N
\.


--
-- Data for Name: driver_unavailabilities; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.driver_unavailabilities (id, organization_id, driver_id, start_at, end_at, type, reason, created_by_id, created_at, updated_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: drivers; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.drivers (id, organization_id, user_id, first_name, last_name, phone, license_number, license_expiry_date, status, notes, created_at, updated_at, deleted_at, preferred_vehicle_id) FROM stdin;
fc255cbb-7cbf-4779-831f-7d8ea89830c6	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	0c2138d5-dba2-48fe-80db-f55882c32422	Test	Driver	+251911111114	LIC-2026-mxuj589c	2028-12-31	ACTIVE	\N	2026-12-19 14:46:09.322+03	2026-12-19 14:46:09.322+03	\N	\N
4c9b1769-32f5-48fa-85e7-00b90308e6ea	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	5e829c0e-6c79-4461-90ad-c652d6603637	Test	Driver	+251911111114	LIC-2026-mxuj5j7i	2028-12-31	ACTIVE	\N	2026-12-19 14:46:23.563+03	2026-12-19 14:46:23.563+03	\N	\N
e9c5c510-22e7-4571-a471-7cf6102d6572	3ed81199-4d48-438b-a05b-56f103d3d608	03ae4d35-c235-4394-99ad-c5340a3ce43e	Test	Driver	+251911111114	LIC-2026-mxuj6gcn	2028-12-31	ACTIVE	\N	2026-12-19 14:47:06.495+03	2026-12-19 14:47:06.495+03	\N	\N
d9625dc2-98d4-4789-af70-fdd201b861a4	b7ad2009-3270-486e-b516-a7e34b65330f	1835c64b-469f-49ed-879d-e4fd72cf4ed6	silla	boje	+251978654322	WE33435	2031-06-21	ACTIVE	\N	2026-12-21 12:28:01.913+03	2026-12-21 14:27:27.417+03	\N	bfa34e2b-946c-470e-a08e-1a7c21e6bb0d
8f4f6483-c8eb-4d37-81cd-0144fb9f2627	b7ad2009-3270-486e-b516-a7e34b65330f	d18ee1ea-ec69-4785-8e77-96673123f140	silla	boje	+251978654322	WE33434	2030-12-20	ACTIVE	\N	2026-12-19 21:41:28.777+03	2026-12-21 14:27:42.814+03	\N	27ad03b2-3383-49f4-b42a-a54c4ee4c28c
\.


--
-- Data for Name: email_verification_tokens; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.email_verification_tokens (id, user_id, token_hash, expires_at, consumed_at, created_at) FROM stdin;
b1327444-de4e-4635-bc83-4c3ee10be1a3	0d97da4c-3985-48e1-97ef-d8f7c135674d	b9c60d1b94ab7f936152dd8f86a0e84f109de69f8410f5309ef6f73bf99288b2	2026-12-21 16:34:07.08+03	2026-12-19 16:48:03.761+03	2026-12-19 16:34:08.235+03
ea610a0d-368d-438b-b059-9fdeab77733c	d18ee1ea-ec69-4785-8e77-96673123f140	af1afa879290d0e41782b7f133faf31f772c164270b4b5c10ccf69a6a22447f3	2026-12-21 21:42:11.912+03	2026-12-19 21:44:22.695+03	2026-12-19 21:42:12.906+03
0570a249-a593-4cda-87b1-801481c2c29e	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	53f590c7a774063ce56db4c7fa2086c7700c5169185dc3af404d5fa9b60c05a1	2026-12-22 00:02:56.573+03	2026-12-20 00:03:53.921+03	2026-12-20 00:02:59.073+03
022e4649-e46a-4073-8070-0562fd53eec6	1835c64b-469f-49ed-879d-e4fd72cf4ed6	0dd24a1e0f0c3841d5e2d1b051c6a77bed580b03796d197c15e24b7176451f3b	2026-12-23 12:28:46.729+03	2026-12-21 12:29:06.96+03	2026-12-21 12:28:47.627+03
\.


--
-- Data for Name: energy_audit_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.energy_audit_events (id, organization_id, entity_type, usage_record_id, energy_request_id, action, actor_id, actor_label, reason, previous_values, new_values, created_at) FROM stdin;
ac6e52d7-c3dd-4641-9308-0202e0a68217	b7ad2009-3270-486e-b516-a7e34b65330f	ENERGY_REQUEST	\N	9d114ff8-1548-4325-94e1-77410665c81b	REQUEST_CREATED	0d97da4c-3985-48e1-97ef-d8f7c135674d	silla vera boje	\N	\N	{"status": "PENDING", "vehicleId": "5fa110f0-5f06-4d7f-bef9-3c6396d41d48", "energyType": "DIESEL", "measurementUnit": "LITERS", "requestedQuantity": "13", "estimatedTotalCost": "2015"}	2026-12-19 16:55:12.564+03
527971c3-2a2e-44a8-a58c-698af2c18515	b7ad2009-3270-486e-b516-a7e34b65330f	ENERGY_REQUEST	\N	9d114ff8-1548-4325-94e1-77410665c81b	REQUEST_APPROVED	0d97da4c-3985-48e1-97ef-d8f7c135674d	silla vera boje	\N	{"status": "PENDING"}	{"status": "APPROVED"}	2026-12-19 17:02:47.515+03
\.


--
-- Data for Name: energy_requests; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.energy_requests (id, organization_id, vehicle_id, energy_category, energy_type, requested_quantity, measurement_unit, estimated_unit_price, estimated_total_cost, request_date, purpose, charging_source_type, notes, requested_by_id, reviewed_by_id, approval_date, rejection_reason, cancellation_reason, status, idempotency_key, created_at, updated_at, deleted_at) FROM stdin;
9d114ff8-1548-4325-94e1-77410665c81b	b7ad2009-3270-486e-b516-a7e34b65330f	5fa110f0-5f06-4d7f-bef9-3c6396d41d48	FUEL	DIESEL	13.000	LITERS	155.0000	2015.00	2026-12-19 09:00:00+03	ggg	\N	qvqv	0d97da4c-3985-48e1-97ef-d8f7c135674d	0d97da4c-3985-48e1-97ef-d8f7c135674d	2026-12-19 17:02:47.427+03	\N	\N	APPROVED	5d52500a-4bb2-417a-a76e-84cf28c1ab1b	2026-12-19 16:55:12.485+03	2026-12-19 17:02:47.463+03	\N
\.


--
-- Data for Name: energy_usage_records; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.energy_usage_records (id, organization_id, vehicle_id, transaction_date, quantity, unit_price, total_cost, odometer, station_provider, receipt_number, notes, created_at, updated_at, deleted_at, energy_request_id, trip_id, energy_category, energy_type, measurement_unit, is_zero_cost, odometer_correction_reason, charging_source_type, charging_session_duration_minutes, payment_reference, receipt_storage_key, receipt_file_name, receipt_mime_type, receipt_size_bytes, recorded_by_id, updated_by_id, idempotency_key, is_full_tank) FROM stdin;
\.


--
-- Data for Name: expenditure_evidence; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.expenditure_evidence (id, organization_id, entity_type, entity_id, storage_key, file_name, mime_type, size_bytes, uploaded_by_id, uploaded_at, category, revision_id) FROM stdin;
\.


--
-- Data for Name: expenditure_report_delivery_attempts; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.expenditure_report_delivery_attempts (id, organization_id, distribution_id, attempt_number, outcome, error_message, alert_id, metadata, attempted_at, created_at) FROM stdin;
\.


--
-- Data for Name: expenditure_report_distributions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.expenditure_report_distributions (id, organization_id, report_id, recipient_user_id, recipient_name_snapshot, recipient_role_id, recipient_role_name_snapshot, channel, is_required, status, attempt_count, max_attempts, next_retry_at, lease_until, last_error, alert_id, alert_idempotency_key, delivered_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: expenditure_report_revisions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.expenditure_report_revisions (id, organization_id, domain, fuel_purchase_report_id, maintenance_cost_report_id, revision_number, payload_snapshot, idempotency_key, submitted_by_id, submitted_at, created_at) FROM stdin;
\.


--
-- Data for Name: expenditure_verification_decisions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.expenditure_verification_decisions (id, organization_id, revision_id, action, decided_by_id, decided_at, reason, created_at) FROM stdin;
\.


--
-- Data for Name: expenditure_verification_reports; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.expenditure_verification_reports (id, organization_id, domain, decision_id, revision_id, fuel_purchase_report_id, maintenance_cost_report_id, report_number, report_snapshot, generated_by_id, generated_at, created_at) FROM stdin;
\.


--
-- Data for Name: fuel_prices; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.fuel_prices (id, organization_id, fuel_type, price_per_liter, source, source_region, source_country, effective_from, effective_to, is_current, fetched_at, fetch_error, created_at, currency, notes) FROM stdin;
a0f220a5-50a9-4b39-9e30-2fea22073dcd	b7ad2009-3270-486e-b516-a7e34b65330f	PETROL	123.0000	Manual Entry	\N	\N	2026-12-20 00:00:00+03	\N	f	\N	\N	2026-12-20 01:09:52.861+03	ETB	\N
b05686df-12c3-4a44-98fc-f76fb3c6526a	b7ad2009-3270-486e-b516-a7e34b65330f	PETROL	240.0000	Manual Entry	\N	\N	2026-12-20 00:00:00+03	\N	t	\N	\N	2026-12-20 01:10:10.559+03	ETB	\N
53c30de1-a7a3-43e8-967c-681c51d1b39c	b7ad2009-3270-486e-b516-a7e34b65330f	DIESEL	120.0000	Manual Entry	\N	\N	2026-12-20 00:00:00+03	\N	t	\N	\N	2026-12-20 01:10:45.516+03	ETB	\N
\.


--
-- Data for Name: fuel_purchase_reports; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.fuel_purchase_reports (id, organization_id, fuel_request_id, vehicle_id, fuel_record_id, actual_liters, actual_unit_price, actual_total_cost, actual_odometer, transaction_date, station_provider, receipt_number, payment_reference, status, submitted_by_id, submitted_at, verified_by_id, verified_at, verification_status, verification_notes, created_at, updated_at, deleted_at, supplier_phone, current_revision_number) FROM stdin;
66ff5df9-5df6-47f2-a96e-4feb739f5783	b7ad2009-3270-486e-b516-a7e34b65330f	18583f40-5a7f-4fc7-9760-3ea04bdc118a	27ad03b2-3383-49f4-b42a-a54c4ee4c28c	\N	48.500	52.0000	2522.00	45000.00	2026-12-19 15:54:48.761+03	TotalEnergies	RCPT-2026-001	PAY-12345	VERIFIED	00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-19 15:54:48.8+03	a4368aae-0e7a-46aa-aeee-1fa35ab3b7c3	2026-12-19 15:54:48.849+03	VERIFIED	Verified - actuals match expectations.	2026-12-19 15:54:48.8+03	2026-12-19 15:54:48.85+03	\N	\N	0
\.


--
-- Data for Name: fuel_records; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.fuel_records (id, organization_id, vehicle_id, fuel_type, quantity_liters, unit_price, odometer, transaction_date, station_provider, receipt_number, payment_reference, is_full_tank, recorded_by_id, created_at, updated_at, deleted_at, "totalCost") FROM stdin;
\.


--
-- Data for Name: fuel_requests; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.fuel_requests (id, organization_id, vehicle_id, driver_id, trip_id, request_type, fuel_type, estimated_liters, estimated_unit_price, estimated_total_cost, purpose, requested_date, status, approved_by_id, approved_at, rejection_reason, requested_by_id, idempotency_key, created_at, updated_at, deleted_at, current_odometer, distance_km, consumption_rate, consumption_rate_source, calculation_snapshot, purchase_action_at, purchase_action_by_id, purchase_action_by_user_id, lifecycle_stage) FROM stdin;
0eb7b6ad-b7f0-4edf-9ec2-95923865eafc	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	05d6ba00-7301-4c9e-8f7e-37b31d420b3c	TRIP_BASED	DIESEL	49.652	120.0000	5958.24	wrwew rryyt ghghtyt	2026-12-20 12:01:00+03	PURCHASED	0d97da4c-3985-48e1-97ef-d8f7c135674d	2026-12-20 21:16:31.087+03	\N	0d97da4c-3985-48e1-97ef-d8f7c135674d	ddc2da81-ab18-4d5a-9f45-f571ac1b73d4	2026-12-20 12:57:45.81+03	2026-12-21 16:50:12.30402+03	\N	25000.00	459.74	10.0000	organization_vehicle_size_configuration	{"tripId": "05d6ba00-7301-4c9e-8f7e-37b31d420b3c", "currency": "ETB", "driverId": "8f4f6483-c8eb-4d37-81cd-0144fb9f2627", "fuelType": "DIESEL", "tripType": "ROUND_TRIP", "unitPrice": "120", "vehicleId": "8f21c8c5-3aba-4cf0-b517-144bc7bab21a", "calculatedAt": "2026-12-20T12:57:45.720Z", "reservePercent": 8, "consumptionRate": 10, "seatingCapacity": 5, "estimatedQuantity": "49.652", "estimatedTotalCost": "5958.24", "serverCalculatedAt": "2026-12-20T12:57:45.720Z", "reserveFuelQuantity": 3.678, "roundTripMultiplier": 2, "vehicleSizeCategory": "Small", "consumptionRateSource": "organization_vehicle_size_configuration", "oneWayRouteDistanceKm": 229.87, "totalTravelDistanceKm": 459.74, "baseEstimatedFuelQuantity": 45.974, "finalEstimatedFuelQuantity": 49.652}	2026-12-20 21:22:59.082+03	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	\N	\N
18583f40-5a7f-4fc7-9760-3ea04bdc118a	b7ad2009-3270-486e-b516-a7e34b65330f	5fa110f0-5f06-4d7f-bef9-3c6396d41d48	\N	\N	DAILY_OPERATION	DIESEL	50.000	\N	2500.00	Test fuel request for acceptance testing	2026-12-20 10:00:00+03	APPROVED	00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-19 15:54:48.693+03	\N	00a40f65-26a3-4b00-b821-d9bda932cd91	\N	2026-12-19 14:59:46.972+03	2026-12-19 15:54:48.707+03	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
f0453903-28c1-49dc-a016-fc453d2085d8	b7ad2009-3270-486e-b516-a7e34b65330f	bfa34e2b-946c-470e-a08e-1a7c21e6bb0d	d9625dc2-98d4-4789-af70-fdd201b861a4	\N	DAILY_OPERATION	DIESEL	30.000	120.0000	3600.00	trtr  wooow	2026-12-21 14:28:00+03	PURCHASED	0d97da4c-3985-48e1-97ef-d8f7c135674d	2026-12-21 14:29:30.814+03	\N	1835c64b-469f-49ed-879d-e4fd72cf4ed6	ae2455d9-0642-4242-82de-c55d75f4f65d	2026-12-21 14:28:35.991+03	2026-12-21 14:29:46.281+03	\N	30000.00	\N	\N	\N	{"tripId": null, "currency": "ETB", "driverId": "d9625dc2-98d4-4789-af70-fdd201b861a4", "fuelType": "DIESEL", "tripType": "ROUND_TRIP", "unitPrice": "120", "vehicleId": "bfa34e2b-946c-470e-a08e-1a7c21e6bb0d", "calculatedAt": "2026-12-21T14:28:21.973Z", "reservePercent": 8, "consumptionRate": 10, "seatingCapacity": 7, "estimatedQuantity": "30", "estimatedTotalCost": 3600, "serverCalculatedAt": "2026-12-21T14:28:35.979Z", "reserveFuelQuantity": null, "roundTripMultiplier": 2, "vehicleSizeCategory": "Small", "consumptionRateSource": "organization_vehicle_size_configuration", "oneWayRouteDistanceKm": null, "totalTravelDistanceKm": null, "baseEstimatedFuelQuantity": null, "finalEstimatedFuelQuantity": null}	2026-12-21 14:29:46.263+03	d9625dc2-98d4-4789-af70-fdd201b861a4	\N	\N
a7a640f6-fea4-49ef-b4a4-0218aeed8eda	b7ad2009-3270-486e-b516-a7e34b65330f	5fa110f0-5f06-4d7f-bef9-3c6396d41d48	\N	\N	DAILY_OPERATION	DIESEL	20.000	120.0000	2400.00	the current back bend	2026-12-21 13:42:00+03	APPROVED	0d97da4c-3985-48e1-97ef-d8f7c135674d	2026-12-21 13:43:58.377+03	\N	0d97da4c-3985-48e1-97ef-d8f7c135674d	72f690a7-c66a-4c0c-98bf-71b0943f7572	2026-12-21 13:42:52.016+03	2026-12-21 13:43:58.407+03	\N	30000.00	\N	\N	\N	{"tripId": null, "currency": "ETB", "driverId": null, "fuelType": "DIESEL", "tripType": "ROUND_TRIP", "unitPrice": "120", "vehicleId": "5fa110f0-5f06-4d7f-bef9-3c6396d41d48", "calculatedAt": "2026-12-21T13:42:12.321Z", "reservePercent": 8, "consumptionRate": 10, "seatingCapacity": 5, "estimatedQuantity": "20", "estimatedTotalCost": 2400, "serverCalculatedAt": "2026-12-21T13:42:51.726Z", "reserveFuelQuantity": null, "roundTripMultiplier": 2, "vehicleSizeCategory": "Small", "consumptionRateSource": "organization_vehicle_size_configuration", "oneWayRouteDistanceKm": null, "totalTravelDistanceKm": null, "baseEstimatedFuelQuantity": null, "finalEstimatedFuelQuantity": null}	\N	\N	\N	\N
\.


--
-- Data for Name: geofence_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.geofence_events (id, organization_id, geofence_id, vehicle_id, gps_location_id, event_type, occurred_at, created_at, violation_type, is_inferred_pass_through, idempotency_key) FROM stdin;
\.


--
-- Data for Name: geofence_vehicle_assignments; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.geofence_vehicle_assignments (id, organization_id, geofence_id, vehicle_id, created_at) FROM stdin;
\.


--
-- Data for Name: geofence_vehicle_states; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.geofence_vehicle_states (id, organization_id, geofence_id, vehicle_id, position_status, last_evaluated_at, last_evaluated_lat, last_evaluated_lng, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: geofences; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.geofences (id, organization_id, name, description, geometry, status, created_by_id, created_at, updated_at, deleted_at, purpose, restriction_rule, vehicle_scope, alert_on_entry, alert_on_exit, violation_alert_enabled, violation_alert_severity) FROM stdin;
\.


--
-- Data for Name: gps_device_audit_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.gps_device_audit_events (id, organization_id, gps_device_id, vehicle_id, actor_id, actor_label, action, reason, metadata, created_at) FROM stdin;
a46fa501-9767-4bde-b8aa-7104fb774603	99552a4e-2e99-4a24-a752-e88d7e0a9362	\N	\N	e1a13f37-3faf-4ebe-bb19-91522897a2c5	joss ketema ketema (System Admin Support)	SUPPORT_DIAGNOSTIC_VIEWED	System Administrator opened read-only GPS diagnostics page	\N	2026-12-19 15:02:31.617+03
9d24f864-8207-447a-8ea3-b5094cdea044	99552a4e-2e99-4a24-a752-e88d7e0a9362	\N	\N	e1a13f37-3faf-4ebe-bb19-91522897a2c5	joss ketema ketema (System Admin Support)	SUPPORT_DIAGNOSTIC_VIEWED	System Administrator opened read-only GPS diagnostics page	\N	2026-12-19 15:11:35.601+03
100de097-0eba-4689-ac25-3932fd797d3b	99552a4e-2e99-4a24-a752-e88d7e0a9362	\N	\N	e1a13f37-3faf-4ebe-bb19-91522897a2c5	joss ketema ketema (System Admin Support)	SUPPORT_DIAGNOSTIC_VIEWED	System Administrator opened read-only GPS diagnostics page	\N	2026-12-19 15:11:37.197+03
34b408b7-8853-47b1-be00-474f5cdf984e	a2662459-aec0-4ba3-9f45-582712cb3282	\N	\N	e1a13f37-3faf-4ebe-bb19-91522897a2c5	joss ketema ketema (System Admin Support)	SUPPORT_DIAGNOSTIC_VIEWED	System Administrator opened read-only GPS diagnostics page	\N	2026-12-19 15:11:45.059+03
10b42968-a142-4220-916f-238a103001e1	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	e1a13f37-3faf-4ebe-bb19-91522897a2c5	joss ketema ketema (System Admin Support)	SUPPORT_DIAGNOSTIC_VIEWED	System Administrator opened read-only GPS diagnostics page	\N	2026-12-23 12:55:45.977+03
\.


--
-- Data for Name: gps_devices; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.gps_devices (id, organization_id, vehicle_id, device_identifier, device_model, status, installed_at, last_seen_at, notes, created_at, updated_at, deleted_at, source_type, connection_status, is_primary, priority, auto_failover_enabled, recovery_policy, stale_threshold_seconds, consecutive_healthy_pings, auth_token_hash, auth_token_prefix, last_location_at, last_disconnected_at, last_latitude, last_longitude) FROM stdin;
\.


--
-- Data for Name: gps_locations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.gps_locations (id, organization_id, vehicle_id, gps_device_id, latitude, longitude, altitude, accuracy, speed, heading, odometer, ignition_status, recorded_at, received_at, source_type, trip_id, tracking_session_id, is_moving, idempotency_key) FROM stdin;
\.


--
-- Data for Name: locations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.locations (id, organization_id, name, alternative_names, region, zone, country_code, latitude, longitude, place_id, location_type, is_active, data_source, created_at, updated_at) FROM stdin;
a050e078-7595-4757-9142-f04312b6c9cb	\N	Addis Ababa	Finfinne, Addis Abeba	Addis Ababa	\N	ET	9.0300000	38.7400000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
52b75a30-c9da-45b6-bf37-273fe32e6afc	\N	Adama	Nazret, Nazreth	Oromia	East Shewa	ET	8.5400000	39.2700000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
4720c30b-2ce1-4e31-a3b3-a7d909f16cff	\N	Bahir Dar	Bahirdar	Amhara	West Gojjam	ET	11.5900000	37.3900000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
20f6b427-9585-4e5c-bc69-fa535caba804	\N	Gondar	Gonder	Amhara	North Gondar	ET	12.6000000	37.4600000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
73f3a3c9-0655-4e03-bf84-edfd0f6facbc	\N	Mekelle	Mekele	Tigray	Southern Tigray	ET	13.5000000	39.4700000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
8a1ffeaf-681e-4fe6-842e-477edcd68460	\N	Hawassa	Awasa	Sidama	\N	ET	7.0600000	38.4800000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
90f4081f-f104-4101-946d-a94ac95e8f37	\N	Dire Direwa	Dire Dawa	Dire Dawa	\N	ET	9.5900000	41.8600000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
69b092dc-0c83-45ba-9e98-bd21caaee937	\N	Jimma	Jimma	Oromia	Jimma Zone	ET	7.6700000	36.8300000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
9495fd27-11eb-4019-94a0-8404c9e64709	\N	Debre Berhan	Debrebirhan	Amhara	North Shewa	ET	9.6800000	39.5200000	\N	TOWN	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
37bb4d1d-167f-40aa-9ef1-32c6129c1b85	\N	Debre Markos	Debremarkos	Amhara	East Gojjam	ET	10.3300000	37.7200000	\N	TOWN	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
3dce60bd-9a17-4dee-be3f-3ec40cab6c4e	\N	Dessie	Desse	Amhara	South Wollo	ET	11.1300000	39.6400000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
7c36e544-9014-4972-802c-f128dcf6571c	\N	Harar	Harar	Harari	\N	ET	9.3100000	42.1200000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
51f339b0-c984-44e4-9354-b4191e3972c4	\N	Shashemene	Shashemene	Oromia	West Arsi	ET	7.2000000	38.6000000	\N	TOWN	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
a7e6f48f-75ee-416b-97ea-af02bdf3eb8b	\N	Sodo	Wolaita Sodo	South Ethiopia	Wolaita Zone	ET	6.9100000	37.7600000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
9e66eec3-5fb8-4f95-97ff-ca53872c10b5	\N	Jijiga	Jigjiga	Somali	Fafan Zone	ET	9.3500000	42.7800000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
308fdb0b-2695-4724-b44e-810059930a5e	\N	Arba Minch	Arbaminch	South Ethiopia	Gamo Zone	ET	6.0300000	37.5500000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
96931c59-2cf8-4985-8ea5-74e055f721d8	\N	Moyale	Moyale	Oromia	Borana Zone	ET	5.5400000	39.0500000	\N	TOWN	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
f91a0cec-fea0-4a26-b08b-09096148b080	\N	Gambela	Gambella	Gambela	\N	ET	8.2500000	34.5800000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
defbeb72-144d-4ab9-a536-12e73c18618a	\N	Asosa	Assosa	Benishangul-Gumuz	\N	ET	10.0700000	34.5400000	\N	CITY	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
c2785653-fab2-4fba-8b97-a5e68886be6f	\N	Bure	Bure	Amhara	West Gojjam	ET	10.8400000	37.0800000	\N	TOWN	t	PREDEFINED	2026-12-19 15:36:50.346786+03	2026-12-19 15:36:50.346786+03
8a60085e-ce8e-403c-8a5f-90e45cc10a2b	\N	Addis Ababa Region	Addis Ababa	Addis Ababa	\N	ET	9.0300000	38.7400000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
1c4fdf76-97af-4d8d-8742-60ab19096fd9	\N	Oromia Region	Oromiya	Oromia	\N	ET	8.0000000	39.0000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
217d60d2-43a5-4dcb-8da0-9d3514f97a77	\N	Amhara Region	Amara	Amhara	\N	ET	11.5000000	37.5000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
60639a8e-5cbc-4b94-9e3b-009dde7c5469	\N	Tigray Region	Killil Tigray	Tigray	\N	ET	13.5000000	39.0000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
664259a3-c497-4823-86d4-e93b85e7a165	\N	Sidama Region	Sidama	Sidama	\N	ET	6.5000000	38.5000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
cefd7a5d-8972-4881-bfa0-7111071f9210	\N	Somali Region	Soomaali Galbeed	Somali	\N	ET	7.0000000	42.0000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
d0148a59-76a9-4498-8ef6-1105e559b0ae	\N	Afar Region	Afar	Afar	\N	ET	11.0000000	41.0000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
fab31cf6-5c4a-46e7-be85-118fe09b50ca	\N	Southern Nations Region	SNNPR	South Ethiopia	\N	ET	6.0000000	37.0000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
bb3fc642-34cd-4259-92d3-82ecc7690537	\N	Benishangul-Gumuz Region	Benshangul Gumuz	Benishangul-Gumuz	\N	ET	10.0000000	35.0000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
9e964ff6-6a6f-472e-826b-0165061600bf	\N	Gambela Region	Gambella	Gambela	\N	ET	8.0000000	34.0000000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
e0283942-f521-4f74-9cdd-48a55a392a16	\N	Harari Region	Harari	Harari	\N	ET	9.3100000	42.1200000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
6d7d23b8-525c-41d8-9de8-bfcfafb28c50	\N	Dire Dawa Region	Dire Dawa	Dire Dawa	\N	ET	9.5900000	41.8600000	\N	REGION	t	PREDEFINED	2026-12-19 15:36:50.365623+03	2026-12-19 15:36:50.365623+03
c585cca4-bcef-4213-a86d-f42495874cac	\N	South West Ethiopia Region	South West Ethiopia Peoples Region	South West Ethiopia	\N	ET	7.1000000	36.1000000	\N	REGION	t	PREDEFINED	2026-12-20 13:53:25.132393+03	2026-12-20 13:53:25.132393+03
c483d8db-3e9e-43a6-a558-b744eadff8b6	\N	Assosa	Asosa, Assossa, Capital city of Benishangul-Gumuz	Benishangul-Gumuz	\N	ET	10.0700000	34.5400000	\N	CITY	t	PREDEFINED	2026-12-20 13:53:25.132393+03	2026-12-20 13:53:25.132393+03
98f8d283-6a2e-4711-a196-744fbecc1c68	\N	Durame	Durrame, Capital city of Central Ethiopia Region	Central Ethiopia	Kembata Tembaro	ET	7.2400000	37.8900000	\N	CITY	t	PREDEFINED	2026-12-20 13:53:25.132393+03	2026-12-20 13:53:25.132393+03
4957138b-40cd-4333-bb99-02f1de85f611	\N	Bonga	Capital city of South West Ethiopia	South West Ethiopia	\N	ET	7.2700000	36.2300000	\N	CITY	t	PREDEFINED	2026-12-20 13:53:25.132393+03	2026-12-20 13:53:25.132393+03
baa8c57e-2939-4afd-800d-b2fc37cbb8ec	\N	South Ethiopia Region	South Ethiopia Regional State	South Ethiopia	\N	ET	6.1000000	37.8000000	\N	REGION	t	PREDEFINED	2026-12-20 13:53:25.132393+03	2026-12-20 13:53:25.132393+03
01c4d125-f164-4ecb-9d57-e5bbd3f4a0c7	\N	Central Ethiopia Region	Central Ethiopia Regional State	Central Ethiopia	\N	ET	7.3000000	37.9000000	\N	REGION	t	PREDEFINED	2026-12-20 13:53:25.132393+03	2026-12-20 13:53:25.132393+03
d6f3c49c-f56b-4e44-a0bc-f1160bfdf196	\N	Semera	Capital city of Afar	Afar	\N	ET	11.7900000	41.0000000	\N	CITY	t	PREDEFINED	2026-12-20 13:53:25.132393+03	2026-12-20 13:53:25.132393+03
0404e4a3-548a-4f84-8f77-420cb1eb4146	\N	Wolaita	Wolayita, Wlayita, Wolaita Zone	South Ethiopia	Wolaita	ET	6.9100000	37.7600000	\N	ZONE	t	PREDEFINED	2026-12-20 13:53:25.132393+03	2026-12-20 13:53:25.132393+03
4e7d3e96-d19c-4f8b-b950-5ac4a69caba9	\N	Areka	Areka	South Ethiopia	Wolaita	ET	7.0700000	37.7100000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
d99f3e02-bfdc-460f-abb8-d24bf9246f71	\N	Ziway	Zeway, Batu	Oromia	East Shewa	ET	7.9300000	38.7200000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
6b24a152-61b4-42ea-9cb9-27a4d8c54317	\N	Chiro	Asebe Teferi	Oromia	West Hararghe	ET	9.0800000	40.8700000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
217ce88f-ab84-4512-a7c0-6f1541dd3a7b	\N	Logiya	Logia	Afar	Zone 1	ET	11.7200000	40.9700000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
2b85b359-2b2d-457b-9166-6fd6de252e41	\N	Ambo	Hagere Hiwot	Oromia	West Shewa	ET	8.9800000	37.8600000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
355e3c52-6e70-4b36-8c42-354ee6a0a925	\N	Gode	Gode	Somali	Shabelle	ET	5.9500000	43.5600000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
71e94b64-fa38-4e18-b0c5-e730c77e8fa6	\N	Wellega	Welega, Wollega	Oromia	West Wollega	ET	9.0900000	36.5400000	\N	ZONE	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
f3ee63d2-46bd-45d9-bcd3-4d4030bc4afe	\N	Degehabur	Dhagaxbuur	Somali	Jarar	ET	8.2200000	43.5700000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
bb1ce49d-8cd8-4fe3-a8a5-5de7fd95b893	\N	Gore	Gore	Oromia	Illubabor	ET	8.1500000	35.5300000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
f34b202c-2b86-492e-bd4c-b0dd0ebbd0ae	\N	Burayu	Burayu	Oromia	Finfinne Special Zone	ET	9.0300000	38.6600000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
f45aa4ee-39ff-4a48-8c00-e8e7d7a17905	\N	Asella	Assela	Oromia	Arsi	ET	7.9500000	39.1300000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
96fa272f-61b8-4ffb-b002-e3d06bad2aaf	\N	Hosaena	Hosanna, Hossana, Hossaina	Central Ethiopia	Hadiya	ET	7.5500000	37.8500000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
e972b047-d5cf-4fa0-944b-853e51768e4e	\N	Wolkite	Welkite	Central Ethiopia	Gurage	ET	8.2900000	37.7800000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
29029260-be95-498b-8380-a0a4e3ef162d	\N	Shire	Shire Indaselassie	Tigray	North Western Tigray	ET	14.1000000	38.2800000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
a677b753-269a-4c02-91f5-ff934dd64866	\N	Bedele	Bedelle	Oromia	Buno Bedele	ET	8.4600000	36.3500000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
63cb610b-8266-4519-a306-163f235ea825	\N	Debre Birhan	Debre Berhan, Debrebirhan	Amhara	North Shewa	ET	9.6800000	39.5300000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
99e6cc2b-8eb4-4974-828f-cad97f56585c	\N	Alaba	Halaba, Kulito, Alaba Kulito	Central Ethiopia	Halaba	ET	7.3100000	38.1000000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
4d61226f-4218-4267-bb19-0646e9df6d04	\N	Nekemte	Nekempte, Nekemtee	Oromia	East Wollega	ET	9.0900000	36.5400000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
6c02c85f-b98f-45bb-83b1-8f29f8037597	\N	Kebri Dahar	Kebri Dehar	Somali	Korahe	ET	6.7400000	44.2700000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
a512b465-0243-4697-8e52-14870d3f40bb	\N	Chencha	Chencha	South Ethiopia	Gamo	ET	6.2500000	37.5600000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
42911822-0b34-4274-b47b-e844b6ee0927	\N	Dawuro	Dawuro Zone, Tercha	South West Ethiopia	Dawuro	ET	7.1400000	37.1600000	\N	ZONE	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
8e1f6821-f7e6-4dc9-a518-eb1ef7b4a2fa	\N	Butajira	Butajira	Central Ethiopia	East Gurage	ET	8.1200000	38.3700000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
652e5336-290c-45bc-a5d1-d210cb68ab3e	\N	Negele Borena	Negele Borana, Negelle Borena	Oromia	Borena	ET	5.3300000	39.5800000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
d98c3ec2-4751-4d76-8459-38575b9dc2a4	\N	Tercha	Tarcha, Dawuro capital	South West Ethiopia	Dawuro	ET	7.1500000	37.1600000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
2c41182b-ed45-4a60-acc6-425bb1e71edf	\N	Yabelo	Yabello	Oromia	Borena	ET	4.8900000	38.0900000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
b576b0f0-1fd7-4450-9507-8bf2992163d4	\N	Bule Hora	Bulehora, Hagere Mariam	Oromia	West Guji	ET	5.6200000	38.2400000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
f44ca473-7a58-41f8-ba6b-57da8e043bfc	\N	Jinka	Jinka	South Ethiopia	South Omo	ET	5.7800000	36.5600000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
0147f820-0f09-4719-a2a9-8aacf76982aa	\N	Woldiya	Weldiya	Amhara	North Wollo	ET	11.8300000	39.6000000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
713d8ebe-4cb3-408b-bf30-c98a6aebac1a	\N	Agaro	Agaro	Oromia	Jimma	ET	7.8500000	36.6500000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
4af2f0b0-4f7c-4d98-8635-889b9cea7a51	\N	Sawla	Sawula	South Ethiopia	Gofa	ET	6.3100000	36.8900000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
8a003e7d-1f99-485d-8239-243bee7e7c5b	\N	Goba	Goba	Oromia	Bale	ET	7.0000000	39.9800000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
c7d67c97-4b63-4f69-8292-bf250a859734	\N	Mojo	Mojo	Oromia	East Shewa	ET	8.5900000	39.1200000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
da1b1b83-ac5f-4844-a6ed-8965339f006d	\N	Worabe	Wirabe	Central Ethiopia	Silte	ET	7.8400000	38.2000000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
e6bc88e4-99ef-4c01-9026-049e5dbd41ab	\N	Dembi Dollo	Dembidolo	Oromia	West Wollega	ET	8.5300000	34.8000000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
3bd6f8e1-1ec9-407c-8b21-1801350d5cf8	\N	Fiche	Fiche, Fiche	Oromia	North Shewa	ET	9.8000000	38.7300000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
4d090840-3735-4cba-b957-d5871c8bdeec	\N	Dire Dawa	Dire Direwa	Dire Dawa	\N	ET	9.5900000	41.8600000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
da0f3af4-8e27-4eb2-ab4e-12586781c3c5	\N	Boditi	Boditi	South Ethiopia	Wolaita	ET	6.9600000	37.8700000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
5681ad7b-edfa-4f1b-8666-2520346d7f40	\N	Robe	Robe Bale	Oromia	Bale	ET	7.1200000	40.0000000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
a189301e-741d-4c43-838a-bd9418bed8d8	\N	Aksum	Axum	Tigray	Central Tigray	ET	14.1200000	38.7200000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
497c1dd8-f18c-4ca3-8a78-daffc1506c8f	\N	Kemba	Kemba	South Ethiopia	Gamo	ET	6.0400000	36.9600000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
79a5b5a4-dce6-4b25-89fa-ae51ede10305	\N	Metu	Mettu	Oromia	Illubabor	ET	8.3000000	35.5800000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
6454ffed-3222-4939-9b0a-bb95b92d8300	\N	Dilla	Dila	South Ethiopia	Gedeo	ET	6.4100000	38.3100000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
0342239b-1629-4b82-95d1-034da631edbb	\N	Kibre Mengist	Kebri Mengist, Shakiso	Oromia	East Guji	ET	5.8800000	38.9800000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
f8607eea-977f-490e-a02b-36d312a560d0	\N	Metema	Metema Yohannes	Amhara	North Gondar	ET	12.9500000	36.1500000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
d70ec69e-055c-4e96-afe8-f80042ec47b1	\N	Sebeta	Sabeta	Oromia	Finfinne Special Zone	ET	8.9200000	38.6200000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
e99bc0e7-354b-4e9c-afbe-23189d7f864c	\N	Adigrat	Adigrat	Tigray	Eastern Tigray	ET	14.2800000	39.4600000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
53b36604-2578-4bc0-8955-4ae929b13cd2	\N	Duhun	Duhun	Somali	Korahe	ET	6.6200000	44.4300000	\N	TOWN	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
2a3ae06b-3c59-4b39-8cec-2fc99d05c17d	\N	Kombolcha	Combolcha	Amhara	South Wollo	ET	11.0800000	39.7400000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
ecf233a3-cfc3-4c68-a4d1-d03fda58f16d	\N	Bishoftu	Debre Zeyit	Oromia	East Shewa	ET	8.7500000	38.9800000	\N	CITY	t	PREDEFINED	2026-12-20 14:00:44.396181+03	2026-12-20 14:00:44.396181+03
\.


--
-- Data for Name: maintenance_cost_report_parts; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.maintenance_cost_report_parts (id, organization_id, revision_id, part_name, part_number, quantity, unit_price, total_price, notes, created_at) FROM stdin;
\.


--
-- Data for Name: maintenance_cost_reports; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.maintenance_cost_reports (id, organization_id, maintenance_request_id, vehicle_id, maintenance_record_id, actual_cost, service_provider, service_date, odometer, description, status, submitted_by_id, submitted_at, verified_by_id, verified_at, verification_status, verification_notes, created_at, updated_at, deleted_at, parts_cost, labour_cost, other_charges, service_provider_phone, work_report, days_in_garage, current_revision_number) FROM stdin;
9e41e78c-917f-49a4-b8b1-eb06da392297	b7ad2009-3270-486e-b516-a7e34b65330f	c2c28740-11d7-4a7a-b387-7c59bfaa045d	27ad03b2-3383-49f4-b42a-a54c4ee4c28c	\N	3200.00	AutoCare Center	2026-12-19 15:54:48.898+03	45100.00	Brake pads replaced, rotors inspected and resurfaced	SUBMITTED	00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-19 15:54:48.901+03	\N	\N	PENDING	\N	2026-12-19 15:54:48.901+03	2026-12-19 15:54:48.901+03	\N	\N	\N	\N	\N	\N	\N	0
\.


--
-- Data for Name: maintenance_execution_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.maintenance_execution_events (id, organization_id, maintenance_request_id, occurrence_id, event_type, confirmation_status, reported_by_id, reported_at, confirmed_by_id, confirmed_at, rejection_reason, odometer, notes, idempotency_key, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: maintenance_records; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.maintenance_records (id, organization_id, vehicle_id, maintenance_type, title, description, maintenance_date, odometer, cost, service_provider, status, notes, created_at, updated_at, deleted_at, reported_by_id, reported_at) FROM stdin;
eb62e037-b510-4f56-906c-fddca94f3759	b7ad2009-3270-486e-b516-a7e34b65330f	bfa34e2b-946c-470e-a08e-1a7c21e6bb0d	PREVENTIVE	Tire Replacement	verified engine performance	2026-11-06	300.00	3000.00	verified engine performance	COMPLETED	engine oil and oil filter. Inspected the engine, checked for oil leaks, examined fluid levels, and verified engine performance. Vehicle maintenance completed successfully. Recommended next oil change after 5,000 km.	2026-11-06 13:42:05.661+03	2026-11-06 13:56:10.417+03	\N	\N	\N
\.


--
-- Data for Name: maintenance_requests; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.maintenance_requests (id, organization_id, vehicle_id, maintenance_type, title, description, estimated_cost, requested_date, preferred_service_date, status, requested_by_id, approved_by_id, approved_at, rejection_reason, linked_schedule_id, linked_record_id, idempotency_key, created_at, updated_at, deleted_at, execution_status, issue_category, urgency, odometer, scheduled_date, workshop, assigned_personnel_id, scheduling_notes, beneficiary_id, driver_id, lifecycle_stage) FROM stdin;
c2c28740-11d7-4a7a-b387-7c59bfaa045d	b7ad2009-3270-486e-b516-a7e34b65330f	27ad03b2-3383-49f4-b42a-a54c4ee4c28c	CORRECTIVE	Brake pad replacement	Replace front brake pads and inspect rotors	3500.00	2026-12-19 15:54:48.857+03	2026-12-20 15:54:48.857+03	COMPLETED	00a40f65-26a3-4b00-b821-d9bda932cd91	00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-19 15:54:48.88+03	\N	\N	\N	\N	2026-12-19 15:54:48.859+03	2026-12-19 15:54:48.892+03	\N	APPROVED	\N	MEDIUM	\N	\N	\N	\N	\N	\N	\N	\N
f4c71b33-42d7-4ed5-9733-5d7e3e2067ba	b7ad2009-3270-486e-b516-a7e34b65330f	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	PREVENTIVE	rertert	eteterte	\N	2026-12-21 19:57:34.836+03	2026-12-21 19:57:00+03	PENDING	0d97da4c-3985-48e1-97ef-d8f7c135674d	\N	\N	\N	\N	\N	be66bf6f-ae72-4048-b006-8268bf966f45	2026-12-21 19:57:35.364+03	2026-12-21 19:57:35.364+03	\N	APPROVED	etert	MEDIUM	200000.00	\N	\N	\N	\N	\N	\N	\N
\.


--
-- Data for Name: maintenance_schedule_occurrences; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.maintenance_schedule_occurrences (id, organization_id, schedule_id, vehicle_id, maintenance_type, cycle_key, cycle_sequence, status, due_date, due_odometer, detected_at, resolved_driver_id, driver_resolved_at, authorized_by_role_id, authorized_by_id, authorized_at, authorization_notes, deferred_reason, maintenance_request_id, schedule_snapshot, created_at, updated_at, driver_resolution_status, driver_resolution_note, deferred_by_id, deferred_at, postponed_due_date, work_order_number, work_order_snapshot, work_order_issued_at, work_order_issued_by_id) FROM stdin;
\.


--
-- Data for Name: maintenance_schedules; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.maintenance_schedules (id, organization_id, vehicle_id, maintenance_type, title, description, interval_km, interval_days, last_service_date, last_service_odometer, next_service_date, next_service_odometer, status, created_at, updated_at, deleted_at, driver_id, is_recurring, current_cycle_sequence) FROM stdin;
24c6f19a-1613-48c6-96a5-7eb74a2400c9	b7ad2009-3270-486e-b516-a7e34b65330f	5fa110f0-5f06-4d7f-bef9-3c6396d41d48	CORRECTIVE	verified engine performance	engine oil and oil filter. Inspected the engine, checked for oil leaks, examined fluid levels, and verified engine performance. Vehicle maintenance completed successfully. Recommended next oil change after 5,000 km.	\N	28	2026-11-01	3000.00	2026-11-12	60000.00	SCHEDULED	2026-11-06 14:30:43.423+03	2026-11-06 14:46:34.868+03	\N	\N	f	1
\.


--
-- Data for Name: mobile_auth_sessions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.mobile_auth_sessions (id, user_id, organization_id, device_id, device_name, device_model, os_version, app_version, fcm_token, last_ip_address, last_activity_at, expires_at, created_at, revoked_at, revoked_reason, geofence_enabled, geofence_violated) FROM stdin;
\.


--
-- Data for Name: mobile_refresh_tokens; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.mobile_refresh_tokens (id, session_id, organization_id, token_hash, expires_at, created_at, used_at, revoked_at, revoked_reason, replaced_by) FROM stdin;
\.


--
-- Data for Name: operational_responsibility_configs; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.operational_responsibility_configs (id, organization_id, responsibility_type, role_id, is_active, updated_by_id, notes, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: organization_applications; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.organization_applications (id, organization_name, contact_email, phone, description, status, payment_status, review_notes, reviewed_by_id, reviewed_at, organization_id, submitted_at, created_at, updated_at, city, country, "departmentCount", "estimatedFleetSize", "officialDocumentFileName", "officialDocumentKey", "officialDocumentMimeType", "officialDocumentSize", "organizationType", region, "streetAddress", website, application_number, rejection_reason, previous_application_id, official_document_hash) FROM stdin;
6200deef-43fc-4915-8e46-89e01c201bd2	congress dr	congress@gmail.com	\N	\N	APPROVED	NOT_REQUIRED	\N	e1a13f37-3faf-4ebe-bb19-91522897a2c5	2026-11-06 13:17:47.816+03	b7ad2009-3270-486e-b516-a7e34b65330f	2026-11-06 10:00:22.415+03	2026-11-06 10:00:22.415+03	2026-11-06 13:17:48.02+03	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	VF-ORG-2026-ZPE98HRS	\N	\N	\N
\.


--
-- Data for Name: organization_invitations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.organization_invitations (id, user_id, created_by_id, token_hash, expires_at, consumed_at, revoked_at, created_at) FROM stdin;
e322a675-57ef-42b4-b222-2b0bb3cfb30d	a4368aae-0e7a-46aa-aeee-1fa35ab3b7c3	e1a13f37-3faf-4ebe-bb19-91522897a2c5	4d51614b2a90d1943b2a83ddd1d3c7b316b79665e9882b64abb122f099978351	2026-11-08 13:17:47.804+03	\N	2026-11-08 10:59:32.908+03	2026-11-06 13:17:48.002+03
dffa9469-8b35-4012-808b-ac68bd57538f	a4368aae-0e7a-46aa-aeee-1fa35ab3b7c3	e1a13f37-3faf-4ebe-bb19-91522897a2c5	3cb9134f1b21d0d3d6ce1dcfc8182eca5a5addb65a0dd2094d8036bd37a5e9ca	2026-11-10 10:59:32.713+03	\N	2026-11-08 10:59:34.708+03	2026-11-08 10:59:33.16+03
c3a1d995-bcba-418b-86e3-37e0cb090ca3	a4368aae-0e7a-46aa-aeee-1fa35ab3b7c3	e1a13f37-3faf-4ebe-bb19-91522897a2c5	053181968b400048bc40821dcd5c6e673578d7aeb631d94cf53d11f6ea8a336c	2026-11-10 10:59:34.696+03	\N	2026-11-08 11:00:40.256+03	2026-11-08 10:59:34.713+03
a817a6e9-2670-416a-9425-807a566c0922	a4368aae-0e7a-46aa-aeee-1fa35ab3b7c3	e1a13f37-3faf-4ebe-bb19-91522897a2c5	63a60187422bf6f0493e6d9d70a1840fcccf06d5389ad345088e7b1b045df4c7	2026-11-10 11:00:40.146+03	\N	\N	2026-11-08 11:00:40.266+03
924496d2-35cc-4603-a220-11144f710b08	0d97da4c-3985-48e1-97ef-d8f7c135674d	00a40f65-26a3-4b00-b821-d9bda932cd91	c16b080b5401d6ffff55e018354012968fa366285ca84153a1626f85c36bb236	2026-12-21 16:32:48.37+03	2026-12-19 16:34:08.052+03	\N	2026-12-19 16:32:48.789+03
d329c01b-ce35-4919-a4e0-b8ff4912e337	d18ee1ea-ec69-4785-8e77-96673123f140	0d97da4c-3985-48e1-97ef-d8f7c135674d	f76193c2c0ad1897c1b2c51bd5c3684bfdd1414367286e95c00d26123ccab8fa	2026-12-21 21:41:28.261+03	2026-12-19 21:42:12.758+03	\N	2026-12-19 21:41:28.785+03
986f8c13-892a-499e-b41b-82476a09e8b3	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	00a40f65-26a3-4b00-b821-d9bda932cd91	1477f41a524451a61bbea2752eba19e6d83dd82ebf4196953905e36d9b675a71	2026-12-21 16:44:49.504+03	2026-12-20 00:02:58.857+03	\N	2026-12-19 16:44:49.565+03
e851ec28-39b0-40c8-a912-4135e675398b	1835c64b-469f-49ed-879d-e4fd72cf4ed6	0d97da4c-3985-48e1-97ef-d8f7c135674d	177992cb9bd6291f478c95090a041661e1896cc79b35ecb90967789d8d47d3f6	2026-12-23 12:28:01.732+03	2026-12-21 12:28:47.511+03	\N	2026-12-21 12:28:01.923+03
\.


--
-- Data for Name: organization_locations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.organization_locations (id, organization_id, name, description, address, latitude, longitude, place_id, location_category, is_active, created_by_id, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: organization_monitoring_configs; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.organization_monitoring_configs (id, organization_id, prolonged_idle_threshold_minutes, max_idle_before_stop_minutes, idle_continuity_window_minutes, max_idle_duration_before_inactive_hours, inactive_threshold_hours, stop_duration_threshold_minutes, unusual_stop_duration_minutes, offline_alert_threshold_minutes, min_data_duration_for_state_minutes, speed_threshold_kmh, speed_violation_duration_seconds, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: organization_roles; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.organization_roles (id, organization_id, name, slug, description, role_type, status, scope_allowed, is_system_role, created_by_id, created_at, updated_at, deleted_at, deleted_by_id) FROM stdin;
39041774-3c6f-4e19-bcda-33d99ed4983a	b7ad2009-3270-486e-b516-a7e34b65330f	Organization Administrator	org-admin	Full administrative access to organization resources, settings, and role management.	BUILT_IN	ACTIVE	ORGANIZATION_ONLY	t	\N	2026-12-18 17:13:23.737735+03	2026-12-19 02:59:08.329113+03	\N	\N
30375d82-50da-40e9-9108-13f0a7211b32	b7ad2009-3270-486e-b516-a7e34b65330f	Vice Organization Administrator	vice-org-admin	Administrative support with operational delegation, excluding role and permission management.	BUILT_IN	ACTIVE	ORGANIZATION_ONLY	t	\N	2026-12-18 17:13:23.737735+03	2026-12-19 02:59:08.329113+03	\N	\N
6377e6a1-c573-482d-a7e6-dfe755d5d3d7	b7ad2009-3270-486e-b516-a7e34b65330f	Transport Manager	transport-manager	Full management of fleet operations, vehicles, drivers, requests, trips, and maintenance.	BUILT_IN	ACTIVE	ORGANIZATION_ONLY	t	\N	2026-12-18 17:13:23.737735+03	2026-12-19 02:59:08.329113+03	\N	\N
421e3c9c-81f2-4898-b3cf-2befad18e66d	b7ad2009-3270-486e-b516-a7e34b65330f	Vice Transport Manager	vice-transport-manager	Operational fleet management assisting the Transport Manager with matching baseline operational access.	BUILT_IN	ACTIVE	ORGANIZATION_ONLY	t	\N	2026-12-18 17:13:23.737735+03	2026-12-19 02:59:08.329113+03	\N	\N
41d12613-47a1-475c-b52a-ba8586dba40e	b7ad2009-3270-486e-b516-a7e34b65330f	Department User	department-user	Department-scoped member who submits and tracks transportation requests.	BUILT_IN	ACTIVE	DEPARTMENT_ONLY	t	\N	2026-12-18 17:13:23.737735+03	2026-12-19 02:59:08.329113+03	\N	\N
cdf28c78-b46c-4037-96b7-877b2c02e07e	b7ad2009-3270-486e-b516-a7e34b65330f	Driver	driver	Assigned vehicle operator who views trips, records trip progress, and reports incidents.	BUILT_IN	ACTIVE	ORGANIZATION_ONLY	t	\N	2026-12-18 17:13:23.737735+03	2026-12-19 02:59:08.329113+03	\N	\N
\.


--
-- Data for Name: organization_status_history; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.organization_status_history (id, organization_id, previous_status, new_status, changed_by_id, reason, created_at) FROM stdin;
\.


--
-- Data for Name: organizations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.organizations (id, name, description, status, created_at, updated_at, deleted_at, code, contact_email, phone, city, country, "departmentCount", "estimatedFleetSize", "organizationType", region, "streetAddress", website, currency, small_vehicle_consumption_l_per_100km, large_vehicle_consumption_l_per_100km, fuel_reserve_percent, fuel_settings_updated_by_id) FROM stdin;
99552a4e-2e99-4a24-a752-e88d7e0a9362	Test Fleet Organization	Test organization for VI-Fleet acceptance testing	ACTIVE	2026-12-19 14:42:37.486+03	2026-12-19 14:42:37.486+03	\N	TFO-2026	admin@testfleet.com	+251911234567	Addis Ababa	Ethiopia	3	11-50	PRIVATE_COMPANY	Addis Ababa	Bole Sub City, Test Street 123	\N	ETB	10.000	15.000	0.00	\N
311308cd-a5ca-428a-b19f-56848c70763b	Test Fleet Organization	Test organization for VI-Fleet acceptance testing	ACTIVE	2026-12-19 14:43:24.937+03	2026-12-19 14:43:24.937+03	\N	TFO-MXUJ1P9J	admin@testfleet.com	+251911234567	Addis Ababa	Ethiopia	3	11-50	PRIVATE_COMPANY	Addis Ababa	Bole Sub City, Test Street 123	\N	ETB	10.000	15.000	0.00	\N
4de9fa71-8c4e-4f7d-8699-62bca447f3ea	Test Fleet Organization	Test organization for VI-Fleet acceptance testing	ACTIVE	2026-12-19 14:45:06.767+03	2026-12-19 14:45:06.767+03	\N	TFO-MXUJ3VYE	admin@testfleet.com	+251911234567	Addis Ababa	Ethiopia	3	11-50	PRIVATE_COMPANY	Addis Ababa	Bole Sub City, Test Street 123	\N	ETB	10.000	15.000	0.00	\N
a2662459-aec0-4ba3-9f45-582712cb3282	Test Fleet Organization	Test organization for VI-Fleet acceptance testing	ACTIVE	2026-12-19 14:45:20.772+03	2026-12-19 14:45:20.772+03	\N	TFO-MXUJ46RH	admin@testfleet.com	+251911234567	Addis Ababa	Ethiopia	3	11-50	PRIVATE_COMPANY	Addis Ababa	Bole Sub City, Test Street 123	\N	ETB	10.000	15.000	0.00	\N
b7ad2009-3270-486e-b516-a7e34b65330f	congress dr	\N	ACTIVE	2026-11-06 13:17:47.949+03	2026-12-20 12:55:26.862+03	\N	VIF-00110	congress@gmail.com	\N	\N	\N	\N	\N	\N	\N	\N	\N	ETB	10.000	15.000	8.00	0d97da4c-3985-48e1-97ef-d8f7c135674d
9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	Test Fleet Organization	Test organization for VI-Fleet acceptance testing	ACTIVE	2026-12-19 14:46:08.571+03	2026-12-19 14:46:08.571+03	\N	TFO-MXUJ57NE	admin@testfleet.com	+251911234567	Addis Ababa	Ethiopia	3	11-50	PRIVATE_COMPANY	Addis Ababa	Bole Sub City, Test Street 123	\N	ETB	10.000	15.000	0.00	\N
566886ba-7ccd-4934-b3a5-2ba30d77cf2c	Test Fleet Organization	Test organization for VI-Fleet acceptance testing	ACTIVE	2026-12-19 14:46:22.075+03	2026-12-19 14:46:22.075+03	\N	TFO-MXUJ5HZA	admin@testfleet.com	+251911234567	Addis Ababa	Ethiopia	3	11-50	PRIVATE_COMPANY	Addis Ababa	Bole Sub City, Test Street 123	\N	ETB	10.000	15.000	0.00	\N
3ed81199-4d48-438b-a05b-56f103d3d608	Test Fleet Organization	Test organization for VI-Fleet acceptance testing	ACTIVE	2026-12-19 14:47:05.642+03	2026-12-19 14:47:05.642+03	\N	TFO-MXUJ6FMV	admin@testfleet.com	+251911234567	Addis Ababa	Ethiopia	3	11-50	PRIVATE_COMPANY	Addis Ababa	Bole Sub City, Test Street 123	\N	ETB	10.000	15.000	0.00	\N
\.


--
-- Data for Name: password_reset_tokens; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at) FROM stdin;
fc76dbe1-2b03-487b-99ac-de42ff0f3827	e1a13f37-3faf-4ebe-bb19-91522897a2c5	5f7a36fb31f106890ece15208bd3c2362a509be0e1b8d276b3b5eaeb75f7a6bb	2026-12-19 14:57:57.917+03	2026-12-19 14:31:26.523+03	2026-12-19 14:27:57.957+03
faaef0b2-075b-4353-bbfc-509910285290	16f32fa3-6a2e-4d6d-b24e-be27c5a6ed4f	392ddf4b5a88a8afb3d5b71b43ae17a272fcf8645d32b6ff5a5fafb51904a046	2026-12-19 16:41:41.406+03	\N	2026-12-19 16:11:41.432+03
\.


--
-- Data for Name: permissions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.permissions (id, code, name, description, category, is_platform_only, created_at, updated_at) FROM stdin;
ad2f7df5-53be-497c-9650-694bf253e690	org:view	View Organization	View organization profile, contact information, and overview details.	Organization Profile & Settings	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
86989dce-2070-4249-82f9-4e67828c4504	org:update	Update Organization	Update organization details, settings, and contact information.	Organization Profile & Settings	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
0e406a8d-2a52-42bb-b8ee-8556fc03284b	org:roles:manage	Manage Organization Roles	Create, update, and manage custom organization roles and their permissions.	Role & Access Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
58fda970-fe4d-41e0-952a-d1a0e5a192c5	org:roles:assign	Assign Organization Roles	Assign and revoke organization roles to members.	Role & Access Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
bac3cab0-e985-4dd7-98c9-439cd29d5555	org:users:manage	Manage Organization Users	Invite, update, and manage organization user accounts and status.	User & Membership Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
84477f65-7a7a-433f-877b-3f59e93b0b35	org:departments:manage	Manage Departments	Create, update, and manage departments within the organization.	Department Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	vehicles:view	View Vehicles	View vehicles, specifications, availability, and vehicle details.	Vehicle & Fleet Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
2562a7d4-0e4a-4c6e-8864-f4ae988369e3	vehicles:create	Create Vehicles	Add and register new vehicles to the fleet.	Vehicle & Fleet Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
c8325568-2a53-4d6a-963a-3c82a1d4f649	vehicles:update	Update Vehicles	Update vehicle specifications, status, and metadata.	Vehicle & Fleet Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
8edc2cf5-c99b-4993-b582-e850a566e0fd	vehicles:delete	Delete Vehicles	Archive or delete vehicles from the fleet.	Vehicle & Fleet Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
f81597f6-efa2-43cf-8b54-2127e8228e02	drivers:view	View Drivers	View driver profiles, license information, and status.	Driver Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	drivers:create	Create Drivers	Register new drivers and assign driver profiles.	Driver Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
b53c1f45-1b61-46a6-815f-0d91803acbb5	drivers:update	Update Drivers	Update driver details, license information, and preferences.	Driver Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
44af188d-045c-4b7c-af62-f34bdae208a6	drivers:delete	Delete Drivers	Archive or delete driver profiles.	Driver Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
867a8b6e-d931-4e58-8be6-c3789e4c4f05	requests:view	View Transportation Requests	View submitted and department transportation requests.	Transportation Requests	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
f2f4fb88-15b0-41ce-9132-414bc7ab91fa	requests:create	Create Transportation Requests	Submit new transportation requests.	Transportation Requests	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
a04c49d8-62b2-484f-a070-4a2eebaff08f	requests:cancel	Cancel Transportation Requests	Cancel own or department transportation requests.	Transportation Requests	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
c6c7be4c-e702-437d-ae82-1a7bb16291da	requests:approve	Approve Transportation Requests	Approve pending transportation requests.	Transportation Requests	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
9fabe93c-81b5-4ceb-8e69-1b473ad4622e	requests:reject	Reject Transportation Requests	Reject pending transportation requests.	Transportation Requests	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
2ca1a714-29b7-47c9-8ff2-257d106c16eb	trips:view	View Trips	View scheduled, active, and completed trips and dispatch board.	Trip & Dispatch Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	trips:dispatch	Dispatch Trips	Create trip dispatches, assign vehicles, drivers, and schedules.	Trip & Dispatch Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
93ebaef5-dcaa-499c-b5c8-04585a5f09d6	trips:cancel	Cancel Trips	Cancel scheduled or active trips.	Trip & Dispatch Management	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
c810adee-e282-4586-8c2f-9b928beee605	trips:execute	Execute Trips	Start trips, report interruptions, upload evidence, and complete trips.	Trip Execution & Driving	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
398a9f13-9393-4f30-93f5-e17ceb1ca469	maintenance:view	View Maintenance Records	View vehicle maintenance history, schedules, and alerts.	Maintenance & Service	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
296ba058-9b74-4882-9dbd-1f6185755bd9	maintenance:create	Create Maintenance Records	Log new maintenance services and create maintenance schedules.	Maintenance & Service	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
c6570dcf-3b29-4678-a7be-babc2491816f	maintenance:update	Update Maintenance Records	Update maintenance entries and service schedule statuses.	Maintenance & Service	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
8efcb7a5-e497-464d-9699-196c9cebb651	maintenance:delete	Delete Maintenance Records	Delete or archive maintenance records and schedules.	Maintenance & Service	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
c9b990fd-1528-45e0-8d74-9555358a893f	fuel:manage	Manage Fuel Records	Log and view vehicle fuel entries, receipts, and efficiency records.	Fuel & Expenses	f	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
2316349a-8705-4eb6-af36-a8819e7cf957	platform:organizations:manage	Manage Platform Organizations	Review, approve, reject, and manage platform tenant organizations.	Platform Administration	t	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
3a9fc780-dae1-4ce6-b8a5-9ff2fdb3b40d	platform:users:manage	Manage Platform Users	Manage platform-level system administrators and global configurations.	Platform Administration	t	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
25cc18a6-f4fa-4f58-9606-58aae5e82592	org:archive:view	View Organization Archive	View soft-deleted organization users, departments, and custom roles in the centralized Archive.	Archive & Lifecycle Management	f	2026-12-18 17:18:15.289383+03	2026-12-18 17:18:15.289383+03
c07e1e16-3043-48b6-b839-1a36eff2b927	org:archive:restore	Restore Archived Records	Restore eligible soft-deleted users, departments, and custom roles from the Archive.	Archive & Lifecycle Management	f	2026-12-18 17:18:15.289383+03	2026-12-18 17:18:15.289383+03
a785a626-aeef-4cf5-a26f-bc3072cf1392	org:archive:delete	Permanently Delete Archived Records	Permanently remove eligible archived records when all safety and dependency checks pass.	Archive & Lifecycle Management	f	2026-12-18 17:18:15.289383+03	2026-12-18 17:18:15.289383+03
adce398b-dc5e-4908-a316-cde14f06e62b	requests:delete	Delete Transportation Requests	Permanently delete eligible archived transportation requests within authorized scope when no approval action has been recorded.	Transportation Requests	f	2026-12-18 17:18:16.673819+03	2026-12-18 17:18:16.673819+03
b276d70e-5667-4d62-9c56-1968aa29a1ea	gps:view	View Live GPS Tracking	View live vehicle map, current tracking statuses, and GPS source health.	GPS & Live Tracking	f	2026-12-18 17:18:17.212057+03	2026-12-18 17:18:17.212057+03
395d8327-2b11-48c8-9fcb-e7be4f352b62	gps:manage	Manage GPS Devices & Sources	Register GPS sources, bind/unbind vehicles, configure failover, and rotate tokens.	GPS & Live Tracking	f	2026-12-18 17:18:17.212057+03	2026-12-18 17:18:17.212057+03
c42c1cdd-e99a-4e8c-9f41-73b825917b38	gps:override	Override Active GPS Source	Apply or clear manual primary source overrides and approve recovered primaries.	GPS & Live Tracking	f	2026-12-18 17:18:17.212057+03	2026-12-18 17:18:17.212057+03
09a5224c-129c-4f9b-bda4-359d7d3a6a88	gps:reports:view	View GPS Tracking Reports	View aggregated trip tracking summaries, route distances, and compliance reports.	GPS & Live Tracking	f	2026-12-18 17:18:17.212057+03	2026-12-18 17:18:17.212057+03
201dcf79-0379-4cde-8ed5-3f658f341b75	energy:view	View Energy Management	View vehicle fuel and electricity usage history, requests, and energy overview.	Fuel & Expenses	f	2026-12-18 17:18:18.625951+03	2026-12-18 17:18:18.625951+03
68f77d44-4367-4b8c-8b6e-5ff55f8f2a75	energy:record	Record Energy Usage	Record and update fuel purchases and EV charging transactions for compatible vehicles.	Fuel & Expenses	f	2026-12-18 17:18:18.625951+03	2026-12-18 17:18:18.625951+03
f48cdddf-1251-40ef-bf42-be5b6daf2859	energy:request	Submit Energy Requests	Create and cancel vehicle fuel or electricity charging requests.	Fuel & Expenses	f	2026-12-18 17:18:18.625951+03	2026-12-18 17:18:18.625951+03
73c7afd5-c4a6-4de4-a2c0-4879a0c36db1	energy:approve	Approve Energy Requests	Approve or reject pending vehicle fuel and electricity requests.	Fuel & Expenses	f	2026-12-18 17:18:18.625951+03	2026-12-18 17:18:18.625951+03
9bb21e18-aac4-49b8-bca7-1feaa5815617	fuel:request:create	Create Fuel Requests	Create and cancel vehicle fuel requests.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
6eedd06f-402f-4671-9b92-e864eae6a344	fuel:request:view	View Fuel Requests	View vehicle fuel requests and history.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
907df177-d694-4db5-88f1-391b4e6b13db	fuel:request:approve	Approve Fuel Requests	Approve or reject pending vehicle fuel requests.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
2821cd3f-a899-48a9-8a54-7135b646aa9b	fuel:request:reject	Reject Fuel Requests	Reject pending vehicle fuel requests with a reason.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
9d934439-2d7f-4f82-9f5a-f00f6796240a	fuel:purchase-report:create	Create Fuel Purchase Reports	Submit actual fuel purchase reports linked to approved fuel requests.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
457becd8-874e-4465-a40c-936a5c67974e	fuel:purchase-report:view	View Fuel Purchase Reports	View fuel purchase reports and verification status.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	fuel:purchase-report:verify	Verify Fuel Purchase Reports	Verify, return, or reject submitted fuel purchase reports.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	fuel:price:view	View Fuel Prices	View current and historical fuel prices.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
f28300c9-06d1-442b-aae9-1701603f2caf	fuel:price:manage	Manage Fuel Prices	Create, update, and fetch fuel prices from external sources.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	maintenance:request:create	Create Maintenance Requests	Create and cancel vehicle maintenance requests.	Maintenance & Service	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	maintenance:request:view	View Maintenance Requests	View vehicle maintenance requests and history.	Maintenance & Service	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
bf337d2f-8665-41ec-9cf8-82d71b01471a	maintenance:request:approve	Approve Maintenance Requests	Approve or reject pending vehicle maintenance requests.	Maintenance & Service	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
9148eff5-fee9-4c17-8341-864544254350	maintenance:request:reject	Reject Maintenance Requests	Reject pending vehicle maintenance requests with a reason.	Maintenance & Service	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
59e7812e-7541-4a1f-9ff8-cae40820bb84	maintenance:cost-report:create	Create Maintenance Cost Reports	Submit actual maintenance cost reports linked to approved maintenance requests.	Maintenance & Service	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
b56bdc42-b337-4491-b03f-b654ca0657c2	maintenance:cost-report:view	View Maintenance Cost Reports	View maintenance cost reports and verification status.	Maintenance & Service	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	maintenance:cost-report:verify	Verify Maintenance Cost Reports	Verify, return, or reject submitted maintenance cost reports.	Maintenance & Service	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
9cce28b0-916b-47a5-80d0-e9d29679c772	expenditure:evidence:view	View Expenditure Evidence	View and download expenditure evidence attachments.	Fuel & Expenses	f	2026-12-19 02:59:08.329113+03	2026-12-19 02:59:08.329113+03
\.


--
-- Data for Name: push_deliveries; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.push_deliveries (id, organization_id, alert_id, registration_id, recipient_user_id, status, expo_ticket_id, expo_error_code, last_error, attempt_count, next_retry_at, sent_at, receipt_checked_at, delivered_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: push_device_registrations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.push_device_registrations (id, organization_id, user_id, mobile_session_id, expo_push_token, platform, device_name, app_version, is_active, last_registered_at, deactivated_at, deactivation_reason, last_error, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: role_permission_audit_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.role_permission_audit_events (id, organization_id, actor_id, role_id, role_slug, permission_id, permission_code, action, previous_effective, new_effective, batch_id, metadata, created_at) FROM stdin;
\.


--
-- Data for Name: role_permission_overrides; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.role_permission_overrides (id, organization_id, role_id, permission_id, action, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: role_permissions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at) FROM stdin;
d62dbe96-3302-4ffc-8107-8d686d7f7bc1	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	ad2f7df5-53be-497c-9650-694bf253e690	t	2026-12-18 17:13:23.737735+03
7a088745-a9bd-4f2b-a650-e6c6b533c436	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	86989dce-2070-4249-82f9-4e67828c4504	t	2026-12-18 17:13:23.737735+03
661a6b3d-2e64-47be-a4df-3f25cbb0f5fd	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	0e406a8d-2a52-42bb-b8ee-8556fc03284b	t	2026-12-18 17:13:23.737735+03
f511e0d2-bdca-473d-bdbf-a5d1e30de2e7	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	58fda970-fe4d-41e0-952a-d1a0e5a192c5	t	2026-12-18 17:13:23.737735+03
86c03bd2-2729-4bef-870a-8ed1ec4a5e61	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	bac3cab0-e985-4dd7-98c9-439cd29d5555	t	2026-12-18 17:13:23.737735+03
6c5de89f-b73e-4339-b754-a0347be8cb21	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	84477f65-7a7a-433f-877b-3f59e93b0b35	t	2026-12-18 17:13:23.737735+03
f678af10-6275-4b5e-b1ba-8522803694e2	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	t	2026-12-18 17:13:23.737735+03
94ed4485-0e33-4f0c-a649-efd1f08ac341	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	2562a7d4-0e4a-4c6e-8864-f4ae988369e3	t	2026-12-18 17:13:23.737735+03
322b8dbe-17dd-4a69-90b3-a041b281d019	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	c8325568-2a53-4d6a-963a-3c82a1d4f649	t	2026-12-18 17:13:23.737735+03
ed2723ca-9f15-4b1e-af8c-3646074e9dd3	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	8edc2cf5-c99b-4993-b582-e850a566e0fd	t	2026-12-18 17:13:23.737735+03
ce99d742-6623-4df2-a366-b378526b2cee	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	f81597f6-efa2-43cf-8b54-2127e8228e02	t	2026-12-18 17:13:23.737735+03
40f8a530-1af2-45b1-a7a0-71ce5ea58c91	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	t	2026-12-18 17:13:23.737735+03
5a068629-9c2f-4c6a-9f64-f999d6772161	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	b53c1f45-1b61-46a6-815f-0d91803acbb5	t	2026-12-18 17:13:23.737735+03
7437a8da-5d78-41cd-8558-41b55f3b669b	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	44af188d-045c-4b7c-af62-f34bdae208a6	t	2026-12-18 17:13:23.737735+03
d569c828-bb9e-48ed-9a21-eda03e529249	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	2026-12-18 17:13:23.737735+03
85264119-0355-4c34-ba9b-f001b131ce6e	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	f2f4fb88-15b0-41ce-9132-414bc7ab91fa	t	2026-12-18 17:13:23.737735+03
dc4e016f-473d-4274-b13e-44e958d1f0ed	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	a04c49d8-62b2-484f-a070-4a2eebaff08f	t	2026-12-18 17:13:23.737735+03
4657de65-bef8-4fe6-9cb1-4e5778649f7b	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	c6c7be4c-e702-437d-ae82-1a7bb16291da	t	2026-12-18 17:13:23.737735+03
5b3fe22c-6e47-47df-bcde-902d50089e6d	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	t	2026-12-18 17:13:23.737735+03
1584023f-def5-4d35-995b-4762ec3642b2	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	2026-12-18 17:13:23.737735+03
58d31572-0a46-44f3-95b7-32707602ef28	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	t	2026-12-18 17:13:23.737735+03
4f1c73ad-da64-4254-bc47-e62546d8c403	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	93ebaef5-dcaa-499c-b5c8-04585a5f09d6	t	2026-12-18 17:13:23.737735+03
26f3951f-6347-48fa-bb0f-13141b09ebcf	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	c810adee-e282-4586-8c2f-9b928beee605	t	2026-12-18 17:13:23.737735+03
7df94998-83e4-4062-8ecf-98afc678ab48	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	398a9f13-9393-4f30-93f5-e17ceb1ca469	t	2026-12-18 17:13:23.737735+03
6662697b-2319-46e1-a8d7-c9fc4daed449	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	296ba058-9b74-4882-9dbd-1f6185755bd9	t	2026-12-18 17:13:23.737735+03
3b0bb237-2c29-44a3-887f-50728bb8e93a	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	c6570dcf-3b29-4678-a7be-babc2491816f	t	2026-12-18 17:13:23.737735+03
c3256218-f058-4bf7-aebc-15097d840d10	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	8efcb7a5-e497-464d-9699-196c9cebb651	t	2026-12-18 17:13:23.737735+03
2ac2df10-7cab-413f-be36-7daa222d9783	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	c9b990fd-1528-45e0-8d74-9555358a893f	t	2026-12-18 17:13:23.737735+03
7a1774dd-1d1c-4e25-a22a-77b4f5610ba5	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	ad2f7df5-53be-497c-9650-694bf253e690	t	2026-12-18 17:13:23.737735+03
bb1cfae3-1a45-477f-9319-a49f1d827535	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	86989dce-2070-4249-82f9-4e67828c4504	t	2026-12-18 17:13:23.737735+03
369f381a-2887-412f-843a-fff157cce2dc	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	58fda970-fe4d-41e0-952a-d1a0e5a192c5	t	2026-12-18 17:13:23.737735+03
6ef24780-5740-45a5-aff3-8ad1069518af	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	bac3cab0-e985-4dd7-98c9-439cd29d5555	t	2026-12-18 17:13:23.737735+03
80e92798-6971-49e3-aab5-ac6a5692e61e	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	84477f65-7a7a-433f-877b-3f59e93b0b35	t	2026-12-18 17:13:23.737735+03
e73021c3-d436-41a6-a737-9860ba08d4e2	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	t	2026-12-18 17:13:23.737735+03
bcd14f1d-9005-4770-a0b1-8ac7e563dbf3	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	2562a7d4-0e4a-4c6e-8864-f4ae988369e3	t	2026-12-18 17:13:23.737735+03
1ab75ce6-13db-4f9a-a4c5-d16adbb8f2f3	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	c8325568-2a53-4d6a-963a-3c82a1d4f649	t	2026-12-18 17:13:23.737735+03
13dbbf11-3a21-432d-a62f-817c0075a26b	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	8edc2cf5-c99b-4993-b582-e850a566e0fd	t	2026-12-18 17:13:23.737735+03
fa0affa1-a42d-4719-a169-dc2ca43fd227	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	f81597f6-efa2-43cf-8b54-2127e8228e02	t	2026-12-18 17:13:23.737735+03
0a5cb535-1e01-41bc-b14e-a5187e9da212	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	t	2026-12-18 17:13:23.737735+03
8e8df954-9a41-418f-a3aa-1597fa978d50	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	b53c1f45-1b61-46a6-815f-0d91803acbb5	t	2026-12-18 17:13:23.737735+03
b3127b85-0cef-47b5-97a7-b61c9468a804	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	44af188d-045c-4b7c-af62-f34bdae208a6	t	2026-12-18 17:13:23.737735+03
484d64d4-7c64-475b-b307-bb15722f310f	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	2026-12-18 17:13:23.737735+03
5a07af47-4d57-4685-acb8-defaa63b27f6	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	f2f4fb88-15b0-41ce-9132-414bc7ab91fa	t	2026-12-18 17:13:23.737735+03
e9651ae0-42fc-4e5f-b7a2-46d3d7c0c301	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	a04c49d8-62b2-484f-a070-4a2eebaff08f	t	2026-12-18 17:13:23.737735+03
478d5815-1bd5-4ee3-a1d9-e6022cce16a9	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	c6c7be4c-e702-437d-ae82-1a7bb16291da	t	2026-12-18 17:13:23.737735+03
38c6d2b2-01e9-4c4e-91b2-9377ee702882	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	t	2026-12-18 17:13:23.737735+03
2526aaec-2dc5-4d9b-befa-060d9883ae0f	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	2026-12-18 17:13:23.737735+03
ca993079-4b8e-4cc7-bd14-a5f5f859038a	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	t	2026-12-18 17:13:23.737735+03
452f67d0-60b9-46bb-bb42-64b1fef014d7	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	93ebaef5-dcaa-499c-b5c8-04585a5f09d6	t	2026-12-18 17:13:23.737735+03
5acf9832-3766-4e9c-b59b-790a6a12054e	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	c810adee-e282-4586-8c2f-9b928beee605	t	2026-12-18 17:13:23.737735+03
91977e7a-b141-4c1c-b4e9-93e1728622e6	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	398a9f13-9393-4f30-93f5-e17ceb1ca469	t	2026-12-18 17:13:23.737735+03
c7c69e57-8d7b-4c15-8691-7a790c426dc9	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	296ba058-9b74-4882-9dbd-1f6185755bd9	t	2026-12-18 17:13:23.737735+03
10d65aa5-41cb-481b-8f5e-cbab99d92d21	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	c6570dcf-3b29-4678-a7be-babc2491816f	t	2026-12-18 17:13:23.737735+03
30040a17-02c1-4d92-985b-2987d28ecbe0	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	8efcb7a5-e497-464d-9699-196c9cebb651	t	2026-12-18 17:13:23.737735+03
078db3d0-42d7-4e5f-a3de-0649932bc933	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	c9b990fd-1528-45e0-8d74-9555358a893f	t	2026-12-18 17:13:23.737735+03
0762b944-7919-44a0-b3ff-01ecac5489a0	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	ad2f7df5-53be-497c-9650-694bf253e690	t	2026-12-18 17:13:23.737735+03
21e6f33d-b517-48e4-b168-57b488a47e5f	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	t	2026-12-18 17:13:23.737735+03
d35aa564-bd2c-49ee-83df-cadde917ecf7	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	2562a7d4-0e4a-4c6e-8864-f4ae988369e3	t	2026-12-18 17:13:23.737735+03
b903e6dd-7199-4a7c-aa1a-356bc6512483	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	c8325568-2a53-4d6a-963a-3c82a1d4f649	t	2026-12-18 17:13:23.737735+03
13b595c9-7b55-4002-b200-8d68259f02d5	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	8edc2cf5-c99b-4993-b582-e850a566e0fd	t	2026-12-18 17:13:23.737735+03
f2d8450f-2a0b-40f4-8c1a-1fde4cae7684	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	f81597f6-efa2-43cf-8b54-2127e8228e02	t	2026-12-18 17:13:23.737735+03
60398703-3b29-48b6-b981-e62ef809e1e6	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	t	2026-12-18 17:13:23.737735+03
43899bdc-7f4a-49bb-bcf2-9d3ee7c16ce1	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	b53c1f45-1b61-46a6-815f-0d91803acbb5	t	2026-12-18 17:13:23.737735+03
fdf4ea1a-73d2-43ae-a082-dc094979d231	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	44af188d-045c-4b7c-af62-f34bdae208a6	t	2026-12-18 17:13:23.737735+03
3cd59cb4-277e-4a9f-9105-5de952707af9	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	2026-12-18 17:13:23.737735+03
dbd1abfa-5b55-4d45-ba19-f87f329d16f7	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	c6c7be4c-e702-437d-ae82-1a7bb16291da	t	2026-12-18 17:13:23.737735+03
838da2cb-0344-49b2-9a25-41ba84f639c2	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	t	2026-12-18 17:13:23.737735+03
d9f2fde7-26f5-4d96-996a-315a5e4e83df	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	2026-12-18 17:13:23.737735+03
c3fa9c7e-3a84-4213-9004-a6ea4f59ec40	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	t	2026-12-18 17:13:23.737735+03
51518054-2735-4aff-8fb0-02478f347fb4	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	93ebaef5-dcaa-499c-b5c8-04585a5f09d6	t	2026-12-18 17:13:23.737735+03
cdb925d8-138d-4727-87b7-51d9f5875154	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	c810adee-e282-4586-8c2f-9b928beee605	t	2026-12-18 17:13:23.737735+03
c01ff20e-50ad-439f-bf0e-522c2594a884	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	398a9f13-9393-4f30-93f5-e17ceb1ca469	t	2026-12-18 17:13:23.737735+03
6eaac5f9-aff0-4e84-9ecf-8afe28d85577	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	296ba058-9b74-4882-9dbd-1f6185755bd9	t	2026-12-18 17:13:23.737735+03
69d16e4a-e73e-445f-a4f7-e054c0f6ecb2	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	c6570dcf-3b29-4678-a7be-babc2491816f	t	2026-12-18 17:13:23.737735+03
c2864466-180f-468b-bccc-5050beb82853	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	8efcb7a5-e497-464d-9699-196c9cebb651	t	2026-12-18 17:13:23.737735+03
4ed36b61-2274-4ee2-99b2-38d23d3627b1	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	c9b990fd-1528-45e0-8d74-9555358a893f	t	2026-12-18 17:13:23.737735+03
51f1b89d-74d5-40c1-980d-77ab69ee1b8b	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	ad2f7df5-53be-497c-9650-694bf253e690	t	2026-12-18 17:13:23.737735+03
a7fb9b52-e2b0-48d4-93c6-d560aeb38bc1	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	e9e29d6c-d30a-4dd4-abc6-3b9dc4b5df24	t	2026-12-18 17:13:23.737735+03
66e1ee05-bd38-4392-a39f-620eb94e437a	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	2562a7d4-0e4a-4c6e-8864-f4ae988369e3	t	2026-12-18 17:13:23.737735+03
a6af7454-1ffa-49eb-8d42-af00ddc68b8d	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	c8325568-2a53-4d6a-963a-3c82a1d4f649	t	2026-12-18 17:13:23.737735+03
62143bcd-5d62-415f-8252-9e1f3854c785	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	8edc2cf5-c99b-4993-b582-e850a566e0fd	t	2026-12-18 17:13:23.737735+03
967dad75-0c2d-4684-9ca2-48db3b41ac77	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	f81597f6-efa2-43cf-8b54-2127e8228e02	t	2026-12-18 17:13:23.737735+03
d0801b92-b3bc-446d-9219-3ac67fdfe232	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	fa7c0cdc-545f-4391-ad9b-c35e3fd82cfa	t	2026-12-18 17:13:23.737735+03
969b5f27-e7a0-40b9-b4ea-afa4728cf67b	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	b53c1f45-1b61-46a6-815f-0d91803acbb5	t	2026-12-18 17:13:23.737735+03
ba5c1c63-e040-4330-abb6-7997e241a175	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	44af188d-045c-4b7c-af62-f34bdae208a6	t	2026-12-18 17:13:23.737735+03
c6a82816-eb5e-45f8-9939-ebdbe98cfedc	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	2026-12-18 17:13:23.737735+03
f401f489-1895-4277-b1ef-a0329159058c	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	c6c7be4c-e702-437d-ae82-1a7bb16291da	t	2026-12-18 17:13:23.737735+03
45a80379-cb23-4720-b095-e35296299c5a	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	9fabe93c-81b5-4ceb-8e69-1b473ad4622e	t	2026-12-18 17:13:23.737735+03
51f32fa7-d055-446b-93ac-3f479d0b7830	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	2026-12-18 17:13:23.737735+03
b8e76480-982c-42e8-929f-96d460a6edc0	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	1c5b9f9c-8d89-4f93-a83e-60f935e8e2f5	t	2026-12-18 17:13:23.737735+03
75f74f6d-76d5-4d66-8c73-224b0ef7dcd2	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	93ebaef5-dcaa-499c-b5c8-04585a5f09d6	t	2026-12-18 17:13:23.737735+03
946fe0ab-69d6-442e-b654-6d75c66b45a5	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	c810adee-e282-4586-8c2f-9b928beee605	t	2026-12-18 17:13:23.737735+03
1d5193a3-d98d-4655-a1d0-054cf119e003	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	398a9f13-9393-4f30-93f5-e17ceb1ca469	t	2026-12-18 17:13:23.737735+03
3ed80ec9-71af-46e2-a3ed-8199733a920c	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	296ba058-9b74-4882-9dbd-1f6185755bd9	t	2026-12-18 17:13:23.737735+03
38ba71a1-2cb4-45ff-baa7-1ad7b55d70cd	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	c6570dcf-3b29-4678-a7be-babc2491816f	t	2026-12-18 17:13:23.737735+03
34bc44bf-b21c-4e94-a202-c64e64ed9542	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	8efcb7a5-e497-464d-9699-196c9cebb651	t	2026-12-18 17:13:23.737735+03
ac343696-d1d2-45c7-b7cb-621daaada02f	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	c9b990fd-1528-45e0-8d74-9555358a893f	t	2026-12-18 17:13:23.737735+03
2b52eafb-d873-4808-99fc-af79115403a4	b7ad2009-3270-486e-b516-a7e34b65330f	41d12613-47a1-475c-b52a-ba8586dba40e	867a8b6e-d931-4e58-8be6-c3789e4c4f05	t	2026-12-18 17:13:23.737735+03
8175a4f9-cde3-43f2-b61d-dd23b2c9e9ab	b7ad2009-3270-486e-b516-a7e34b65330f	41d12613-47a1-475c-b52a-ba8586dba40e	f2f4fb88-15b0-41ce-9132-414bc7ab91fa	t	2026-12-18 17:13:23.737735+03
4157f6e5-d23b-4c5c-bcd6-98c45a6a392a	b7ad2009-3270-486e-b516-a7e34b65330f	41d12613-47a1-475c-b52a-ba8586dba40e	a04c49d8-62b2-484f-a070-4a2eebaff08f	t	2026-12-18 17:13:23.737735+03
bf193214-7962-437a-95be-f7afa47dcf94	b7ad2009-3270-486e-b516-a7e34b65330f	cdf28c78-b46c-4037-96b7-877b2c02e07e	2ca1a714-29b7-47c9-8ff2-257d106c16eb	t	2026-12-18 17:13:23.737735+03
4defea32-9cea-4903-b308-de9bd81dcd27	b7ad2009-3270-486e-b516-a7e34b65330f	cdf28c78-b46c-4037-96b7-877b2c02e07e	c810adee-e282-4586-8c2f-9b928beee605	t	2026-12-18 17:13:23.737735+03
48a79cb6-857e-496f-a357-3e5277d36f16	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	25cc18a6-f4fa-4f58-9606-58aae5e82592	t	2026-12-18 17:18:15.289383+03
dde247ce-608e-469d-9014-d980c9151531	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	c07e1e16-3043-48b6-b839-1a36eff2b927	t	2026-12-18 17:18:15.289383+03
c9d60b8a-958f-4f08-a1a8-3bf335804698	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	a785a626-aeef-4cf5-a26f-bc3072cf1392	t	2026-12-18 17:18:15.289383+03
77fdb3fd-29c0-4c72-ad5f-837c30d922cd	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	25cc18a6-f4fa-4f58-9606-58aae5e82592	t	2026-12-18 17:18:15.289383+03
bb05f9c0-5dab-4091-bab5-9f0e8c481336	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	c07e1e16-3043-48b6-b839-1a36eff2b927	t	2026-12-18 17:18:15.289383+03
083730b2-430d-4635-9a05-e210dfad2156	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	a785a626-aeef-4cf5-a26f-bc3072cf1392	t	2026-12-18 17:18:15.289383+03
15e3c865-9bb2-4460-ba49-b29ab00500b6	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	adce398b-dc5e-4908-a316-cde14f06e62b	t	2026-12-18 17:18:16.673819+03
3e24213d-7849-4834-8d64-f55771028f59	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	adce398b-dc5e-4908-a316-cde14f06e62b	t	2026-12-18 17:18:16.673819+03
7cb65ec7-0a90-4d79-89b1-c841b9e142eb	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	09a5224c-129c-4f9b-bda4-359d7d3a6a88	t	2026-12-18 17:18:17.212057+03
d0a972c7-3c0b-495a-8504-02995b76d440	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	09a5224c-129c-4f9b-bda4-359d7d3a6a88	t	2026-12-18 17:18:17.212057+03
ffbb50ab-4783-44de-b4d5-c09da0a6d8db	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	b276d70e-5667-4d62-9c56-1968aa29a1ea	t	2026-12-18 17:18:17.212057+03
62d4ec70-4700-484e-bae8-8d8ec16a0266	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	395d8327-2b11-48c8-9fcb-e7be4f352b62	t	2026-12-18 17:18:17.212057+03
6efe80c1-a974-4570-9359-4a98eaa52bee	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	c42c1cdd-e99a-4e8c-9f41-73b825917b38	t	2026-12-18 17:18:17.212057+03
843a754a-b69b-44b2-bb73-a13d196869c7	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	09a5224c-129c-4f9b-bda4-359d7d3a6a88	t	2026-12-18 17:18:17.212057+03
7e249299-0676-4388-bb5b-b33f5f68183a	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	b276d70e-5667-4d62-9c56-1968aa29a1ea	t	2026-12-18 17:18:17.212057+03
a2af0021-cbbc-4986-8805-fee13ed461f6	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	395d8327-2b11-48c8-9fcb-e7be4f352b62	t	2026-12-18 17:18:17.212057+03
6c23ca20-0b96-4a68-83f5-46f6d378b660	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	c42c1cdd-e99a-4e8c-9f41-73b825917b38	t	2026-12-18 17:18:17.212057+03
f6771aaa-8d69-447f-ac93-d92fde584e6e	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	09a5224c-129c-4f9b-bda4-359d7d3a6a88	t	2026-12-18 17:18:17.212057+03
59ee7585-cf33-48b5-a17a-f913d50ab8ad	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	201dcf79-0379-4cde-8ed5-3f658f341b75	t	2026-12-18 17:18:18.625951+03
f182dd65-1e5f-491b-a131-10ac7975e6e5	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	68f77d44-4367-4b8c-8b6e-5ff55f8f2a75	t	2026-12-18 17:18:18.625951+03
8d1561e6-23d0-4068-8604-334a2bb25692	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	f48cdddf-1251-40ef-bf42-be5b6daf2859	t	2026-12-18 17:18:18.625951+03
2594f433-2f22-472a-be07-6413c75b8909	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	73c7afd5-c4a6-4de4-a2c0-4879a0c36db1	t	2026-12-18 17:18:18.625951+03
1df05f14-363b-44f9-870c-3b246c413486	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	201dcf79-0379-4cde-8ed5-3f658f341b75	t	2026-12-18 17:18:18.625951+03
6fe5f48a-6782-4720-9ab2-5c1d53e34626	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	68f77d44-4367-4b8c-8b6e-5ff55f8f2a75	t	2026-12-18 17:18:18.625951+03
b2a5e60a-9b1e-471f-9866-9948315fc018	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	f48cdddf-1251-40ef-bf42-be5b6daf2859	t	2026-12-18 17:18:18.625951+03
ff0d3d85-b815-4afb-be70-795b20a55cd3	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	73c7afd5-c4a6-4de4-a2c0-4879a0c36db1	t	2026-12-18 17:18:18.625951+03
d367a6a6-78f2-4199-ae3c-01299459fc6e	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	201dcf79-0379-4cde-8ed5-3f658f341b75	t	2026-12-18 17:18:18.625951+03
26e8a551-fa07-47cb-b741-738749f4b62b	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	68f77d44-4367-4b8c-8b6e-5ff55f8f2a75	t	2026-12-18 17:18:18.625951+03
961d3295-8b8d-40f4-a6cb-71f2a46683ce	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	f48cdddf-1251-40ef-bf42-be5b6daf2859	t	2026-12-18 17:18:18.625951+03
ae7b2539-c67d-4420-a2f4-7b9cd2aab25a	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	73c7afd5-c4a6-4de4-a2c0-4879a0c36db1	t	2026-12-18 17:18:18.625951+03
a178328c-34b4-4c6f-9bf1-92f01ddd8b73	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	201dcf79-0379-4cde-8ed5-3f658f341b75	t	2026-12-18 17:18:18.625951+03
58b04187-2128-46a2-97c1-079cc494f2fc	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	68f77d44-4367-4b8c-8b6e-5ff55f8f2a75	t	2026-12-18 17:18:18.625951+03
891ac3e5-ef7b-47d1-8c9a-1993369073d4	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	f48cdddf-1251-40ef-bf42-be5b6daf2859	t	2026-12-18 17:18:18.625951+03
b05ef279-c4db-4b32-8122-a53168a140de	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	73c7afd5-c4a6-4de4-a2c0-4879a0c36db1	t	2026-12-18 17:18:18.625951+03
3d18c44a-7d31-4e6b-bd7d-9ce2d646c515	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	9bb21e18-aac4-49b8-bca7-1feaa5815617	t	2026-12-19 02:59:08.329113+03
8937ab98-807e-4a6b-b922-b9835d394a2e	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	6eedd06f-402f-4671-9b92-e864eae6a344	t	2026-12-19 02:59:08.329113+03
5516a3f1-9ba9-4352-98e5-7fc79f83dbf0	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	907df177-d694-4db5-88f1-391b4e6b13db	t	2026-12-19 02:59:08.329113+03
655950c1-cffb-41f8-9367-fb8cbeaceac3	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	2821cd3f-a899-48a9-8a54-7135b646aa9b	t	2026-12-19 02:59:08.329113+03
cfd5b351-6acb-497d-a97a-88e77faaa41c	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	9d934439-2d7f-4f82-9f5a-f00f6796240a	t	2026-12-19 02:59:08.329113+03
62a4f187-c368-4016-bcc3-d5b998a57ea6	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	457becd8-874e-4465-a40c-936a5c67974e	t	2026-12-19 02:59:08.329113+03
b88c1e6d-bc37-468e-97e0-85b6cc54c692	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	t	2026-12-19 02:59:08.329113+03
b83c19f4-694b-49d7-954f-d7a85095c75f	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	t	2026-12-19 02:59:08.329113+03
8949b8d8-93e0-4801-bee4-dd1617290300	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	f28300c9-06d1-442b-aae9-1701603f2caf	t	2026-12-19 02:59:08.329113+03
47276fad-1ef9-4f35-b3af-46f36e6fb33b	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	t	2026-12-19 02:59:08.329113+03
eee4525b-46f7-4925-bfab-822bda0d5ecf	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	2026-12-19 02:59:08.329113+03
114c3762-a041-4033-9017-da2e1f2dbddf	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	bf337d2f-8665-41ec-9cf8-82d71b01471a	t	2026-12-19 02:59:08.329113+03
2c883c8b-2a41-46ad-b88a-b11bb1c9ad24	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	9148eff5-fee9-4c17-8341-864544254350	t	2026-12-19 02:59:08.329113+03
dc16efcd-053c-4488-9723-0a515f65c330	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	59e7812e-7541-4a1f-9ff8-cae40820bb84	t	2026-12-19 02:59:08.329113+03
802aa4d5-6d03-4732-93d1-c3d05593818c	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	b56bdc42-b337-4491-b03f-b654ca0657c2	t	2026-12-19 02:59:08.329113+03
1a9a5206-30ba-49bf-8a73-d9e69d825aa9	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	t	2026-12-19 02:59:08.329113+03
31c79a93-42d8-465c-9e34-7816f5b09176	b7ad2009-3270-486e-b516-a7e34b65330f	39041774-3c6f-4e19-bcda-33d99ed4983a	9cce28b0-916b-47a5-80d0-e9d29679c772	t	2026-12-19 02:59:08.329113+03
e2a8d1de-11ed-45db-8a47-4a3e6b6c1777	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	9bb21e18-aac4-49b8-bca7-1feaa5815617	t	2026-12-19 02:59:08.329113+03
08881b4e-f83b-4d1e-9b85-f7357d4f9ad4	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	6eedd06f-402f-4671-9b92-e864eae6a344	t	2026-12-19 02:59:08.329113+03
62752292-45ed-4540-b2b3-4ad121be59ce	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	907df177-d694-4db5-88f1-391b4e6b13db	t	2026-12-19 02:59:08.329113+03
a59a275a-d2e2-4d17-a46c-f9e6a59711cd	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	2821cd3f-a899-48a9-8a54-7135b646aa9b	t	2026-12-19 02:59:08.329113+03
ad32c3d5-74ab-436e-8127-d6d82066552f	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	9d934439-2d7f-4f82-9f5a-f00f6796240a	t	2026-12-19 02:59:08.329113+03
628cd914-f8e6-4818-bb98-bffd7d4a00c3	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	457becd8-874e-4465-a40c-936a5c67974e	t	2026-12-19 02:59:08.329113+03
88b3f9c8-a487-4577-96a2-f878b5a9fd28	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	t	2026-12-19 02:59:08.329113+03
23d832ac-8624-4911-9e04-4b67c2fc1b01	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	t	2026-12-19 02:59:08.329113+03
cbcc0a3f-d1b3-4023-a9a3-319faec61d7f	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	f28300c9-06d1-442b-aae9-1701603f2caf	t	2026-12-19 02:59:08.329113+03
204b11ca-6f87-4aa3-b8af-a5f532abe04b	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	t	2026-12-19 02:59:08.329113+03
4707dc9f-3450-4f7d-a35a-3b5f65b1f5b7	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	2026-12-19 02:59:08.329113+03
7c6029b4-96bc-45e9-bf7d-7d207b961cd4	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	bf337d2f-8665-41ec-9cf8-82d71b01471a	t	2026-12-19 02:59:08.329113+03
068a2161-b524-4395-9b80-69ef30f4dda9	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	9148eff5-fee9-4c17-8341-864544254350	t	2026-12-19 02:59:08.329113+03
0215daf1-6108-484e-b2b8-f74bcdf5c2cd	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	59e7812e-7541-4a1f-9ff8-cae40820bb84	t	2026-12-19 02:59:08.329113+03
cee2b6da-19a0-4d7f-a0b4-2422dfd8c3e1	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	b56bdc42-b337-4491-b03f-b654ca0657c2	t	2026-12-19 02:59:08.329113+03
8d2edd08-785b-41a3-a117-8dbf506a3aa9	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	t	2026-12-19 02:59:08.329113+03
33fc547e-789e-4e3a-9cf5-710ea98dfa97	b7ad2009-3270-486e-b516-a7e34b65330f	30375d82-50da-40e9-9108-13f0a7211b32	9cce28b0-916b-47a5-80d0-e9d29679c772	t	2026-12-19 02:59:08.329113+03
8fb63955-9c27-496d-9685-864a0fd3ac8b	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	9bb21e18-aac4-49b8-bca7-1feaa5815617	t	2026-12-19 02:59:08.329113+03
703c31ad-7670-48c0-8ae5-86ec6bfe79b9	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	6eedd06f-402f-4671-9b92-e864eae6a344	t	2026-12-19 02:59:08.329113+03
850ab6dd-1774-47ec-bb96-d96498771340	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	907df177-d694-4db5-88f1-391b4e6b13db	t	2026-12-19 02:59:08.329113+03
fd2fea0a-e8f1-47e2-ab62-5a1001b04e73	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	2821cd3f-a899-48a9-8a54-7135b646aa9b	t	2026-12-19 02:59:08.329113+03
0b69b2b5-a174-473e-ae95-6f9d40ff9cc1	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	9d934439-2d7f-4f82-9f5a-f00f6796240a	t	2026-12-19 02:59:08.329113+03
daf54642-96ba-4269-b35f-eed634b554fc	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	457becd8-874e-4465-a40c-936a5c67974e	t	2026-12-19 02:59:08.329113+03
7ce16434-9db3-41e1-8874-37438d602b00	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	t	2026-12-19 02:59:08.329113+03
cca366db-5958-493b-b47d-03f1ba799bce	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	t	2026-12-19 02:59:08.329113+03
50d97f26-ebe8-4f24-a906-de45d1033fb1	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	f28300c9-06d1-442b-aae9-1701603f2caf	t	2026-12-19 02:59:08.329113+03
4a903e15-cb80-4d3f-9358-5a0de34568d9	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	t	2026-12-19 02:59:08.329113+03
04034892-174f-40b4-8463-54312e092b32	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	2026-12-19 02:59:08.329113+03
3009211c-6d91-4bb8-84a6-b87414f4e73a	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	bf337d2f-8665-41ec-9cf8-82d71b01471a	t	2026-12-19 02:59:08.329113+03
471c7fd5-f9c2-4098-a101-5a15ef7373a3	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	9148eff5-fee9-4c17-8341-864544254350	t	2026-12-19 02:59:08.329113+03
26dc0f3c-bff3-43b7-9456-61020b1280ff	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	59e7812e-7541-4a1f-9ff8-cae40820bb84	t	2026-12-19 02:59:08.329113+03
b8953faf-79f4-4c5f-a22b-b9308ba3856f	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	b56bdc42-b337-4491-b03f-b654ca0657c2	t	2026-12-19 02:59:08.329113+03
b652951b-5e40-451c-90ab-cdcc81b6ec63	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	t	2026-12-19 02:59:08.329113+03
970598c3-9222-41bb-b5f7-d813132fbcff	b7ad2009-3270-486e-b516-a7e34b65330f	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	9cce28b0-916b-47a5-80d0-e9d29679c772	t	2026-12-19 02:59:08.329113+03
38d90730-f5fd-4330-9ad4-b7bef764d939	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	9bb21e18-aac4-49b8-bca7-1feaa5815617	t	2026-12-19 02:59:08.329113+03
c7319626-69f5-40e4-b6e4-c31ef8eced75	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	6eedd06f-402f-4671-9b92-e864eae6a344	t	2026-12-19 02:59:08.329113+03
659b92a4-988c-4d2b-9b73-cc1b992330a2	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	907df177-d694-4db5-88f1-391b4e6b13db	t	2026-12-19 02:59:08.329113+03
0e506f5d-92fc-4c0c-897f-b85398a10fd1	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	2821cd3f-a899-48a9-8a54-7135b646aa9b	t	2026-12-19 02:59:08.329113+03
5cb95555-8d1a-4ba0-a4a7-38705b770600	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	9d934439-2d7f-4f82-9f5a-f00f6796240a	t	2026-12-19 02:59:08.329113+03
b8233041-0487-4b97-b0b3-31edaa4227c0	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	457becd8-874e-4465-a40c-936a5c67974e	t	2026-12-19 02:59:08.329113+03
219a3d15-d033-4acc-9f1d-20d480947fcd	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	2701fa42-dfa9-444d-bfe6-55e4ef44c9ad	t	2026-12-19 02:59:08.329113+03
35ecb78c-4078-48ee-9ad8-0a93adcf7ea4	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	66fbd7cd-24fc-4f5f-8175-3a2f1f01317d	t	2026-12-19 02:59:08.329113+03
a9e9d652-ef5e-4d09-adc6-8298d3c346d2	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	f28300c9-06d1-442b-aae9-1701603f2caf	t	2026-12-19 02:59:08.329113+03
fe3b1a04-7187-4dbc-8c48-330ef0cb2d7c	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	3bf0b668-b4cc-4ee0-9876-5e60f7b1a2de	t	2026-12-19 02:59:08.329113+03
6d8172b2-c08f-415f-a9c8-09b20994ea27	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	0e4e181d-a4b8-4f5d-bdb4-60740dc48c76	t	2026-12-19 02:59:08.329113+03
a0077a0f-014a-40a2-9bf4-2cfbef1fac65	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	bf337d2f-8665-41ec-9cf8-82d71b01471a	t	2026-12-19 02:59:08.329113+03
b4599a12-7e54-4f65-bb27-475a840a5431	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	9148eff5-fee9-4c17-8341-864544254350	t	2026-12-19 02:59:08.329113+03
09af68ef-d3e0-4e96-9853-22e15ce09601	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	59e7812e-7541-4a1f-9ff8-cae40820bb84	t	2026-12-19 02:59:08.329113+03
67117cb0-9f92-4447-a816-d5b7670f0d40	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	b56bdc42-b337-4491-b03f-b654ca0657c2	t	2026-12-19 02:59:08.329113+03
d7a1eac2-056d-4a50-9cde-76182db9d18d	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	9bb6e8fc-1747-45f7-8a45-c74ff0a4bbde	t	2026-12-19 02:59:08.329113+03
ad7fd457-5729-44db-832d-45d6bb0f538d	b7ad2009-3270-486e-b516-a7e34b65330f	421e3c9c-81f2-4898-b3cf-2befad18e66d	9cce28b0-916b-47a5-80d0-e9d29679c772	t	2026-12-19 02:59:08.329113+03
\.


--
-- Data for Name: route_snapshots; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.route_snapshots (id, organization_id, trip_id, journey_type, origin, destination, origin_place_id, destination_place_id, intermediate_stops, leg_distances, total_distance_km, coordinates, provider, calculated_at, is_superseded, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: smartphone_tracking_sessions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.smartphone_tracking_sessions (id, organization_id, trip_id, driver_id, vehicle_id, user_id, client_device_label, client_session_key, status, started_at, last_ping_at, ended_at, end_reason, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: transportation_requests; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.transportation_requests (id, organization_id, department_id, requested_by_id, reviewed_by_id, purpose, description, origin, destination, passenger_count, requested_start, requested_end, special_requirements, notes, status, reviewed_at, rejection_reason, cancellation_reason, created_at, updated_at, deleted_at, category, origin_country_name, origin_country_code, origin_place_id, origin_latitude, origin_longitude, destination_country_name, destination_country_code, destination_place_id, destination_latitude, destination_longitude, estimated_distance_km, distance_source, route_provider, route_calculated_at) FROM stdin;
d58503d1-21ff-46ea-9ab3-07c10cfaddd7	b7ad2009-3270-486e-b516-a7e34b65330f	adbe7c00-4ac4-4014-aadf-b85091513d47	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	00a40f65-26a3-4b00-b821-d9bda932cd91	software	sdfgnhnh gghghfhfgh  ghhfghgfhfg	hossana	hawassa	1	2026-12-20 03:05:00+03	2026-12-20 06:05:00+03	[VI-META]TRIP_TYPE=ROUND_TRIP|PRIORITY=STANDARD|VEHICLE_PREF=SUV_4X4|CONTACT_NAME=vera roll boju|CONTACT_PHONE=+251988776655|CARGO=\nsdsdds	\N	APPROVED	2026-12-20 00:12:38.292+03	\N	\N	2026-12-20 00:07:30.817+03	2026-12-20 00:12:38.296+03	\N	NORMAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
37e236e5-fa22-4661-bf48-b4a0c0e02abd	b7ad2009-3270-486e-b516-a7e34b65330f	adbe7c00-4ac4-4014-aadf-b85091513d47	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	00a40f65-26a3-4b00-b821-d9bda932cd91	software	the current state should form thios one	Hosaena	Addis Ababa	4	2026-12-20 14:02:00+03	2026-12-20 17:02:00+03	[VI-META]TRIP_TYPE=ROUND_TRIP|PRIORITY=STANDARD|VEHICLE_PREF=SUV_4X4|CONTACT_NAME=vera roll boju|CONTACT_PHONE=+251988776655|CARGO=no  way  in no\nthe need for the speed deal	\N	APPROVED	2026-12-20 11:16:14.47+03	\N	\N	2026-12-20 11:03:59.432+03	2026-12-20 11:16:14.633+03	\N	NORMAL	Ethiopia	ET	96fa272f-61b8-4ffb-b002-e3d06bad2aaf	7.5500000	37.8500000	Ethiopia	ET	a050e078-7595-4757-9142-f04312b6c9cb	9.0300000	38.7400000	229.87	MAP_CALCULATED	OSRM	2026-12-20 11:03:58.886+03
\.


--
-- Data for Name: trip_completion_report_revisions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.trip_completion_report_revisions (id, organization_id, completion_report_id, revision_number, submitted_by_driver_id, outcome, description, submitted_end_odometer, odometer_unavailable_reason, submitted_at) FROM stdin;
\.


--
-- Data for Name: trip_completion_reports; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.trip_completion_reports (id, organization_id, trip_id, submitted_by_driver_id, outcome, description, submitted_end_odometer, odometer_unavailable_reason, review_status, reviewed_by_id, reviewed_at, review_notes, submitted_at, resubmitted_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: trip_evidence; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.trip_evidence (id, organization_id, trip_id, uploaded_by_id, evidence_type, storage_key, original_file_name, mime_type, file_size_bytes, odometer_reading, uploaded_at) FROM stdin;
\.


--
-- Data for Name: trip_interruption_reports; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.trip_interruption_reports (id, organization_id, trip_id, reported_by_driver_id, category, description, status, manager_decision, resolution_notes, reviewed_by_id, reviewed_at, resolved_at, reported_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: trip_status_history; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.trip_status_history (id, organization_id, trip_id, changed_by_id, previous_status, new_status, reason, created_at) FROM stdin;
06e4f3ed-e59e-43a2-9af5-864ac94950d8	b7ad2009-3270-486e-b516-a7e34b65330f	62d5461b-eb98-42e1-849b-914e2d1ff5be	0d97da4c-3985-48e1-97ef-d8f7c135674d	\N	SCHEDULED	Vehicle AA-12346, Driver silla boje (Dec 20, 2026, 6:05 AM -> Dec 20, 2026, 9:05 AM)	2026-12-20 00:43:39.112+03
d356c703-e46e-44fc-a5dc-e41e1116c128	b7ad2009-3270-486e-b516-a7e34b65330f	05d6ba00-7301-4c9e-8f7e-37b31d420b3c	0d97da4c-3985-48e1-97ef-d8f7c135674d	\N	SCHEDULED	the capture full of nation	2026-12-20 11:18:31.481+03
8066b62e-d881-4723-a666-54f9f3522da7	b7ad2009-3270-486e-b516-a7e34b65330f	62d5461b-eb98-42e1-849b-914e2d1ff5be	0d97da4c-3985-48e1-97ef-d8f7c135674d	SCHEDULED	CANCELLED	dreert	2026-12-21 12:23:48.671+03
81e78537-a6f4-4d27-b72a-c113d8735292	b7ad2009-3270-486e-b516-a7e34b65330f	62d5461b-eb98-42e1-849b-914e2d1ff5be	0d97da4c-3985-48e1-97ef-d8f7c135674d	CANCELLED	SCHEDULED	qwqw ee rererttttrt	2026-12-21 12:34:17.356+03
6c9ce828-412e-4db8-a622-e6754918f2c0	b7ad2009-3270-486e-b516-a7e34b65330f	62d5461b-eb98-42e1-849b-914e2d1ff5be	0d97da4c-3985-48e1-97ef-d8f7c135674d	SCHEDULED	SCHEDULED	qwqw ee rererttttrt	2026-12-21 12:44:18.011+03
\.


--
-- Data for Name: trip_tracking_summaries; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.trip_tracking_summaries (id, organization_id, trip_id, point_count, first_recorded_at, last_recorded_at, start_latitude, start_longitude, end_latitude, end_longitude, gps_distance_km, max_speed_kmh, avg_speed_kmh, moving_duration_seconds, stationary_duration_seconds, route_geometry, source_types_used, finalized_at, expires_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: trips; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.trips (id, organization_id, transportation_request_id, vehicle_id, driver_id, scheduled_start, scheduled_end, actual_start, actual_end, status, start_odometer, end_odometer, distance_km, notes, created_at, updated_at, deleted_at, distance_source, route_provider, distance_calculated_at) FROM stdin;
05d6ba00-7301-4c9e-8f7e-37b31d420b3c	b7ad2009-3270-486e-b516-a7e34b65330f	37e236e5-fa22-4661-bf48-b4a0c0e02abd	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	8f4f6483-c8eb-4d37-81cd-0144fb9f2627	2026-12-20 14:02:00+03	2026-12-20 17:02:00+03	\N	\N	SCHEDULED	\N	\N	229.87	the capture full of nation\n[TRIP-HISTORY]Dec 20, 2026, 2:18 PM|silla vera boje|SCHEDULED|Vehicle AA-12346, Driver silla boje (Dec 20, 2026, 5:02 PM -> Dec 20, 2026, 8:02 PM) (the capture full of nation)	2026-12-20 11:18:31.455+03	2026-12-20 11:18:31.497+03	\N	MAP_CALCULATED	OSRM	2026-12-20 11:03:58.886+03
62d5461b-eb98-42e1-849b-914e2d1ff5be	b7ad2009-3270-486e-b516-a7e34b65330f	d58503d1-21ff-46ea-9ab3-07c10cfaddd7	8f21c8c5-3aba-4cf0-b517-144bc7bab21a	d9625dc2-98d4-4789-af70-fdd201b861a4	2026-12-22 04:06:00+03	2026-12-23 06:05:00+03	\N	\N	SCHEDULED	\N	\N	\N	qwqw ee rererttttrt\n[TRIP-HISTORY]Dec 20, 2026, 3:43 AM|silla vera boje|SCHEDULED|Vehicle AA-12346, Driver silla boje (Dec 20, 2026, 6:05 AM -> Dec 20, 2026, 9:05 AM)\n[TRIP-HISTORY]Dec 21, 2026, 3:23 PM|silla vera boje|CANCELLED_TRIP|dreert (dreert)\n[TRIP-HISTORY]Dec 21, 2026, 3:34 PM|silla vera boje|REACTIVATED_AND_SCHEDULED|Vehicle AA-12346, Driver silla boje (Dec 22, 2026, 7:06 AM -> Dec 23, 2026, 9:05 AM) (qwqw ee rererttttrt)\n[TRIP-HISTORY]Dec 21, 2026, 3:44 PM|silla vera boje|REASSIGNED|Vehicle AA-12346, Driver silla boje (Dec 22, 2026, 7:06 AM -> Dec 23, 2026, 9:05 AM) (qwqw ee rererttttrt)	2026-12-20 00:43:39.082+03	2026-12-21 12:44:18.017+03	\N	\N	\N	\N
\.


--
-- Data for Name: user_role_assignments; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.user_role_assignments (id, organization_id, user_id, role_id, department_id, status, assigned_by_id, assigned_at, revoked_by_id, revoked_at, revocation_reason, created_at, updated_at) FROM stdin;
215f8526-8aef-4b8a-9831-2cd66681f977	b7ad2009-3270-486e-b516-a7e34b65330f	a4368aae-0e7a-46aa-aeee-1fa35ab3b7c3	39041774-3c6f-4e19-bcda-33d99ed4983a	\N	INACTIVE	\N	2026-12-18 17:13:23.737735+03	\N	\N	\N	2026-12-18 17:13:23.737735+03	2026-12-18 17:13:23.737735+03
52db98fd-0d15-4571-abf0-9a932818e077	b7ad2009-3270-486e-b516-a7e34b65330f	00a40f65-26a3-4b00-b821-d9bda932cd91	39041774-3c6f-4e19-bcda-33d99ed4983a	\N	ACTIVE	00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-19 14:58:03.429+03	\N	\N	\N	2026-12-19 14:58:03.429+03	2026-12-19 14:58:03.429+03
9e26e119-bb10-49c2-a3ab-5597017b7288	b7ad2009-3270-486e-b516-a7e34b65330f	0d97da4c-3985-48e1-97ef-d8f7c135674d	6377e6a1-c573-482d-a7e6-dfe755d5d3d7	\N	ACTIVE	00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-19 16:32:48.933+03	\N	\N	\N	2026-12-19 16:32:48.933+03	2026-12-19 16:48:03.827+03
74f65e17-963f-4384-9488-a842f9fc7531	b7ad2009-3270-486e-b516-a7e34b65330f	d18ee1ea-ec69-4785-8e77-96673123f140	cdf28c78-b46c-4037-96b7-877b2c02e07e	\N	ACTIVE	0d97da4c-3985-48e1-97ef-d8f7c135674d	2026-12-19 21:41:28.811+03	\N	\N	\N	2026-12-19 21:41:28.811+03	2026-12-19 21:44:22.91+03
dc65b315-eb66-4983-905c-634516ca8bba	b7ad2009-3270-486e-b516-a7e34b65330f	1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	41d12613-47a1-475c-b52a-ba8586dba40e	adbe7c00-4ac4-4014-aadf-b85091513d47	ACTIVE	00a40f65-26a3-4b00-b821-d9bda932cd91	2026-12-19 16:44:49.593+03	\N	\N	\N	2026-12-19 16:44:49.593+03	2026-12-20 00:03:53.944+03
399aefdb-2bfd-4dcf-b3b7-b75acdfd1fdd	b7ad2009-3270-486e-b516-a7e34b65330f	1835c64b-469f-49ed-879d-e4fd72cf4ed6	cdf28c78-b46c-4037-96b7-877b2c02e07e	\N	ACTIVE	0d97da4c-3985-48e1-97ef-d8f7c135674d	2026-12-21 12:28:01.958+03	\N	\N	\N	2026-12-21 12:28:01.958+03	2026-12-21 12:29:06.979+03
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.users (id, organization_id, department_id, email, password_hash, phone, profile_picture_url, role, status, created_at, updated_at, deleted_at, first_name, last_name, middle_name, pending_email, deleted_by_id) FROM stdin;
a4368aae-0e7a-46aa-aeee-1fa35ab3b7c3	b7ad2009-3270-486e-b516-a7e34b65330f	\N	\N	\N	\N	\N	ORGANIZATION_ADMINISTRATOR	INACTIVE	2026-11-06 13:17:47.993+03	2026-11-06 13:17:47.993+03	\N	\N	\N	\N	\N	\N
643e03db-006d-4473-bd0e-83a9c5ab3ff7	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	a212de27-28c8-4022-9e53-af457e2984a2	finance@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111115	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 14:45:07.43+03	2026-12-19 16:14:54.372+03	\N	Test	Finance Reviewer	\N	\N	\N
e1a13f37-3faf-4ebe-bb19-91522897a2c5	\N	\N	jossketema@gmail.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	\N	\N	SYSTEM_ADMINISTRATOR	ACTIVE	2026-11-06 11:51:50.07+03	2026-12-19 16:14:54.046+03	\N	joss	ketema	ketema	\N	\N
5e86fcbb-f846-4c1a-bba7-2c0b10445e2d	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	\N	orgadmin@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111111	\N	ORGANIZATION_ADMINISTRATOR	ACTIVE	2026-12-19 14:45:07.32+03	2026-12-19 16:14:54.335+03	\N	Test	Org Admin	\N	\N	\N
528821b8-9d3e-472f-a32c-b6ce8396e379	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	\N	transport@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111112	\N	TRANSPORT_MANAGER	ACTIVE	2026-12-19 14:45:07.399+03	2026-12-19 16:14:54.346+03	\N	Test	Transport Manager	\N	\N	\N
0eef0ba6-487e-46f4-bc4f-711dc1298ba0	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	\N	vicetransport@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111113	\N	VICE_TRANSPORT_MANAGER	ACTIVE	2026-12-19 14:45:07.411+03	2026-12-19 16:14:54.358+03	\N	Test	Vice Transport Manager	\N	\N	\N
33bc4e78-ee83-45fe-8208-97f8849a4898	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	\N	driver@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111114	\N	DRIVER	ACTIVE	2026-12-19 14:45:07.421+03	2026-12-19 16:14:54.365+03	\N	Test	Driver	\N	\N	\N
a67f95de-fb96-452f-9fb8-c56fcf042329	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	f9c0f1eb-9f70-4b0c-851f-9756a1d989ce	maintenance@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111116	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 14:45:07.646+03	2026-12-19 16:14:54.38+03	\N	Test	Maintenance Reviewer	\N	\N	\N
16f32fa3-6a2e-4d6d-b24e-be27c5a6ed4f	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	\N	orgadmin.mxuj589c@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111111	\N	ORGANIZATION_ADMINISTRATOR	ACTIVE	2026-12-19 14:46:09.172+03	2026-12-19 16:14:54.386+03	\N	Test	Org Admin	\N	\N	\N
1a1a0d51-dba7-4ea9-b020-43ff0d3133db	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	\N	transport.mxuj589c@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111112	\N	TRANSPORT_MANAGER	ACTIVE	2026-12-19 14:46:09.2+03	2026-12-19 16:14:54.398+03	\N	Test	Transport Manager	\N	\N	\N
c9d9589c-84ca-47dc-a561-2410ed6cefa7	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	\N	vicetransport.mxuj589c@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111113	\N	VICE_TRANSPORT_MANAGER	ACTIVE	2026-12-19 14:46:09.208+03	2026-12-19 16:14:54.552+03	\N	Test	Vice Transport Manager	\N	\N	\N
0c2138d5-dba2-48fe-80db-f55882c32422	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	\N	driver.mxuj589c@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111114	\N	DRIVER	ACTIVE	2026-12-19 14:46:09.217+03	2026-12-19 16:14:54.572+03	\N	Test	Driver	\N	\N	\N
eb150d30-c2d7-45dc-98d3-6fd0ce1b6f98	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	7a61bfe2-492e-40d5-b63e-88048009c93b	finance.mxuj589c@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111115	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 14:46:09.226+03	2026-12-19 16:14:54.582+03	\N	Test	Finance Reviewer	\N	\N	\N
6fb8b93d-7d64-454c-9a16-51aa2e36c044	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	8869e090-9922-4b3c-8efe-688b6d48b0de	maintenance.mxuj589c@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111116	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 14:46:09.295+03	2026-12-19 16:14:54.593+03	\N	Test	Maintenance Reviewer	\N	\N	\N
2b0b925d-fe54-4859-a0d3-bc10271134f9	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	\N	orgadmin.mxuj5j7i@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111111	\N	ORGANIZATION_ADMINISTRATOR	ACTIVE	2026-12-19 14:46:23.362+03	2026-12-19 16:14:54.602+03	\N	Test	Org Admin	\N	\N	\N
70cd3bf7-0a81-4c72-9611-e8f49d18384c	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	\N	transport.mxuj5j7i@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111112	\N	TRANSPORT_MANAGER	ACTIVE	2026-12-19 14:46:23.375+03	2026-12-19 16:14:54.611+03	\N	Test	Transport Manager	\N	\N	\N
012cab6a-303e-4b3f-a641-8ee8db881be9	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	\N	vicetransport.mxuj5j7i@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111113	\N	VICE_TRANSPORT_MANAGER	ACTIVE	2026-12-19 14:46:23.384+03	2026-12-19 16:14:54.621+03	\N	Test	Vice Transport Manager	\N	\N	\N
5e829c0e-6c79-4461-90ad-c652d6603637	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	\N	driver.mxuj5j7i@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111114	\N	DRIVER	ACTIVE	2026-12-19 14:46:23.394+03	2026-12-19 16:14:54.63+03	\N	Test	Driver	\N	\N	\N
0568ba4b-6909-455b-b4f6-48079479093d	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	5b68b662-e00e-4ef2-9a42-fa1e94cd3c46	finance.mxuj5j7i@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111115	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 14:46:23.404+03	2026-12-19 16:14:54.637+03	\N	Test	Finance Reviewer	\N	\N	\N
46c778ff-723e-4cd0-8acd-f266555b451d	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	d404cee8-d586-4f79-8cf9-1be9b0b08642	maintenance.mxuj5j7i@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111116	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 14:46:23.534+03	2026-12-19 16:14:54.644+03	\N	Test	Maintenance Reviewer	\N	\N	\N
4c562b69-7282-4b54-895a-63e177924d24	3ed81199-4d48-438b-a05b-56f103d3d608	\N	orgadmin.mxuj6gcn@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111111	\N	ORGANIZATION_ADMINISTRATOR	ACTIVE	2026-12-19 14:47:06.314+03	2026-12-19 16:14:54.65+03	\N	Test	Org Admin	\N	\N	\N
d1d80399-513e-42bd-aec7-2c67455df160	3ed81199-4d48-438b-a05b-56f103d3d608	\N	transport.mxuj6gcn@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111112	\N	TRANSPORT_MANAGER	ACTIVE	2026-12-19 14:47:06.376+03	2026-12-19 16:14:54.661+03	\N	Test	Transport Manager	\N	\N	\N
326eabe9-c18b-4060-9690-6fb42df129fc	3ed81199-4d48-438b-a05b-56f103d3d608	\N	vicetransport.mxuj6gcn@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111113	\N	VICE_TRANSPORT_MANAGER	ACTIVE	2026-12-19 14:47:06.383+03	2026-12-19 16:14:54.825+03	\N	Test	Vice Transport Manager	\N	\N	\N
03ae4d35-c235-4394-99ad-c5340a3ce43e	3ed81199-4d48-438b-a05b-56f103d3d608	\N	driver.mxuj6gcn@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111114	\N	DRIVER	ACTIVE	2026-12-19 14:47:06.392+03	2026-12-19 16:14:54.845+03	\N	Test	Driver	\N	\N	\N
ed40cc31-af20-470c-a531-7b242cd4e7c6	3ed81199-4d48-438b-a05b-56f103d3d608	7c0c8b5f-c7a1-4bbc-8988-394160a58498	finance.mxuj6gcn@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111115	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 14:47:06.4+03	2026-12-19 16:14:54.86+03	\N	Test	Finance Reviewer	\N	\N	\N
df2a3104-88fb-44e6-89d8-6de43cd62c84	3ed81199-4d48-438b-a05b-56f103d3d608	5a46674f-d295-4748-b6fe-a19231fc1b0b	maintenance.mxuj6gcn@testfleet.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111116	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 14:47:06.469+03	2026-12-19 16:14:54.87+03	\N	Test	Maintenance Reviewer	\N	\N	\N
00a40f65-26a3-4b00-b821-d9bda932cd91	b7ad2009-3270-486e-b516-a7e34b65330f	\N	orgadmin.mxujhs3o@congressdr.com	$2b$12$XWDiyApVeERurKEUFLGc4uLTMPQ6J9yRNIeUxE.yFriM5GPhAYQJS	+251911111111	\N	ORGANIZATION_ADMINISTRATOR	ACTIVE	2026-12-19 14:55:54.789+03	2026-12-19 16:14:54.876+03	\N	Test	Org Admin	\N	\N	\N
1466c8e6-a8db-40c6-9a18-bc1ae6f56bb7	b7ad2009-3270-486e-b516-a7e34b65330f	adbe7c00-4ac4-4014-aadf-b85091513d47	verasila12129@gmail.com	$2b$12$xgf8LZvjgg6UcnlvXfTm3uuQsdGgzUFirmiMkSNnRZMDL9auH8ZBK	\N	\N	DEPARTMENT_USER	ACTIVE	2026-12-19 16:44:49.559+03	2026-12-20 00:03:53.936+03	\N	vera	boju	roll	\N	\N
0d97da4c-3985-48e1-97ef-d8f7c135674d	b7ad2009-3270-486e-b516-a7e34b65330f	\N	sila121290@gmail.com	$2b$12$4QGvO3lmHqLJXxONwjWqL.qoZitbr8WW7/mpJ2RmuAi6mg5fj6HIq	\N	\N	TRANSPORT_MANAGER	ACTIVE	2026-12-19 16:32:48.691+03	2026-12-19 16:48:03.806+03	\N	silla	boje	vera	\N	\N
1835c64b-469f-49ed-879d-e4fd72cf4ed6	b7ad2009-3270-486e-b516-a7e34b65330f	\N	elsa12129012@gmail.com	$2b$12$07Wd5DvicOR9ZoDixVznuOF.Cn749NKO9C.FVH08Yahrvcqjkdbs2	+251978654322	\N	DRIVER	ACTIVE	2026-12-21 12:28:01.746+03	2026-12-21 14:27:27.446+03	\N	silla	boje	vera	\N	\N
d18ee1ea-ec69-4785-8e77-96673123f140	b7ad2009-3270-486e-b516-a7e34b65330f	\N	sho12129012@gmail.com	$2b$12$0RLbzZ/lYTRXew3HolY13upE1CxOc1te1t42NimZZ3avuazeIh3xa	+251978654322	\N	DRIVER	ACTIVE	2026-12-19 21:41:28.598+03	2026-12-21 14:27:42.816+03	\N	silla	boje	vera	\N	\N
\.


--
-- Data for Name: vehicle_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.vehicle_events (id, organization_id, vehicle_id, event_type, status, started_at, detected_at, ended_at, acknowledged_at, acknowledged_by_id, dismissed_at, dismissed_by_id, dismissed_reason, start_latitude, start_longitude, end_latitude, end_longitude, duration_minutes, max_idle_minutes, max_speed_kmh, threshold_used, trip_id, gps_device_id, source_type, evidence_summary, metadata, alert_id, created_at, updated_at, severity) FROM stdin;
\.


--
-- Data for Name: vehicle_tracking_states; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.vehicle_tracking_states (id, organization_id, vehicle_id, active_source_type, active_gps_device_id, is_fallback_active, manual_override_device_id, manual_override_by_id, manual_override_at, manual_override_reason, primary_recovered_pending, tracking_status, movement_status, latitude, longitude, speed, heading, altitude, accuracy, ignition_status, last_recorded_at, last_received_at, active_trip_id, updated_at) FROM stdin;
\.


--
-- Data for Name: vehicles; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.vehicles (id, organization_id, registration_number, vin, make, model, year, color, vehicle_type, status, availability, fuel_type, seating_capacity, current_odometer, notes, created_at, updated_at, deleted_at, powertrain_type, battery_capacity_kwh, tank_capacity_liters, expected_fuel_consumption_km_per_liter, expected_electricity_kwh_per_100km, consumption_deviation_threshold_percent, last_service_odometer, next_service_odometer, remaining_mileage, remaining_mileage_percentage, service_mileage) FROM stdin;
5fa110f0-5f06-4d7f-bef9-3c6396d41d48	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12347	WDBUF56X78B000001	Isuzu	D-Max	2023	White	Pickup	ACTIVE	AVAILABLE	Diesel	5	18000.00	General purpose vehicle	2026-11-06 16:37:24.880191+03	2026-12-21 17:52:53.965+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	4000.00
3206ec82-fbe9-4d69-8e65-a8e9291171e7	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12349	KMHDU46D38U000001	Hyundai	Accent	2022	Black	Sedan	ACTIVE	AVAILABLE	Petrol	5	12000.00	Administrative transportation	2026-11-06 16:37:24.880191+03	2026-12-21 17:53:48.95+03	\N	PETROL	\N	\N	\N	\N	20	\N	\N	\N	\N	4000.00
27ad03b2-3383-49f4-b42a-a54c4ee4c28c	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12348	JT3HN86R9W0000001	Toyota	Coaster	2021	White	Bus	ACTIVE	ASSIGNED	Diesel	30	45000.00	Staff transportation	2026-11-06 16:37:24.880191+03	2026-11-06 16:37:24.880191+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
348de39d-81d7-4ff9-b777-1fbf928a15bf	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12350	1FTFW1ET5DFA00001	Ford	Ranger	2020	Blue	Pickup	MAINTENANCE	UNAVAILABLE	Diesel	5	65000.00	Undergoing scheduled maintenance	2026-11-06 16:37:24.880191+03	2026-11-06 16:37:24.880191+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
7dd9ab20-ef97-49f2-8697-aee82812c015	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12351	JTEBU5JR7F0000001	Toyota	Prado	2024	Black	SUV	ACTIVE	AVAILABLE	Diesel	7	8000.00	Management vehicle	2026-11-06 16:37:24.880191+03	2026-11-06 16:37:24.880191+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
b8fe530d-5f87-466f-b34b-dca6b7479b72	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12352	MA1NP2GH7E0000001	Mahindra	Scorpio	2021	White	SUV	ACTIVE	ASSIGNED	Diesel	7	38000.00	Regional transportation	2026-11-06 16:37:24.880191+03	2026-11-06 16:37:24.880191+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
5f81ec8a-c8b4-4f49-8546-6387fd282430	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12353	1GNSKCKC0FR000001	Chevrolet	Tahoe	2022	Black	SUV	INACTIVE	UNAVAILABLE	Petrol	8	22000.00	Temporarily inactive	2026-11-06 16:37:24.880191+03	2026-11-06 16:37:24.880191+03	\N	PETROL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
ca386067-bcaf-409c-83b4-2c2d0c2f8204	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12354	JALC4W16797000001	Isuzu	NPR	2019	White	Truck	ACTIVE	AVAILABLE	Diesel	3	85000.00	Logistics and cargo transportation	2026-11-06 16:37:24.880191+03	2026-11-06 16:37:24.880191+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
bfa34e2b-946c-470e-a08e-1a7c21e6bb0d	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12345	1HGCM82633A123456	Toyota	Land Cruiser	2023	White	SUV	ACTIVE	AVAILABLE	Diesel	7	15000.09	Executive transportation	2026-11-06 16:37:24.880191+03	2026-12-22 00:58:19.809+03	\N	DIESEL	\N	\N	\N	\N	20	15000.09	15400.09	400.00	100.00	400.00
3f81a02a-884e-4f65-a7f1-36f4a3ccffdf	b7ad2009-3270-486e-b516-a7e34b65330f	AM2156	1HGCM82633A123458	Toyota may	Land Cruiser	1890	White	SUV	ACTIVE	AVAILABLE	Diesel	22	6000.00	"sew seytan aydelem; sew sew new"	2026-11-06 21:08:17.365+03	2026-11-06 21:08:17.365+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
71755479-157b-4993-b0a4-570b9d4b8148	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	TFO-001	\N	Toyota	Land Cruiser	2020	\N	\N	ACTIVE	AVAILABLE	DIESEL	7	45000.00	\N	2026-12-19 14:45:07.657+03	2026-12-19 14:45:07.657+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
7472cfdf-382c-447e-9b31-1e917d6cf956	4de9fa71-8c4e-4f7d-8699-62bca447f3ea	TFO-002	\N	Nissan	Patrol	2019	\N	\N	ACTIVE	AVAILABLE	PETROL	5	38000.00	\N	2026-12-19 14:45:07.692+03	2026-12-19 14:45:07.692+03	\N	PETROL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
7978d7d5-ed1e-43df-a568-2eaa10ea8cf2	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	TFO-001-mxuj589c	\N	Toyota	Land Cruiser	2020	\N	\N	ACTIVE	AVAILABLE	DIESEL	7	45000.00	\N	2026-12-19 14:46:09.304+03	2026-12-19 14:46:09.304+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
8787c96f-5b1e-4301-b879-b0d92494d6d0	9135bfb6-d2af-43fe-94ec-5fd14e51e3cb	TFO-002-mxuj589c	\N	Nissan	Patrol	2019	\N	\N	ACTIVE	AVAILABLE	PETROL	5	38000.00	\N	2026-12-19 14:46:09.313+03	2026-12-19 14:46:09.313+03	\N	PETROL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
c8f92948-3a1a-42f8-9e3f-cc494657dcb9	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	TFO-001-mxuj5j7i	\N	Toyota	Land Cruiser	2020	\N	\N	ACTIVE	AVAILABLE	DIESEL	7	45000.00	\N	2026-12-19 14:46:23.543+03	2026-12-19 14:46:23.543+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
da35f1e3-6f4c-4de5-8d9b-9e094f69fafd	566886ba-7ccd-4934-b3a5-2ba30d77cf2c	TFO-002-mxuj5j7i	\N	Nissan	Patrol	2019	\N	\N	ACTIVE	AVAILABLE	PETROL	5	38000.00	\N	2026-12-19 14:46:23.555+03	2026-12-19 14:46:23.555+03	\N	PETROL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
96fa88ca-20ef-4c96-951b-809fd35f749a	3ed81199-4d48-438b-a05b-56f103d3d608	TFO-001-mxuj6gcn	\N	Toyota	Land Cruiser	2020	\N	\N	ACTIVE	AVAILABLE	DIESEL	7	45000.00	\N	2026-12-19 14:47:06.478+03	2026-12-19 14:47:06.478+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
7ba5966f-fadc-4cf9-a657-7b285ee6ae43	3ed81199-4d48-438b-a05b-56f103d3d608	TFO-002-mxuj6gcn	\N	Nissan	Patrol	2019	\N	\N	ACTIVE	AVAILABLE	PETROL	5	38000.00	\N	2026-12-19 14:47:06.487+03	2026-12-19 14:47:06.487+03	\N	PETROL	\N	\N	\N	\N	20	\N	\N	\N	\N	\N
8f21c8c5-3aba-4cf0-b517-144bc7bab21a	b7ad2009-3270-486e-b516-a7e34b65330f	AA-12346	JH4KA9650MC000001	Toyota	Hilux	2022	Silver	Pickup	ACTIVE	ASSIGNED	Diesel	5	25000.00	Field transportation	2026-11-06 16:37:24.880191+03	2026-12-21 17:52:38.464+03	\N	DIESEL	\N	\N	\N	\N	20	\N	\N	\N	\N	4000.00
\.


--
-- Data for Name: workflow_config_audit_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.workflow_config_audit_events (id, organization_id, workflow_id, version_id, stage_id, action, actor_id, actor_label, entity_label, reason, metadata, created_at) FROM stdin;
\.


--
-- Name: geofence_events_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.geofence_events_id_seq', 1, false);


--
-- Name: gps_locations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.gps_locations_id_seq', 1, false);


--
-- Name: _ExpenditureEvidenceFuelPurchaseReport _ExpenditureEvidenceFuelPurchaseReport_AB_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."_ExpenditureEvidenceFuelPurchaseReport"
    ADD CONSTRAINT "_ExpenditureEvidenceFuelPurchaseReport_AB_pkey" PRIMARY KEY ("A", "B");


--
-- Name: _ExpenditureEvidenceMaintenanceCostReport _ExpenditureEvidenceMaintenanceCostReport_AB_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."_ExpenditureEvidenceMaintenanceCostReport"
    ADD CONSTRAINT "_ExpenditureEvidenceMaintenanceCostReport_AB_pkey" PRIMARY KEY ("A", "B");


--
-- Name: _prisma_migrations _prisma_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public._prisma_migrations
    ADD CONSTRAINT _prisma_migrations_pkey PRIMARY KEY (id);


--
-- Name: alerts alerts_organization_id_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alerts
    ADD CONSTRAINT alerts_organization_id_id_key UNIQUE (organization_id, id);


--
-- Name: alerts alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alerts
    ADD CONSTRAINT alerts_pkey PRIMARY KEY (id);


--
-- Name: approval_certificates approval_certificates_organization_id_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certificates_organization_id_id_key UNIQUE (organization_id, id);


--
-- Name: approval_certificates approval_certificates_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certificates_pkey PRIMARY KEY (id);


--
-- Name: approval_certificates approval_certs_org_cycle_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_cycle_key UNIQUE (organization_id, workflow_cycle_id);


--
-- Name: approval_certificates approval_certs_org_fuel_version_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_fuel_version_key UNIQUE (organization_id, fuel_request_id, version_number);


--
-- Name: approval_certificates approval_certs_org_maint_version_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_maint_version_key UNIQUE (organization_id, maintenance_request_id, version_number);


--
-- Name: approval_certificates approval_certs_org_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_number_key UNIQUE (organization_id, certificate_number);


--
-- Name: approval_decisions approval_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_decisions
    ADD CONSTRAINT approval_decisions_pkey PRIMARY KEY (id);


--
-- Name: approval_stage_approvers approval_stage_approvers_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_approvers
    ADD CONSTRAINT approval_stage_approvers_pkey PRIMARY KEY (id);


--
-- Name: approval_stage_instances approval_stage_instances_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_instances
    ADD CONSTRAINT approval_stage_instances_pkey PRIMARY KEY (id);


--
-- Name: approval_workflow_cycles approval_workflow_cycles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_cycles
    ADD CONSTRAINT approval_workflow_cycles_pkey PRIMARY KEY (id);


--
-- Name: approval_workflow_events approval_workflow_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_events
    ADD CONSTRAINT approval_workflow_events_pkey PRIMARY KEY (id);


--
-- Name: approval_workflow_initiating_roles approval_workflow_initiating_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_initiating_roles
    ADD CONSTRAINT approval_workflow_initiating_roles_pkey PRIMARY KEY (id);


--
-- Name: approval_workflow_instances approval_workflow_instances_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_pkey PRIMARY KEY (id);


--
-- Name: approval_workflow_stages approval_workflow_stages_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_stages
    ADD CONSTRAINT approval_workflow_stages_pkey PRIMARY KEY (id);


--
-- Name: approval_workflow_versions approval_workflow_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_versions
    ADD CONSTRAINT approval_workflow_versions_pkey PRIMARY KEY (id);


--
-- Name: approval_workflows approval_workflows_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflows
    ADD CONSTRAINT approval_workflows_pkey PRIMARY KEY (id);


--
-- Name: archive_audit_events archive_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.archive_audit_events
    ADD CONSTRAINT archive_audit_events_pkey PRIMARY KEY (id);


--
-- Name: built_in_role_default_permissions built_in_role_default_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.built_in_role_default_permissions
    ADD CONSTRAINT built_in_role_default_permissions_pkey PRIMARY KEY (id);


--
-- Name: built_in_role_permission_policies built_in_role_permission_policies_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.built_in_role_permission_policies
    ADD CONSTRAINT built_in_role_permission_policies_pkey PRIMARY KEY (id);


--
-- Name: department_registration_links department_registration_links_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.department_registration_links
    ADD CONSTRAINT department_registration_links_pkey PRIMARY KEY (id);


--
-- Name: department_user_applications department_user_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.department_user_applications
    ADD CONSTRAINT department_user_applications_pkey PRIMARY KEY (id);


--
-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);


--
-- Name: driver_unavailabilities driver_unavailabilities_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.driver_unavailabilities
    ADD CONSTRAINT driver_unavailabilities_pkey PRIMARY KEY (id);


--
-- Name: drivers drivers_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_pkey PRIMARY KEY (id);


--
-- Name: email_verification_tokens email_verification_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_pkey PRIMARY KEY (id);


--
-- Name: energy_audit_events energy_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_audit_events
    ADD CONSTRAINT energy_audit_events_pkey PRIMARY KEY (id);


--
-- Name: energy_requests energy_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_requests
    ADD CONSTRAINT energy_requests_pkey PRIMARY KEY (id);


--
-- Name: energy_usage_records energy_usage_records_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_usage_records
    ADD CONSTRAINT energy_usage_records_pkey PRIMARY KEY (id);


--
-- Name: expenditure_report_delivery_attempts exp_rep_att_org_dist_num_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_delivery_attempts
    ADD CONSTRAINT exp_rep_att_org_dist_num_key UNIQUE (organization_id, distribution_id, attempt_number);


--
-- Name: expenditure_report_distributions exp_rep_dist_org_alert_idem_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT exp_rep_dist_org_alert_idem_key UNIQUE (organization_id, alert_idempotency_key);


--
-- Name: expenditure_report_distributions exp_rep_dist_org_report_recipient_channel_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT exp_rep_dist_org_report_recipient_channel_key UNIQUE (organization_id, report_id, recipient_user_id, channel);


--
-- Name: expenditure_report_revisions exp_rev_org_fuel_num_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT exp_rev_org_fuel_num_key UNIQUE (organization_id, fuel_purchase_report_id, revision_number);


--
-- Name: expenditure_report_revisions exp_rev_org_idem_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT exp_rev_org_idem_key UNIQUE (organization_id, idempotency_key);


--
-- Name: expenditure_report_revisions exp_rev_org_maint_num_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT exp_rev_org_maint_num_key UNIQUE (organization_id, maintenance_cost_report_id, revision_number);


--
-- Name: expenditure_verification_decisions exp_ver_dec_org_revision_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_decisions
    ADD CONSTRAINT exp_ver_dec_org_revision_key UNIQUE (organization_id, revision_id);


--
-- Name: expenditure_verification_reports exp_ver_reports_org_decision_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT exp_ver_reports_org_decision_key UNIQUE (organization_id, decision_id);


--
-- Name: expenditure_verification_reports exp_ver_reports_report_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT exp_ver_reports_report_number_key UNIQUE (report_number);


--
-- Name: expenditure_evidence expenditure_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_evidence
    ADD CONSTRAINT expenditure_evidence_pkey PRIMARY KEY (id);


--
-- Name: expenditure_report_delivery_attempts expenditure_report_delivery_attempts_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_delivery_attempts
    ADD CONSTRAINT expenditure_report_delivery_attempts_org_id_key UNIQUE (organization_id, id);


--
-- Name: expenditure_report_delivery_attempts expenditure_report_delivery_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_delivery_attempts
    ADD CONSTRAINT expenditure_report_delivery_attempts_pkey PRIMARY KEY (id);


--
-- Name: expenditure_report_distributions expenditure_report_distributions_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT expenditure_report_distributions_org_id_key UNIQUE (organization_id, id);


--
-- Name: expenditure_report_distributions expenditure_report_distributions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT expenditure_report_distributions_pkey PRIMARY KEY (id);


--
-- Name: expenditure_report_revisions expenditure_report_revisions_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT expenditure_report_revisions_org_id_key UNIQUE (organization_id, id);


--
-- Name: expenditure_report_revisions expenditure_report_revisions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT expenditure_report_revisions_pkey PRIMARY KEY (id);


--
-- Name: expenditure_verification_decisions expenditure_verification_decisions_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_decisions
    ADD CONSTRAINT expenditure_verification_decisions_org_id_key UNIQUE (organization_id, id);


--
-- Name: expenditure_verification_decisions expenditure_verification_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_decisions
    ADD CONSTRAINT expenditure_verification_decisions_pkey PRIMARY KEY (id);


--
-- Name: expenditure_verification_reports expenditure_verification_reports_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT expenditure_verification_reports_org_id_key UNIQUE (organization_id, id);


--
-- Name: expenditure_verification_reports expenditure_verification_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT expenditure_verification_reports_pkey PRIMARY KEY (id);


--
-- Name: fuel_prices fuel_prices_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_prices
    ADD CONSTRAINT fuel_prices_pkey PRIMARY KEY (id);


--
-- Name: fuel_purchase_reports fuel_purchase_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_purchase_reports
    ADD CONSTRAINT fuel_purchase_reports_pkey PRIMARY KEY (id);


--
-- Name: fuel_records fuel_records_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_records
    ADD CONSTRAINT fuel_records_pkey PRIMARY KEY (id);


--
-- Name: fuel_requests fuel_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_pkey PRIMARY KEY (id);


--
-- Name: geofence_events geofence_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_events
    ADD CONSTRAINT geofence_events_pkey PRIMARY KEY (id);


--
-- Name: geofence_vehicle_assignments geofence_vehicle_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_vehicle_assignments
    ADD CONSTRAINT geofence_vehicle_assignments_pkey PRIMARY KEY (id);


--
-- Name: geofence_vehicle_states geofence_vehicle_states_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_vehicle_states
    ADD CONSTRAINT geofence_vehicle_states_pkey PRIMARY KEY (id);


--
-- Name: geofences geofences_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofences
    ADD CONSTRAINT geofences_pkey PRIMARY KEY (id);


--
-- Name: gps_device_audit_events gps_device_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_device_audit_events
    ADD CONSTRAINT gps_device_audit_events_pkey PRIMARY KEY (id);


--
-- Name: gps_devices gps_devices_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_devices
    ADD CONSTRAINT gps_devices_pkey PRIMARY KEY (id);


--
-- Name: gps_locations gps_locations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_locations
    ADD CONSTRAINT gps_locations_pkey PRIMARY KEY (id);


--
-- Name: locations locations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_pkey PRIMARY KEY (id);


--
-- Name: maintenance_cost_report_parts maintenance_cost_report_parts_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_report_parts
    ADD CONSTRAINT maintenance_cost_report_parts_org_id_key UNIQUE (organization_id, id);


--
-- Name: maintenance_cost_report_parts maintenance_cost_report_parts_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_report_parts
    ADD CONSTRAINT maintenance_cost_report_parts_pkey PRIMARY KEY (id);


--
-- Name: maintenance_cost_reports maintenance_cost_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_reports
    ADD CONSTRAINT maintenance_cost_reports_pkey PRIMARY KEY (id);


--
-- Name: maintenance_execution_events maintenance_execution_events_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_execution_events
    ADD CONSTRAINT maintenance_execution_events_org_id_key UNIQUE (organization_id, id);


--
-- Name: maintenance_execution_events maintenance_execution_events_org_idem_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_execution_events
    ADD CONSTRAINT maintenance_execution_events_org_idem_key UNIQUE (organization_id, idempotency_key);


--
-- Name: maintenance_execution_events maintenance_execution_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_execution_events
    ADD CONSTRAINT maintenance_execution_events_pkey PRIMARY KEY (id);


--
-- Name: maintenance_records maintenance_records_organization_id_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_records
    ADD CONSTRAINT maintenance_records_organization_id_id_key UNIQUE (organization_id, id);


--
-- Name: maintenance_records maintenance_records_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_records
    ADD CONSTRAINT maintenance_records_pkey PRIMARY KEY (id);


--
-- Name: maintenance_requests maintenance_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_pkey PRIMARY KEY (id);


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_id_key UNIQUE (organization_id, id);


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_request_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_request_key UNIQUE (organization_id, maintenance_request_id);


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_sched_cycle_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_sched_cycle_key UNIQUE (organization_id, schedule_id, cycle_key);


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_pkey PRIMARY KEY (id);


--
-- Name: maintenance_schedules maintenance_schedules_organization_id_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedules
    ADD CONSTRAINT maintenance_schedules_organization_id_id_key UNIQUE (organization_id, id);


--
-- Name: maintenance_schedules maintenance_schedules_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedules
    ADD CONSTRAINT maintenance_schedules_pkey PRIMARY KEY (id);


--
-- Name: mobile_auth_sessions mobile_auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.mobile_auth_sessions
    ADD CONSTRAINT mobile_auth_sessions_pkey PRIMARY KEY (id);


--
-- Name: mobile_refresh_tokens mobile_refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.mobile_refresh_tokens
    ADD CONSTRAINT mobile_refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: operational_responsibility_configs operational_responsibility_configs_org_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.operational_responsibility_configs
    ADD CONSTRAINT operational_responsibility_configs_org_id_key UNIQUE (organization_id, id);


--
-- Name: operational_responsibility_configs operational_responsibility_configs_org_type_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.operational_responsibility_configs
    ADD CONSTRAINT operational_responsibility_configs_org_type_key UNIQUE (organization_id, responsibility_type);


--
-- Name: operational_responsibility_configs operational_responsibility_configs_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.operational_responsibility_configs
    ADD CONSTRAINT operational_responsibility_configs_pkey PRIMARY KEY (id);


--
-- Name: organization_applications organization_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_applications
    ADD CONSTRAINT organization_applications_pkey PRIMARY KEY (id);


--
-- Name: organization_invitations organization_invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_invitations
    ADD CONSTRAINT organization_invitations_pkey PRIMARY KEY (id);


--
-- Name: organization_locations organization_locations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_locations
    ADD CONSTRAINT organization_locations_pkey PRIMARY KEY (id);


--
-- Name: organization_monitoring_configs organization_monitoring_configs_organization_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_monitoring_configs
    ADD CONSTRAINT organization_monitoring_configs_organization_id_key UNIQUE (organization_id);


--
-- Name: organization_monitoring_configs organization_monitoring_configs_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_monitoring_configs
    ADD CONSTRAINT organization_monitoring_configs_pkey PRIMARY KEY (id);


--
-- Name: organization_roles organization_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_roles
    ADD CONSTRAINT organization_roles_pkey PRIMARY KEY (id);


--
-- Name: organization_status_history organization_status_history_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_status_history
    ADD CONSTRAINT organization_status_history_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: push_deliveries push_deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_deliveries
    ADD CONSTRAINT push_deliveries_pkey PRIMARY KEY (id);


--
-- Name: push_device_registrations push_device_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_device_registrations
    ADD CONSTRAINT push_device_registrations_pkey PRIMARY KEY (id);


--
-- Name: role_permission_audit_events role_permission_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_audit_events
    ADD CONSTRAINT role_permission_audit_events_pkey PRIMARY KEY (id);


--
-- Name: role_permission_overrides role_permission_overrides_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_overrides
    ADD CONSTRAINT role_permission_overrides_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (id);


--
-- Name: route_snapshots route_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.route_snapshots
    ADD CONSTRAINT route_snapshots_pkey PRIMARY KEY (id);


--
-- Name: smartphone_tracking_sessions smartphone_tracking_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.smartphone_tracking_sessions
    ADD CONSTRAINT smartphone_tracking_sessions_pkey PRIMARY KEY (id);


--
-- Name: transportation_requests transportation_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transportation_requests
    ADD CONSTRAINT transportation_requests_pkey PRIMARY KEY (id);


--
-- Name: trip_completion_report_revisions trip_completion_report_revisions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_report_revisions
    ADD CONSTRAINT trip_completion_report_revisions_pkey PRIMARY KEY (id);


--
-- Name: trip_completion_reports trip_completion_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_reports
    ADD CONSTRAINT trip_completion_reports_pkey PRIMARY KEY (id);


--
-- Name: trip_evidence trip_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_evidence
    ADD CONSTRAINT trip_evidence_pkey PRIMARY KEY (id);


--
-- Name: trip_interruption_reports trip_interruption_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_interruption_reports
    ADD CONSTRAINT trip_interruption_reports_pkey PRIMARY KEY (id);


--
-- Name: trip_status_history trip_status_history_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_status_history
    ADD CONSTRAINT trip_status_history_pkey PRIMARY KEY (id);


--
-- Name: trip_tracking_summaries trip_tracking_summaries_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_tracking_summaries
    ADD CONSTRAINT trip_tracking_summaries_pkey PRIMARY KEY (id);


--
-- Name: trips trips_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_pkey PRIMARY KEY (id);


--
-- Name: user_role_assignments user_role_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: vehicle_events vehicle_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_events
    ADD CONSTRAINT vehicle_events_pkey PRIMARY KEY (id);


--
-- Name: vehicle_tracking_states vehicle_tracking_states_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_tracking_states
    ADD CONSTRAINT vehicle_tracking_states_pkey PRIMARY KEY (id);


--
-- Name: vehicles vehicles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_pkey PRIMARY KEY (id);


--
-- Name: workflow_config_audit_events workflow_config_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.workflow_config_audit_events
    ADD CONSTRAINT workflow_config_audit_events_pkey PRIMARY KEY (id);


--
-- Name: _ExpenditureEvidenceFuelPurchaseReport_B_index; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX "_ExpenditureEvidenceFuelPurchaseReport_B_index" ON public."_ExpenditureEvidenceFuelPurchaseReport" USING btree ("B");


--
-- Name: _ExpenditureEvidenceMaintenanceCostReport_B_index; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX "_ExpenditureEvidenceMaintenanceCostReport_B_index" ON public."_ExpenditureEvidenceMaintenanceCostReport" USING btree ("B");


--
-- Name: alerts_organization_id_idempotency_key_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX alerts_organization_id_idempotency_key_key ON public.alerts USING btree (organization_id, idempotency_key);


--
-- Name: alerts_organization_id_occurred_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX alerts_organization_id_occurred_at_idx ON public.alerts USING btree (organization_id, occurred_at DESC);


--
-- Name: alerts_organization_id_recipient_user_id_read_at_occurred_a_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX alerts_organization_id_recipient_user_id_read_at_occurred_a_idx ON public.alerts USING btree (organization_id, recipient_user_id, read_at, occurred_at DESC);


--
-- Name: alerts_organization_id_severity_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX alerts_organization_id_severity_idx ON public.alerts USING btree (organization_id, severity);


--
-- Name: alerts_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX alerts_organization_id_status_idx ON public.alerts USING btree (organization_id, status);


--
-- Name: alerts_organization_id_vehicle_id_occurred_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX alerts_organization_id_vehicle_id_occurred_at_idx ON public.alerts USING btree (organization_id, vehicle_id, occurred_at DESC);


--
-- Name: approval_certificates_organization_id_domain_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_certificates_organization_id_domain_idx ON public.approval_certificates USING btree (organization_id, domain);


--
-- Name: approval_certificates_organization_id_issued_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_certificates_organization_id_issued_at_idx ON public.approval_certificates USING btree (organization_id, issued_at);


--
-- Name: approval_decisions_instance_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_decisions_instance_id_idx ON public.approval_decisions USING btree (instance_id);


--
-- Name: approval_decisions_organization_id_approver_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_decisions_organization_id_approver_id_idx ON public.approval_decisions USING btree (organization_id, approver_id);


--
-- Name: approval_decisions_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_decisions_organization_id_id_key ON public.approval_decisions USING btree (organization_id, id);


--
-- Name: approval_decisions_stage_instance_id_approver_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_decisions_stage_instance_id_approver_id_key ON public.approval_decisions USING btree (stage_instance_id, approver_id);


--
-- Name: approval_stage_approvers_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_stage_approvers_organization_id_id_key ON public.approval_stage_approvers USING btree (organization_id, id);


--
-- Name: approval_stage_approvers_organization_id_role_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_stage_approvers_organization_id_role_id_idx ON public.approval_stage_approvers USING btree (organization_id, role_id);


--
-- Name: approval_stage_approvers_organization_id_user_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_stage_approvers_organization_id_user_id_idx ON public.approval_stage_approvers USING btree (organization_id, user_id);


--
-- Name: approval_stage_approvers_stage_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_stage_approvers_stage_id_idx ON public.approval_stage_approvers USING btree (stage_id);


--
-- Name: approval_stage_approvers_stage_role_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_stage_approvers_stage_role_idx ON public.approval_stage_approvers USING btree (stage_id, role_id) WHERE (role_id IS NOT NULL);


--
-- Name: approval_stage_approvers_stage_user_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_stage_approvers_stage_user_idx ON public.approval_stage_approvers USING btree (stage_id, user_id) WHERE (user_id IS NOT NULL);


--
-- Name: approval_stage_instances_cycle_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_stage_instances_cycle_id_idx ON public.approval_stage_instances USING btree (cycle_id);


--
-- Name: approval_stage_instances_instance_id_cycle_number_stage_id__key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_stage_instances_instance_id_cycle_number_stage_id__key ON public.approval_stage_instances USING btree (instance_id, cycle_number, stage_id, iteration);


--
-- Name: approval_stage_instances_instance_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_stage_instances_instance_id_status_idx ON public.approval_stage_instances USING btree (instance_id, status);


--
-- Name: approval_stage_instances_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_stage_instances_organization_id_id_key ON public.approval_stage_instances USING btree (organization_id, id);


--
-- Name: approval_stage_instances_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_stage_instances_organization_id_status_idx ON public.approval_stage_instances USING btree (organization_id, status);


--
-- Name: approval_workflow_cycles_instance_id_cycle_number_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_cycles_instance_id_cycle_number_key ON public.approval_workflow_cycles USING btree (instance_id, cycle_number);


--
-- Name: approval_workflow_cycles_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_cycles_organization_id_id_key ON public.approval_workflow_cycles USING btree (organization_id, id);


--
-- Name: approval_workflow_cycles_organization_id_instance_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_cycles_organization_id_instance_id_idx ON public.approval_workflow_cycles USING btree (organization_id, instance_id);


--
-- Name: approval_workflow_events_actor_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_events_actor_id_idx ON public.approval_workflow_events USING btree (actor_id);


--
-- Name: approval_workflow_events_instance_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_events_instance_id_created_at_idx ON public.approval_workflow_events USING btree (instance_id, created_at);


--
-- Name: approval_workflow_events_organization_id_event_type_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_events_organization_id_event_type_idx ON public.approval_workflow_events USING btree (organization_id, event_type);


--
-- Name: approval_workflow_events_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_events_organization_id_id_key ON public.approval_workflow_events USING btree (organization_id, id);


--
-- Name: approval_workflow_initiating_roles_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_initiating_roles_organization_id_id_key ON public.approval_workflow_initiating_roles USING btree (organization_id, id);


--
-- Name: approval_workflow_initiating_roles_organization_id_role_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_initiating_roles_organization_id_role_id_idx ON public.approval_workflow_initiating_roles USING btree (organization_id, role_id);


--
-- Name: approval_workflow_initiating_roles_version_id_role_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_initiating_roles_version_id_role_id_key ON public.approval_workflow_initiating_roles USING btree (version_id, role_id);


--
-- Name: approval_workflow_instances_organization_id_category_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_instances_organization_id_category_idx ON public.approval_workflow_instances USING btree (organization_id, category);


--
-- Name: approval_workflow_instances_organization_id_entity_type_ent_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_instances_organization_id_entity_type_ent_key ON public.approval_workflow_instances USING btree (organization_id, entity_type, entity_id);


--
-- Name: approval_workflow_instances_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_instances_organization_id_id_key ON public.approval_workflow_instances USING btree (organization_id, id);


--
-- Name: approval_workflow_instances_organization_id_requester_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_instances_organization_id_requester_id_idx ON public.approval_workflow_instances USING btree (organization_id, requester_id);


--
-- Name: approval_workflow_instances_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_instances_organization_id_status_idx ON public.approval_workflow_instances USING btree (organization_id, status);


--
-- Name: approval_workflow_instances_workflow_version_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_instances_workflow_version_id_idx ON public.approval_workflow_instances USING btree (workflow_version_id);


--
-- Name: approval_workflow_stages_organization_id_deleted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_stages_organization_id_deleted_at_idx ON public.approval_workflow_stages USING btree (organization_id, deleted_at);


--
-- Name: approval_workflow_stages_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_stages_organization_id_id_key ON public.approval_workflow_stages USING btree (organization_id, id);


--
-- Name: approval_workflow_stages_organization_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_stages_organization_id_idx ON public.approval_workflow_stages USING btree (organization_id);


--
-- Name: approval_workflow_stages_version_id_deleted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_stages_version_id_deleted_at_idx ON public.approval_workflow_stages USING btree (version_id, deleted_at);


--
-- Name: approval_workflow_stages_version_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_stages_version_id_idx ON public.approval_workflow_stages USING btree (version_id);


--
-- Name: approval_workflow_stages_version_order_active_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_stages_version_order_active_key ON public.approval_workflow_stages USING btree (version_id, stage_order) WHERE (deleted_at IS NULL);


--
-- Name: approval_workflow_versions_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_versions_organization_id_id_key ON public.approval_workflow_versions USING btree (organization_id, id);


--
-- Name: approval_workflow_versions_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_versions_organization_id_status_idx ON public.approval_workflow_versions USING btree (organization_id, status);


--
-- Name: approval_workflow_versions_workflow_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_versions_workflow_id_id_key ON public.approval_workflow_versions USING btree (workflow_id, id);


--
-- Name: approval_workflow_versions_workflow_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflow_versions_workflow_id_status_idx ON public.approval_workflow_versions USING btree (workflow_id, status);


--
-- Name: approval_workflow_versions_workflow_id_version_number_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflow_versions_workflow_id_version_number_key ON public.approval_workflow_versions USING btree (workflow_id, version_number);


--
-- Name: approval_workflows_current_version_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflows_current_version_id_idx ON public.approval_workflows USING btree (current_version_id);


--
-- Name: approval_workflows_id_current_version_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflows_id_current_version_id_key ON public.approval_workflows USING btree (id, current_version_id);


--
-- Name: approval_workflows_organization_id_category_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflows_organization_id_category_idx ON public.approval_workflows USING btree (organization_id, category);


--
-- Name: approval_workflows_organization_id_deleted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflows_organization_id_deleted_at_idx ON public.approval_workflows USING btree (organization_id, deleted_at);


--
-- Name: approval_workflows_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX approval_workflows_organization_id_id_key ON public.approval_workflows USING btree (organization_id, id);


--
-- Name: approval_workflows_organization_id_ownership_type_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflows_organization_id_ownership_type_idx ON public.approval_workflows USING btree (organization_id, ownership_type);


--
-- Name: approval_workflows_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflows_organization_id_status_idx ON public.approval_workflows USING btree (organization_id, status);


--
-- Name: approval_workflows_organization_id_workflow_type_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX approval_workflows_organization_id_workflow_type_idx ON public.approval_workflows USING btree (organization_id, workflow_type);


--
-- Name: archive_audit_events_actor_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX archive_audit_events_actor_id_idx ON public.archive_audit_events USING btree (actor_id);


--
-- Name: archive_audit_events_organization_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX archive_audit_events_organization_id_created_at_idx ON public.archive_audit_events USING btree (organization_id, created_at);


--
-- Name: archive_audit_events_organization_id_entity_type_entity_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX archive_audit_events_organization_id_entity_type_entity_id_idx ON public.archive_audit_events USING btree (organization_id, entity_type, entity_id);


--
-- Name: built_in_role_default_permissions_permission_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX built_in_role_default_permissions_permission_id_idx ON public.built_in_role_default_permissions USING btree (permission_id);


--
-- Name: built_in_role_default_permissions_role_slug_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX built_in_role_default_permissions_role_slug_idx ON public.built_in_role_default_permissions USING btree (role_slug);


--
-- Name: built_in_role_default_permissions_role_slug_permission_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX built_in_role_default_permissions_role_slug_permission_id_key ON public.built_in_role_default_permissions USING btree (role_slug, permission_id);


--
-- Name: built_in_role_permission_policies_permission_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX built_in_role_permission_policies_permission_id_idx ON public.built_in_role_permission_policies USING btree (permission_id);


--
-- Name: built_in_role_permission_policies_role_slug_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX built_in_role_permission_policies_role_slug_idx ON public.built_in_role_permission_policies USING btree (role_slug);


--
-- Name: built_in_role_permission_policies_role_slug_permission_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX built_in_role_permission_policies_role_slug_permission_id_key ON public.built_in_role_permission_policies USING btree (role_slug, permission_id);


--
-- Name: department_registration_links_created_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX department_registration_links_created_by_id_idx ON public.department_registration_links USING btree (created_by_id);


--
-- Name: department_registration_links_one_unrevoked_per_org; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX department_registration_links_one_unrevoked_per_org ON public.department_registration_links USING btree (organization_id) WHERE (revoked_at IS NULL);


--
-- Name: department_registration_links_organization_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX department_registration_links_organization_id_created_at_idx ON public.department_registration_links USING btree (organization_id, created_at);


--
-- Name: department_registration_links_token_hash_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX department_registration_links_token_hash_key ON public.department_registration_links USING btree (token_hash);


--
-- Name: department_user_applications_organization_id_created_user_i_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX department_user_applications_organization_id_created_user_i_key ON public.department_user_applications USING btree (organization_id, created_user_id);


--
-- Name: department_user_applications_organization_id_department_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX department_user_applications_organization_id_department_id_idx ON public.department_user_applications USING btree (organization_id, department_id);


--
-- Name: department_user_applications_organization_id_email_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX department_user_applications_organization_id_email_idx ON public.department_user_applications USING btree (organization_id, email);


--
-- Name: department_user_applications_organization_id_status_submitt_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX department_user_applications_organization_id_status_submitt_idx ON public.department_user_applications USING btree (organization_id, status, submitted_at);


--
-- Name: department_user_applications_reviewed_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX department_user_applications_reviewed_by_id_idx ON public.department_user_applications USING btree (reviewed_by_id);


--
-- Name: departments_organization_id_deleted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX departments_organization_id_deleted_at_idx ON public.departments USING btree (organization_id, deleted_at);


--
-- Name: departments_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX departments_organization_id_id_key ON public.departments USING btree (organization_id, id);


--
-- Name: departments_organization_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX departments_organization_id_idx ON public.departments USING btree (organization_id);


--
-- Name: driver_unavailabilities_created_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX driver_unavailabilities_created_by_id_idx ON public.driver_unavailabilities USING btree (created_by_id);


--
-- Name: driver_unavailabilities_organization_id_driver_id_deleted_a_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX driver_unavailabilities_organization_id_driver_id_deleted_a_idx ON public.driver_unavailabilities USING btree (organization_id, driver_id, deleted_at);


--
-- Name: driver_unavailabilities_organization_id_driver_id_start_at__idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX driver_unavailabilities_organization_id_driver_id_start_at__idx ON public.driver_unavailabilities USING btree (organization_id, driver_id, start_at, end_at);


--
-- Name: driver_unavailabilities_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX driver_unavailabilities_organization_id_id_key ON public.driver_unavailabilities USING btree (organization_id, id);


--
-- Name: drivers_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX drivers_organization_id_id_key ON public.drivers USING btree (organization_id, id);


--
-- Name: drivers_organization_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX drivers_organization_id_idx ON public.drivers USING btree (organization_id);


--
-- Name: drivers_organization_id_preferred_vehicle_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX drivers_organization_id_preferred_vehicle_id_idx ON public.drivers USING btree (organization_id, preferred_vehicle_id);


--
-- Name: drivers_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX drivers_organization_id_status_idx ON public.drivers USING btree (organization_id, status);


--
-- Name: drivers_organization_id_user_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX drivers_organization_id_user_id_key ON public.drivers USING btree (organization_id, user_id);


--
-- Name: email_verification_tokens_token_hash_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX email_verification_tokens_token_hash_key ON public.email_verification_tokens USING btree (token_hash);


--
-- Name: email_verification_tokens_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX email_verification_tokens_user_id_created_at_idx ON public.email_verification_tokens USING btree (user_id, created_at);


--
-- Name: energy_audit_events_organization_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_audit_events_organization_id_created_at_idx ON public.energy_audit_events USING btree (organization_id, created_at DESC);


--
-- Name: energy_audit_events_organization_id_energy_request_id_creat_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_audit_events_organization_id_energy_request_id_creat_idx ON public.energy_audit_events USING btree (organization_id, energy_request_id, created_at DESC);


--
-- Name: energy_audit_events_organization_id_usage_record_id_created_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_audit_events_organization_id_usage_record_id_created_idx ON public.energy_audit_events USING btree (organization_id, usage_record_id, created_at DESC);


--
-- Name: energy_requests_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX energy_requests_organization_id_id_key ON public.energy_requests USING btree (organization_id, id);


--
-- Name: energy_requests_organization_id_idempotency_key_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX energy_requests_organization_id_idempotency_key_key ON public.energy_requests USING btree (organization_id, idempotency_key);


--
-- Name: energy_requests_organization_id_requested_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_requests_organization_id_requested_by_id_idx ON public.energy_requests USING btree (organization_id, requested_by_id);


--
-- Name: energy_requests_organization_id_status_request_date_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_requests_organization_id_status_request_date_idx ON public.energy_requests USING btree (organization_id, status, request_date DESC);


--
-- Name: energy_requests_organization_id_vehicle_id_request_date_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_requests_organization_id_vehicle_id_request_date_idx ON public.energy_requests USING btree (organization_id, vehicle_id, request_date DESC);


--
-- Name: energy_usage_records_one_active_per_request_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX energy_usage_records_one_active_per_request_uidx ON public.energy_usage_records USING btree (organization_id, energy_request_id) WHERE ((energy_request_id IS NOT NULL) AND (deleted_at IS NULL));


--
-- Name: energy_usage_records_organization_id_energy_category_transa_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_usage_records_organization_id_energy_category_transa_idx ON public.energy_usage_records USING btree (organization_id, energy_category, transaction_date DESC);


--
-- Name: energy_usage_records_organization_id_energy_request_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_usage_records_organization_id_energy_request_id_idx ON public.energy_usage_records USING btree (organization_id, energy_request_id);


--
-- Name: energy_usage_records_organization_id_energy_type_transactio_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_usage_records_organization_id_energy_type_transactio_idx ON public.energy_usage_records USING btree (organization_id, energy_type, transaction_date DESC);


--
-- Name: energy_usage_records_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX energy_usage_records_organization_id_id_key ON public.energy_usage_records USING btree (organization_id, id);


--
-- Name: energy_usage_records_organization_id_idempotency_key_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX energy_usage_records_organization_id_idempotency_key_key ON public.energy_usage_records USING btree (organization_id, idempotency_key);


--
-- Name: energy_usage_records_organization_id_transaction_date_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_usage_records_organization_id_transaction_date_idx ON public.energy_usage_records USING btree (organization_id, transaction_date DESC);


--
-- Name: energy_usage_records_organization_id_vehicle_id_transaction_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX energy_usage_records_organization_id_vehicle_id_transaction_idx ON public.energy_usage_records USING btree (organization_id, vehicle_id, transaction_date DESC);


--
-- Name: expenditure_evidence_organization_id_entity_type_entity_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_evidence_organization_id_entity_type_entity_id_idx ON public.expenditure_evidence USING btree (organization_id, entity_type, entity_id);


--
-- Name: expenditure_evidence_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX expenditure_evidence_organization_id_id_key ON public.expenditure_evidence USING btree (organization_id, id);


--
-- Name: expenditure_evidence_organization_id_revision_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_evidence_organization_id_revision_id_idx ON public.expenditure_evidence USING btree (organization_id, revision_id);


--
-- Name: expenditure_evidence_organization_id_uploaded_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_evidence_organization_id_uploaded_by_id_idx ON public.expenditure_evidence USING btree (organization_id, uploaded_by_id);


--
-- Name: expenditure_report_delivery_attempts_organization_id_attempted_; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_report_delivery_attempts_organization_id_attempted_ ON public.expenditure_report_delivery_attempts USING btree (organization_id, attempted_at);


--
-- Name: expenditure_report_delivery_attempts_organization_id_distributi; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_report_delivery_attempts_organization_id_distributi ON public.expenditure_report_delivery_attempts USING btree (organization_id, distribution_id);


--
-- Name: expenditure_report_distributions_organization_id_report_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_report_distributions_organization_id_report_id_idx ON public.expenditure_report_distributions USING btree (organization_id, report_id);


--
-- Name: expenditure_report_distributions_organization_id_status_next_re; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_report_distributions_organization_id_status_next_re ON public.expenditure_report_distributions USING btree (organization_id, status, next_retry_at);


--
-- Name: expenditure_report_distributions_status_lease_until_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_report_distributions_status_lease_until_idx ON public.expenditure_report_distributions USING btree (status, lease_until);


--
-- Name: expenditure_report_revisions_organization_id_domain_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_report_revisions_organization_id_domain_idx ON public.expenditure_report_revisions USING btree (organization_id, domain);


--
-- Name: expenditure_report_revisions_organization_id_submitted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_report_revisions_organization_id_submitted_at_idx ON public.expenditure_report_revisions USING btree (organization_id, submitted_at);


--
-- Name: expenditure_verification_decisions_organization_id_decided_at_i; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_verification_decisions_organization_id_decided_at_i ON public.expenditure_verification_decisions USING btree (organization_id, decided_at);


--
-- Name: expenditure_verification_reports_organization_id_domain_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_verification_reports_organization_id_domain_idx ON public.expenditure_verification_reports USING btree (organization_id, domain);


--
-- Name: expenditure_verification_reports_organization_id_generated_at_i; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_verification_reports_organization_id_generated_at_i ON public.expenditure_verification_reports USING btree (organization_id, generated_at);


--
-- Name: expenditure_verification_reports_organization_id_revision_id_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX expenditure_verification_reports_organization_id_revision_id_id ON public.expenditure_verification_reports USING btree (organization_id, revision_id);


--
-- Name: fuel_prices_organization_id_effective_from_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_prices_organization_id_effective_from_idx ON public.fuel_prices USING btree (organization_id, effective_from);


--
-- Name: fuel_prices_organization_id_fuel_type_is_current_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_prices_organization_id_fuel_type_is_current_idx ON public.fuel_prices USING btree (organization_id, fuel_type, is_current);


--
-- Name: fuel_prices_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX fuel_prices_organization_id_id_key ON public.fuel_prices USING btree (organization_id, id);


--
-- Name: fuel_purchase_reports_organization_id_fuel_record_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX fuel_purchase_reports_organization_id_fuel_record_id_key ON public.fuel_purchase_reports USING btree (organization_id, fuel_record_id);


--
-- Name: fuel_purchase_reports_organization_id_fuel_request_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_purchase_reports_organization_id_fuel_request_id_idx ON public.fuel_purchase_reports USING btree (organization_id, fuel_request_id);


--
-- Name: fuel_purchase_reports_organization_id_fuel_request_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX fuel_purchase_reports_organization_id_fuel_request_id_key ON public.fuel_purchase_reports USING btree (organization_id, fuel_request_id);


--
-- Name: fuel_purchase_reports_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX fuel_purchase_reports_organization_id_id_key ON public.fuel_purchase_reports USING btree (organization_id, id);


--
-- Name: fuel_purchase_reports_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_purchase_reports_organization_id_status_idx ON public.fuel_purchase_reports USING btree (organization_id, status);


--
-- Name: fuel_purchase_reports_organization_id_submitted_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_purchase_reports_organization_id_submitted_by_id_idx ON public.fuel_purchase_reports USING btree (organization_id, submitted_by_id);


--
-- Name: fuel_purchase_reports_organization_id_verification_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_purchase_reports_organization_id_verification_status_idx ON public.fuel_purchase_reports USING btree (organization_id, verification_status);


--
-- Name: fuel_records_organization_id_fuel_type_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_records_organization_id_fuel_type_idx ON public.fuel_records USING btree (organization_id, fuel_type);


--
-- Name: fuel_records_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX fuel_records_organization_id_id_key ON public.fuel_records USING btree (organization_id, id);


--
-- Name: fuel_records_organization_id_recorded_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_records_organization_id_recorded_by_id_idx ON public.fuel_records USING btree (organization_id, recorded_by_id);


--
-- Name: fuel_records_organization_id_vehicle_id_transaction_date_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_records_organization_id_vehicle_id_transaction_date_idx ON public.fuel_records USING btree (organization_id, vehicle_id, transaction_date DESC);


--
-- Name: fuel_requests_idempotency_key_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX fuel_requests_idempotency_key_key ON public.fuel_requests USING btree (idempotency_key);


--
-- Name: fuel_requests_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX fuel_requests_organization_id_id_key ON public.fuel_requests USING btree (organization_id, id);


--
-- Name: fuel_requests_organization_id_requested_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_requests_organization_id_requested_by_id_idx ON public.fuel_requests USING btree (organization_id, requested_by_id);


--
-- Name: fuel_requests_organization_id_trip_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_requests_organization_id_trip_id_idx ON public.fuel_requests USING btree (organization_id, trip_id);


--
-- Name: fuel_requests_organization_id_vehicle_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_requests_organization_id_vehicle_id_status_idx ON public.fuel_requests USING btree (organization_id, vehicle_id, status);


--
-- Name: fuel_requests_purchase_action_by_user_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX fuel_requests_purchase_action_by_user_id_idx ON public.fuel_requests USING btree (purchase_action_by_user_id);


--
-- Name: geofence_events_organization_id_geofence_id_occurred_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX geofence_events_organization_id_geofence_id_occurred_at_idx ON public.geofence_events USING btree (organization_id, geofence_id, occurred_at DESC);


--
-- Name: geofence_events_organization_id_idempotency_key_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX geofence_events_organization_id_idempotency_key_key ON public.geofence_events USING btree (organization_id, idempotency_key);


--
-- Name: geofence_events_organization_id_occurred_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX geofence_events_organization_id_occurred_at_idx ON public.geofence_events USING btree (organization_id, occurred_at DESC);


--
-- Name: geofence_events_organization_id_vehicle_id_occurred_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX geofence_events_organization_id_vehicle_id_occurred_at_idx ON public.geofence_events USING btree (organization_id, vehicle_id, occurred_at DESC);


--
-- Name: geofence_vehicle_assignments_organization_id_geofence_id_ve_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX geofence_vehicle_assignments_organization_id_geofence_id_ve_key ON public.geofence_vehicle_assignments USING btree (organization_id, geofence_id, vehicle_id);


--
-- Name: geofence_vehicle_assignments_organization_id_vehicle_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX geofence_vehicle_assignments_organization_id_vehicle_id_idx ON public.geofence_vehicle_assignments USING btree (organization_id, vehicle_id);


--
-- Name: geofence_vehicle_states_organization_id_geofence_id_positio_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX geofence_vehicle_states_organization_id_geofence_id_positio_idx ON public.geofence_vehicle_states USING btree (organization_id, geofence_id, position_status);


--
-- Name: geofence_vehicle_states_organization_id_geofence_id_vehicle_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX geofence_vehicle_states_organization_id_geofence_id_vehicle_key ON public.geofence_vehicle_states USING btree (organization_id, geofence_id, vehicle_id);


--
-- Name: geofence_vehicle_states_organization_id_vehicle_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX geofence_vehicle_states_organization_id_vehicle_id_idx ON public.geofence_vehicle_states USING btree (organization_id, vehicle_id);


--
-- Name: geofences_organization_id_deleted_at_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX geofences_organization_id_deleted_at_status_idx ON public.geofences USING btree (organization_id, deleted_at, status);


--
-- Name: geofences_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX geofences_organization_id_id_key ON public.geofences USING btree (organization_id, id);


--
-- Name: geofences_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX geofences_organization_id_status_idx ON public.geofences USING btree (organization_id, status);


--
-- Name: gps_device_audit_events_organization_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_device_audit_events_organization_id_created_at_idx ON public.gps_device_audit_events USING btree (organization_id, created_at DESC);


--
-- Name: gps_device_audit_events_organization_id_gps_device_id_creat_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_device_audit_events_organization_id_gps_device_id_creat_idx ON public.gps_device_audit_events USING btree (organization_id, gps_device_id, created_at DESC);


--
-- Name: gps_device_audit_events_organization_id_vehicle_id_created__idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_device_audit_events_organization_id_vehicle_id_created__idx ON public.gps_device_audit_events USING btree (organization_id, vehicle_id, created_at DESC);


--
-- Name: gps_devices_auth_token_hash_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX gps_devices_auth_token_hash_uidx ON public.gps_devices USING btree (auth_token_hash) WHERE ((auth_token_hash IS NOT NULL) AND (deleted_at IS NULL));


--
-- Name: gps_devices_one_primary_per_vehicle_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX gps_devices_one_primary_per_vehicle_uidx ON public.gps_devices USING btree (organization_id, vehicle_id) WHERE ((is_primary = true) AND (deleted_at IS NULL) AND (vehicle_id IS NOT NULL));


--
-- Name: gps_devices_org_identifier_active_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX gps_devices_org_identifier_active_uidx ON public.gps_devices USING btree (organization_id, lower((device_identifier)::text)) WHERE (deleted_at IS NULL);


--
-- Name: gps_devices_organization_id_deleted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_devices_organization_id_deleted_at_idx ON public.gps_devices USING btree (organization_id, deleted_at);


--
-- Name: gps_devices_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX gps_devices_organization_id_id_key ON public.gps_devices USING btree (organization_id, id);


--
-- Name: gps_devices_organization_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_devices_organization_id_idx ON public.gps_devices USING btree (organization_id);


--
-- Name: gps_devices_organization_id_vehicle_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_devices_organization_id_vehicle_id_idx ON public.gps_devices USING btree (organization_id, vehicle_id);


--
-- Name: gps_locations_device_idempotency_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX gps_locations_device_idempotency_uidx ON public.gps_locations USING btree (organization_id, gps_device_id, idempotency_key) WHERE ((gps_device_id IS NOT NULL) AND (idempotency_key IS NOT NULL));


--
-- Name: gps_locations_device_recorded_at_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX gps_locations_device_recorded_at_uidx ON public.gps_locations USING btree (organization_id, gps_device_id, recorded_at) WHERE (gps_device_id IS NOT NULL);


--
-- Name: gps_locations_organization_id_gps_device_id_recorded_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_locations_organization_id_gps_device_id_recorded_at_idx ON public.gps_locations USING btree (organization_id, gps_device_id, recorded_at DESC);


--
-- Name: gps_locations_organization_id_recorded_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_locations_organization_id_recorded_at_idx ON public.gps_locations USING btree (organization_id, recorded_at DESC);


--
-- Name: gps_locations_organization_id_tracking_session_id_recorded__idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_locations_organization_id_tracking_session_id_recorded__idx ON public.gps_locations USING btree (organization_id, tracking_session_id, recorded_at DESC);


--
-- Name: gps_locations_organization_id_trip_id_recorded_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_locations_organization_id_trip_id_recorded_at_idx ON public.gps_locations USING btree (organization_id, trip_id, recorded_at);


--
-- Name: gps_locations_organization_id_vehicle_id_recorded_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_locations_organization_id_vehicle_id_recorded_at_idx ON public.gps_locations USING btree (organization_id, vehicle_id, recorded_at DESC);


--
-- Name: gps_locations_received_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX gps_locations_received_at_idx ON public.gps_locations USING btree (received_at);


--
-- Name: gps_locations_session_idempotency_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX gps_locations_session_idempotency_uidx ON public.gps_locations USING btree (organization_id, tracking_session_id, idempotency_key) WHERE ((tracking_session_id IS NOT NULL) AND (idempotency_key IS NOT NULL));


--
-- Name: gps_locations_session_recorded_at_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX gps_locations_session_recorded_at_uidx ON public.gps_locations USING btree (organization_id, tracking_session_id, recorded_at) WHERE (tracking_session_id IS NOT NULL);


--
-- Name: idx_monitoring_configs_org; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_monitoring_configs_org ON public.organization_monitoring_configs USING btree (organization_id);


--
-- Name: idx_vehicle_events_active_dedup; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_vehicle_events_active_dedup ON public.vehicle_events USING btree (organization_id, vehicle_id, event_type, status) WHERE (status = 'ACTIVE'::public."VehicleEventStatus");


--
-- Name: idx_vehicle_events_org_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX idx_vehicle_events_org_id ON public.vehicle_events USING btree (organization_id, id);


--
-- Name: idx_vehicle_events_status_detected; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_vehicle_events_status_detected ON public.vehicle_events USING btree (status, detected_at DESC);


--
-- Name: idx_vehicle_events_trip; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_vehicle_events_trip ON public.vehicle_events USING btree (organization_id, trip_id) WHERE (trip_id IS NOT NULL);


--
-- Name: idx_vehicle_events_type_status; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_vehicle_events_type_status ON public.vehicle_events USING btree (organization_id, event_type, status);


--
-- Name: idx_vehicle_events_vehicle_started; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_vehicle_events_vehicle_started ON public.vehicle_events USING btree (organization_id, vehicle_id, started_at DESC);


--
-- Name: locations_country_code_is_active_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX locations_country_code_is_active_idx ON public.locations USING btree (country_code, is_active);


--
-- Name: locations_name_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX locations_name_idx ON public.locations USING btree (name);


--
-- Name: locations_organization_id_location_type_is_active_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX locations_organization_id_location_type_is_active_idx ON public.locations USING btree (organization_id, location_type, is_active);


--
-- Name: locations_region_zone_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX locations_region_zone_idx ON public.locations USING btree (region, zone);


--
-- Name: maintenance_cost_report_parts_organization_id_revision_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_cost_report_parts_organization_id_revision_id_idx ON public.maintenance_cost_report_parts USING btree (organization_id, revision_id);


--
-- Name: maintenance_cost_reports_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX maintenance_cost_reports_organization_id_id_key ON public.maintenance_cost_reports USING btree (organization_id, id);


--
-- Name: maintenance_cost_reports_organization_id_maintenance_reques_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_cost_reports_organization_id_maintenance_reques_idx ON public.maintenance_cost_reports USING btree (organization_id, maintenance_request_id);


--
-- Name: maintenance_cost_reports_organization_id_maintenance_reques_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX maintenance_cost_reports_organization_id_maintenance_reques_key ON public.maintenance_cost_reports USING btree (organization_id, maintenance_request_id);


--
-- Name: maintenance_cost_reports_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_cost_reports_organization_id_status_idx ON public.maintenance_cost_reports USING btree (organization_id, status);


--
-- Name: maintenance_cost_reports_organization_id_submitted_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_cost_reports_organization_id_submitted_by_id_idx ON public.maintenance_cost_reports USING btree (organization_id, submitted_by_id);


--
-- Name: maintenance_cost_reports_organization_id_verification_statu_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_cost_reports_organization_id_verification_statu_idx ON public.maintenance_cost_reports USING btree (organization_id, verification_status);


--
-- Name: maintenance_execution_events_org_occurrence_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_execution_events_org_occurrence_idx ON public.maintenance_execution_events USING btree (organization_id, occurrence_id);


--
-- Name: maintenance_execution_events_org_req_created_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_execution_events_org_req_created_idx ON public.maintenance_execution_events USING btree (organization_id, maintenance_request_id, created_at);


--
-- Name: maintenance_execution_events_org_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_execution_events_org_status_idx ON public.maintenance_execution_events USING btree (organization_id, confirmation_status);


--
-- Name: maintenance_records_organization_id_vehicle_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_records_organization_id_vehicle_id_idx ON public.maintenance_records USING btree (organization_id, vehicle_id);


--
-- Name: maintenance_records_organization_id_vehicle_id_maintenance__idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_records_organization_id_vehicle_id_maintenance__idx ON public.maintenance_records USING btree (organization_id, vehicle_id, maintenance_date DESC);


--
-- Name: maintenance_requests_idempotency_key_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX maintenance_requests_idempotency_key_key ON public.maintenance_requests USING btree (idempotency_key);


--
-- Name: maintenance_requests_organization_id_beneficiary_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_requests_organization_id_beneficiary_id_idx ON public.maintenance_requests USING btree (organization_id, beneficiary_id);


--
-- Name: maintenance_requests_organization_id_driver_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_requests_organization_id_driver_id_idx ON public.maintenance_requests USING btree (organization_id, driver_id);


--
-- Name: maintenance_requests_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX maintenance_requests_organization_id_id_key ON public.maintenance_requests USING btree (organization_id, id);


--
-- Name: maintenance_requests_organization_id_maintenance_type_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_requests_organization_id_maintenance_type_idx ON public.maintenance_requests USING btree (organization_id, maintenance_type);


--
-- Name: maintenance_requests_organization_id_requested_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_requests_organization_id_requested_by_id_idx ON public.maintenance_requests USING btree (organization_id, requested_by_id);


--
-- Name: maintenance_requests_organization_id_vehicle_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_requests_organization_id_vehicle_id_status_idx ON public.maintenance_requests USING btree (organization_id, vehicle_id, status);


--
-- Name: maintenance_schedule_occurrences_org_resolved_driver_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_schedule_occurrences_org_resolved_driver_idx ON public.maintenance_schedule_occurrences USING btree (organization_id, resolved_driver_id);


--
-- Name: maintenance_schedule_occurrences_org_work_order_number_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX maintenance_schedule_occurrences_org_work_order_number_key ON public.maintenance_schedule_occurrences USING btree (organization_id, work_order_number);


--
-- Name: maintenance_schedule_occurrences_organization_id_schedule_id_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_schedule_occurrences_organization_id_schedule_id_id ON public.maintenance_schedule_occurrences USING btree (organization_id, schedule_id);


--
-- Name: maintenance_schedule_occurrences_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_schedule_occurrences_organization_id_status_idx ON public.maintenance_schedule_occurrences USING btree (organization_id, status);


--
-- Name: maintenance_schedule_occurrences_organization_id_vehicle_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_schedule_occurrences_organization_id_vehicle_id_idx ON public.maintenance_schedule_occurrences USING btree (organization_id, vehicle_id);


--
-- Name: maintenance_schedules_organization_id_driver_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_schedules_organization_id_driver_id_idx ON public.maintenance_schedules USING btree (organization_id, driver_id);


--
-- Name: maintenance_schedules_organization_id_next_service_date_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_schedules_organization_id_next_service_date_idx ON public.maintenance_schedules USING btree (organization_id, next_service_date);


--
-- Name: maintenance_schedules_organization_id_next_service_odometer_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_schedules_organization_id_next_service_odometer_idx ON public.maintenance_schedules USING btree (organization_id, next_service_odometer);


--
-- Name: maintenance_schedules_organization_id_vehicle_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX maintenance_schedules_organization_id_vehicle_id_idx ON public.maintenance_schedules USING btree (organization_id, vehicle_id);


--
-- Name: mobile_auth_sessions_device_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX mobile_auth_sessions_device_id_idx ON public.mobile_auth_sessions USING btree (device_id);


--
-- Name: mobile_auth_sessions_device_id_user_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX mobile_auth_sessions_device_id_user_id_key ON public.mobile_auth_sessions USING btree (device_id, user_id);


--
-- Name: mobile_auth_sessions_expires_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX mobile_auth_sessions_expires_at_idx ON public.mobile_auth_sessions USING btree (expires_at);


--
-- Name: mobile_auth_sessions_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX mobile_auth_sessions_organization_id_id_key ON public.mobile_auth_sessions USING btree (organization_id, id);


--
-- Name: mobile_auth_sessions_organization_id_user_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX mobile_auth_sessions_organization_id_user_id_idx ON public.mobile_auth_sessions USING btree (organization_id, user_id);


--
-- Name: mobile_refresh_tokens_expires_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX mobile_refresh_tokens_expires_at_idx ON public.mobile_refresh_tokens USING btree (expires_at);


--
-- Name: mobile_refresh_tokens_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX mobile_refresh_tokens_organization_id_id_key ON public.mobile_refresh_tokens USING btree (organization_id, id);


--
-- Name: mobile_refresh_tokens_organization_id_session_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX mobile_refresh_tokens_organization_id_session_id_idx ON public.mobile_refresh_tokens USING btree (organization_id, session_id);


--
-- Name: mobile_refresh_tokens_token_hash_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX mobile_refresh_tokens_token_hash_idx ON public.mobile_refresh_tokens USING btree (token_hash);


--
-- Name: mobile_refresh_tokens_token_hash_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX mobile_refresh_tokens_token_hash_key ON public.mobile_refresh_tokens USING btree (token_hash);


--
-- Name: operational_responsibility_configs_organization_id_role_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX operational_responsibility_configs_organization_id_role_id_idx ON public.operational_responsibility_configs USING btree (organization_id, role_id);


--
-- Name: org_apps_active_email_unique_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX org_apps_active_email_unique_idx ON public.organization_applications USING btree (lower(btrim((contact_email)::text))) WHERE (status = ANY (ARRAY['PENDING'::public."OrganizationApplicationStatus", 'UNDER_REVIEW'::public."OrganizationApplicationStatus"]));


--
-- Name: organization_applications_application_number_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organization_applications_application_number_key ON public.organization_applications USING btree (application_number);


--
-- Name: organization_applications_contact_email_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_applications_contact_email_idx ON public.organization_applications USING btree (contact_email);


--
-- Name: organization_applications_organization_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organization_applications_organization_id_key ON public.organization_applications USING btree (organization_id);


--
-- Name: organization_applications_previous_application_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organization_applications_previous_application_id_key ON public.organization_applications USING btree (previous_application_id);


--
-- Name: organization_applications_reviewed_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_applications_reviewed_by_id_idx ON public.organization_applications USING btree (reviewed_by_id);


--
-- Name: organization_applications_status_submitted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_applications_status_submitted_at_idx ON public.organization_applications USING btree (status, submitted_at);


--
-- Name: organization_invitations_created_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_invitations_created_by_id_idx ON public.organization_invitations USING btree (created_by_id);


--
-- Name: organization_invitations_token_hash_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organization_invitations_token_hash_key ON public.organization_invitations USING btree (token_hash);


--
-- Name: organization_invitations_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_invitations_user_id_created_at_idx ON public.organization_invitations USING btree (user_id, created_at);


--
-- Name: organization_locations_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organization_locations_organization_id_id_key ON public.organization_locations USING btree (organization_id, id);


--
-- Name: organization_locations_organization_id_is_active_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_locations_organization_id_is_active_idx ON public.organization_locations USING btree (organization_id, is_active);


--
-- Name: organization_locations_organization_id_location_category_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_locations_organization_id_location_category_idx ON public.organization_locations USING btree (organization_id, location_category);


--
-- Name: organization_roles_created_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_roles_created_by_id_idx ON public.organization_roles USING btree (created_by_id);


--
-- Name: organization_roles_org_name_active_uniq; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organization_roles_org_name_active_uniq ON public.organization_roles USING btree (organization_id, lower((name)::text)) WHERE (deleted_at IS NULL);


--
-- Name: organization_roles_org_slug_active_uniq; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organization_roles_org_slug_active_uniq ON public.organization_roles USING btree (organization_id, lower((slug)::text)) WHERE (deleted_at IS NULL);


--
-- Name: organization_roles_organization_id_deleted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_roles_organization_id_deleted_at_idx ON public.organization_roles USING btree (organization_id, deleted_at);


--
-- Name: organization_roles_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organization_roles_organization_id_id_key ON public.organization_roles USING btree (organization_id, id);


--
-- Name: organization_roles_organization_id_slug_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_roles_organization_id_slug_idx ON public.organization_roles USING btree (organization_id, slug);


--
-- Name: organization_roles_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_roles_organization_id_status_idx ON public.organization_roles USING btree (organization_id, status);


--
-- Name: organization_status_history_changed_by_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_status_history_changed_by_id_created_at_idx ON public.organization_status_history USING btree (changed_by_id, created_at);


--
-- Name: organization_status_history_organization_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX organization_status_history_organization_id_created_at_idx ON public.organization_status_history USING btree (organization_id, created_at);


--
-- Name: organizations_code_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX organizations_code_key ON public.organizations USING btree (code);


--
-- Name: password_reset_tokens_token_hash_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX password_reset_tokens_token_hash_key ON public.password_reset_tokens USING btree (token_hash);


--
-- Name: password_reset_tokens_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX password_reset_tokens_user_id_created_at_idx ON public.password_reset_tokens USING btree (user_id, created_at);


--
-- Name: permissions_code_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX permissions_code_key ON public.permissions USING btree (code);


--
-- Name: push_deliveries_alert_id_registration_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX push_deliveries_alert_id_registration_id_key ON public.push_deliveries USING btree (alert_id, registration_id);


--
-- Name: push_deliveries_expo_ticket_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX push_deliveries_expo_ticket_id_idx ON public.push_deliveries USING btree (expo_ticket_id);


--
-- Name: push_deliveries_organization_id_alert_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX push_deliveries_organization_id_alert_id_idx ON public.push_deliveries USING btree (organization_id, alert_id);


--
-- Name: push_deliveries_status_next_retry_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX push_deliveries_status_next_retry_at_idx ON public.push_deliveries USING btree (status, next_retry_at);


--
-- Name: push_deliveries_status_sent_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX push_deliveries_status_sent_at_idx ON public.push_deliveries USING btree (status, sent_at);


--
-- Name: push_device_registrations_expo_push_token_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX push_device_registrations_expo_push_token_key ON public.push_device_registrations USING btree (expo_push_token);


--
-- Name: push_device_registrations_mobile_session_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX push_device_registrations_mobile_session_id_idx ON public.push_device_registrations USING btree (mobile_session_id);


--
-- Name: push_device_registrations_organization_id_user_id_is_active_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX push_device_registrations_organization_id_user_id_is_active_idx ON public.push_device_registrations USING btree (organization_id, user_id, is_active);


--
-- Name: push_device_registrations_user_id_is_active_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX push_device_registrations_user_id_is_active_idx ON public.push_device_registrations USING btree (user_id, is_active);


--
-- Name: role_permission_audit_events_actor_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX role_permission_audit_events_actor_id_idx ON public.role_permission_audit_events USING btree (actor_id);


--
-- Name: role_permission_audit_events_batch_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX role_permission_audit_events_batch_id_idx ON public.role_permission_audit_events USING btree (batch_id);


--
-- Name: role_permission_audit_events_org_role_created_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX role_permission_audit_events_org_role_created_idx ON public.role_permission_audit_events USING btree (organization_id, role_id, created_at);


--
-- Name: role_permission_overrides_organization_id_role_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX role_permission_overrides_organization_id_role_id_idx ON public.role_permission_overrides USING btree (organization_id, role_id);


--
-- Name: role_permission_overrides_permission_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX role_permission_overrides_permission_id_idx ON public.role_permission_overrides USING btree (permission_id);


--
-- Name: role_permission_overrides_role_id_permission_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX role_permission_overrides_role_id_permission_id_key ON public.role_permission_overrides USING btree (role_id, permission_id);


--
-- Name: role_permissions_organization_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX role_permissions_organization_id_idx ON public.role_permissions USING btree (organization_id);


--
-- Name: role_permissions_permission_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX role_permissions_permission_id_idx ON public.role_permissions USING btree (permission_id);


--
-- Name: role_permissions_role_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX role_permissions_role_id_idx ON public.role_permissions USING btree (role_id);


--
-- Name: role_permissions_role_id_permission_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX role_permissions_role_id_permission_id_key ON public.role_permissions USING btree (role_id, permission_id);


--
-- Name: route_snapshots_organization_id_calculated_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX route_snapshots_organization_id_calculated_at_idx ON public.route_snapshots USING btree (organization_id, calculated_at DESC);


--
-- Name: route_snapshots_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX route_snapshots_organization_id_id_key ON public.route_snapshots USING btree (organization_id, id);


--
-- Name: route_snapshots_organization_id_is_superseded_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX route_snapshots_organization_id_is_superseded_idx ON public.route_snapshots USING btree (organization_id, is_superseded);


--
-- Name: route_snapshots_organization_id_trip_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX route_snapshots_organization_id_trip_id_idx ON public.route_snapshots USING btree (organization_id, trip_id);


--
-- Name: smartphone_tracking_sessions_one_active_per_trip_uidx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX smartphone_tracking_sessions_one_active_per_trip_uidx ON public.smartphone_tracking_sessions USING btree (organization_id, trip_id) WHERE (status = 'ACTIVE'::public."SmartphoneTrackingSessionStatus");


--
-- Name: smartphone_tracking_sessions_organization_id_driver_id_stat_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX smartphone_tracking_sessions_organization_id_driver_id_stat_idx ON public.smartphone_tracking_sessions USING btree (organization_id, driver_id, status);


--
-- Name: smartphone_tracking_sessions_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX smartphone_tracking_sessions_organization_id_id_key ON public.smartphone_tracking_sessions USING btree (organization_id, id);


--
-- Name: smartphone_tracking_sessions_organization_id_trip_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX smartphone_tracking_sessions_organization_id_trip_id_status_idx ON public.smartphone_tracking_sessions USING btree (organization_id, trip_id, status);


--
-- Name: smartphone_tracking_sessions_organization_id_vehicle_id_sta_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX smartphone_tracking_sessions_organization_id_vehicle_id_sta_idx ON public.smartphone_tracking_sessions USING btree (organization_id, vehicle_id, status);


--
-- Name: transportation_requests_department_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX transportation_requests_department_id_idx ON public.transportation_requests USING btree (department_id);


--
-- Name: transportation_requests_organization_id_category_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX transportation_requests_organization_id_category_idx ON public.transportation_requests USING btree (organization_id, category);


--
-- Name: transportation_requests_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX transportation_requests_organization_id_id_key ON public.transportation_requests USING btree (organization_id, id);


--
-- Name: transportation_requests_organization_id_requested_start_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX transportation_requests_organization_id_requested_start_idx ON public.transportation_requests USING btree (organization_id, requested_start);


--
-- Name: transportation_requests_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX transportation_requests_organization_id_status_idx ON public.transportation_requests USING btree (organization_id, status);


--
-- Name: transportation_requests_requested_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX transportation_requests_requested_by_id_idx ON public.transportation_requests USING btree (requested_by_id);


--
-- Name: trip_completion_report_revisions_organization_id_completion_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX trip_completion_report_revisions_organization_id_completion_key ON public.trip_completion_report_revisions USING btree (organization_id, completion_report_id, revision_number);


--
-- Name: trip_completion_report_revisions_organization_id_submitted__idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_completion_report_revisions_organization_id_submitted__idx ON public.trip_completion_report_revisions USING btree (organization_id, submitted_by_driver_id, submitted_at);


--
-- Name: trip_completion_reports_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX trip_completion_reports_organization_id_id_key ON public.trip_completion_reports USING btree (organization_id, id);


--
-- Name: trip_completion_reports_organization_id_review_status_submi_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_completion_reports_organization_id_review_status_submi_idx ON public.trip_completion_reports USING btree (organization_id, review_status, submitted_at);


--
-- Name: trip_completion_reports_organization_id_submitted_by_driver_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_completion_reports_organization_id_submitted_by_driver_idx ON public.trip_completion_reports USING btree (organization_id, submitted_by_driver_id);


--
-- Name: trip_completion_reports_organization_id_trip_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX trip_completion_reports_organization_id_trip_id_key ON public.trip_completion_reports USING btree (organization_id, trip_id);


--
-- Name: trip_evidence_organization_id_trip_id_evidence_type_uploade_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_evidence_organization_id_trip_id_evidence_type_uploade_idx ON public.trip_evidence USING btree (organization_id, trip_id, evidence_type, uploaded_at);


--
-- Name: trip_evidence_organization_id_uploaded_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_evidence_organization_id_uploaded_by_id_idx ON public.trip_evidence USING btree (organization_id, uploaded_by_id);


--
-- Name: trip_interruption_reports_organization_id_reported_by_drive_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_interruption_reports_organization_id_reported_by_drive_idx ON public.trip_interruption_reports USING btree (organization_id, reported_by_driver_id);


--
-- Name: trip_interruption_reports_organization_id_status_reported_a_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_interruption_reports_organization_id_status_reported_a_idx ON public.trip_interruption_reports USING btree (organization_id, status, reported_at);


--
-- Name: trip_interruption_reports_organization_id_trip_id_reported__idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_interruption_reports_organization_id_trip_id_reported__idx ON public.trip_interruption_reports USING btree (organization_id, trip_id, reported_at);


--
-- Name: trip_status_history_organization_id_changed_by_id_created_a_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_status_history_organization_id_changed_by_id_created_a_idx ON public.trip_status_history USING btree (organization_id, changed_by_id, created_at);


--
-- Name: trip_status_history_organization_id_trip_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_status_history_organization_id_trip_id_created_at_idx ON public.trip_status_history USING btree (organization_id, trip_id, created_at);


--
-- Name: trip_tracking_summaries_expires_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_tracking_summaries_expires_at_idx ON public.trip_tracking_summaries USING btree (expires_at);


--
-- Name: trip_tracking_summaries_organization_id_finalized_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trip_tracking_summaries_organization_id_finalized_at_idx ON public.trip_tracking_summaries USING btree (organization_id, finalized_at DESC);


--
-- Name: trip_tracking_summaries_organization_id_trip_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX trip_tracking_summaries_organization_id_trip_id_key ON public.trip_tracking_summaries USING btree (organization_id, trip_id);


--
-- Name: trips_one_in_progress_per_driver_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX trips_one_in_progress_per_driver_idx ON public.trips USING btree (organization_id, driver_id) WHERE ((status = 'IN_PROGRESS'::public."TripStatus") AND (deleted_at IS NULL));


--
-- Name: trips_one_in_progress_per_vehicle_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX trips_one_in_progress_per_vehicle_idx ON public.trips USING btree (organization_id, vehicle_id) WHERE ((status = 'IN_PROGRESS'::public."TripStatus") AND (deleted_at IS NULL));


--
-- Name: trips_organization_id_driver_id_scheduled_start_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trips_organization_id_driver_id_scheduled_start_idx ON public.trips USING btree (organization_id, driver_id, scheduled_start);


--
-- Name: trips_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX trips_organization_id_id_key ON public.trips USING btree (organization_id, id);


--
-- Name: trips_organization_id_status_scheduled_start_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trips_organization_id_status_scheduled_start_idx ON public.trips USING btree (organization_id, status, scheduled_start);


--
-- Name: trips_organization_id_transportation_request_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX trips_organization_id_transportation_request_id_key ON public.trips USING btree (organization_id, transportation_request_id);


--
-- Name: trips_organization_id_vehicle_id_scheduled_start_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX trips_organization_id_vehicle_id_scheduled_start_idx ON public.trips USING btree (organization_id, vehicle_id, scheduled_start);


--
-- Name: unique_active_non_transport_workflow_per_type; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX unique_active_non_transport_workflow_per_type ON public.approval_workflows USING btree (organization_id, workflow_type) WHERE (((workflow_type)::text <> 'TRANSPORTATION_REQUEST'::text) AND (status = 'ACTIVE'::public."WorkflowStatus") AND (deleted_at IS NULL));


--
-- Name: unique_org_category_workflow; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX unique_org_category_workflow ON public.approval_workflows USING btree (organization_id, workflow_type, category) WHERE ((ownership_type = 'ORGANIZATION'::public."WorkflowOwnershipType") AND (category IS NOT NULL) AND (deleted_at IS NULL));


--
-- Name: unique_org_system_default_workflow; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX unique_org_system_default_workflow ON public.approval_workflows USING btree (organization_id, workflow_type) WHERE ((ownership_type = 'SYSTEM_DEFAULT'::public."WorkflowOwnershipType") AND (deleted_at IS NULL));


--
-- Name: user_role_assignments_assigned_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_role_assignments_assigned_by_id_idx ON public.user_role_assignments USING btree (assigned_by_id);


--
-- Name: user_role_assignments_dept_scope_active_uniq; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX user_role_assignments_dept_scope_active_uniq ON public.user_role_assignments USING btree (organization_id, user_id, role_id, department_id) WHERE ((status = 'ACTIVE'::public."RoleAssignmentStatus") AND (department_id IS NOT NULL));


--
-- Name: user_role_assignments_org_scope_active_uniq; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX user_role_assignments_org_scope_active_uniq ON public.user_role_assignments USING btree (organization_id, user_id, role_id) WHERE ((status = 'ACTIVE'::public."RoleAssignmentStatus") AND (department_id IS NULL));


--
-- Name: user_role_assignments_organization_id_department_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_role_assignments_organization_id_department_id_idx ON public.user_role_assignments USING btree (organization_id, department_id);


--
-- Name: user_role_assignments_organization_id_role_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_role_assignments_organization_id_role_id_idx ON public.user_role_assignments USING btree (organization_id, role_id);


--
-- Name: user_role_assignments_organization_id_user_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_role_assignments_organization_id_user_id_idx ON public.user_role_assignments USING btree (organization_id, user_id);


--
-- Name: user_role_assignments_revoked_by_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_role_assignments_revoked_by_id_idx ON public.user_role_assignments USING btree (revoked_by_id);


--
-- Name: user_role_assignments_user_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_role_assignments_user_id_status_idx ON public.user_role_assignments USING btree (user_id, status);


--
-- Name: users_department_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX users_department_id_idx ON public.users USING btree (department_id);


--
-- Name: users_email_lower_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX users_email_lower_key ON public.users USING btree (lower((email)::text));


--
-- Name: users_organization_id_deleted_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX users_organization_id_deleted_at_idx ON public.users USING btree (organization_id, deleted_at);


--
-- Name: users_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX users_organization_id_id_key ON public.users USING btree (organization_id, id);


--
-- Name: users_organization_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX users_organization_id_idx ON public.users USING btree (organization_id);


--
-- Name: users_organization_id_role_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX users_organization_id_role_idx ON public.users USING btree (organization_id, role);


--
-- Name: users_pending_email_lower_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX users_pending_email_lower_key ON public.users USING btree (lower((pending_email)::text)) WHERE ((pending_email IS NOT NULL) AND (deleted_at IS NULL));


--
-- Name: vehicle_tracking_states_organization_id_tracking_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX vehicle_tracking_states_organization_id_tracking_status_idx ON public.vehicle_tracking_states USING btree (organization_id, tracking_status);


--
-- Name: vehicle_tracking_states_organization_id_updated_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX vehicle_tracking_states_organization_id_updated_at_idx ON public.vehicle_tracking_states USING btree (organization_id, updated_at);


--
-- Name: vehicle_tracking_states_organization_id_vehicle_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX vehicle_tracking_states_organization_id_vehicle_id_key ON public.vehicle_tracking_states USING btree (organization_id, vehicle_id);


--
-- Name: vehicle_tracking_states_vehicle_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX vehicle_tracking_states_vehicle_id_key ON public.vehicle_tracking_states USING btree (vehicle_id);


--
-- Name: vehicles_organization_id_availability_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX vehicles_organization_id_availability_idx ON public.vehicles USING btree (organization_id, availability);


--
-- Name: vehicles_organization_id_id_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX vehicles_organization_id_id_key ON public.vehicles USING btree (organization_id, id);


--
-- Name: vehicles_organization_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX vehicles_organization_id_idx ON public.vehicles USING btree (organization_id);


--
-- Name: vehicles_organization_id_status_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX vehicles_organization_id_status_idx ON public.vehicles USING btree (organization_id, status);


--
-- Name: wf_inst_org_ev_role_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX wf_inst_org_ev_role_idx ON public.approval_workflow_instances USING btree (organization_id, evidence_verification_role_id);


--
-- Name: wf_inst_org_final_role_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX wf_inst_org_final_role_idx ON public.approval_workflow_instances USING btree (organization_id, final_responsible_role_id);


--
-- Name: wf_ver_org_ev_role_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX wf_ver_org_ev_role_idx ON public.approval_workflow_versions USING btree (organization_id, evidence_verification_role_id);


--
-- Name: wf_ver_org_final_role_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX wf_ver_org_final_role_idx ON public.approval_workflow_versions USING btree (organization_id, final_responsible_role_id);


--
-- Name: workflow_config_audit_events_actor_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX workflow_config_audit_events_actor_id_idx ON public.workflow_config_audit_events USING btree (actor_id);


--
-- Name: workflow_config_audit_events_organization_id_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX workflow_config_audit_events_organization_id_created_at_idx ON public.workflow_config_audit_events USING btree (organization_id, created_at);


--
-- Name: workflow_config_audit_events_organization_id_workflow_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX workflow_config_audit_events_organization_id_workflow_id_idx ON public.workflow_config_audit_events USING btree (organization_id, workflow_id);


--
-- Name: approval_certificates trg_approval_certificates_immutable; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_approval_certificates_immutable BEFORE DELETE OR UPDATE ON public.approval_certificates FOR EACH ROW EXECUTE FUNCTION public.prevent_approval_certificate_mutation();


--
-- Name: approval_decisions trg_approval_decisions_immutable; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_approval_decisions_immutable BEFORE DELETE OR UPDATE ON public.approval_decisions FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_row_mutation();


--
-- Name: approval_stage_instances trg_approval_stage_instances_validate_version; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_approval_stage_instances_validate_version BEFORE INSERT OR UPDATE ON public.approval_stage_instances FOR EACH ROW EXECUTE FUNCTION public.trg_validate_stage_instance_version();


--
-- Name: approval_workflow_cycles trg_approval_workflow_cycles_protect_identity; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_approval_workflow_cycles_protect_identity BEFORE UPDATE ON public.approval_workflow_cycles FOR EACH ROW EXECUTE FUNCTION public.protect_approval_workflow_cycle_identity();


--
-- Name: approval_workflows trg_approval_workflows_protect_integrity; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_approval_workflows_protect_integrity BEFORE INSERT OR DELETE OR UPDATE ON public.approval_workflows FOR EACH ROW EXECUTE FUNCTION public.trg_protect_approval_workflow_integrity();


--
-- Name: built_in_role_default_permissions trg_built_in_role_default_permissions_validate; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_built_in_role_default_permissions_validate BEFORE INSERT OR DELETE OR UPDATE ON public.built_in_role_default_permissions FOR EACH ROW EXECUTE FUNCTION public.trg_validate_built_in_role_default_permission();


--
-- Name: built_in_role_permission_policies trg_built_in_role_permission_policies_validate; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_built_in_role_permission_policies_validate BEFORE INSERT OR DELETE OR UPDATE ON public.built_in_role_permission_policies FOR EACH ROW EXECUTE FUNCTION public.trg_validate_built_in_role_permission_policy();


--
-- Name: expenditure_report_delivery_attempts trg_exp_rep_delivery_attempts_immutable; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_exp_rep_delivery_attempts_immutable BEFORE DELETE OR UPDATE ON public.expenditure_report_delivery_attempts FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_row_mutation();


--
-- Name: expenditure_report_revisions trg_exp_report_revisions_immutable; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_exp_report_revisions_immutable BEFORE DELETE OR UPDATE ON public.expenditure_report_revisions FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_row_mutation();


--
-- Name: expenditure_verification_decisions trg_exp_ver_decisions_immutable; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_exp_ver_decisions_immutable BEFORE DELETE OR UPDATE ON public.expenditure_verification_decisions FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_row_mutation();


--
-- Name: expenditure_verification_reports trg_exp_ver_reports_immutable; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_exp_ver_reports_immutable BEFORE DELETE OR UPDATE ON public.expenditure_verification_reports FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_row_mutation();


--
-- Name: expenditure_evidence trg_expenditure_evidence_revision_integrity; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_expenditure_evidence_revision_integrity BEFORE INSERT OR DELETE OR UPDATE ON public.expenditure_evidence FOR EACH ROW EXECUTE FUNCTION public.validate_expenditure_evidence_revision_integrity();


--
-- Name: approval_workflow_initiating_roles trg_initiating_roles_protect_published; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_initiating_roles_protect_published BEFORE INSERT OR DELETE OR UPDATE ON public.approval_workflow_initiating_roles FOR EACH ROW EXECUTE FUNCTION public.trg_protect_published_initiating_role_modifications();


--
-- Name: maintenance_cost_report_parts trg_maint_cost_parts_domain_chk; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_maint_cost_parts_domain_chk BEFORE INSERT ON public.maintenance_cost_report_parts FOR EACH ROW EXECUTE FUNCTION public.validate_maint_part_revision_domain();


--
-- Name: maintenance_cost_report_parts trg_maint_cost_parts_immutable; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_maint_cost_parts_immutable BEFORE DELETE OR UPDATE ON public.maintenance_cost_report_parts FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_row_mutation();


--
-- Name: maintenance_schedule_occurrences trg_maintenance_occurrences_protect_work_order; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_maintenance_occurrences_protect_work_order BEFORE UPDATE ON public.maintenance_schedule_occurrences FOR EACH ROW EXECUTE FUNCTION public.protect_issued_work_order_snapshot();


--
-- Name: organization_roles trg_organization_roles_protect_built_in; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_organization_roles_protect_built_in BEFORE INSERT OR DELETE OR UPDATE ON public.organization_roles FOR EACH ROW EXECUTE FUNCTION public.trg_protect_built_in_organization_roles();


--
-- Name: permissions trg_permissions_protect_classification; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_permissions_protect_classification BEFORE DELETE OR UPDATE ON public.permissions FOR EACH ROW EXECUTE FUNCTION public.trg_protect_permission_classification();


--
-- Name: role_permission_audit_events trg_role_permission_audit_events_append_only; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_role_permission_audit_events_append_only BEFORE DELETE OR UPDATE ON public.role_permission_audit_events FOR EACH ROW EXECUTE FUNCTION public.trg_protect_role_permission_audit_events();


--
-- Name: role_permission_overrides trg_role_permission_overrides_validate; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_role_permission_overrides_validate BEFORE INSERT OR DELETE OR UPDATE ON public.role_permission_overrides FOR EACH ROW EXECUTE FUNCTION public.trg_validate_role_permission_override();


--
-- Name: role_permissions trg_role_permissions_validate; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_role_permissions_validate BEFORE INSERT OR DELETE OR UPDATE ON public.role_permissions FOR EACH ROW EXECUTE FUNCTION public.trg_validate_role_permission_modifications();


--
-- Name: approval_stage_approvers trg_stage_approvers_protect_published; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_stage_approvers_protect_published BEFORE INSERT OR DELETE OR UPDATE ON public.approval_stage_approvers FOR EACH ROW EXECUTE FUNCTION public.trg_protect_published_approver_modifications();


--
-- Name: user_role_assignments trg_user_role_assignments_validate; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_user_role_assignments_validate BEFORE INSERT OR UPDATE ON public.user_role_assignments FOR EACH ROW EXECUTE FUNCTION public.trg_validate_user_role_assignment();


--
-- Name: approval_workflow_instances trg_workflow_instances_protect_pinned_version; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_workflow_instances_protect_pinned_version BEFORE UPDATE ON public.approval_workflow_instances FOR EACH ROW EXECUTE FUNCTION public.trg_protect_workflow_instance_pinned_version();


--
-- Name: approval_workflow_stages trg_workflow_stages_protect_published; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_workflow_stages_protect_published BEFORE INSERT OR DELETE OR UPDATE ON public.approval_workflow_stages FOR EACH ROW EXECUTE FUNCTION public.trg_protect_published_stage_modifications();


--
-- Name: approval_workflow_versions trg_workflow_versions_protect_immutability; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_workflow_versions_protect_immutability BEFORE UPDATE ON public.approval_workflow_versions FOR EACH ROW EXECUTE FUNCTION public.trg_protect_workflow_version_immutability();


--
-- Name: _ExpenditureEvidenceFuelPurchaseReport _ExpenditureEvidenceFuelPurchaseReport_A_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."_ExpenditureEvidenceFuelPurchaseReport"
    ADD CONSTRAINT "_ExpenditureEvidenceFuelPurchaseReport_A_fkey" FOREIGN KEY ("A") REFERENCES public.expenditure_evidence(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: _ExpenditureEvidenceFuelPurchaseReport _ExpenditureEvidenceFuelPurchaseReport_B_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."_ExpenditureEvidenceFuelPurchaseReport"
    ADD CONSTRAINT "_ExpenditureEvidenceFuelPurchaseReport_B_fkey" FOREIGN KEY ("B") REFERENCES public.fuel_purchase_reports(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: _ExpenditureEvidenceMaintenanceCostReport _ExpenditureEvidenceMaintenanceCostReport_A_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."_ExpenditureEvidenceMaintenanceCostReport"
    ADD CONSTRAINT "_ExpenditureEvidenceMaintenanceCostReport_A_fkey" FOREIGN KEY ("A") REFERENCES public.expenditure_evidence(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: _ExpenditureEvidenceMaintenanceCostReport _ExpenditureEvidenceMaintenanceCostReport_B_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."_ExpenditureEvidenceMaintenanceCostReport"
    ADD CONSTRAINT "_ExpenditureEvidenceMaintenanceCostReport_B_fkey" FOREIGN KEY ("B") REFERENCES public.maintenance_cost_reports(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: alerts alerts_organization_id_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alerts
    ADD CONSTRAINT alerts_organization_id_driver_id_fkey FOREIGN KEY (organization_id, driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: alerts alerts_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alerts
    ADD CONSTRAINT alerts_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: alerts alerts_organization_id_geofence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alerts
    ADD CONSTRAINT alerts_organization_id_geofence_id_fkey FOREIGN KEY (organization_id, geofence_id) REFERENCES public.geofences(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: alerts alerts_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alerts
    ADD CONSTRAINT alerts_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: alerts alerts_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alerts
    ADD CONSTRAINT alerts_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: alerts alerts_recipient_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alerts
    ADD CONSTRAINT alerts_recipient_user_id_fkey FOREIGN KEY (recipient_user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_certificates approval_certs_org_cycle_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_cycle_fkey FOREIGN KEY (organization_id, workflow_cycle_id) REFERENCES public.approval_workflow_cycles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_certificates approval_certs_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_certificates approval_certs_org_fuel_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_fuel_fkey FOREIGN KEY (organization_id, fuel_request_id) REFERENCES public.fuel_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_certificates approval_certs_org_instance_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_instance_fkey FOREIGN KEY (organization_id, workflow_instance_id) REFERENCES public.approval_workflow_instances(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_certificates approval_certs_org_issued_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_issued_by_fkey FOREIGN KEY (organization_id, issued_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_certificates approval_certs_org_maint_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_certificates
    ADD CONSTRAINT approval_certs_org_maint_fkey FOREIGN KEY (organization_id, maintenance_request_id) REFERENCES public.maintenance_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_decisions approval_decisions_organization_id_approver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_decisions
    ADD CONSTRAINT approval_decisions_organization_id_approver_id_fkey FOREIGN KEY (organization_id, approver_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_decisions approval_decisions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_decisions
    ADD CONSTRAINT approval_decisions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_decisions approval_decisions_organization_id_instance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_decisions
    ADD CONSTRAINT approval_decisions_organization_id_instance_id_fkey FOREIGN KEY (organization_id, instance_id) REFERENCES public.approval_workflow_instances(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_decisions approval_decisions_organization_id_matched_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_decisions
    ADD CONSTRAINT approval_decisions_organization_id_matched_role_id_fkey FOREIGN KEY (organization_id, matched_role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_decisions approval_decisions_organization_id_stage_instance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_decisions
    ADD CONSTRAINT approval_decisions_organization_id_stage_instance_id_fkey FOREIGN KEY (organization_id, stage_instance_id) REFERENCES public.approval_stage_instances(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_stage_approvers approval_stage_approvers_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_approvers
    ADD CONSTRAINT approval_stage_approvers_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_stage_approvers approval_stage_approvers_organization_id_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_approvers
    ADD CONSTRAINT approval_stage_approvers_organization_id_role_id_fkey FOREIGN KEY (organization_id, role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_stage_approvers approval_stage_approvers_organization_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_approvers
    ADD CONSTRAINT approval_stage_approvers_organization_id_stage_id_fkey FOREIGN KEY (organization_id, stage_id) REFERENCES public.approval_workflow_stages(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_stage_approvers approval_stage_approvers_organization_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_approvers
    ADD CONSTRAINT approval_stage_approvers_organization_id_user_id_fkey FOREIGN KEY (organization_id, user_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_stage_instances approval_stage_instances_organization_id_cycle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_instances
    ADD CONSTRAINT approval_stage_instances_organization_id_cycle_id_fkey FOREIGN KEY (organization_id, cycle_id) REFERENCES public.approval_workflow_cycles(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_stage_instances approval_stage_instances_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_instances
    ADD CONSTRAINT approval_stage_instances_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_stage_instances approval_stage_instances_organization_id_instance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_instances
    ADD CONSTRAINT approval_stage_instances_organization_id_instance_id_fkey FOREIGN KEY (organization_id, instance_id) REFERENCES public.approval_workflow_instances(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_stage_instances approval_stage_instances_organization_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_stage_instances
    ADD CONSTRAINT approval_stage_instances_organization_id_stage_id_fkey FOREIGN KEY (organization_id, stage_id) REFERENCES public.approval_workflow_stages(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_cycles approval_workflow_cycles_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_cycles
    ADD CONSTRAINT approval_workflow_cycles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_cycles approval_workflow_cycles_organization_id_instance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_cycles
    ADD CONSTRAINT approval_workflow_cycles_organization_id_instance_id_fkey FOREIGN KEY (organization_id, instance_id) REFERENCES public.approval_workflow_instances(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_workflow_cycles approval_workflow_cycles_organization_id_started_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_cycles
    ADD CONSTRAINT approval_workflow_cycles_organization_id_started_by_id_fkey FOREIGN KEY (organization_id, started_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_cycles approval_workflow_cycles_organization_id_workflow_version__fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_cycles
    ADD CONSTRAINT approval_workflow_cycles_organization_id_workflow_version__fkey FOREIGN KEY (organization_id, workflow_version_id) REFERENCES public.approval_workflow_versions(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_events approval_workflow_events_organization_id_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_events
    ADD CONSTRAINT approval_workflow_events_organization_id_actor_id_fkey FOREIGN KEY (organization_id, actor_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_events approval_workflow_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_events
    ADD CONSTRAINT approval_workflow_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_events approval_workflow_events_organization_id_instance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_events
    ADD CONSTRAINT approval_workflow_events_organization_id_instance_id_fkey FOREIGN KEY (organization_id, instance_id) REFERENCES public.approval_workflow_instances(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_workflow_events approval_workflow_events_organization_id_stage_instance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_events
    ADD CONSTRAINT approval_workflow_events_organization_id_stage_instance_id_fkey FOREIGN KEY (organization_id, stage_instance_id) REFERENCES public.approval_stage_instances(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_initiating_roles approval_workflow_initiating_roles_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_initiating_roles
    ADD CONSTRAINT approval_workflow_initiating_roles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_initiating_roles approval_workflow_initiating_roles_organization_id_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_initiating_roles
    ADD CONSTRAINT approval_workflow_initiating_roles_organization_id_role_id_fkey FOREIGN KEY (organization_id, role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_initiating_roles approval_workflow_initiating_roles_organization_id_version_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_initiating_roles
    ADD CONSTRAINT approval_workflow_initiating_roles_organization_id_version_fkey FOREIGN KEY (organization_id, version_id) REFERENCES public.approval_workflow_versions(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_workflow_instances approval_workflow_instances_org_ev_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_org_ev_role_fkey FOREIGN KEY (organization_id, evidence_verification_role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_org_final_decision_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_org_final_decision_by_fkey FOREIGN KEY (organization_id, final_decision_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_org_final_responsible_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_org_final_responsible_role_fkey FOREIGN KEY (organization_id, final_responsible_role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_organization_id_cancelled_by_i_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_organization_id_cancelled_by_i_fkey FOREIGN KEY (organization_id, cancelled_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_organization_id_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_organization_id_department_id_fkey FOREIGN KEY (organization_id, department_id) REFERENCES public.departments(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_organization_id_initiating_rol_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_organization_id_initiating_rol_fkey FOREIGN KEY (organization_id, initiating_role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_organization_id_requester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_organization_id_requester_id_fkey FOREIGN KEY (organization_id, requester_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_organization_id_workflow_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_organization_id_workflow_id_fkey FOREIGN KEY (organization_id, workflow_id) REFERENCES public.approval_workflows(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_instances approval_workflow_instances_workflow_id_workflow_version_i_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_instances
    ADD CONSTRAINT approval_workflow_instances_workflow_id_workflow_version_i_fkey FOREIGN KEY (workflow_id, workflow_version_id) REFERENCES public.approval_workflow_versions(workflow_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_stages approval_workflow_stages_deleted_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_stages
    ADD CONSTRAINT approval_workflow_stages_deleted_by_id_fkey FOREIGN KEY (deleted_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: approval_workflow_stages approval_workflow_stages_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_stages
    ADD CONSTRAINT approval_workflow_stages_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_stages approval_workflow_stages_organization_id_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_stages
    ADD CONSTRAINT approval_workflow_stages_organization_id_version_id_fkey FOREIGN KEY (organization_id, version_id) REFERENCES public.approval_workflow_versions(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_workflow_versions approval_workflow_versions_org_ev_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_versions
    ADD CONSTRAINT approval_workflow_versions_org_ev_role_fkey FOREIGN KEY (organization_id, evidence_verification_role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_versions approval_workflow_versions_org_final_responsible_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_versions
    ADD CONSTRAINT approval_workflow_versions_org_final_responsible_role_fkey FOREIGN KEY (organization_id, final_responsible_role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_versions approval_workflow_versions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_versions
    ADD CONSTRAINT approval_workflow_versions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_versions approval_workflow_versions_organization_id_published_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_versions
    ADD CONSTRAINT approval_workflow_versions_organization_id_published_by_id_fkey FOREIGN KEY (organization_id, published_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflow_versions approval_workflow_versions_organization_id_workflow_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflow_versions
    ADD CONSTRAINT approval_workflow_versions_organization_id_workflow_id_fkey FOREIGN KEY (organization_id, workflow_id) REFERENCES public.approval_workflows(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: approval_workflows approval_workflows_deleted_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflows
    ADD CONSTRAINT approval_workflows_deleted_by_id_fkey FOREIGN KEY (deleted_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: approval_workflows approval_workflows_duplicated_from_workflow_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflows
    ADD CONSTRAINT approval_workflows_duplicated_from_workflow_id_fkey FOREIGN KEY (duplicated_from_workflow_id) REFERENCES public.approval_workflows(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: approval_workflows approval_workflows_id_current_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflows
    ADD CONSTRAINT approval_workflows_id_current_version_id_fkey FOREIGN KEY (id, current_version_id) REFERENCES public.approval_workflow_versions(workflow_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflows approval_workflows_organization_id_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflows
    ADD CONSTRAINT approval_workflows_organization_id_created_by_id_fkey FOREIGN KEY (organization_id, created_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: approval_workflows approval_workflows_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_workflows
    ADD CONSTRAINT approval_workflows_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: archive_audit_events archive_audit_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.archive_audit_events
    ADD CONSTRAINT archive_audit_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: archive_audit_events archive_audit_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.archive_audit_events
    ADD CONSTRAINT archive_audit_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: built_in_role_default_permissions built_in_role_default_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.built_in_role_default_permissions
    ADD CONSTRAINT built_in_role_default_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: built_in_role_permission_policies built_in_role_permission_policies_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.built_in_role_permission_policies
    ADD CONSTRAINT built_in_role_permission_policies_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: department_registration_links department_registration_links_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.department_registration_links
    ADD CONSTRAINT department_registration_links_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: department_registration_links department_registration_links_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.department_registration_links
    ADD CONSTRAINT department_registration_links_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: department_user_applications department_user_applications_organization_id_created_user__fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.department_user_applications
    ADD CONSTRAINT department_user_applications_organization_id_created_user__fkey FOREIGN KEY (organization_id, created_user_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: department_user_applications department_user_applications_organization_id_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.department_user_applications
    ADD CONSTRAINT department_user_applications_organization_id_department_id_fkey FOREIGN KEY (organization_id, department_id) REFERENCES public.departments(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: department_user_applications department_user_applications_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.department_user_applications
    ADD CONSTRAINT department_user_applications_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: department_user_applications department_user_applications_organization_id_reviewed_by_i_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.department_user_applications
    ADD CONSTRAINT department_user_applications_organization_id_reviewed_by_i_fkey FOREIGN KEY (organization_id, reviewed_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: departments departments_deleted_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_deleted_by_id_fkey FOREIGN KEY (deleted_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: departments departments_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: driver_unavailabilities driver_unavailabilities_organization_id_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.driver_unavailabilities
    ADD CONSTRAINT driver_unavailabilities_organization_id_created_by_id_fkey FOREIGN KEY (organization_id, created_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: driver_unavailabilities driver_unavailabilities_organization_id_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.driver_unavailabilities
    ADD CONSTRAINT driver_unavailabilities_organization_id_driver_id_fkey FOREIGN KEY (organization_id, driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: driver_unavailabilities driver_unavailabilities_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.driver_unavailabilities
    ADD CONSTRAINT driver_unavailabilities_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: drivers drivers_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: drivers drivers_organization_id_preferred_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_organization_id_preferred_vehicle_id_fkey FOREIGN KEY (organization_id, preferred_vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: drivers drivers_organization_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_organization_id_user_id_fkey FOREIGN KEY (organization_id, user_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: email_verification_tokens email_verification_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_audit_events energy_audit_events_organization_id_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_audit_events
    ADD CONSTRAINT energy_audit_events_organization_id_actor_id_fkey FOREIGN KEY (organization_id, actor_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_audit_events energy_audit_events_organization_id_energy_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_audit_events
    ADD CONSTRAINT energy_audit_events_organization_id_energy_request_id_fkey FOREIGN KEY (organization_id, energy_request_id) REFERENCES public.energy_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_audit_events energy_audit_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_audit_events
    ADD CONSTRAINT energy_audit_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_audit_events energy_audit_events_organization_id_usage_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_audit_events
    ADD CONSTRAINT energy_audit_events_organization_id_usage_record_id_fkey FOREIGN KEY (organization_id, usage_record_id) REFERENCES public.energy_usage_records(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_requests energy_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_requests
    ADD CONSTRAINT energy_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_requests energy_requests_organization_id_requested_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_requests
    ADD CONSTRAINT energy_requests_organization_id_requested_by_id_fkey FOREIGN KEY (organization_id, requested_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_requests energy_requests_organization_id_reviewed_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_requests
    ADD CONSTRAINT energy_requests_organization_id_reviewed_by_id_fkey FOREIGN KEY (organization_id, reviewed_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_requests energy_requests_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_requests
    ADD CONSTRAINT energy_requests_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_usage_records energy_usage_records_organization_id_energy_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_usage_records
    ADD CONSTRAINT energy_usage_records_organization_id_energy_request_id_fkey FOREIGN KEY (organization_id, energy_request_id) REFERENCES public.energy_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_usage_records energy_usage_records_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_usage_records
    ADD CONSTRAINT energy_usage_records_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_usage_records energy_usage_records_organization_id_recorded_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_usage_records
    ADD CONSTRAINT energy_usage_records_organization_id_recorded_by_id_fkey FOREIGN KEY (organization_id, recorded_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_usage_records energy_usage_records_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_usage_records
    ADD CONSTRAINT energy_usage_records_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_usage_records energy_usage_records_organization_id_updated_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_usage_records
    ADD CONSTRAINT energy_usage_records_organization_id_updated_by_id_fkey FOREIGN KEY (organization_id, updated_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: energy_usage_records energy_usage_records_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_usage_records
    ADD CONSTRAINT energy_usage_records_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_delivery_attempts exp_rep_att_org_alert_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_delivery_attempts
    ADD CONSTRAINT exp_rep_att_org_alert_fkey FOREIGN KEY (organization_id, alert_id) REFERENCES public.alerts(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_delivery_attempts exp_rep_att_org_dist_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_delivery_attempts
    ADD CONSTRAINT exp_rep_att_org_dist_fkey FOREIGN KEY (organization_id, distribution_id) REFERENCES public.expenditure_report_distributions(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_delivery_attempts exp_rep_att_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_delivery_attempts
    ADD CONSTRAINT exp_rep_att_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_distributions exp_rep_dist_org_alert_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT exp_rep_dist_org_alert_fkey FOREIGN KEY (organization_id, alert_id) REFERENCES public.alerts(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_distributions exp_rep_dist_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT exp_rep_dist_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_distributions exp_rep_dist_org_recipient_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT exp_rep_dist_org_recipient_fkey FOREIGN KEY (organization_id, recipient_user_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_distributions exp_rep_dist_org_report_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT exp_rep_dist_org_report_fkey FOREIGN KEY (organization_id, report_id) REFERENCES public.expenditure_verification_reports(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_distributions exp_rep_dist_org_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_distributions
    ADD CONSTRAINT exp_rep_dist_org_role_fkey FOREIGN KEY (organization_id, recipient_role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_revisions exp_report_revisions_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT exp_report_revisions_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_revisions exp_report_revisions_org_fuel_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT exp_report_revisions_org_fuel_fkey FOREIGN KEY (organization_id, fuel_purchase_report_id) REFERENCES public.fuel_purchase_reports(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_revisions exp_report_revisions_org_maint_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT exp_report_revisions_org_maint_fkey FOREIGN KEY (organization_id, maintenance_cost_report_id) REFERENCES public.maintenance_cost_reports(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_report_revisions exp_report_revisions_org_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_report_revisions
    ADD CONSTRAINT exp_report_revisions_org_submitted_by_fkey FOREIGN KEY (organization_id, submitted_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_decisions exp_ver_decisions_org_decided_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_decisions
    ADD CONSTRAINT exp_ver_decisions_org_decided_by_fkey FOREIGN KEY (organization_id, decided_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_decisions exp_ver_decisions_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_decisions
    ADD CONSTRAINT exp_ver_decisions_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_decisions exp_ver_decisions_org_revision_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_decisions
    ADD CONSTRAINT exp_ver_decisions_org_revision_fkey FOREIGN KEY (organization_id, revision_id) REFERENCES public.expenditure_report_revisions(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_reports exp_ver_reports_org_decision_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT exp_ver_reports_org_decision_fkey FOREIGN KEY (organization_id, decision_id) REFERENCES public.expenditure_verification_decisions(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_reports exp_ver_reports_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT exp_ver_reports_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_reports exp_ver_reports_org_fuel_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT exp_ver_reports_org_fuel_fkey FOREIGN KEY (organization_id, fuel_purchase_report_id) REFERENCES public.fuel_purchase_reports(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_reports exp_ver_reports_org_generated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT exp_ver_reports_org_generated_by_fkey FOREIGN KEY (organization_id, generated_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_reports exp_ver_reports_org_maint_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT exp_ver_reports_org_maint_fkey FOREIGN KEY (organization_id, maintenance_cost_report_id) REFERENCES public.maintenance_cost_reports(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_verification_reports exp_ver_reports_org_revision_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_verification_reports
    ADD CONSTRAINT exp_ver_reports_org_revision_fkey FOREIGN KEY (organization_id, revision_id) REFERENCES public.expenditure_report_revisions(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_evidence expenditure_evidence_org_revision_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_evidence
    ADD CONSTRAINT expenditure_evidence_org_revision_fkey FOREIGN KEY (organization_id, revision_id) REFERENCES public.expenditure_report_revisions(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_evidence expenditure_evidence_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_evidence
    ADD CONSTRAINT expenditure_evidence_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: expenditure_evidence expenditure_evidence_organization_id_uploaded_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expenditure_evidence
    ADD CONSTRAINT expenditure_evidence_organization_id_uploaded_by_id_fkey FOREIGN KEY (organization_id, uploaded_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_monitoring_configs fk_monitoring_config_organization; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_monitoring_configs
    ADD CONSTRAINT fk_monitoring_config_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: vehicle_events fk_vehicle_events_acknowledged_by; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_events
    ADD CONSTRAINT fk_vehicle_events_acknowledged_by FOREIGN KEY (organization_id, acknowledged_by_id) REFERENCES public.users(organization_id, id) ON DELETE SET NULL;


--
-- Name: vehicle_events fk_vehicle_events_alert; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_events
    ADD CONSTRAINT fk_vehicle_events_alert FOREIGN KEY (alert_id) REFERENCES public.alerts(id) ON DELETE SET NULL;


--
-- Name: vehicle_events fk_vehicle_events_dismissed_by; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_events
    ADD CONSTRAINT fk_vehicle_events_dismissed_by FOREIGN KEY (organization_id, dismissed_by_id) REFERENCES public.users(organization_id, id) ON DELETE SET NULL;


--
-- Name: vehicle_events fk_vehicle_events_gps_device; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_events
    ADD CONSTRAINT fk_vehicle_events_gps_device FOREIGN KEY (organization_id, gps_device_id) REFERENCES public.gps_devices(organization_id, id) ON DELETE SET NULL;


--
-- Name: vehicle_events fk_vehicle_events_organization; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_events
    ADD CONSTRAINT fk_vehicle_events_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: vehicle_events fk_vehicle_events_trip; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_events
    ADD CONSTRAINT fk_vehicle_events_trip FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON DELETE SET NULL;


--
-- Name: vehicle_events fk_vehicle_events_vehicle; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_events
    ADD CONSTRAINT fk_vehicle_events_vehicle FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON DELETE RESTRICT;


--
-- Name: fuel_prices fuel_prices_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_prices
    ADD CONSTRAINT fuel_prices_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_purchase_reports fuel_purchase_reports_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_purchase_reports
    ADD CONSTRAINT fuel_purchase_reports_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_purchase_reports fuel_purchase_reports_organization_id_fuel_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_purchase_reports
    ADD CONSTRAINT fuel_purchase_reports_organization_id_fuel_record_id_fkey FOREIGN KEY (organization_id, fuel_record_id) REFERENCES public.fuel_records(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: fuel_purchase_reports fuel_purchase_reports_organization_id_fuel_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_purchase_reports
    ADD CONSTRAINT fuel_purchase_reports_organization_id_fuel_request_id_fkey FOREIGN KEY (organization_id, fuel_request_id) REFERENCES public.fuel_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_purchase_reports fuel_purchase_reports_organization_id_submitted_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_purchase_reports
    ADD CONSTRAINT fuel_purchase_reports_organization_id_submitted_by_id_fkey FOREIGN KEY (organization_id, submitted_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_purchase_reports fuel_purchase_reports_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_purchase_reports
    ADD CONSTRAINT fuel_purchase_reports_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_purchase_reports fuel_purchase_reports_verified_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_purchase_reports
    ADD CONSTRAINT fuel_purchase_reports_verified_by_id_fkey FOREIGN KEY (verified_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: fuel_records fuel_records_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_records
    ADD CONSTRAINT fuel_records_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_records fuel_records_organization_id_recorded_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_records
    ADD CONSTRAINT fuel_records_organization_id_recorded_by_id_fkey FOREIGN KEY (organization_id, recorded_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_records fuel_records_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_records
    ADD CONSTRAINT fuel_records_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_requests fuel_requests_approved_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_approved_by_id_fkey FOREIGN KEY (approved_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: fuel_requests fuel_requests_organization_id_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_organization_id_driver_id_fkey FOREIGN KEY (organization_id, driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: fuel_requests fuel_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_requests fuel_requests_organization_id_purchase_action_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_organization_id_purchase_action_by_id_fkey FOREIGN KEY (organization_id, purchase_action_by_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: fuel_requests fuel_requests_organization_id_requested_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_organization_id_requested_by_id_fkey FOREIGN KEY (organization_id, requested_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_requests fuel_requests_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: fuel_requests fuel_requests_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: fuel_requests fuel_requests_purchase_action_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.fuel_requests
    ADD CONSTRAINT fuel_requests_purchase_action_by_user_id_fkey FOREIGN KEY (purchase_action_by_user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: geofence_events geofence_events_gps_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_events
    ADD CONSTRAINT geofence_events_gps_location_id_fkey FOREIGN KEY (gps_location_id) REFERENCES public.gps_locations(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: geofence_events geofence_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_events
    ADD CONSTRAINT geofence_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofence_events geofence_events_organization_id_geofence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_events
    ADD CONSTRAINT geofence_events_organization_id_geofence_id_fkey FOREIGN KEY (organization_id, geofence_id) REFERENCES public.geofences(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofence_events geofence_events_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_events
    ADD CONSTRAINT geofence_events_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofence_vehicle_assignments geofence_vehicle_assignments_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_vehicle_assignments
    ADD CONSTRAINT geofence_vehicle_assignments_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofence_vehicle_assignments geofence_vehicle_assignments_organization_id_geofence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_vehicle_assignments
    ADD CONSTRAINT geofence_vehicle_assignments_organization_id_geofence_id_fkey FOREIGN KEY (organization_id, geofence_id) REFERENCES public.geofences(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofence_vehicle_assignments geofence_vehicle_assignments_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_vehicle_assignments
    ADD CONSTRAINT geofence_vehicle_assignments_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofence_vehicle_states geofence_vehicle_states_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_vehicle_states
    ADD CONSTRAINT geofence_vehicle_states_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofence_vehicle_states geofence_vehicle_states_organization_id_geofence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_vehicle_states
    ADD CONSTRAINT geofence_vehicle_states_organization_id_geofence_id_fkey FOREIGN KEY (organization_id, geofence_id) REFERENCES public.geofences(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofence_vehicle_states geofence_vehicle_states_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofence_vehicle_states
    ADD CONSTRAINT geofence_vehicle_states_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofences geofences_organization_id_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofences
    ADD CONSTRAINT geofences_organization_id_created_by_id_fkey FOREIGN KEY (organization_id, created_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: geofences geofences_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.geofences
    ADD CONSTRAINT geofences_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gps_device_audit_events gps_device_audit_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_device_audit_events
    ADD CONSTRAINT gps_device_audit_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: gps_device_audit_events gps_device_audit_events_gps_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_device_audit_events
    ADD CONSTRAINT gps_device_audit_events_gps_device_id_fkey FOREIGN KEY (gps_device_id) REFERENCES public.gps_devices(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: gps_device_audit_events gps_device_audit_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_device_audit_events
    ADD CONSTRAINT gps_device_audit_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gps_device_audit_events gps_device_audit_events_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_device_audit_events
    ADD CONSTRAINT gps_device_audit_events_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: gps_devices gps_devices_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_devices
    ADD CONSTRAINT gps_devices_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gps_devices gps_devices_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_devices
    ADD CONSTRAINT gps_devices_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gps_locations gps_locations_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_locations
    ADD CONSTRAINT gps_locations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gps_locations gps_locations_organization_id_gps_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_locations
    ADD CONSTRAINT gps_locations_organization_id_gps_device_id_fkey FOREIGN KEY (organization_id, gps_device_id) REFERENCES public.gps_devices(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gps_locations gps_locations_organization_id_tracking_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_locations
    ADD CONSTRAINT gps_locations_organization_id_tracking_session_id_fkey FOREIGN KEY (organization_id, tracking_session_id) REFERENCES public.smartphone_tracking_sessions(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gps_locations gps_locations_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_locations
    ADD CONSTRAINT gps_locations_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gps_locations gps_locations_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.gps_locations
    ADD CONSTRAINT gps_locations_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: locations locations_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_cost_report_parts maint_cost_parts_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_report_parts
    ADD CONSTRAINT maint_cost_parts_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_cost_report_parts maint_cost_parts_org_revision_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_report_parts
    ADD CONSTRAINT maint_cost_parts_org_revision_fkey FOREIGN KEY (organization_id, revision_id) REFERENCES public.expenditure_report_revisions(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_cost_reports maintenance_cost_reports_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_reports
    ADD CONSTRAINT maintenance_cost_reports_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_cost_reports maintenance_cost_reports_organization_id_maintenance_recor_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_reports
    ADD CONSTRAINT maintenance_cost_reports_organization_id_maintenance_recor_fkey FOREIGN KEY (organization_id, maintenance_record_id) REFERENCES public.maintenance_records(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_cost_reports maintenance_cost_reports_organization_id_maintenance_reque_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_reports
    ADD CONSTRAINT maintenance_cost_reports_organization_id_maintenance_reque_fkey FOREIGN KEY (organization_id, maintenance_request_id) REFERENCES public.maintenance_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_cost_reports maintenance_cost_reports_organization_id_submitted_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_reports
    ADD CONSTRAINT maintenance_cost_reports_organization_id_submitted_by_id_fkey FOREIGN KEY (organization_id, submitted_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_cost_reports maintenance_cost_reports_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_reports
    ADD CONSTRAINT maintenance_cost_reports_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_cost_reports maintenance_cost_reports_verified_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_cost_reports
    ADD CONSTRAINT maintenance_cost_reports_verified_by_id_fkey FOREIGN KEY (verified_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_execution_events maintenance_exec_events_org_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_execution_events
    ADD CONSTRAINT maintenance_exec_events_org_confirmed_by_fkey FOREIGN KEY (organization_id, confirmed_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_execution_events maintenance_exec_events_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_execution_events
    ADD CONSTRAINT maintenance_exec_events_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_execution_events maintenance_exec_events_org_occurrence_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_execution_events
    ADD CONSTRAINT maintenance_exec_events_org_occurrence_fkey FOREIGN KEY (organization_id, occurrence_id) REFERENCES public.maintenance_schedule_occurrences(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_execution_events maintenance_exec_events_org_reported_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_execution_events
    ADD CONSTRAINT maintenance_exec_events_org_reported_by_fkey FOREIGN KEY (organization_id, reported_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_execution_events maintenance_exec_events_org_request_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_execution_events
    ADD CONSTRAINT maintenance_exec_events_org_request_fkey FOREIGN KEY (organization_id, maintenance_request_id) REFERENCES public.maintenance_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_records maintenance_records_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_records
    ADD CONSTRAINT maintenance_records_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_records maintenance_records_organization_id_reported_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_records
    ADD CONSTRAINT maintenance_records_organization_id_reported_by_id_fkey FOREIGN KEY (organization_id, reported_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_records maintenance_records_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_records
    ADD CONSTRAINT maintenance_records_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_requests maintenance_requests_approved_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_approved_by_id_fkey FOREIGN KEY (approved_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_requests maintenance_requests_organization_id_assigned_personnel_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_organization_id_assigned_personnel_id_fkey FOREIGN KEY (organization_id, assigned_personnel_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_requests maintenance_requests_organization_id_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_organization_id_beneficiary_id_fkey FOREIGN KEY (organization_id, beneficiary_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_requests maintenance_requests_organization_id_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_organization_id_driver_id_fkey FOREIGN KEY (organization_id, driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_requests maintenance_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_requests maintenance_requests_organization_id_linked_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_organization_id_linked_record_id_fkey FOREIGN KEY (organization_id, linked_record_id) REFERENCES public.maintenance_records(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_requests maintenance_requests_organization_id_linked_schedule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_organization_id_linked_schedule_id_fkey FOREIGN KEY (organization_id, linked_schedule_id) REFERENCES public.maintenance_schedules(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_requests maintenance_requests_organization_id_requested_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_organization_id_requested_by_id_fkey FOREIGN KEY (organization_id, requested_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_requests maintenance_requests_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_auth_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_auth_by_fkey FOREIGN KEY (organization_id, authorized_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_auth_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_auth_role_fkey FOREIGN KEY (organization_id, authorized_by_role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_deferred_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_deferred_by_fkey FOREIGN KEY (organization_id, deferred_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_driver_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_driver_fkey FOREIGN KEY (organization_id, resolved_driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_request_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_request_fkey FOREIGN KEY (organization_id, maintenance_request_id) REFERENCES public.maintenance_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_schedule_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_schedule_fkey FOREIGN KEY (organization_id, schedule_id) REFERENCES public.maintenance_schedules(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_vehicle_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_vehicle_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedule_occurrences maintenance_schedule_occurrences_org_wo_issued_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedule_occurrences
    ADD CONSTRAINT maintenance_schedule_occurrences_org_wo_issued_by_fkey FOREIGN KEY (organization_id, work_order_issued_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedules maintenance_schedules_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedules
    ADD CONSTRAINT maintenance_schedules_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: maintenance_schedules maintenance_schedules_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedules
    ADD CONSTRAINT maintenance_schedules_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: maintenance_schedules maintenance_schedules_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_schedules
    ADD CONSTRAINT maintenance_schedules_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: mobile_auth_sessions mobile_auth_sessions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.mobile_auth_sessions
    ADD CONSTRAINT mobile_auth_sessions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: mobile_auth_sessions mobile_auth_sessions_organization_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.mobile_auth_sessions
    ADD CONSTRAINT mobile_auth_sessions_organization_id_user_id_fkey FOREIGN KEY (organization_id, user_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: mobile_refresh_tokens mobile_refresh_tokens_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.mobile_refresh_tokens
    ADD CONSTRAINT mobile_refresh_tokens_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: mobile_refresh_tokens mobile_refresh_tokens_organization_id_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.mobile_refresh_tokens
    ADD CONSTRAINT mobile_refresh_tokens_organization_id_session_id_fkey FOREIGN KEY (organization_id, session_id) REFERENCES public.mobile_auth_sessions(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: operational_responsibility_configs operational_responsibility_configs_org_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.operational_responsibility_configs
    ADD CONSTRAINT operational_responsibility_configs_org_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: operational_responsibility_configs operational_responsibility_configs_org_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.operational_responsibility_configs
    ADD CONSTRAINT operational_responsibility_configs_org_role_fkey FOREIGN KEY (organization_id, role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: operational_responsibility_configs operational_responsibility_configs_org_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.operational_responsibility_configs
    ADD CONSTRAINT operational_responsibility_configs_org_updated_by_fkey FOREIGN KEY (organization_id, updated_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_applications organization_applications_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_applications
    ADD CONSTRAINT organization_applications_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_applications organization_applications_previous_application_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_applications
    ADD CONSTRAINT organization_applications_previous_application_id_fkey FOREIGN KEY (previous_application_id) REFERENCES public.organization_applications(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: organization_applications organization_applications_reviewed_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_applications
    ADD CONSTRAINT organization_applications_reviewed_by_id_fkey FOREIGN KEY (reviewed_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_invitations organization_invitations_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_invitations
    ADD CONSTRAINT organization_invitations_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_invitations organization_invitations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_invitations
    ADD CONSTRAINT organization_invitations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_locations organization_locations_organization_id_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_locations
    ADD CONSTRAINT organization_locations_organization_id_created_by_id_fkey FOREIGN KEY (organization_id, created_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_locations organization_locations_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_locations
    ADD CONSTRAINT organization_locations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_roles organization_roles_deleted_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_roles
    ADD CONSTRAINT organization_roles_deleted_by_id_fkey FOREIGN KEY (deleted_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: organization_roles organization_roles_organization_id_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_roles
    ADD CONSTRAINT organization_roles_organization_id_created_by_id_fkey FOREIGN KEY (organization_id, created_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_roles organization_roles_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_roles
    ADD CONSTRAINT organization_roles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_status_history organization_status_history_changed_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_status_history
    ADD CONSTRAINT organization_status_history_changed_by_id_fkey FOREIGN KEY (changed_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organization_status_history organization_status_history_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organization_status_history
    ADD CONSTRAINT organization_status_history_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: organizations organizations_fuel_settings_updated_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_fuel_settings_updated_by_id_fkey FOREIGN KEY (fuel_settings_updated_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: password_reset_tokens password_reset_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: push_deliveries push_deliveries_alert_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_deliveries
    ADD CONSTRAINT push_deliveries_alert_id_fkey FOREIGN KEY (alert_id) REFERENCES public.alerts(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: push_deliveries push_deliveries_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_deliveries
    ADD CONSTRAINT push_deliveries_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: push_deliveries push_deliveries_recipient_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_deliveries
    ADD CONSTRAINT push_deliveries_recipient_user_id_fkey FOREIGN KEY (recipient_user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: push_deliveries push_deliveries_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_deliveries
    ADD CONSTRAINT push_deliveries_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.push_device_registrations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: push_device_registrations push_device_registrations_mobile_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_device_registrations
    ADD CONSTRAINT push_device_registrations_mobile_session_id_fkey FOREIGN KEY (mobile_session_id) REFERENCES public.mobile_auth_sessions(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: push_device_registrations push_device_registrations_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_device_registrations
    ADD CONSTRAINT push_device_registrations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: push_device_registrations push_device_registrations_organization_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_device_registrations
    ADD CONSTRAINT push_device_registrations_organization_id_user_id_fkey FOREIGN KEY (organization_id, user_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: role_permission_audit_events role_permission_audit_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_audit_events
    ADD CONSTRAINT role_permission_audit_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: role_permission_audit_events role_permission_audit_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_audit_events
    ADD CONSTRAINT role_permission_audit_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: role_permission_audit_events role_permission_audit_events_organization_id_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_audit_events
    ADD CONSTRAINT role_permission_audit_events_organization_id_role_id_fkey FOREIGN KEY (organization_id, role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: role_permission_audit_events role_permission_audit_events_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_audit_events
    ADD CONSTRAINT role_permission_audit_events_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: role_permission_overrides role_permission_overrides_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_overrides
    ADD CONSTRAINT role_permission_overrides_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: role_permission_overrides role_permission_overrides_organization_id_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_overrides
    ADD CONSTRAINT role_permission_overrides_organization_id_role_id_fkey FOREIGN KEY (organization_id, role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: role_permission_overrides role_permission_overrides_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permission_overrides
    ADD CONSTRAINT role_permission_overrides_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: role_permissions role_permissions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: role_permissions role_permissions_organization_id_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_organization_id_role_id_fkey FOREIGN KEY (organization_id, role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: route_snapshots route_snapshots_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.route_snapshots
    ADD CONSTRAINT route_snapshots_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: route_snapshots route_snapshots_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.route_snapshots
    ADD CONSTRAINT route_snapshots_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: smartphone_tracking_sessions smartphone_tracking_sessions_organization_id_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.smartphone_tracking_sessions
    ADD CONSTRAINT smartphone_tracking_sessions_organization_id_driver_id_fkey FOREIGN KEY (organization_id, driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: smartphone_tracking_sessions smartphone_tracking_sessions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.smartphone_tracking_sessions
    ADD CONSTRAINT smartphone_tracking_sessions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: smartphone_tracking_sessions smartphone_tracking_sessions_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.smartphone_tracking_sessions
    ADD CONSTRAINT smartphone_tracking_sessions_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: smartphone_tracking_sessions smartphone_tracking_sessions_organization_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.smartphone_tracking_sessions
    ADD CONSTRAINT smartphone_tracking_sessions_organization_id_user_id_fkey FOREIGN KEY (organization_id, user_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: smartphone_tracking_sessions smartphone_tracking_sessions_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.smartphone_tracking_sessions
    ADD CONSTRAINT smartphone_tracking_sessions_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: transportation_requests transportation_requests_organization_id_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transportation_requests
    ADD CONSTRAINT transportation_requests_organization_id_department_id_fkey FOREIGN KEY (organization_id, department_id) REFERENCES public.departments(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: transportation_requests transportation_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transportation_requests
    ADD CONSTRAINT transportation_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: transportation_requests transportation_requests_organization_id_requested_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transportation_requests
    ADD CONSTRAINT transportation_requests_organization_id_requested_by_id_fkey FOREIGN KEY (organization_id, requested_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: transportation_requests transportation_requests_organization_id_reviewed_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.transportation_requests
    ADD CONSTRAINT transportation_requests_organization_id_reviewed_by_id_fkey FOREIGN KEY (organization_id, reviewed_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_completion_report_revisions trip_completion_report_revisions_organization_id_completio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_report_revisions
    ADD CONSTRAINT trip_completion_report_revisions_organization_id_completio_fkey FOREIGN KEY (organization_id, completion_report_id) REFERENCES public.trip_completion_reports(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_completion_report_revisions trip_completion_report_revisions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_report_revisions
    ADD CONSTRAINT trip_completion_report_revisions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_completion_report_revisions trip_completion_report_revisions_organization_id_submitted_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_report_revisions
    ADD CONSTRAINT trip_completion_report_revisions_organization_id_submitted_fkey FOREIGN KEY (organization_id, submitted_by_driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_completion_reports trip_completion_reports_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_reports
    ADD CONSTRAINT trip_completion_reports_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_completion_reports trip_completion_reports_organization_id_reviewed_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_reports
    ADD CONSTRAINT trip_completion_reports_organization_id_reviewed_by_id_fkey FOREIGN KEY (organization_id, reviewed_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_completion_reports trip_completion_reports_organization_id_submitted_by_drive_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_reports
    ADD CONSTRAINT trip_completion_reports_organization_id_submitted_by_drive_fkey FOREIGN KEY (organization_id, submitted_by_driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_completion_reports trip_completion_reports_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_completion_reports
    ADD CONSTRAINT trip_completion_reports_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_evidence trip_evidence_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_evidence
    ADD CONSTRAINT trip_evidence_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_evidence trip_evidence_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_evidence
    ADD CONSTRAINT trip_evidence_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_evidence trip_evidence_organization_id_uploaded_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_evidence
    ADD CONSTRAINT trip_evidence_organization_id_uploaded_by_id_fkey FOREIGN KEY (organization_id, uploaded_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_interruption_reports trip_interruption_reports_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_interruption_reports
    ADD CONSTRAINT trip_interruption_reports_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_interruption_reports trip_interruption_reports_organization_id_reported_by_driv_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_interruption_reports
    ADD CONSTRAINT trip_interruption_reports_organization_id_reported_by_driv_fkey FOREIGN KEY (organization_id, reported_by_driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_interruption_reports trip_interruption_reports_organization_id_reviewed_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_interruption_reports
    ADD CONSTRAINT trip_interruption_reports_organization_id_reviewed_by_id_fkey FOREIGN KEY (organization_id, reviewed_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_interruption_reports trip_interruption_reports_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_interruption_reports
    ADD CONSTRAINT trip_interruption_reports_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_status_history trip_status_history_organization_id_changed_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_status_history
    ADD CONSTRAINT trip_status_history_organization_id_changed_by_id_fkey FOREIGN KEY (organization_id, changed_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_status_history trip_status_history_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_status_history
    ADD CONSTRAINT trip_status_history_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_status_history trip_status_history_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_status_history
    ADD CONSTRAINT trip_status_history_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_tracking_summaries trip_tracking_summaries_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_tracking_summaries
    ADD CONSTRAINT trip_tracking_summaries_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trip_tracking_summaries trip_tracking_summaries_organization_id_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_tracking_summaries
    ADD CONSTRAINT trip_tracking_summaries_organization_id_trip_id_fkey FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trips trips_organization_id_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_organization_id_driver_id_fkey FOREIGN KEY (organization_id, driver_id) REFERENCES public.drivers(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trips trips_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trips trips_organization_id_transportation_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_organization_id_transportation_request_id_fkey FOREIGN KEY (organization_id, transportation_request_id) REFERENCES public.transportation_requests(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trips trips_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: user_role_assignments user_role_assignments_organization_id_assigned_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_organization_id_assigned_by_id_fkey FOREIGN KEY (organization_id, assigned_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: user_role_assignments user_role_assignments_organization_id_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_organization_id_department_id_fkey FOREIGN KEY (organization_id, department_id) REFERENCES public.departments(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: user_role_assignments user_role_assignments_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: user_role_assignments user_role_assignments_organization_id_revoked_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_organization_id_revoked_by_id_fkey FOREIGN KEY (organization_id, revoked_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: user_role_assignments user_role_assignments_organization_id_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_organization_id_role_id_fkey FOREIGN KEY (organization_id, role_id) REFERENCES public.organization_roles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: user_role_assignments user_role_assignments_organization_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_organization_id_user_id_fkey FOREIGN KEY (organization_id, user_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: users users_deleted_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_deleted_by_id_fkey FOREIGN KEY (deleted_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: users users_organization_id_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_organization_id_department_id_fkey FOREIGN KEY (organization_id, department_id) REFERENCES public.departments(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: users users_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: vehicle_tracking_states vehicle_tracking_states_organization_id_active_gps_device__fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_tracking_states
    ADD CONSTRAINT vehicle_tracking_states_organization_id_active_gps_device__fkey FOREIGN KEY (organization_id, active_gps_device_id) REFERENCES public.gps_devices(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: vehicle_tracking_states vehicle_tracking_states_organization_id_active_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_tracking_states
    ADD CONSTRAINT vehicle_tracking_states_organization_id_active_trip_id_fkey FOREIGN KEY (organization_id, active_trip_id) REFERENCES public.trips(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: vehicle_tracking_states vehicle_tracking_states_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_tracking_states
    ADD CONSTRAINT vehicle_tracking_states_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: vehicle_tracking_states vehicle_tracking_states_organization_id_manual_override_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_tracking_states
    ADD CONSTRAINT vehicle_tracking_states_organization_id_manual_override_by_fkey FOREIGN KEY (organization_id, manual_override_by_id) REFERENCES public.users(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: vehicle_tracking_states vehicle_tracking_states_organization_id_manual_override_de_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_tracking_states
    ADD CONSTRAINT vehicle_tracking_states_organization_id_manual_override_de_fkey FOREIGN KEY (organization_id, manual_override_device_id) REFERENCES public.gps_devices(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: vehicle_tracking_states vehicle_tracking_states_organization_id_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_tracking_states
    ADD CONSTRAINT vehicle_tracking_states_organization_id_vehicle_id_fkey FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: vehicles vehicles_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: workflow_config_audit_events workflow_config_audit_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.workflow_config_audit_events
    ADD CONSTRAINT workflow_config_audit_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: workflow_config_audit_events workflow_config_audit_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.workflow_config_audit_events
    ADD CONSTRAINT workflow_config_audit_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: workflow_config_audit_events workflow_config_audit_events_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.workflow_config_audit_events
    ADD CONSTRAINT workflow_config_audit_events_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.approval_workflow_versions(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: workflow_config_audit_events workflow_config_audit_events_workflow_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.workflow_config_audit_events
    ADD CONSTRAINT workflow_config_audit_events_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES public.approval_workflows(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: pg_database_owner
--

GRANT USAGE ON SCHEMA public TO vifleet_rbac_provisioner;


--
-- Name: FUNCTION provision_organization_built_in_roles(p_organization_id uuid); Type: ACL; Schema: public; Owner: vifleet_rbac_provisioner
--

REVOKE ALL ON FUNCTION public.provision_organization_built_in_roles(p_organization_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.provision_organization_built_in_roles(p_organization_id uuid) TO postgres;


--
-- Name: FUNCTION provision_organization_system_default_workflow(p_organization_id uuid); Type: ACL; Schema: public; Owner: vifleet_rbac_provisioner
--

REVOKE ALL ON FUNCTION public.provision_organization_system_default_workflow(p_organization_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.provision_organization_system_default_workflow(p_organization_id uuid) TO postgres;


--
-- Name: FUNCTION sync_built_in_role_effective_permissions(p_organization_id uuid, p_role_id uuid); Type: ACL; Schema: public; Owner: vifleet_rbac_provisioner
--

REVOKE ALL ON FUNCTION public.sync_built_in_role_effective_permissions(p_organization_id uuid, p_role_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sync_built_in_role_effective_permissions(p_organization_id uuid, p_role_id uuid) TO postgres;


--
-- Name: FUNCTION trg_protect_workflow_instance_pinned_version(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.trg_protect_workflow_instance_pinned_version() FROM PUBLIC;


--
-- Name: FUNCTION trg_validate_stage_instance_version(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.trg_validate_stage_instance_version() FROM PUBLIC;


--
-- Name: TABLE approval_stage_approvers; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.approval_stage_approvers TO vifleet_rbac_provisioner;


--
-- Name: TABLE approval_workflow_initiating_roles; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.approval_workflow_initiating_roles TO vifleet_rbac_provisioner;


--
-- Name: TABLE approval_workflow_stages; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.approval_workflow_stages TO vifleet_rbac_provisioner;


--
-- Name: TABLE approval_workflow_versions; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.approval_workflow_versions TO vifleet_rbac_provisioner;


--
-- Name: TABLE approval_workflows; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.approval_workflows TO vifleet_rbac_provisioner;


--
-- Name: TABLE built_in_role_default_permissions; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.built_in_role_default_permissions TO vifleet_rbac_provisioner;


--
-- Name: TABLE built_in_role_permission_policies; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.built_in_role_permission_policies TO vifleet_rbac_provisioner;


--
-- Name: TABLE departments; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.departments TO vifleet_rbac_provisioner;


--
-- Name: TABLE organization_roles; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.organization_roles TO vifleet_rbac_provisioner;


--
-- Name: TABLE organizations; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.organizations TO vifleet_rbac_provisioner;


--
-- Name: TABLE permissions; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.permissions TO vifleet_rbac_provisioner;


--
-- Name: TABLE role_permission_overrides; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.role_permission_overrides TO vifleet_rbac_provisioner;


--
-- Name: TABLE role_permissions; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.role_permissions TO vifleet_rbac_provisioner;


--
-- Name: TABLE user_role_assignments; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_role_assignments TO vifleet_rbac_provisioner;


--
-- Name: TABLE users; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.users TO vifleet_rbac_provisioner;


--
-- PostgreSQL database dump complete
--

\unrestrict qs3aTWJmqe2R3WiCjwl5wBjBF5fjQz8wgEPjew1lPHTXLYcfEgxt32WBfbxglSx

