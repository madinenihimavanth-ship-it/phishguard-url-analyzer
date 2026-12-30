import { redirect } from "next/navigation";
import DashboardClient from "@/components/DashboardClient";
import { getAuthUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }
  return <DashboardClient user={{ name: user.name, email: user.email }} />;
}
