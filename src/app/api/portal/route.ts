import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { listAvailability, listCategories, listSongs, listUsers, listWeeks } from "@/lib/db";
import { isValidMonthId } from "@/lib/types";

export async function GET(request: Request) {
  const auth = await requireActiveUser();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  const url = new URL(request.url);
  const rawMonth = url.searchParams.get("month") || "2027-01";
  const monthId = isValidMonthId(rawMonth) ? rawMonth : "2027-01";

  const { user } = auth;
  const isLeader = user.accessLevel === "Líder";
  const [allUsers, weeks, songs, categories, availability] = await Promise.all([
    listUsers(),
    listWeeks(monthId),
    listSongs(),
    listCategories(),
    isLeader ? listAvailability() : listAvailability(user.id),
  ]);

  const members = allUsers.filter((u) => u.status === "ACTIVE");
  const pendingUsers = isLeader ? allUsers.filter((u) => u.status === "PENDING") : [];
  const blockedUsers = isLeader ? allUsers.filter((u) => u.status === "BLOCKED") : [];

  return NextResponse.json({
    user,
    monthId,
    weeks,
    songs,
    categories,
    members,
    pendingUsers,
    blockedUsers,
    availability,
  });
}
