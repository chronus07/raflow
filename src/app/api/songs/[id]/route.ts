import { NextResponse } from "next/server";
import { requireActiveUser, requireLeader } from "@/lib/auth";
import { getDb, listSongs } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveUser();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  if (auth.user.accessLevel !== "Líder" && auth.user.accessLevel !== "Ministro") {
    return NextResponse.json(
      { error: "Apenas Líderes e Ministros podem editar o mural de repertório." },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const db = getDb();

    const row = db.prepare("SELECT * FROM songs WHERE id = ?").get(id) as
      | {
          id: string;
          title: string;
          artist: string;
          bpm: string;
          level: string;
          category: string;
          x: number;
          y: number;
          keys_json: string;
          youtube_url: string;
          cifra_url: string;
        }
      | undefined;

    if (!row) {
      return NextResponse.json({ error: "Música não encontrada." }, { status: 404 });
    }

    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : row.title;
    const artist = typeof body.artist === "string" && body.artist.trim() ? body.artist.trim() : row.artist;
    const bpm = typeof body.bpm === "string" && body.bpm.trim() ? body.bpm.trim() : row.bpm;
    const level = ["Dominada", "Em Ensaio", "Nova"].includes(body.level) ? body.level : row.level;
    const category = typeof body.category === "string" ? body.category : row.category;
    const x = typeof body.x === "number" ? Math.round(body.x) : row.x;
    const y = typeof body.y === "number" ? Math.round(body.y) : row.y;
    const keysJson = Array.isArray(body.keys) ? JSON.stringify(body.keys) : row.keys_json;
    const youtubeUrl = typeof body.youtubeUrl === "string" ? body.youtubeUrl.trim() : row.youtube_url;
    const cifraUrl = typeof body.cifraUrl === "string" ? body.cifraUrl.trim() : row.cifra_url;

    db.prepare(
      `UPDATE songs SET title = ?, artist = ?, bpm = ?, level = ?, category = ?, x = ?, y = ?, keys_json = ?, youtube_url = ?, cifra_url = ?
       WHERE id = ?`
    ).run(title, artist, bpm, level, category, x, y, keysJson, youtubeUrl, cifraUrl, id);

    return NextResponse.json({ songs: listSongs() });
  } catch {
    return NextResponse.json({ error: "Erro ao atualizar música." }, { status: 500 });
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

  const { id } = await context.params;
  const db = getDb();
  db.prepare("DELETE FROM songs WHERE id = ?").run(id);
  return NextResponse.json({ songs: listSongs() });
}
