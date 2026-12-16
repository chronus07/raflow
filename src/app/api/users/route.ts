import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import { listUsers } from "@/lib/db";

export async function GET() {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  return NextResponse.json({ users: await listUsers() });
}
