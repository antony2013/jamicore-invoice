import ReportsLibraryView from "@/components/ReportsLibraryView";

/**
 * Trash is its own route so the side menu can link to it (and highlight it).
 */
export default function StaffReportsTrashPage() {
  return <ReportsLibraryView initialTab="trash" />;
}
