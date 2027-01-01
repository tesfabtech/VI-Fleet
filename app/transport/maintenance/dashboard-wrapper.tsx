'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { MaintenanceAnalytics, MaintenancePeriod } from '@/lib/maintenance/analytics-data';
import { MaintenanceDashboard } from './dashboard';

type MaintenanceRecord = {
  id: string;
  vehicleRegistration: string | null;
  maintenanceType: string;
  title: string;
  status: string;
  requestedDate: Date | string;
  estimatedCost: number | string | null;
  requestedByName: string | null;
};

type DashboardWrapperProps = {
  initialAnalytics: MaintenanceAnalytics;
  currency: string;
  initialPeriod: MaintenancePeriod;
  recentRecords: MaintenanceRecord[];
};

export function DashboardWrapper({
  initialAnalytics,
  currency,
  initialPeriod,
  recentRecords,
}: DashboardWrapperProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handlePeriodChange = (period: MaintenancePeriod) => {
    const params = new URLSearchParams(searchParams);
    params.set('period', period);
    router.push(`/transport/maintenance?${params.toString()}`);
  };

  return (
    <MaintenanceDashboard
      analytics={initialAnalytics}
      currency={currency}
      period={initialPeriod}
      onPeriodChange={handlePeriodChange}
      recentRecords={recentRecords}
    />
  );
}
