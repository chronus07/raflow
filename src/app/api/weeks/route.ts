import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { requireLeader } from "@/lib/auth";
import { getDb, listWeeks } from "@/lib/db";

export async function POST(request: Request) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  try {
    const body = await request.json();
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
    const maxRes = await db.execute(
      "SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM weeks"
    );
    const maxOrder = Number(maxRes.rows[0]?.maxOrder ?? 0);

    const id = "w_" + crypto.randomUUID().slice(0, 8);
    const emptyRoster = {
      Ministro: "",
      Backing: "",
      Violão: "",
      Guitarra: "",
      Teclado: "",
      Baixo: "",
      Bateria: "",
    };

    await db.execute({
      sql: `INSERT INTO weeks (id, month_id, label, title, rehearsal_date, rehearsal_time, service_date, service_time, minister_name, roster_json, setlist_json, sort_order)
            VALUES (?, '2027-01', ?, ?, ?, ?, ?, ?, '', ?, '[]', ?)`,
      args: [
        id,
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

    return NextResponse.json({ weeks: await listWeeks() }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Erro ao criar nova semana." },
      { status: 500 }
    );
  }
}
