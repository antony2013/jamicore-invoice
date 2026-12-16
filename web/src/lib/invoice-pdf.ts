import { jsPDF } from "jspdf";
import type { InvoicePreviewData } from "@/components/InvoicePreviewCard";
import { displayInvoiceNo } from "@/lib/invoice-format";
import { primaryServiceLabel } from "@/lib/client-profile";
import { amountInWords } from "@/lib/number-words";

function money(value: string | number | null | undefined): string {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "0.000";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function slashDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

export function buildInvoicePdfBlob(invoice: InvoicePreviewData): Blob {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Header band
  doc.setFillColor(242, 242, 242);
  doc.rect(0, 0, pageWidth, 42, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(16, 24, 40);
  doc.text("Jami Core", margin, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(52, 64, 84);
  doc.text("India", margin, y + 5);
  doc.text("jamicore2026@gmail.com", margin, y + 10);

  // Client block (right)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(16, 24, 40);
  doc.text(invoice.clientName || "Client", pageWidth - margin, y, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(52, 64, 84);
  if (invoice.clientAddress) {
    const addrLines = doc.splitTextToSize(invoice.clientAddress, 75);
    doc.text(addrLines, pageWidth - margin, y + 5, { align: "right" });
  }

  y = 50;

  // Invoice title + number
  const invoiceNo = displayInvoiceNo(invoice.invoiceNo);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(16, 24, 40);
  doc.text("Invoice", margin, y);
  doc.setTextColor(245, 150, 34);
  doc.text(invoiceNo, margin + 22, y);

  const timingLabel =
    invoice.feeTiming === "before_work" ? "Pay Before Work" : "Pay After Work";
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(52, 64, 84);
  doc.text(`Payment Timing: ${timingLabel}`, pageWidth - margin, y, { align: "right" });

  y += 7;

  // Dates strip
  doc.setFillColor(244, 244, 244);
  doc.rect(margin, y, contentWidth, 14, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(16, 24, 40);
  doc.text("Invoice Date", margin + 4, y + 5);
  doc.text("Due Date", margin + 62, y + 5);
  doc.text("Period", margin + 115, y + 5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(52, 64, 84);
  doc.text(slashDate(invoice.invoiceDate), margin + 4, y + 10.5);
  doc.text(slashDate(invoice.dueDate), margin + 62, y + 10.5);
  doc.text(`${slashDate(invoice.periodStart)} - ${slashDate(invoice.periodEnd)}`, margin + 115, y + 10.5);

  y += 20;

  // Table header
  const drawTableHeader = () => {
    doc.setFillColor(16, 24, 40);
    doc.rect(margin, y, contentWidth, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text("Description", margin + 3, y + 5.3);
    doc.text("Qty", margin + 110, y + 5.3, { align: "right" });
    doc.text("Unit Price", margin + 142, y + 5.3, { align: "right" });
    doc.text("Amount (KWD)", pageWidth - margin - 3, y + 5.3, { align: "right" });
    y += 8;
  };
  drawTableHeader();

  const lines = invoice.lines ?? [];
  if (lines.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(152, 162, 179);
    doc.text("No work lines for this month.", pageWidth / 2, y + 8, { align: "center" });
    y += 14;
  } else {
    for (const line of lines) {
      if (y > pageHeight - 60) {
        doc.addPage();
        y = 16;
        drawTableHeader();
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(16, 24, 40);
      const desc = line.title || "Work";
      doc.text(desc.slice(0, 55), margin + 3, y + 5);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(102, 112, 133);
      doc.text(slashDate(line.recordDate), margin + 3, y + 9.2);

      doc.setFontSize(8.5);
      doc.setTextColor(52, 64, 84);
      doc.text(Number(line.quantity || 0).toFixed(2), margin + 110, y + 6, { align: "right" });
      doc.text(money(line.rate), margin + 142, y + 6, { align: "right" });
      doc.setFont("helvetica", "bold");
      doc.setTextColor(16, 24, 40);
      doc.text(money(line.amount), pageWidth - margin - 3, y + 6, { align: "right" });

      y += 11.5;
      doc.setDrawColor(228, 231, 236);
      doc.line(margin, y, pageWidth - margin, y);
    }
  }

  y += 6;
  if (y > pageHeight - 75) {
    doc.addPage();
    y = 18;
  }

  // Totals box (right-aligned)
  const boxX = pageWidth - margin - 78;
  const boxW = 78;
  const drawSummaryRow = (label: string, val: string, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(bold ? 16 : 102, bold ? 24 : 112, bold ? 40 : 133);
    doc.text(label, boxX + 2, y);
    doc.text(val, pageWidth - margin - 2, y, { align: "right" });
    y += 5;
  };

  drawSummaryRow("Subtotal", money(invoice.subtotal));
  drawSummaryRow("Discount", `-${money(invoice.discount)}`);
  drawSummaryRow("Tax", money(invoice.tax));
  const baseFee = Number(invoice.baseFee || 0);
  if (baseFee > 0) {
    const serviceName = primaryServiceLabel(invoice.primaryService);
    const baseLabel = serviceName ? `${serviceName} Fee` : "Monthly base fee";
    drawSummaryRow(baseLabel, money(baseFee));
  }

  y += 1;
  const total = Number(invoice.total || 0);
  doc.setFillColor(245, 150, 34);
  doc.rect(boxX, y, boxW, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text("TOTAL", boxX + 3, y + 5.3);
  doc.text(`${money(total)} KWD`, pageWidth - margin - 3, y + 5.3, { align: "right" });
  y += 12;

  const payments = invoice.payments ?? [];
  for (const p of payments) {
    drawSummaryRow(`Paid on ${slashDate(p.date)}`, `${money(p.amount)} KWD`);
  }

  const advanceApplied = Number(invoice.advanceApplied || 0);
  if (advanceApplied > 0) {
    drawSummaryRow("Advance carried forward", `${money(advanceApplied)} KWD`);
  }

  doc.setDrawColor(16, 24, 40);
  doc.line(boxX, y - 2, pageWidth - margin, y - 2);
  y += 2;
  drawSummaryRow("Amount Due", `${money(invoice.balanceDue)} KWD`, true);

  const advanceBalance = Number(invoice.advanceBalance || 0);
  if (advanceBalance > 0) {
    drawSummaryRow("Advance Balance", `${money(advanceBalance)} KWD`, true);
  }

  y += 4;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(16, 24, 40);
  doc.text("Total amount in words:", pageWidth - margin, y, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setTextColor(102, 112, 133);
  doc.text(amountInWords(total), pageWidth - margin, y + 4.5, { align: "right" });

  return doc.output("blob");
}

/**
 * Only phones should get the OS share sheet: on Windows/macOS Chrome it pops
 * the generic "Share" dialog instead of opening the client's WhatsApp chat,
 * which looks like a broken link to the operator.
 */
function isMobileBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const uaData = (
    navigator as Navigator & { userAgentData?: { mobile?: boolean } }
  ).userAgentData;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true;
  // iPadOS 13+ reports Macintosh in userAgent with touch points > 1
  if (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent)) return true;
  return uaData?.mobile === true;
}

export type InvoicePdfDownload = {
  fileName: string;
  blobUrl: string;
  waUrl: string;
};

/**
 * Builds a blob URL for an explicit <a download> click. Programmatic downloads
 * get blocked by some production browsers, so the UI owns the actual click.
 */
function pdfDownload(blob: Blob, fileName: string, waUrl = ""): InvoicePdfDownload {
  const blobUrl = URL.createObjectURL(blob);
  // Keep the blob alive long enough for the operator to save the file.
  setTimeout(() => URL.revokeObjectURL(blobUrl), 300_000);
  return { fileName, blobUrl, waUrl };
}

export function prepareInvoicePdfDownload(invoice: InvoicePreviewData): InvoicePdfDownload {
  return pdfDownload(buildInvoicePdfBlob(invoice), `${invoice.invoiceNo || "invoice"}.pdf`);
}

/**
 * Generates the invoice PDF, triggers native share on mobile (or opens WhatsApp
 * Web/Desktop with the pre-filled summary on desktop and hands back a blob URL
 * for an explicit Download PDF click).
 */
export async function shareOrDownloadInvoicePdf(
  invoice: InvoicePreviewData,
  phoneDigits: string,
  summaryText: string
): Promise<InvoicePdfDownload | null> {
  const blob = buildInvoicePdfBlob(invoice);
  const safeBase = (displayInvoiceNo(invoice.invoiceNo) || "invoice").replace(
    /[^a-zA-Z0-9._-]/g,
    "_"
  );
  const fileName = `${safeBase}.pdf`;
  const file = new File([blob], fileName, { type: "application/pdf" });

  if (
    isMobileBrowser() &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: displayInvoiceNo(invoice.invoiceNo) || "Invoice",
        text: summaryText,
      });
      return null;
    } catch (err) {
      // If user explicitly cancelled the share sheet, don't open wa.me unexpectedly
      if (err instanceof Error && err.name === "AbortError") {
        return null;
      }
      // Otherwise fall through to download + wa.me
    }
  }

  const download = pdfDownload(blob, fileName);

  // Trigger the PDF download immediately in the same click gesture so the
  // operator has the file ready to attach in WhatsApp Desktop/Web.
  const dlLink = document.createElement("a");
  dlLink.href = download.blobUrl;
  dlLink.download = fileName;
  dlLink.style.display = "none";
  document.body.appendChild(dlLink);
  dlLink.click();
  dlLink.remove();

  const waUrl = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(summaryText)}`;
  // Open from the same click gesture: window.open after an await is blocked by
  // popup blockers in production browsers.
  const waLink = document.createElement("a");
  waLink.href = waUrl;
  waLink.target = "_blank";
  waLink.rel = "noopener,noreferrer";
  document.body.appendChild(waLink);
  waLink.click();
  waLink.remove();
  return { ...download, waUrl };
}
