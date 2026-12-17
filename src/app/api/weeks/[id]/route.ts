import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import { getDb, listAvailability, listUsers, listWeeks } from "@/lib/db";
import { getWeekConflictLabel, normalizeSetlist } from "@/lib/types";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  try {
    const { id: weekId } = await context.params;
    const body = await request.json();

    const db = await getDb();
    const existingRes = await db.execute({
      sql: "SELECT * FROM weeks WHERE id = ?",
      args: [weekId],
    });
    const existing = existingRes.rows[0];

    if (!existing) {
      return NextResponse.json({ error: "Semana não encontrada." }, { status: 404 });
    }

    const roster: Record<string, string> =
      body.roster && typeof body.roster === "object"
        ? body.roster
        : JSON.parse(String(existing.roster_json || "{}"));

    const setlist = Array.isArray(body.setlist)
      ? normalizeSetlist(body.setlist)
      : normalizeSetlist(
          JSON.parse(String(existing.setlist_json || "[]")),
          String(existing.minister_name || "")
        );

    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim()
        : String(existing.title);

    const [users, availList] = await Promise.all([
      listUsers(),
      listAvailability(),
    ]);

    for (const [roleName, personName] of Object.entries(roster)) {
      if (!personName) continue;
      const member = users.find((u) => u.name === personName);
      if (!member || member.status !== "ACTIVE") {
        return NextResponse.json(
          { error: `${personName} não está ativo(a) no ministério.` },
          { status: 400 }
        );
      }
      if (!member.roles.includes(roleName)) {
        return NextResponse.json(
          { error: `${personName} não possui a função "${roleName}" cadastrada.` },
          { status: 400 }
        );
      }
      const av = availList.find((a) => a.userId === member.id && a.weekId === weekId);
      const thuOk = av ? av.thuOk : true;
      const sunOk = av ? av.sunOk : true;
      if (!thuOk || !sunOk) {
        return NextResponse.json(
          {
            error: `${personName} está indisponível nesta semana (${getWeekConflictLabel(thuOk, sunOk)}) e não pode ser escalado(a).`,
          },
          { status: 400 }
        );
      }
    }

    const ministerName =
      typeof body.ministerName === "string"
        ? body.ministerName
        : roster.Ministro || String(existing.minister_name || "");

    await db.execute({
      sql: "UPDATE weeks SET title = ?, minister_name = ?, roster_json = ?, setlist_json = ? WHERE id = ?",
      args: [
        title,
        ministerName,
        JSON.stringify(roster),
        JSON.stringify(setlist),
        weekId,
      ],
    });

    return NextResponse.json({
      weeks: await listWeeks(String(existing.month_id || "2027-01")),
    });
  } catch {
    return NextResponse.json(
      { error: "Erro ao atualizar escala da semana." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  const { id: weekId } = await context.params;
  const db = await getDb();
  const rowRes = await db.execute({
    sql: "SELECT month_id FROM weeks WHERE id = ?",
    args: [weekId],
  });
  const monthId = String(rowRes.rows[0]?.month_id || "2027-01");
  await db.execute({ sql: "DELETE FROM weeks WHERE id = ?", args: [weekId] });
  return NextResponse.json({ weeks: await listWeeks(monthId) });
}
