"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { signOut } from "next-auth/react";
import { FileText } from "lucide-react";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import NotificationBell from "@/components/NotificationBell";
import PresenceHeartbeat, { sendPresenceLeave } from "@/components/PresenceHeartbeat";

export default function AppShell({
  role,
  title,
  subtitle,
  actions,
  nav,
  headerBrand,
  hideHeader,
  children,
}: {
  role: "admin" | "staff";
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  nav?: Array<{ href: string; label: string }>;
  headerBrand?: { name: string; subtitle?: string };
  hideHeader?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const baseItems =
    nav ??
    (role === "admin"
      ? [
          { href: "/admin/dashboard", label: "Dashboard" },
          { href: "/admin/messages", label: "Messages" },
          { href: "/admin/history", label: "History" },
          { href: "/admin/clients", label: "Clients" },
          { href: "/admin/billing", label: "Billing" },
          { href: "/admin/staff", label: "Staff" },
          { href: "/admin/payroll", label: "Payroll" },
          { href: "/admin/reports", label: "Reports" },
          { href: "/admin/reports/trash", label: "Trash" },
          { href: "/admin/audit", label: "Audit log" },
        ]
      : [
          { href: "/staff/dashboard", label: "Dashboard" },
          { href: "/staff/history", label: "History" },
          { href: "/staff/clients", label: "Client" },
          { href: "/staff/salary", label: "Salary" },
        ]);

  // Payment content lives inside the client's Client Records section, so the
  // side menu stays the same on every admin page.
  const items = baseItems;

  // One active item only: the deepest matching path wins, so /reports/trash
  // does not also light up /reports. Query strings are ignored here.
  const pathOf = (href: string) => href.split("?")[0];
  const activeHref = items
    .map((item) => pathOf(item.href))
    .filter((href) => pathname === href || pathname.startsWith(href + "/"))
    .sort((a, b) => b.length - a.length)[0];

  // On phones the nav scrolls sideways; keep the active item in view so a
  // deep link (Trash, Audit log) never lands on an apparently unselected tab.
  const navRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>("a.active");
    if (!active) return;
    const navBox = nav.getBoundingClientRect();
    const linkBox = active.getBoundingClientRect();
    if (linkBox.left < navBox.left || linkBox.right > navBox.right) {
      nav.scrollTo({
        left: nav.scrollLeft + (linkBox.left - navBox.left) - 12,
        behavior: "smooth",
      });
    }
  }, [pathname]);

  return (
    <div className="dc-root">
      <aside className="dc-sidebar">
        <div className="dc-logo">
          <img src="/logo-white.png" alt="JamiCore" className="dc-logo-img" />
          <span className="dc-logo-text">Invoice Desk</span>
        </div>
        <nav className="dc-nav" ref={navRef}>
          {items.map((item) => {
            const active = activeHref === pathOf(item.href);
            return (
              <Link key={item.href} href={item.href} className={active ? "active" : undefined}>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="dc-footer">
          <span className="dc-role">{role === "admin" ? "Admin" : "Staff"}</span>
          <br />
          <button
            type="button"
            onClick={() => {
              if (role === "staff") sendPresenceLeave();
              void signOut({ callbackUrl: "/login" });
            }}
            className="text-left text-[13px] text-[#CBD5E1] hover:text-white"
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="dc-main">
        {role === "staff" && <PresenceHeartbeat />}
        {role === "staff" && <ImpersonationBanner />}
        {hideHeader ? null : (
        <header className={`dc-header ${headerBrand ? "dc-topbar" : ""}`}>
          {headerBrand ? (
            <div className="flex items-center gap-3">
              <span className="dc-brand-tile">
                <FileText className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="dc-brand-name">{headerBrand.name}</div>
                {headerBrand.subtitle ? (
                  <div className="dc-brand-sub">{headerBrand.subtitle}</div>
                ) : null}
              </div>
            </div>
          ) : (
            <div>
              <h1 className="m-0 text-[26px] font-semibold">{title}</h1>
              {subtitle ? <p className="mt-1 text-sm text-[#475467]">{subtitle}</p> : null}
            </div>
          )}
          <div className="dc-header-actions">
            <NotificationBell />
            {actions}
          </div>
        </header>
        )}
        {children}
      </main>
    </div>
  );
}
