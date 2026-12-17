"use client";

import React, { useRef, useState } from "react";
import type {
  CategoryItem,
  PublicUser,
  SongCategory,
  SongItem,
  SongLevel,
} from "@/lib/types";
import {
  ExternalLink,
  FolderPlus,
  Grid,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface MuralTabProps {
  user: PublicUser;
  songs: SongItem[];
  categories: CategoryItem[];
  members: PublicUser[];
  onUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}

const BADGE_PALETTE = [
  { label: "Verde", value: "badge-success" },
  { label: "Azul", value: "badge-info" },
  { label: "Roxo", value: "badge-purple" },
  { label: "Amarelo", value: "badge-warning" },
  { label: "Vermelho", value: "badge-danger" },
];

const SLOT_START_Y = 56;
const SLOT_STEP_Y = 238;

function levelBadgeClass(level: string) {
  if (level === "Dominada") return "badge-success";
  if (level === "Em Ensaio") return "badge-warning";
  return "badge-purple";
}

export default function MuralTab({
  user,
  songs,
  categories,
  members,
  onUpdated,
  onToast,
}: MuralTabProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState("all");
  const [ministerFilter, setMinisterFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"mural" | "list">("mural");
  const [zoom, setZoom] = useState(1);

  // Canvas panning ("mãozinha")
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  // Local positions during active card drag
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
  const [editingSong, setEditingSong] = useState<SongItem | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newArtist, setNewArtist] = useState("");
  const [newCategory, setNewCategory] = useState<SongCategory>(
    categories[0]?.name || "Adoração"
  );
  const [newLevel, setNewLevel] = useState<SongLevel>("Nova");
  const [newMinister, setNewMinister] = useState("");
  const [newKey, setNewKey] = useState("G");
  const [newYoutube, setNewYoutube] = useState("");
  const [newCifra, setNewCifra] = useState("");

  const [keyModalSong, setKeyModalSong] = useState<SongItem | null>(null);
  const [keyMinister, setKeyMinister] = useState("");
  const [keyValue, setKeyValue] = useState("G");

  // Category manager modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [catName, setCatName] = useState("");
  const [catBadge, setCatBadge] = useState("badge-info");
  const [savingCat, setSavingCat] = useState(false);

  const isLeader = user.accessLevel === "Líder";
  const canEdit = isLeader;

  const ministers = members.filter(
    (m) =>
      m.roles.includes("Ministro") ||
      m.accessLevel === "Ministro" ||
      m.accessLevel === "Líder"
  );

  const frames = categories.map((c, idx) => ({
    ...c,
    left: 8 + idx * 376,
  }));

  const stageWidth = Math.max(1140, frames.length * 376 + 24);
  const stageHeight = Math.max(
    760,
    ...songs.map((s) => s.y + 260)
  );

  function getCategoryByX(x: number): string {
    if (frames.length === 0) return "Adoração";
    let closest = frames[0].name;
    let minDist = Infinity;
    for (const frame of frames) {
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

  function categoryBadgeClass(catName: string) {
    const found = categories.find((c) => c.name === catName);
    return found ? found.badgeClass : "badge-info";
  }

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

  async function batchReorder(
    updates: Array<{ id: string; category: string; x: number; y: number }>
  ) {
    if (updates.length === 0) return;
    try {
      const res = await fetch("/api/songs/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao reorganizar mural.");
        return;
      }
      await onUpdated();
    } catch {
      onToast("Erro de conexão ao salvar mural.");
    }
  }

  async function moveSongToSlot(
    songId: string,
    targetCategory: string,
    targetSlotIdx?: number
  ) {
    const movingSong = songs.find((s) => s.id === songId);
    if (!movingSong || frames.length === 0) return;

    const targetFrame =
      frames.find((f) => f.name === targetCategory) || frames[0];
    const sourceCategory = movingSong.category;

    const affectedCategories = new Set([sourceCategory, targetFrame.name]);
    const updates: Array<{ id: string; category: string; x: number; y: number }> =
      [];

    for (const catName of affectedCategories) {
      const frame = frames.find((f) => f.name === catName) || frames[0];
      const list = songs
        .filter((s) => s.id !== songId && s.category === catName)
        .sort((a, b) => a.y - b.y);

      if (catName === targetFrame.name) {
        const insertAt =
          targetSlotIdx === undefined
            ? list.length
            : Math.max(0, Math.min(list.length, targetSlotIdx));
        list.splice(insertAt, 0, movingSong);
      }

      list.forEach((sg, idx) => {
        const nx = frame.left + 16;
        const ny = SLOT_START_Y + idx * SLOT_STEP_Y;
        if (sg.x !== nx || sg.y !== ny || sg.category !== frame.name) {
          updates.push({ id: sg.id, category: frame.name, x: nx, y: ny });
        }
      });
    }

    await batchReorder(updates);
  }

  // Hand panning on empty canvas
  function handleViewportPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".mural-card, button, a, input, select")) {
      return;
    }
    const vp = viewportRef.current;
    if (!vp) return;
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
    };
    setIsPanning(true);
    vp.setPointerCapture(e.pointerId);
  }

  function handleViewportPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!panRef.current || !viewportRef.current) return;
    const dx = e.clientX - panRef.current.startX;
    const dy = e.clientY - panRef.current.startY;
    viewportRef.current.scrollLeft = panRef.current.scrollLeft - dx;
    viewportRef.current.scrollTop = panRef.current.scrollTop - dy;
  }

  function handleViewportPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!panRef.current) return;
    panRef.current = null;
    setIsPanning(false);
    if (viewportRef.current?.hasPointerCapture(e.pointerId)) {
      viewportRef.current.releasePointerCapture(e.pointerId);
    }
  }

  // Card drag
  function handleCardPointerDown(
    e: React.PointerEvent<HTMLDivElement>,
    song: SongItem
  ) {
    if (!canEdit) return;
    if ((e.target as HTMLElement).closest("button, a")) return;
    e.stopPropagation();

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

  function handleCardPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    const dx = (e.clientX - dragRef.current.startX) / zoom;
    const dy = (e.clientY - dragRef.current.startY) / zoom;
    const x = Math.max(8, Math.round(dragRef.current.origX + dx));
    const y = Math.max(40, Math.round(dragRef.current.origY + dy));
    dragRef.current.curX = x;
    dragRef.current.curY = y;
    setDragPos({ id: dragRef.current.id, x, y });
  }

  async function handleCardPointerUp() {
    if (!dragRef.current) return;
    const { id, curX, curY, origX, origY } = dragRef.current;
    dragRef.current = null;
    setDragPos(null);
    if (curX !== origX || curY !== origY) {
      const nextCategory = getCategoryByX(curX);
      const slotIdx = Math.max(0, Math.round((curY - SLOT_START_Y) / SLOT_STEP_Y));
      await moveSongToSlot(id, nextCategory, slotIdx);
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
    if (!canEdit || frames.length === 0) return;
    const idx = frames.findIndex((f) => f.name === song.category);
    const nextFrame = frames[(idx + 1) % frames.length];
    await moveSongToSlot(song.id, nextFrame.name);
    onToast(`"${song.title}" movida para ${nextFrame.name}`);
  }

  async function autoArrange() {
    if (!canEdit || frames.length === 0) return;
    const rowCounts: Record<string, number> = {};
    frames.forEach((f) => (rowCounts[f.name] = 0));

    const updates = songs.map((sg) => {
      const frame = frames.find((f) => f.name === sg.category) || frames[0];
      const rowIdx = rowCounts[frame.name]++;
      return {
        id: sg.id,
        category: frame.name,
        x: frame.left + 16,
        y: SLOT_START_Y + rowIdx * SLOT_STEP_Y,
      };
    });

    await batchReorder(updates);
    onToast("Cards alinhados nos enquadramentos!");
  }

  function openCreateSongModal() {
    setEditingSong(null);
    setNewTitle("");
    setNewArtist("");
    setNewCategory(categories[0]?.name || "Adoração");
    setNewLevel("Nova");
    setNewMinister(ministers[0]?.name || "");
    setNewKey("G");
    setNewYoutube("");
    setNewCifra("");
    setShowNewModal(true);
  }

  function openEditSongModal(song: SongItem) {
    setEditingSong(song);
    setNewTitle(song.title);
    setNewArtist(song.artist);
    setNewCategory(song.category || categories[0]?.name || "Adoração");
    setNewLevel(song.level);
    setNewYoutube(song.youtubeUrl || "");
    setNewCifra(song.cifraUrl || "");
    setShowNewModal(true);
  }

  async function handleSaveSongModal(e: React.FormEvent) {
    e.preventDefault();
    const chosenCat = newCategory || frames[0]?.name || "Adoração";
    const frame = frames.find((f) => f.name === chosenCat) || frames[0];

    if (editingSong) {
      const catChanged = editingSong.category !== chosenCat;
      await patchSong(editingSong.id, {
        title: newTitle.trim(),
        artist: newArtist.trim() || "Ministério Local",
        level: newLevel,
        category: chosenCat,
        youtubeUrl: newYoutube.trim(),
        cifraUrl: newCifra.trim(),
      });
      if (catChanged) {
        await moveSongToSlot(editingSong.id, chosenCat);
      }
      setShowNewModal(false);
      setEditingSong(null);
      onToast(`"${newTitle.trim()}" atualizada!`);
      return;
    }

    const min = newMinister || ministers[0]?.name || "Ana Silva";
    const catCount = songs.filter((s) => s.category === chosenCat).length;
    try {
      const res = await fetch("/api/songs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          artist: newArtist || "Ministério Local",
          bpm: "",
          level: newLevel,
          category: chosenCat,
          keys: [{ minister: min, key: newKey.toUpperCase() || "G" }],
          youtubeUrl: newYoutube,
          cifraUrl: newCifra,
          x: (frame?.left ?? 8) + 16,
          y: 54 + catCount * 235,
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

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) return;
    setSavingCat(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: catName.trim(), badgeClass: catBadge }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao cadastrar categoria.");
        return;
      }
      setCatName("");
      await onUpdated();
      onToast("Categoria cadastrada no mural!");
    } catch {
      onToast("Erro de conexão.");
    } finally {
      setSavingCat(false);
    }
  }

  async function handleDeleteCategory(cat: CategoryItem) {
    setSavingCat(true);
    try {
      const res = await fetch(`/api/categories/${cat.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Não foi possível remover a categoria.");
        return;
      }
      await onUpdated();
      onToast(`Categoria "${cat.name}" removida.`);
    } catch {
      onToast("Erro de conexão.");
    } finally {
      setSavingCat(false);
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
            {categories.map((cat) => (
              <option key={cat.id} value={cat.name}>
                Categoria: {cat.name}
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[var(--surface)] border border-[var(--border)] rounded-xl p-1">
            <button
              type="button"
              onClick={() => setViewMode("mural")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                viewMode === "mural"
                  ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Mural
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                viewMode === "list"
                  ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Lista
            </button>
          </div>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setShowCatModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:opacity-85 text-xs font-medium"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Categorias
              </button>
              {viewMode === "mural" && (
                <button
                  type="button"
                  onClick={autoArrange}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:opacity-85 text-xs font-medium"
                >
                  <Grid className="w-3.5 h-3.5" />
                  Organizar Grade
                </button>
              )}
              <button
                type="button"
                onClick={openCreateSongModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Nova Música
              </button>
            </>
          )}
        </div>
      </div>

      {viewMode === "list" ? (
        <div className="p-4 sm:p-6 space-y-6 bg-[var(--bg)]/40">
          {filteredSongs.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--muted)]">
              Nenhuma música encontrada com os filtros atuais.
            </div>
          ) : (
            categories.map((cat) => {
              const catSongs = filteredSongs.filter(
                (sg) =>
                  sg.category === cat.name ||
                  (!categories.some((c) => c.name === sg.category) &&
                    cat.id === categories[0]?.id)
              );
              if (catSongs.length === 0) return null;

              return (
                <div key={cat.id} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`${cat.badgeClass} px-3 py-1 rounded-lg text-xs font-bold`}
                    >
                      {cat.name}
                    </span>
                    <span className="text-xs text-[var(--muted)]">
                      {catSongs.length} música(s)
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {catSongs.map((sg) => (
                      <div
                        key={sg.id}
                        className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-bold">
                              {sg.title}
                            </span>
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => cycleCategory(sg)}
                              className={`${categoryBadgeClass(
                                sg.category
                              )} px-2 py-0.5 rounded-full text-xs font-medium`}
                            >
                              {sg.category || "Adoração"}
                            </button>
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => cycleLevel(sg)}
                              className={`${levelBadgeClass(
                                sg.level
                              )} px-2 py-0.5 rounded-full text-xs font-semibold`}
                            >
                              {sg.level}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
                            <span>{sg.artist}</span>
                            {sg.youtubeUrl && (
                              <a
                                href={sg.youtubeUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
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
                                className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Cifra
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {sg.keys.map((k) => (
                            <div
                              key={k.minister}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
                            >
                              <span className="font-medium">{k.minister}</span>
                              <span className="badge-info px-1.5 py-0.5 rounded font-bold">
                                {k.key}
                              </span>
                            </div>
                          ))}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setKeyMinister(ministers[0]?.name || "");
                                setKeyValue("G");
                                setKeyModalSong(sg);
                              }}
                              className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--primary)] text-xs font-semibold"
                            >
                              + Tom
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditSongModal(sg)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium"
                              title="Editar música"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Editar
                            </button>
                          )}
                          {isLeader && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSong(sg)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                              title="Remover música"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Canvas Viewport with Hand Panning */
        <div
        ref={viewportRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
        className={`relative min-h-[660px] overflow-auto figma-canvas-bg p-6 select-none ${
          isPanning ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs text-[var(--muted)] mb-4 shadow-sm">
          <span>Arraste o fundo para navegar pelo mural</span>
          {canEdit && (
            <>
              <span>•</span>
              <span>Arraste cards entre categorias ou clique no nível / &quot;+ Tom&quot;</span>
            </>
          )}
        </div>

        <div
          className="relative origin-top-left transition-transform duration-150"
          style={{
            width: `${stageWidth}px`,
            height: `${stageHeight}px`,
            transform: `scale(${zoom})`,
          }}
        >
          {/* FigJam Dynamic Category Frames */}
          {frames.map((frame) => (
            <div
              key={frame.id}
              style={{ left: `${frame.left}px`, height: `${stageHeight - 30}px` }}
              className="absolute top-2 w-[355px] rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--card)]/30 p-3 pointer-events-none"
            >
              <div
                className={`inline-flex items-center px-2.5 py-1 rounded-md ${frame.badgeClass} text-xs font-semibold`}
              >
                {frame.name}
              </div>
            </div>
          ))}

          {/* Snap Slot Ghost Preview while dragging */}
          {dragPos && frames.length > 0 && (() => {
            const targetCat = getCategoryByX(dragPos.x);
            const targetFrame = frames.find((f) => f.name === targetCat) || frames[0];
            const colSongsCount = songs.filter(
              (s) => s.id !== dragPos.id && s.category === targetFrame.name
            ).length;
            const rawSlot = Math.max(
              0,
              Math.round((dragPos.y - SLOT_START_Y) / SLOT_STEP_Y)
            );
            const clampedSlot = Math.min(colSongsCount, rawSlot);
            return (
              <div
                style={{
                  left: `${targetFrame.left + 16}px`,
                  top: `${SLOT_START_Y + clampedSlot * SLOT_STEP_Y}px`,
                  width: "320px",
                  height: "196px",
                }}
                className="absolute rounded-2xl border-2 border-dashed border-[var(--primary)] bg-[var(--primary)]/10 pointer-events-none z-0 transition-all duration-75"
              />
            );
          })()}

          {/* Song Cards */}
          {filteredSongs.map((sg) => {
            const isDragging = dragPos?.id === sg.id;
            const left = isDragging ? dragPos.x : sg.x;
            const top = isDragging ? dragPos.y : sg.y;

            return (
              <div
                key={sg.id}
                onPointerDown={(e) => handleCardPointerDown(e, sg)}
                onPointerMove={handleCardPointerMove}
                onPointerUp={handleCardPointerUp}
                style={{ left: `${left}px`, top: `${top}px`, width: "320px" }}
                className={`mural-card absolute select-none touch-none bg-[var(--card)] border rounded-2xl p-4 shadow-md transition-shadow ${
                  canEdit ? "cursor-grab active:cursor-grabbing" : ""
                } ${
                  isDragging
                    ? "border-[var(--primary)] shadow-2xl z-50"
                    : "border-[var(--border)] z-10"
                }`}
              >
                <div className="space-y-2 mb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold leading-snug truncate" title={sg.title}>
                        {sg.title}
                      </div>
                      <div className="text-xs text-[var(--muted)] truncate">
                        {sg.artist}
                      </div>
                    </div>
                    {(canEdit || isLeader) && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditSongModal(sg)}
                            className="p-1 rounded-md text-[var(--muted)] hover:text-[var(--primary)]"
                            title="Editar música"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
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
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => cycleCategory(sg)}
                      title={canEdit ? "Clique para alterar categoria" : undefined}
                      className={`${categoryBadgeClass(
                        sg.category
                      )} px-2 py-0.5 rounded-full text-xs font-medium`}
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
                      )} px-2 py-0.5 rounded-full text-xs font-semibold`}
                    >
                      {sg.level}
                    </button>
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
              setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(1)))
            }
            className="w-8 h-8 rounded-lg hover:bg-[var(--surface)] flex items-center justify-center"
            title="Diminuir zoom"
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
            title="Aumentar zoom"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="px-2.5 h-8 rounded-lg hover:bg-[var(--surface)] text-xs font-medium border-l border-[var(--border)]"
          >
            100%
          </button>
        </div>
      </div>
      )}

      {/* Modal: Gerenciar Categorias */}
      {showCatModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Categorias do Mural</h3>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="p-1 text-[var(--muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-medium mb-1">
                    Nova categoria
                  </label>
                  <input
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Ex: Congregacional, Infantil..."
                    className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Cor</label>
                  <select
                    value={catBadge}
                    onChange={(e) => setCatBadge(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                  >
                    {BADGE_PALETTE.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingCat}
                className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold disabled:opacity-60"
              >
                {savingCat ? "Salvando..." : "+ Adicionar Categoria"}
              </button>
            </form>

            <div className="pt-3 border-t border-[var(--border)] space-y-2 max-h-56 overflow-y-auto">
              <div className="text-xs font-semibold text-[var(--muted)]">
                Categorias cadastradas ({categories.length})
              </div>
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)]"
                >
                  <span
                    className={`${c.badgeClass} px-2.5 py-0.5 rounded-md text-xs font-semibold`}
                  >
                    {c.name}
                  </span>
                  {categories.length > 1 && (
                    <button
                      type="button"
                      disabled={savingCat}
                      onClick={() => handleDeleteCategory(c)}
                      className="p-1 text-rose-500 hover:bg-rose-500/10 rounded-md"
                      title="Remover categoria"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Nova / Editar Música */}
      {showNewModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveSongModal}
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingSong
                  ? `Editar — ${editingSong.title}`
                  : "Nova Música no Mural"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowNewModal(false);
                  setEditingSong(null);
                }}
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Categoria
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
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
            {!editingSong && (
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
            )}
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
              {editingSong ? "Salvar Alterações" : "Adicionar ao Mural"}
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
