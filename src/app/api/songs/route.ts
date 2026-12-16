import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { requireActiveUser } from "@/lib/auth";
import { getDb, listSongs } from "@/lib/db";

export async function POST(request: Request) {
  const auth = await requireActiveUser();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  if (auth.user.accessLevel !== "Líder" && auth.user.accessLevel !== "Ministro") {
    return NextResponse.json(
      { error: "Apenas Líderes e Ministros podem adicionar músicas ao mural." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const title = String(body.title || "").trim();
    const artist = String(body.artist || "Ministério Local").trim();
    const bpm = String(body.bpm || "70 BPM • 4/4").trim();
    const level = ["Dominada", "Em Ensaio", "Nova"].includes(body.level)
      ? body.level
      : "Nova";
    const category = String(body.category || "Adoração").trim();
    const keys = Array.isArray(body.keys) ? body.keys : [];
    const youtubeUrl = String(body.youtubeUrl || "").trim();
    const cifraUrl = String(body.cifraUrl || "").trim();
    const x = typeof body.x === "number" ? Math.round(body.x) : 770;
    const y = typeof body.y === "number" ? Math.round(body.y) : 120;

    if (!title) {
      return NextResponse.json({ error: "Informe o nome da música." }, { status: 400 });
    }

    const id = "song_" + crypto.randomUUID().slice(0, 8);
    const db = await getDb();
    await db.execute({
      sql: `INSERT INTO songs (id, title, artist, bpm, level, category, x, y, keys_json, youtube_url, cifra_url)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, title, artist, bpm, level, category, x, y, JSON.stringify(keys), youtubeUrl, cifraUrl],
    });

    return NextResponse.json({ songs: await listSongs() }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Erro ao criar música." }, { status: 500 });
  }
}
