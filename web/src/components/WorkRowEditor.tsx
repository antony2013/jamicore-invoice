"use client";

import { Fragment } from "react";
import { Check, X } from "lucide-react";
import { CLIENT_RECORD_STATUSES, CLIENT_RECORD_STATUS_LABELS } from "@/lib/client-records";

/** Editable work line, shared by the "Add Work Item" row and the inline edit row. */
export type WorkRowDraft = {
  workCategory: string;
  title: string;
  quantity: string;
  rate: string;
  discountPercent: string;
  overallDiscountPercent: string;
  overallDiscountAmount: string;
  /** Only one total-discount input is shown; the other value is kept at 0. */
  overallDiscountMode: "percent" | "amount";
  taxPercent: string;
  recordDate: string;
  status: string;
};

export const WORK_CATEGORIES = ["Accounting", "Design", "Development", "Consulting", "Other"];

/** Blank draft used when a new work row is opened. */
export function emptyWorkRow(): WorkRowDraft {
  return {
    workCategory: "Accounting",
    title: "",
    quantity: "1",
    rate: "0",
    discountPercent: "0",
    overallDiscountPercent: "0",
    overallDiscountAmount: "0",
    overallDiscountMode: "percent",
    taxPercent: "0",
    recordDate: new Date().toISOString().slice(0, 10),
    status: "active",
  };
}

const numberCell =
  "rounded border border-blue-300 bg-white px-1 py-1 text-right text-[11px] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";

export default function WorkRowEditor({
  draft,
  onChange,
  amountLabel,
  saving,
  error,
  onSave,
  onCancel,
}: {
  draft: WorkRowDraft;
  onChange: (patch: Partial<WorkRowDraft>) => void;
  amountLabel: string;
  saving: boolean;
  error: string | null;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <Fragment>
      <tr className="bg-blue-50/60">
        <td className="px-1.5 py-1.5">
          <select
            value={draft.workCategory}
            onChange={(e) => onChange({ workCategory: e.target.value })}
            aria-label="Work category"
            className="w-full min-w-[72px] rounded border border-blue-300 bg-white px-1 py-1 text-[11px] outline-none"
          >
            {WORK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </td>
        <td className="px-1.5 py-1.5">
          <input
            value={draft.title}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder="Description"
            aria-label="Work description"
            className="w-full min-w-[76px] rounded border border-blue-300 bg-white px-1.5 py-1 text-[11px] outline-none"
          />
        </td>
        <td className="px-1.5 py-1.5">
          <input
            type="number"
            min="0"
            step="0.001"
            value={draft.quantity}
            onChange={(e) => onChange({ quantity: e.target.value })}
            aria-label="Quantity"
            className={`w-[52px] ${numberCell}`}
          />
        </td>
        <td className="px-1.5 py-1.5">
          <input
            type="number"
            min="0"
            step="0.001"
            value={draft.rate}
            onChange={(e) => onChange({ rate: e.target.value })}
            aria-label="Rate"
            className={`w-[68px] ${numberCell}`}
          />
        </td>
        <td className="px-1.5 py-1.5">
          <input
            type="number"
            min="0"
            max="100"
            step="0.1"
            value={draft.discountPercent}
            onChange={(e) => onChange({ discountPercent: e.target.value })}
            aria-label="Line discount percent"
            className={`w-[46px] ${numberCell}`}
          />
        </td>
        <td className="px-1.5 py-1.5">
          <input
            type="number"
            min="0"
            max="100"
            step="0.1"
            value={draft.taxPercent}
            onChange={(e) => onChange({ taxPercent: e.target.value })}
            aria-label="Tax percent"
            className={`w-[42px] ${numberCell}`}
          />
        </td>
        <td className="px-2 py-1.5 text-right font-semibold text-slate-900">{amountLabel}</td>
        <td className="px-1.5 py-1.5">
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              title="Save changes"
              aria-label="Save work item"
              className="rounded bg-blue-600 p-1.5 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onCancel}
              title="Cancel"
              aria-label="Cancel work item"
              className="rounded border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </td>
      </tr>
      <tr className="bg-blue-50/30">
        <td colSpan={8} className="px-2 pb-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10px] font-semibold text-slate-500">
            <label className="flex items-center gap-1">
              Date
              <input
                type="date"
                value={draft.recordDate}
                onChange={(e) => onChange({ recordDate: e.target.value })}
                className="rounded border border-blue-200 bg-white px-1.5 py-1 text-[11px] font-normal text-slate-700 outline-none"
              />
            </label>
            <label className="flex items-center gap-1">
              Status
              <select
                value={draft.status}
                onChange={(e) => onChange({ status: e.target.value })}
                className="rounded border border-blue-200 bg-white px-1.5 py-1 text-[11px] font-normal text-slate-700 outline-none"
              >
                {CLIENT_RECORD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {CLIENT_RECORD_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1">
              Total disc
              <select
                value={draft.overallDiscountMode}
                onChange={(e) => {
                  const mode = e.target.value === "amount" ? "amount" : "percent";
                  onChange(
                    mode === "amount"
                      ? { overallDiscountMode: mode, overallDiscountPercent: "0" }
                      : { overallDiscountMode: mode, overallDiscountAmount: "0" }
                  );
                }}
                aria-label="Total discount type"
                className="rounded border border-blue-200 bg-white px-1.5 py-1 text-[11px] font-normal text-slate-700 outline-none"
              >
                <option value="percent">%</option>
                <option value="amount">KWD</option>
              </select>
              {draft.overallDiscountMode === "amount" ? (
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  value={draft.overallDiscountAmount}
                  onChange={(e) => onChange({ overallDiscountAmount: e.target.value })}
                  aria-label="Total discount amount"
                  className="w-20 rounded border border-blue-200 bg-white px-1.5 py-1 text-right text-[11px] font-normal text-slate-700 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              ) : (
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={draft.overallDiscountPercent}
                  onChange={(e) => onChange({ overallDiscountPercent: e.target.value })}
                  aria-label="Total discount percent"
                  className="w-14 rounded border border-blue-200 bg-white px-1.5 py-1 text-right text-[11px] font-normal text-slate-700 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              )}
            </label>
            {error && <span className="text-red-600">{error}</span>}
          </div>
        </td>
      </tr>
    </Fragment>
  );
}
