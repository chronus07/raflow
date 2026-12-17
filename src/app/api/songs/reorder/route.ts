import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import { getDb, listSongs } from "@/lib/db";

export async function POST(request: Request) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  try {
    const body = await request.json();
    const updates = Array.isArray(body.updates) ? body.updates : [];

    const db = await getDb();
    for (const u of updates) {
      if (!u || typeof u.id !== "string") continue;
      const x = Math.round(Number(u.x || 24));
      const y = Math.round(Number(u.y || 56));
      const category = String(u.category || "Adoração");
      await db.execute({
        sql: "UPDATE songs SET x = ?, y = ?, category = ? WHERE id = ?",
        args: [x, y, category, u.id],
      });
    }

    return NextResponse.json({ songs: await listSongs() });
  } catch {
    return NextResponse.json(
      { error: "Erro ao reorganizar cards do mural." },
      { status: 500 }
    );
  }
}
