import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { listAvailability, listCategories, listSongs, listUsers, listWeeks } from "@/lib/db";
import PortalApp from "@/components/PortalApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user || user.status !== "ACTIVE") {
    redirect("/login");
  }

  const initialMonthId = "2027-01";
  const isLeader = user.accessLevel === "Líder";
  const [allUsers, weeks, songs, categories, availability] = await Promise.all([
    listUsers(),
    listWeeks(initialMonthId),
    listSongs(),
    listCategories(),
    isLeader ? listAvailability() : listAvailability(user.id),
  ]);

  const members = allUsers.filter((u) => u.status === "ACTIVE");
  const pendingUsers = isLeader
    ? allUsers.filter((u) => u.status === "PENDING")
    : [];
  const blockedUsers = isLeader
    ? allUsers.filter((u) => u.status === "BLOCKED")
    : [];

  return (
    <PortalApp
      initialUser={user}
      initialMonthId={initialMonthId}
      initialWeeks={weeks}
      initialSongs={songs}
      initialCategories={categories}
      initialMembers={members}
      initialPendingUsers={pendingUsers}
      initialBlockedUsers={blockedUsers}
      initialAvailability={availability}
    />
  );
}
