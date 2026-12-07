"use client";

import { Download, Eye, FileSpreadsheet, Trash2 } from "lucide-react";

/**
 * One report file, shared by the report library and the client workspace so
 * both show the same card with the same actions.
 */
export default function ReportFileCard({
  fileName,
  meta,
  viewing = false,
  deleting = false,
  onView,
  onDownload,
  onDelete,
}: {
  fileName: string;
  meta: string;
  viewing?: boolean;
  deleting?: boolean;
  onView?: () => void;
  onDownload?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-purple-100 text-purple-700">
        <FileSpreadsheet className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold text-slate-900">{fileName}</div>
        <div className="text-[11px] text-slate-500">{meta}</div>
        <div className="mt-2 flex items-center gap-2 flex-wrap">
          {onView && (
            <button
              type="button"
              onClick={onView}
              disabled={viewing}
              className="dc-btn inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Eye className="h-4 w-4" /> {viewing ? "Opening…" : "View"}
            </button>
          )}
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              disabled={viewing}
              className="dc-btn inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> Download
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" /> {deleting ? "Moving…" : "Delete"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
