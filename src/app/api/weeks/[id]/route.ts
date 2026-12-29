import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import { getDb, listAvailability, listUsers, listWeeks, resequenceMonthWeeks } from "@/lib/db";
import {
  getRequiredMemberRole,
  getWeekConflictLabel,
  NO_ROLE_VALUE,
  normalizeGuests,
  normalizeRoster,
  normalizeSetlist,
} from "@/lib/types";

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

    const roster: Record<string, string> = normalizeRoster(
      body.roster && typeof body.roster === "object"
        ? body.roster
        : JSON.parse(String(existing.roster_json || "{}"))
    );

    const setlist = Array.isArray(body.setlist)
      ? normalizeSetlist(body.setlist)
      : normalizeSetlist(
          JSON.parse(String(existing.setlist_json || "[]")),
          String(existing.minister_name || "")
        );

    const guests = Array.isArray(body.guests)
      ? normalizeGuests(body.guests)
      : normalizeGuests(JSON.parse(String(existing.guests_json || "[]")));

    const guestMinistry =
      typeof body.guestMinistry === "string"
        ? body.guestMinistry.trim()
        : String(existing.guest_ministry || "");

    let moisesUrl =
      typeof body.moisesUrl === "string"
        ? body.moisesUrl.trim()
        : String(existing.moises_url || "");
    if (moisesUrl && !/^https?:\/\//i.test(moisesUrl)) {
      moisesUrl = `https://${moisesUrl}`;
    }

    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim()
        : String(existing.title);

    const [users, availList] = await Promise.all([
      listUsers(),
      listAvailability(),
    ]);

    for (const [roleName, personName] of Object.entries(roster)) {
      if (!personName || personName === NO_ROLE_VALUE) continue;
      const member = users.find((u) => u.name === personName);
      if (!member || member.status !== "ACTIVE") {
        return NextResponse.json(
          { error: `${personName} não está ativo(a) no ministério.` },
          { status: 400 }
        );
      }
      const requiredRole = getRequiredMemberRole(roleName);
      if (!member.roles.includes(requiredRole)) {
        return NextResponse.json(
          { error: `${personName} não possui a função "${requiredRole}" cadastrada.` },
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

    const label =
      typeof body.label === "string" && body.label.trim()
        ? body.label.trim()
        : String(existing.label);

    const rehearsalDate =
      typeof body.rehearsalDate === "string" && body.rehearsalDate.trim()
        ? body.rehearsalDate.trim()
        : String(existing.rehearsal_date);

    const rehearsalTime =
      typeof body.rehearsalTime === "string" && body.rehearsalTime.trim()
        ? body.rehearsalTime.trim()
        : String(existing.rehearsal_time);

    const serviceDate =
      typeof body.serviceDate === "string" && body.serviceDate.trim()
        ? body.serviceDate.trim()
        : String(existing.service_date);

    const serviceTime =
      typeof body.serviceTime === "string" && body.serviceTime.trim()
        ? body.serviceTime.trim()
        : String(existing.service_time);

    const guestMinister =
      guests.find((g) => g.role === "Ministro")?.name || "";
    const ministerName =
      roster.Ministro && roster.Ministro !== NO_ROLE_VALUE
        ? roster.Ministro
        : guestMinister;

    await db.execute({
      sql: `UPDATE weeks
            SET label = ?, title = ?, rehearsal_date = ?, rehearsal_time = ?, service_date = ?, service_time = ?, minister_name = ?, roster_json = ?, guests_json = ?, guest_ministry = ?, moises_url = ?, setlist_json = ?
            WHERE id = ?`,
      args: [
        label,
        title,
        rehearsalDate,
        rehearsalTime,
        serviceDate,
        serviceTime,
        ministerName,
        JSON.stringify(roster),
        JSON.stringify(guests),
        guestMinistry,
        moisesUrl,
        JSON.stringify(setlist),
        weekId,
      ],
    });

    const monthId = String(existing.month_id || "2027-01");
    await resequenceMonthWeeks(monthId);

    return NextResponse.json({
      weeks: await listWeeks(monthId),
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
  await resequenceMonthWeeks(monthId);
  return NextResponse.json({ weeks: await listWeeks(monthId) });
}
