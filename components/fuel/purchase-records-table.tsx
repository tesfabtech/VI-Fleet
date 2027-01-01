'use client';

import Link from "next/link";

type PurchaseRecord = {
  id: string;
  driverName: string | null;
  requestedByName: string | null;
  vehicleRegistration: string | null;
  fuelType: string;
  estimatedLiters: string | number;
  estimatedTotalCost: string | number;
  purchaseDate: Date | null;
};

type PurchaseRecordsTableProps = {
  records: PurchaseRecord[];
  pageNumber: number;
  pageSize: number;
};

function formatCurrencyAmount(amount: unknown): string {
  if (amount === null || amount === undefined) return "—";
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(parsed);
}

function fuelUnit(fuelType: string): string {
  return fuelType.toUpperCase() === "ELECTRICITY" ? "kWh" : "L";
}

export function PurchaseRecordsTable({ records, pageNumber, pageSize }: PurchaseRecordsTableProps) {
  if (records.length === 0) {
    return (
      <div className="fuel-table-empty-state">
        No confirmed fuel purchases found.
      </div>
    );
  }

  return (
    <div className="fuel-purchase-table-wrapper">
      <table className="fuel-purchase-table">
        <thead className="fuel-purchase-table-head">
          <tr>
            <th className="fuel-purchase-th">#</th>
            <th className="fuel-purchase-th">Driver</th>
            <th className="fuel-purchase-th">Vehicle</th>
            <th className="fuel-purchase-th">Fuel Type</th>
            <th className="fuel-purchase-th fuel-purchase-th-right">Quantity</th>
            <th className="fuel-purchase-th fuel-purchase-th-right">Estimated Cost</th>
            <th className="fuel-purchase-th">Purchase Date</th>
            <th className="fuel-purchase-th fuel-purchase-th-right">Actions</th>
          </tr>
        </thead>
        <tbody className="fuel-purchase-table-body">
          {records.map((request, idx) => {
            const rowNum = (pageNumber - 1) * pageSize + idx + 1;
            
            return (
              <tr 
                key={request.id} 
                className="fuel-purchase-row"
              >
                <td className="fuel-purchase-td fuel-purchase-td-muted">{rowNum}</td>
                <td className="fuel-purchase-td">
                  {request.driverName || request.requestedByName || "—"}
                </td>
                <td className="fuel-purchase-td">
                  {request.vehicleRegistration || "—"}
                </td>
                <td className="fuel-purchase-td">
                  {request.fuelType}
                </td>
                <td className="fuel-purchase-td fuel-purchase-td-right fuel-purchase-td-bold">
                  {Number(request.estimatedLiters).toLocaleString("en-US", {
                    maximumFractionDigits: 3,
                  })}{" "}
                  {fuelUnit(request.fuelType)}
                </td>
                <td className="fuel-purchase-td fuel-purchase-td-right">
                  {formatCurrencyAmount(request.estimatedTotalCost)}
                </td>
                <td className="fuel-purchase-td">
                  {formatDate(request.purchaseDate)}
                </td>
                <td className="fuel-purchase-td fuel-purchase-td-right">
                  <Link
                    href={`/transport/fuel/requests/${request.id}`}
                    className="fuel-purchase-view-btn"
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    View
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
