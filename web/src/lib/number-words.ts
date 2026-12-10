// KWD amounts spelled out for the invoice footer ("Nineteen Dinar").
// Dinars are the whole part; the three decimals are fils (1/1000 dinar).

const ONES = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

const GROUPS: Array<{ value: number; label: string }> = [
  { value: 1_000_000_000, label: "Billion" },
  { value: 1_000_000, label: "Million" },
  { value: 1_000, label: "Thousand" },
];

function belowThousand(value: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest > 0) {
    if (rest < 20) parts.push(ONES[rest]);
    else parts.push(`${TENS[Math.floor(rest / 10)]}${rest % 10 ? `-${ONES[rest % 10]}` : ""}`);
  }
  return parts.join(" ");
}

function countWords(value: number): string {
  let remaining = Math.max(0, Math.floor(value));
  const parts: string[] = [];
  for (const group of GROUPS) {
    const count = Math.floor(remaining / group.value);
    if (count > 0) {
      parts.push(`${countWords(count)} ${group.label}`);
      remaining %= group.value;
    }
  }
  if (remaining > 0) parts.push(belowThousand(remaining));
  return parts.join(" ") || ONES[0];
}

/** 19 -> "Nineteen Dinar", 19.5 -> "Nineteen Dinar and Five Hundred Fils". */
export function amountInWords(value: number): string {
  const amount = Number.isFinite(value) ? Math.abs(value) : 0;
  const dinars = Math.floor(amount + 1e-9);
  const fils = Math.round((amount - dinars) * 1000);
  let text = `${countWords(dinars)} Dinar`;
  if (fils > 0) text += ` and ${countWords(fils)} Fils`;
  return text;
}
