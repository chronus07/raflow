"use client";

import React, { useRef, useState } from "react";
import {
  SONG_CATEGORIES,
  type PublicUser,
  type SongCategory,
  type SongItem,
  type SongLevel,
} from "@/lib/types";
import { ExternalLink, Grid, Plus, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";

interface MuralTabProps {
  user: PublicUser;
  songs: SongItem[];
  members: PublicUser[];
  onUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}

const CATEGORY_FRAMES: Array<{
  name: SongCategory;
  badgeClass: string;
  left: number;
}> = [
  { name: "Adoração", badgeClass: "badge-success", left: 8 },
  { name: "Celebração", badgeClass: "badge-info", left: 384 },
  { name: "Worship", badgeClass: "badge-purple", left: 760 },
  { name: "Groove", badgeClass: "badge-warning", left: 1136 },
  { name: "Pentecostal", badgeClass: "badge-danger", left: 1512 },
];

function getCategoryByX(x: number): SongCategory {
  let closest: SongCategory = "Adoração";
  let minDist = Infinity;
  for (const frame of CATEGORY_FRAMES) {
    const center = frame.left + 177;
    const cardCenter = x + 160;
    const dist = Math.abs(cardCenter - center);
    if (dist < minDist) {
      minDist = dist;
      closest = frame.name;
    }
  }
  return closest;
}

function categoryBadgeClass(cat: string) {
  const found = CATEGORY_FRAMES.find((f) => f.name === cat);
  return found ? found.badgeClass : "badge-info";
}

function levelBadgeClass(level: string) {
  if (level === "Dominada") return "badge-success";
  if (level === "Em Ensaio") return "badge-warning";
  return "badge-purple";
}

export default function MuralTab({
  user,
  songs,
  members,
  onUpdated,
  onToast,
}: MuralTabProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState("all");
  const [ministerFilter, setMinisterFilter] = useState("all");
  const [zoom, setZoom] = useState(1);

  // Local positions during active drag for 60fps smoothness
  const [dragPos, setDragPos] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    curX: number;
    curY: number;
  } | null>(null);

  // Modals
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newArtist, setNewArtist] = useState("");
  const [newBpm, setNewBpm] = useState("70 BPM • 4/4");
  const [newCategory, setNewCategory] = useState<SongCategory>("Adoração");
  const [newLevel, setNewLevel] = useState<SongLevel>("Nova");
  const [newMinister, setNewMinister] = useState("");
  const [newKey, setNewKey] = useState("G");
  const [newYoutube, setNewYoutube] = useState("");
  const [newCifra, setNewCifra] = useState("");

  const [keyModalSong, setKeyModalSong] = useState<SongItem | null>(null);
  const [keyMinister, setKeyMinister] = useState("");
  const [keyValue, setKeyValue] = useState("G");

  const canEdit =
    user.accessLevel === "Líder" || user.accessLevel === "Ministro";
  const isLeader = user.accessLevel === "Líder";

  const ministers = members.filter(
    (m) => m.roles.includes("Ministro") || m.accessLevel === "Ministro" || m.accessLevel === "Líder"
  );

  const filteredSongs = songs.filter((sg) => {
    const matchText =
      sg.title.toLowerCase().includes(search.toLowerCase()) ||
      sg.artist.toLowerCase().includes(search.toLowerCase());
    const matchCat = categoryFilter === "all" || sg.category === categoryFilter;
    const matchLevel = levelFilter === "all" || sg.level === levelFilter;
    const matchMinister =
      ministerFilter === "all" ||
      sg.keys.some((k) => k.minister === ministerFilter);
    return matchText && matchCat && matchLevel && matchMinister;
  });

  async function patchSong(id: string, body: Record<string, unknown>) {
    try {
      const res = await fetch(`/api/songs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao atualizar música.");
        return;
      }
      await onUpdated();
    } catch {
      onToast("Erro de conexão ao salvar mural.");
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>, song: SongItem) {
    if (!canEdit) return;
    if ((e.target as HTMLElement).closest("button, a")) return;

    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    dragRef.current = {
      id: song.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: song.x,
      origY: song.y,
      curX: song.x,
      curY: song.y,
    };
    setDragPos({ id: song.id, x: song.x, y: song.y });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    const dx = (e.clientX - dragRef.current.startX) / zoom;
    const dy = (e.clientY - dragRef.current.startY) / zoom;
    const x = Math.max(8, Math.round(dragRef.current.origX + dx));
    const y = Math.max(40, Math.round(dragRef.current.origY + dy));
    dragRef.current.curX = x;
    dragRef.current.curY = y;
    setDragPos({ id: dragRef.current.id, x, y });
  }

  async function handlePointerUp() {
    if (!dragRef.current) return;
    const { id, curX, curY, origX, origY } = dragRef.current;
    dragRef.current = null;
    setDragPos(null);
    if (curX !== origX || curY !== origY) {
      const nextCategory = getCategoryByX(curX);
      await patchSong(id, { x: curX, y: curY, category: nextCategory });
    }
  }

  async function cycleLevel(song: SongItem) {
    if (!canEdit) return;
    const order: SongLevel[] = ["Dominada", "Em Ensaio", "Nova"];
    const next = order[(order.indexOf(song.level) + 1) % order.length];
    await patchSong(song.id, { level: next });
    onToast(`"${song.title}" alterada para ${next}`);
  }

  async function cycleCategory(song: SongItem) {
    if (!canEdit) return;
    const idx = SONG_CATEGORIES.indexOf(song.category as SongCategory);
    const next = SONG_CATEGORIES[(idx + 1) % SONG_CATEGORIES.length];
    const frame = CATEGORY_FRAMES.find((f) => f.name === next);
    await patchSong(song.id, {
      category: next,
      x: frame ? frame.left + 16 : song.x,
    });
    onToast(`"${song.title}" movida para ${next}`);
  }

  async function autoArrange() {
    if (!canEdit) return;
    const rowCounts: Record<string, number> = {};
    CATEGORY_FRAMES.forEach((f) => (rowCounts[f.name] = 0));

    await Promise.all(
      songs.map((sg) => {
        const validCat = CATEGORY_FRAMES.some((f) => f.name === sg.category)
          ? (sg.category as SongCategory)
          : "Adoração";
        const frame = CATEGORY_FRAMES.find((f) => f.name === validCat)!;
        const rowIdx = rowCounts[validCat]++;
        return patchSong(sg.id, {
          category: validCat,
          x: frame.left + 16,
          y: 54 + rowIdx * 245,
        });
      })
    );
    onToast("Cards organizados por categoria!");
  }

  async function handleCreateSong(e: React.FormEvent) {
    e.preventDefault();
    const min = newMinister || ministers[0]?.name || "Ana Silva";
    const frame = CATEGORY_FRAMES.find((f) => f.name === newCategory);
    const catCount = songs.filter((s) => s.category === newCategory).length;
    try {
      const res = await fetch("/api/songs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          artist: newArtist || "Ministério Local",
          bpm: newBpm,
          level: newLevel,
          category: newCategory,
          keys: [{ minister: min, key: newKey.toUpperCase() || "G" }],
          youtubeUrl: newYoutube,
          cifraUrl: newCifra,
          x: (frame?.left ?? 8) + 16,
          y: 54 + catCount * 245,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao criar música.");
        return;
      }
      await onUpdated();
      setShowNewModal(false);
      setNewTitle("");
      setNewArtist("");
      setNewYoutube("");
      setNewCifra("");
      onToast("Música adicionada ao mural!");
    } catch {
      onToast("Erro de conexão.");
    }
  }

  async function handleSaveMinisterKey(e: React.FormEvent) {
    e.preventDefault();
    if (!keyModalSong) return;
    const min = keyMinister || ministers[0]?.name || "Ana Silva";
    const keyUpper = keyValue.trim().toUpperCase() || "G";
    const nextKeys = [...keyModalSong.keys];
    const idx = nextKeys.findIndex((k) => k.minister === min);
    if (idx >= 0) nextKeys[idx] = { minister: min, key: keyUpper };
    else nextKeys.push({ minister: min, key: keyUpper });

    await patchSong(keyModalSong.id, { keys: nextKeys });
    setKeyModalSong(null);
    onToast(`Tom ${keyUpper} salvo para ${min}!`);
  }

  async function handleDeleteSong(song: SongItem) {
    try {
      const res = await fetch(`/api/songs/${song.id}`, { method: "DELETE" });
      if (res.ok) {
        await onUpdated();
        onToast(`"${song.title}" removida do mural.`);
      }
    } catch {
      onToast("Erro ao remover música.");
    }
  }

  return (
    <div className="flex flex-col border border-[var(--border)] rounded-2xl overflow-hidden bg-[var(--card)]">
      {/* Toolbar */}
      <div className="border-b border-[var(--border)] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-bold mr-2">
            Mural de Repertório (Estilo Figma)
          </h2>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar música ou artista..."
            className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs w-48"
          />

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
          >
            <option value="all">Todas as categorias</option>
            {SONG_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                Categoria: {cat}
              </option>
            ))}
          </select>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
          >
            <option value="all">Todos os níveis</option>
            <option value="Dominada">Nível: Dominada</option>
            <option value="Em Ensaio">Nível: Em Ensaio</option>
            <option value="Nova">Nível: Nova</option>
          </select>

          <select
            value={ministerFilter}
            onChange={(e) => setMinisterFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
          >
            <option value="all">Todos os ministros</option>
            {ministers.map((m) => (
              <option key={m.id} value={m.name}>
                Ministro(a): {m.name}
              </option>
            ))}
          </select>
        </div>

        {canEdit && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={autoArrange}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:opacity-85 text-xs font-medium"
            >
              <Grid className="w-3.5 h-3.5" />
              Organizar Grade
            </button>
            <button
              type="button"
              onClick={() => {
                setNewMinister(ministers[0]?.name || "");
                setShowNewModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Música
            </button>
          </div>
        )}
      </div>

      {/* Canvas Viewport */}
      <div className="relative min-h-[660px] overflow-auto figma-canvas-bg p-6">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--muted)] mb-4 shadow-sm">
          <span>
            {canEdit
              ? "Arraste qualquer card pelo mural • Posição salva automaticamente"
              : "Visualização do mural de repertório"}
          </span>
          {canEdit && (
            <>
              <span>•</span>
              <span>Clique no nível ou em &quot;+ Tom&quot; para editar</span>
            </>
          )}
        </div>

        <div
          className="relative w-[1890px] h-[760px] origin-top-left transition-transform duration-150"
          style={{ transform: `scale(${zoom})` }}
        >
          {/* FigJam Category Section Frames */}
          {CATEGORY_FRAMES.map((frame) => (
            <div
              key={frame.name}
              style={{ left: `${frame.left}px` }}
              className="absolute top-2 w-[355px] h-[730px] rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--card)]/30 p-3 pointer-events-none"
            >
              <div
                className={`inline-flex items-center px-2.5 py-1 rounded-md ${frame.badgeClass} text-xs font-semibold`}
              >
                {frame.name}
              </div>
            </div>
          ))}

          {/* Song Cards */}
          {filteredSongs.map((sg) => {
            const isDragging = dragPos?.id === sg.id;
            const left = isDragging ? dragPos.x : sg.x;
            const top = isDragging ? dragPos.y : sg.y;

            return (
              <div
                key={sg.id}
                onPointerDown={(e) => handlePointerDown(e, sg)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                style={{ left: `${left}px`, top: `${top}px`, width: "320px" }}
                className={`absolute select-none touch-none bg-[var(--card)] border rounded-2xl p-4 shadow-md transition-shadow ${
                  canEdit ? "cursor-grab active:cursor-grabbing" : ""
                } ${
                  isDragging
                    ? "border-[var(--primary)] shadow-2xl z-50"
                    : "border-[var(--border)] z-10"
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <div className="text-sm font-bold leading-snug">
                      {sg.title}
                    </div>
                    <div className="text-xs text-[var(--muted)]">
                      {sg.artist} • {sg.bpm}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => cycleCategory(sg)}
                      title={canEdit ? "Clique para alterar categoria" : undefined}
                      className={`${categoryBadgeClass(
                        sg.category
                      )} px-2 py-1 rounded-full text-xs font-medium`}
                    >
                      {sg.category || "Adoração"}
                    </button>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => cycleLevel(sg)}
                      title={canEdit ? "Clique para alternar nível" : undefined}
                      className={`${levelBadgeClass(
                        sg.level
                      )} px-2 py-1 rounded-full text-xs font-semibold`}
                    >
                      {sg.level}
                    </button>
                    {isLeader && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSong(sg)}
                        className="p-1 rounded-md text-[var(--muted)] hover:text-rose-500"
                        title="Remover música"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {(sg.youtubeUrl || sg.cifraUrl) && (
                  <div className="flex gap-2 mb-2">
                    {sg.youtubeUrl && (
                      <a
                        href={sg.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[var(--primary)] hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Referência
                      </a>
                    )}
                    {sg.cifraUrl && (
                      <a
                        href={sg.cifraUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[var(--primary)] hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Cifra
                      </a>
                    )}
                  </div>
                )}

                <div className="mt-3 pt-3 border-t border-[var(--border)] space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[var(--muted)] mb-1">
                    <span>Ministro & Tom</span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setKeyMinister(ministers[0]?.name || "");
                          setKeyValue("G");
                          setKeyModalSong(sg);
                        }}
                        className="text-[var(--primary)] font-semibold hover:underline"
                      >
                        + Tom
                      </button>
                    )}
                  </div>
                  {sg.keys.map((k) => (
                    <div
                      key={k.minister}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
                    >
                      <span className="font-medium">{k.minister}</span>
                      <span className="badge-info px-2 py-0.5 rounded-md font-bold">
                        Tom: {k.key}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Zoom Controls */}
        <div className="sticky bottom-3 ml-auto w-fit flex items-center gap-1.5 bg-[var(--card)] border border-[var(--border)] rounded-xl p-1.5 shadow-lg z-30">
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))
            }
            className="w-8 h-8 rounded-lg hover:bg-[var(--surface)] flex items-center justify-center"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(1)))
            }
            className="w-8 h-8 rounded-lg hover:bg-[var(--surface)] flex items-center justify-center"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="px-2.5 h-8 rounded-lg hover:bg-[var(--surface)] text-xs font-medium border-l border-[var(--border)]"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Modal: Nova Música */}
      {showNewModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreateSong}
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Nova Música no Mural</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 text-[var(--muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Nome da música
              </label>
              <input
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex: Santo Pra Sempre"
                className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Artista / Ministério
                </label>
                <input
                  value={newArtist}
                  onChange={(e) => setNewArtist(e.target.value)}
                  placeholder="Ex: Fernandinho"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  BPM / Compasso
                </label>
                <input
                  value={newBpm}
                  onChange={(e) => setNewBpm(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Categoria
                </label>
                <select
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(e.target.value as SongCategory)
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                >
                  {SONG_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nível</label>
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value as SongLevel)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                >
                  <option value="Dominada">Dominada</option>
                  <option value="Em Ensaio">Em Ensaio</option>
                  <option value="Nova">Nova</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Ministro
                </label>
                <select
                  value={newMinister || ministers[0]?.name || ""}
                  onChange={(e) => setNewMinister(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                >
                  {ministers.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tom</label>
                <input
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Link YouTube (opcional)
                </label>
                <input
                  value={newYoutube}
                  onChange={(e) => setNewYoutube(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Link Cifra (opcional)
                </label>
                <input
                  value={newCifra}
                  onChange={(e) => setNewCifra(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
            >
              Adicionar ao Mural
            </button>
          </form>
        </div>
      )}

      {/* Modal: Adicionar/Editar Tom por Ministro */}
      {keyModalSong && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveMinisterKey}
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                Tom — {keyModalSong.title}
              </h3>
              <button
                type="button"
                onClick={() => setKeyModalSong(null)}
                className="p-1 text-[var(--muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Ministro</label>
              <select
                value={keyMinister || ministers[0]?.name || ""}
                onChange={(e) => setKeyMinister(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
              >
                {ministers.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Tom que essa pessoa ministra
              </label>
              <input
                required
                value={keyValue}
                onChange={(e) => setKeyValue(e.target.value)}
                placeholder="Ex: G, E, Bb, F#"
                className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
            >
              Salvar Tom
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
