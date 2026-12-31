'use client';

import Link from 'next/link';
import type { MaintenanceType, MaintenanceStatus } from '@prisma/client';

export interface MaintenanceRecord {
  id: string;
  title: string;
  maintenanceType: MaintenanceType;
  maintenanceDate: Date;
  odometer: string | null;
  cost: string | null;
  serviceProvider: string | null;
  status: MaintenanceStatus;
  vehicle: {
    id: string;
    registrationNumber: string;
  };
}

interface MaintenanceRecordsTableProps {
  records: MaintenanceRecord[];
  currency?: string;
}

const statusStyles: Record<MaintenanceStatus, string> = {
  SCHEDULED: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  IN_PROGRESS: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
  COMPLETED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:bg-emerald-200',
  CANCELLED: 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-300',
};

const typeLabels: Record<MaintenanceType, string> = {
  PREVENTIVE: 'Preventive',
  CORRECTIVE: 'Corrective',
  INSPECTION: 'Inspection',
  REPAIR: 'Repair',
};

export function MaintenanceRecordsTable({ records, currency = "ETB" }: MaintenanceRecordsTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
          <tr>
            <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Vehicle</th>
            <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Title</th>
            <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Type</th>
            <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Date</th>
            <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Odometer</th>
            <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Cost</th>
            <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Status</th>
            <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
          {records.map((record) => (
            <tr key={record.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
              <td className="px-4 py-3 text-slate-900 dark:text-slate-100">
                <Link
                  href={`/transport/vehicles/${record.vehicle.id}`}
                  className="font-medium hover:text-blue-600 dark:hover:text-blue-400"
                >
                  {record.vehicle.registrationNumber}
                </Link>
              </td>
              <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{record.title}</td>
              <td className="px-4 py-3">
                <span className="text-slate-600 dark:text-slate-400">
                  {typeLabels[record.maintenanceType]}
                </span>
              </td>
              <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                {new Date(record.maintenanceDate).toLocaleDateString()}
              </td>
              <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                {record.odometer ? `${record.odometer} km` : '—'}
              </td>
              <td className="px-4 py-3 text-slate-900 dark:text-slate-100">
                {record.cost ? `${currency} ${record.cost}` : '—'}
              </td>
              <td className="px-4 py-3">
                <span className={`rounded-full px-2 py-1 text-xs font-medium ${statusStyles[record.status]}`}>
                  {record.status}
                </span>
              </td>
              <td className="px-4 py-3">
                <Link
                  href={`/transport/maintenance/records/${record.id}`}
                  className="text-blue-600 hover:text-blue-700 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
                >
                  View
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {records.length === 0 && (
        <div className="py-12 text-center text-slate-500 dark:text-slate-400">
          No maintenance records found
        </div>
      )}
    </div>
  );
}
