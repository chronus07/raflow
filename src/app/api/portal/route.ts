import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { listAvailability, listSongs, listUsers, listWeeks } from "@/lib/db";

export async function GET() {
  const auth = await requireActiveUser();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  const { user } = auth;
  const isLeader = user.accessLevel === "Líder";
  const allUsers = listUsers();
  const weeks = listWeeks();
  const songs = listSongs();

  // Regular members see active member names/roles for schedule display and their own availability.
  // Leaders receive full availability matrix and pending user queue.
  const members = allUsers.filter((u) => u.status === "ACTIVE");
  const pendingUsers = isLeader ? allUsers.filter((u) => u.status === "PENDING") : [];
  const blockedUsers = isLeader ? allUsers.filter((u) => u.status === "BLOCKED") : [];
  const availability = isLeader ? listAvailability() : listAvailability(user.id);

  return NextResponse.json({
    user,
    weeks,
    songs,
    members,
    pendingUsers,
    blockedUsers,
    availability,
  });
}
