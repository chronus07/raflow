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
    const singleWeekId = String(body.weekId || "").trim();
    const weekIds: string[] = Array.isArray(body.weekIds)
      ? body.weekIds.map((w: unknown) => String(w || "").trim()).filter(Boolean)
      : singleWeekId
        ? [singleWeekId]
        : [];
    const thuOk = Boolean(body.thuOk);
    const sunOk = Boolean(body.sunOk);
    const reason = String(body.reason || "").trim();

    if (weekIds.length === 0) {
      return NextResponse.json({ error: "Semana inválida." }, { status: 400 });
    }

    const requestedUserId =
      typeof body.userId === "string" && body.userId.trim()
        ? body.userId.trim()
        : auth.user.id;

    if (
      requestedUserId !== auth.user.id &&
      auth.user.accessLevel !== "Líder"
    ) {
      return NextResponse.json(
        { error: "Somente líderes podem alterar a disponibilidade de outros membros." },
        { status: 403 }
      );
    }

    const db = await getDb();
    let targetUserId = auth.user.id;
    let targetUserName = auth.user.name;

    if (requestedUserId !== auth.user.id) {
      const targetRes = await db.execute({
        sql: "SELECT id, name FROM users WHERE id = ?",
        args: [requestedUserId],
      });
      const targetRow = targetRes.rows[0];
      if (!targetRow) {
        return NextResponse.json(
          { error: "Integrante não encontrado." },
          { status: 404 }
        );
      }
      targetUserId = String(targetRow.id);
      targetUserName = String(targetRow.name);
    }

    const now = new Date().toISOString();
    const removedFromRoles: string[] = [];

    for (const weekId of weekIds) {
      const weekRes = await db.execute({
        sql: "SELECT id, roster_json FROM weeks WHERE id = ?",
        args: [weekId],
      });
      const weekRow = weekRes.rows[0];
      if (!weekRow) {
        if (weekIds.length === 1) {
          return NextResponse.json({ error: "Semana não encontrada." }, { status: 404 });
        }
        continue;
      }

      await db.execute({
        sql: `INSERT INTO availability (user_id, week_id, thu_ok, sun_ok, reason, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)
              ON CONFLICT(user_id, week_id) DO UPDATE SET
                thu_ok = excluded.thu_ok,
                sun_ok = excluded.sun_ok,
                reason = excluded.reason,
                updated_at = excluded.updated_at`,
        args: [targetUserId, weekId, thuOk ? 1 : 0, sunOk ? 1 : 0, reason, now],
      });

      if (!thuOk || !sunOk) {
        const roster = JSON.parse(String(weekRow.roster_json || "{}")) as Record<string, string>;
        let changed = false;
        for (const [role, assignedName] of Object.entries(roster)) {
          if (assignedName === targetUserName) {
            roster[role] = "";
            removedFromRoles.push(role);
            changed = true;
          }
        }
        if (changed) {
          await db.execute({
            sql: "UPDATE weeks SET roster_json = ? WHERE id = ?",
            args: [JSON.stringify(roster), weekId],
          });
        }
      }
    }

    return NextResponse.json({
      ok: true,
      removedFromRoles,
      availability: await listAvailability(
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
