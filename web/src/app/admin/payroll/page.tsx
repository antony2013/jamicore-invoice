import { redirect } from "next/navigation";

/** Payroll lives in the Payroll tab on the Staff page (like Client Records
 * inside a client). Keep this route as a redirect for old links. */
export default function AdminPayrollPage() {
  redirect("/admin/staff?tab=payroll");
}
