"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export interface DraftAttachmentItem {
  id: string;
  category: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  RECEIPT: "Receipt",
  BEFORE_IMAGE: "Before-maintenance image",
  AFTER_IMAGE: "After-maintenance image",
  WORK_REPORT: "Work report document",
  SUPPORTING_DOCUMENT: "Supporting document",
};

export default function EvidenceUploadPanel({
  entityType,
  entityId,
  allowedCategories,
  requiredCategories,
  attachments,
  canEdit,
}: {
  entityType: "fuel_purchase_report" | "maintenance_cost_report";
  entityId: string;
  allowedCategories: string[];
  requiredCategories: string[];
  attachments: DraftAttachmentItem[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [category, setCategory] = useState(allowedCategories[0] ?? "RECEIPT");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const present = new Set(attachments.map((a) => a.category));
  const missing = requiredCategories.filter((c) => !present.has(c));

  async function handleUpload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) {
      setError("Choose a file before uploading.");
      return;
    }
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.set("entityType", entityType);
      fd.set("entityId", entityId);
      fd.set("category", category);
      fd.set("file", file);

      const res = await fetch("/api/v1/transport/evidence", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Upload failed.");
      }
      setFile(null);
      setMessage(`Uploaded ${file.name} (${CATEGORY_LABELS[category] ?? category}).`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    setRemovingId(id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/transport/evidence/${id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Unable to remove attachment.");
      }
      setMessage("Draft attachment removed.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove attachment.");
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          Draft Evidence Attachments
        </h3>
        {missing.length > 0 ? (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
            Required missing: {missing.map((m) => CATEGORY_LABELS[m] ?? m).join(", ")}
          </span>
        ) : (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
            All required categories attached
          </span>
        )}
      </div>

      {error ? (
        <p role="alert" className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {message}
        </p>
      ) : null}

      {attachments.length === 0 ? (
        <p className="text-xs text-slate-500">No draft attachments uploaded yet.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
          {attachments.map((att) => (
            <li key={att.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                  {CATEGORY_LABELS[att.category] ?? att.category}
                </span>
                <a
                  href={`/api/v1/transport/evidence/${att.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-blue-700 hover:underline"
                >
                  {att.fileName}
                </a>
                <span className="text-slate-400">({Math.ceil(att.sizeBytes / 1024)} KB)</span>
              </div>
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => handleDelete(att.id)}
                  disabled={removingId === att.id}
                  className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  {removingId === att.id ? "Removing..." : "Remove"}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canEdit ? (
        <form onSubmit={handleUpload} className="flex flex-wrap items-end gap-2 pt-1">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              {allowedCategories.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c] ?? c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              File (JPEG, PNG, WEBP, PDF &le; 5 MB)
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={uploading || !file}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {uploading ? "Uploading..." : "Upload Evidence"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
