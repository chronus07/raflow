import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import { getDb, listAvailability, listUsers, listWeeks } from "@/lib/db";
import { getWeekConflictLabel } from "@/lib/types";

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

    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM weeks WHERE id = ?")
      .get(weekId) as
      | {
          id: string;
          title: string;
          minister_name: string;
          roster_json: string;
          setlist_json: string;
        }
      | undefined;

    if (!existing) {
      return NextResponse.json({ error: "Semana não encontrada." }, { status: 404 });
    }

    const roster: Record<string, string> =
      body.roster && typeof body.roster === "object"
        ? body.roster
        : JSON.parse(existing.roster_json || "{}");

    const setlist: string[] = Array.isArray(body.setlist)
      ? body.setlist.map(String)
      : JSON.parse(existing.setlist_json || "[]");

    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim()
        : existing.title;

    // Server-side validation: every assigned person MUST be ACTIVE, have the role, and be available on BOTH Thu and Sun
    const users = listUsers();
    const availList = listAvailability();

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
        : roster.Ministro || existing.minister_name;

    db.prepare(
      "UPDATE weeks SET title = ?, minister_name = ?, roster_json = ?, setlist_json = ? WHERE id = ?"
    ).run(
      title,
      ministerName,
      JSON.stringify(roster),
      JSON.stringify(setlist),
      weekId
    );

    return NextResponse.json({ weeks: listWeeks() });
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
  const db = getDb();
  db.prepare("DELETE FROM weeks WHERE id = ?").run(weekId);
  return NextResponse.json({ weeks: listWeeks() });
}
