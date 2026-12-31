"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ScrollToTopFab } from "@/components/ScrollToTopFab";

const Navbar = dynamic(() => import("@/components/Navbar").then((mod) => ({ default: mod.Navbar })), {
  ssr: true,
});

const Footer = dynamic(() => import("@/components/Footer").then((mod) => ({ default: mod.Footer })), {
  ssr: true,
});

const SiteFeedback = dynamic(
  () => import("@/components/SiteFeedback").then((mod) => ({ default: mod.SiteFeedback })),
  { ssr: true },
);

export function RouteSiteChrome({ children }: { children: ReactNode }) {
  const isStandalone = usePathname() === "/johnyohannes";

  return (
    <>
      {!isStandalone && <Navbar />}
      <main className="flex-1 relative z-10 w-full">{children}</main>
      {!isStandalone && (
        <>
          <ScrollToTopFab />
          <SiteFeedback />
          <Footer />
        </>
      )}
    </>
  );
}
