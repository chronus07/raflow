import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { requireLeader } from "@/lib/auth";
import { getDb, listWeeks, resequenceMonthWeeks } from "@/lib/db";

import { isValidMonthId } from "@/lib/types";

export async function POST(request: Request) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  try {
    const body = await request.json();
    const rawMonth = String(body.monthId || "2027-01").trim();
    const monthId = isValidMonthId(rawMonth) ? rawMonth : "2027-01";
    const label = String(body.label || "").trim();
    const title = String(body.title || "").trim();
    const rehearsalDate = String(body.rehearsalDate || "").trim();
    const rehearsalTime = String(body.rehearsalTime || "20:00").trim();
    const serviceDate = String(body.serviceDate || "").trim();
    const serviceTime = String(body.serviceTime || "19:00").trim();

    if (!label || !title || !rehearsalDate || !serviceDate) {
      return NextResponse.json(
        { error: "Preencha semana, título, data do ensaio e data do culto." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const maxRes = await db.execute({
      sql: "SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM weeks WHERE month_id = ?",
      args: [monthId],
    });
    const maxOrder = Number(maxRes.rows[0]?.maxOrder ?? 0);

    const id = "w_" + crypto.randomUUID().slice(0, 8);
    const emptyRoster = {
      Ministro: "",
      "Backing 1": "",
      "Backing 2": "",
      "Backing 3": "",
      Violão: "",
      Guitarra: "",
      Teclado: "",
      Baixo: "",
      Bateria: "",
    };

    await db.execute({
      sql: `INSERT INTO weeks (id, month_id, label, title, rehearsal_date, rehearsal_time, service_date, service_time, minister_name, roster_json, guests_json, guest_ministry, moises_url, setlist_json, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, '[]', '', '', '[]', ?)`,
      args: [
        id,
        monthId,
        label,
        title,
        rehearsalDate,
        rehearsalTime,
        serviceDate,
        serviceTime,
        JSON.stringify(emptyRoster),
        maxOrder + 1,
      ],
    });

    await resequenceMonthWeeks(monthId);
    return NextResponse.json({ weeks: await listWeeks(monthId) }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Erro ao criar nova semana." },
      { status: 500 }
    );
  }
}
