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
    const db = await getDb();

    const rowRes = await db.execute({
      sql: "SELECT * FROM songs WHERE id = ?",
      args: [id],
    });
    const row = rowRes.rows[0];

    if (!row) {
      return NextResponse.json({ error: "Música não encontrada." }, { status: 404 });
    }

    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : String(row.title);
    const artist = typeof body.artist === "string" && body.artist.trim() ? body.artist.trim() : String(row.artist);
    const bpm = typeof body.bpm === "string" && body.bpm.trim() ? body.bpm.trim() : String(row.bpm);
    const level = ["Dominada", "Em Ensaio", "Nova"].includes(body.level) ? body.level : String(row.level);
    const category = typeof body.category === "string" ? body.category : String(row.category);
    const x = typeof body.x === "number" ? Math.round(body.x) : Number(row.x);
    const y = typeof body.y === "number" ? Math.round(body.y) : Number(row.y);
    const keysJson = Array.isArray(body.keys) ? JSON.stringify(body.keys) : String(row.keys_json);
    const youtubeUrl = typeof body.youtubeUrl === "string" ? body.youtubeUrl.trim() : String(row.youtube_url || "");
    const cifraUrl = typeof body.cifraUrl === "string" ? body.cifraUrl.trim() : String(row.cifra_url || "");

    await db.execute({
      sql: `UPDATE songs SET title = ?, artist = ?, bpm = ?, level = ?, category = ?, x = ?, y = ?, keys_json = ?, youtube_url = ?, cifra_url = ?
            WHERE id = ?`,
      args: [title, artist, bpm, level, category, x, y, keysJson, youtubeUrl, cifraUrl, id],
    });

    return NextResponse.json({ songs: await listSongs() });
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
  const db = await getDb();
  await db.execute({ sql: "DELETE FROM songs WHERE id = ?", args: [id] });
  return NextResponse.json({ songs: await listSongs() });
}
