import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { getDb, listAvailability } from "@/lib/db";

export async function PUT(request: Request) {
  const auth = await requireActiveUser();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  try {
    const body = await request.json();
    const weekId = String(body.weekId || "");
    const thuOk = Boolean(body.thuOk);
    const sunOk = Boolean(body.sunOk);
    const reason = String(body.reason || "").trim();

    if (!weekId) {
      return NextResponse.json({ error: "Semana inválida." }, { status: 400 });
    }

    const db = getDb();
    const weekRow = db
      .prepare("SELECT id, roster_json FROM weeks WHERE id = ?")
      .get(weekId) as { id: string; roster_json: string } | undefined;

    if (!weekRow) {
      return NextResponse.json({ error: "Semana não encontrada." }, { status: 404 });
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO availability (user_id, week_id, thu_ok, sun_ok, reason, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, week_id) DO UPDATE SET
         thu_ok = excluded.thu_ok,
         sun_ok = excluded.sun_ok,
         reason = excluded.reason,
         updated_at = excluded.updated_at`
    ).run(auth.user.id, weekId, thuOk ? 1 : 0, sunOk ? 1 : 0, reason, now);

    // Enforce consistency: if user is now unavailable (either Thu or Sun), remove them from that week's roster
    let removedFromRoles: string[] = [];
    if (!thuOk || !sunOk) {
      const roster = JSON.parse(weekRow.roster_json || "{}") as Record<string, string>;
      let changed = false;
      for (const [role, assignedName] of Object.entries(roster)) {
        if (assignedName === auth.user.name) {
          roster[role] = "";
          removedFromRoles.push(role);
          changed = true;
        }
      }
      if (changed) {
        db.prepare("UPDATE weeks SET roster_json = ? WHERE id = ?").run(
          JSON.stringify(roster),
          weekId
        );
      }
    }

    return NextResponse.json({
      ok: true,
      removedFromRoles,
      availability: listAvailability(
        auth.user.accessLevel === "Líder" ? undefined : auth.user.id
      ),
    });
  } catch {
    return NextResponse.json(
      { error: "Erro ao salvar disponibilidade." },
      { status: 500 }
    );
  }
}
