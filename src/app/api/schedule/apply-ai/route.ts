import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import {
  getDb,
  listAvailability,
  listUsers,
  listWeeks,
  resequenceMonthWeeks,
} from "@/lib/db";
import {
  getRequiredMemberRole,
  getWeekConflictLabel,
  isValidMonthId,
  NO_ROLE_VALUE,
  normalizeRoster,
} from "@/lib/types";

interface ApplyWeekInput {
  weekId: string;
  roster: Record<string, string>;
}

export async function POST(request: Request) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json(
      { error: auth.error.message },
      { status: auth.error.status }
    );
  }

  try {
    const body = await request.json();
    const rawMonth = String(body.monthId || "2027-01").trim();
    const monthId = isValidMonthId(rawMonth) ? rawMonth : "2027-01";
    const items: ApplyWeekInput[] = Array.isArray(body.weeks) ? body.weeks : [];

    if (items.length === 0) {
      return NextResponse.json(
        { error: "Nenhuma semana enviada para aplicar." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [users, availList, monthWeeks] = await Promise.all([
      listUsers(),
      listAvailability(),
      listWeeks(monthId),
    ]);

    for (const item of items) {
      const existing = monthWeeks.find((w) => w.id === item.weekId);
      if (!existing || existing.guestMinistry) continue;

      const roster = normalizeRoster(item.roster);
      const usedInWeek = new Set<string>();
      for (const [roleName, personName] of Object.entries(roster)) {
        if (!personName || personName === NO_ROLE_VALUE) continue;
        if (usedInWeek.has(personName)) {
          return NextResponse.json(
            {
              error: `${personName} não pode ocupar duas funções no mesmo culto.`,
            },
            { status: 400 }
          );
        }
        usedInWeek.add(personName);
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
            {
              error: `${personName} não possui a função "${requiredRole}" cadastrada.`,
            },
            { status: 400 }
          );
        }
        const av = availList.find(
          (a) => a.userId === member.id && a.weekId === item.weekId
        );
        const thuOk = av ? av.thuOk : true;
        const sunOk = av ? av.sunOk : true;
        if (!thuOk || !sunOk) {
          return NextResponse.json(
            {
              error: `${personName} está indisponível nesta semana (${getWeekConflictLabel(thuOk, sunOk)}).`,
            },
            { status: 400 }
          );
        }
      }

      const ministerName =
        roster.Ministro && roster.Ministro !== NO_ROLE_VALUE
          ? roster.Ministro
          : existing.ministerName;

      await db.execute({
        sql: "UPDATE weeks SET roster_json = ?, minister_name = ? WHERE id = ?",
        args: [JSON.stringify(roster), ministerName, item.weekId],
      });
    }

    await resequenceMonthWeeks(monthId);
    return NextResponse.json({ weeks: await listWeeks(monthId) });
  } catch {
    return NextResponse.json(
      { error: "Erro ao aplicar escala gerada pela IA." },
      { status: 500 }
    );
  }
}
