"use client";

export function PrintApprovalCertificateButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 print:hidden"
    >
      Print / Save as PDF
    </button>
  );
}
