"use client";

import { usePathname } from "next/navigation";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";

export function AppChrome({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const privateRoutes = ["/plan", "/account", "/onboarding", "/learn", "/timeline", "/invite"];
  const minimal = pathname === "/login" || pathname.startsWith("/auth/") || privateRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
  if (minimal) return <main>{children}</main>;
  return <><Header /><main>{children}</main><Footer /></>;
}
