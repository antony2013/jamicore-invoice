export type MonthPaymentInput = {
  billMonth: string;
  total: number;
  directPaid: number;
};

export type MonthPaymentStatus =
  | "Paid"
  | "Advance Paid"
  | "Partially Paid"
  | "Unpaid";

export type MonthPaymentAllocation = {
  billMonth: string;
  total: number;
  directPaid: number;
  carryIn: number;
  effectivePaid: number;
  balanceDue: number;
  advanceOut: number;
  status: MonthPaymentStatus;
};

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Allocates payments chronologically across billing months so any overpayment
 * in one month automatically carries forward to reduce the next month's bill.
 */
export function allocatePaymentsAcrossMonths(
  months: MonthPaymentInput[]
): Map<string, MonthPaymentAllocation> {
  const sorted = [...months].sort((a, b) =>
    a.billMonth.localeCompare(b.billMonth)
  );
  const result = new Map<string, MonthPaymentAllocation>();
  let carry = 0;

  for (const m of sorted) {
    const total = round3(Math.max(0, m.total));
    const directPaid = round3(Math.max(0, m.directPaid));
    const carryIn = round3(carry);
    const effectivePaid = round3(directPaid + carryIn);
    const balanceDue = Math.max(0, round3(total - effectivePaid));
    const advanceOut =
      effectivePaid > total + 0.0005 ? round3(effectivePaid - total) : 0;
    carry = advanceOut;

    let status: MonthPaymentStatus;
    if (advanceOut > 0) {
      status = "Advance Paid";
    } else if (total <= 0) {
      status = "Unpaid";
    } else if (effectivePaid >= total - 0.0005) {
      status = "Paid";
    } else if (effectivePaid > 0) {
      status = "Partially Paid";
    } else {
      status = "Unpaid";
    }

    result.set(m.billMonth, {
      billMonth: m.billMonth,
      total,
      directPaid,
      carryIn,
      effectivePaid,
      balanceDue,
      advanceOut,
      status,
    });
  }

  return result;
}
