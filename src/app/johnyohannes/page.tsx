import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { isJohnyohannesOwnerEmail } from "@/lib/johnyohannes/auth";
import { verifySession } from "@/lib/session";
import { JohnyohannesWorkbench } from "./JohnyohannesWorkbench";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Johnyohannes | XAUUSD Bias Workbench",
  description:
    "A standalone workspace for documenting an evidence-based ICT analysis of Gold (XAUUSD).",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function JohnyohannesPage() {
  const cookieStore = await cookies();
  const session =
    verifySession(cookieStore.get("student_session")?.value) ??
    verifySession(cookieStore.get("admin_session")?.value);

  if (!session) {
    redirect("/");
  }

  if (
    (session.userType !== "student" && session.userType !== "admin") ||
    !isJohnyohannesOwnerEmail(session.email)
  ) {
    notFound();
  }

  return <JohnyohannesWorkbench />;
}
