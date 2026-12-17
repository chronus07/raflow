"use client";

import React, { useState } from "react";
import {
  formatMonthLabel,
  ROLES_ORDER,
  type AvailabilityEntry,
  type PublicUser,
  type SetlistEntry,
  type SongItem,
  type WeekSchedule,
} from "@/lib/types";
import MonthSwitcher from "./MonthSwitcher";
import { Pencil, Plus, Trash2, X } from "lucide-react";

interface ScheduleTabProps {
  monthId: string;
  loadingMonth: boolean;
  onChangeMonth: (nextMonthId: string) => void;
  weeks: WeekSchedule[];
  songs: SongItem[];
  members: PublicUser[];
  availability: AvailabilityEntry[];
  selectedWeekId: string;
  onSelectWeek: (id: string) => void;
  onUpdated: () => Promise<void>;
  onGoToOverview: () => void;
  onToast: (msg: string) => void;
}

function levelBadgeClass(level: string) {
  if (level === "Dominada") return "badge-success";
  if (level === "Em Ensaio") return "badge-warning";
  return "badge-purple";
}

export default function ScheduleTab({
  monthId,
  loadingMonth,
  onChangeMonth,
  weeks,
  songs,
  members,
  availability,
  selectedWeekId,
  onSelectWeek,
  onUpdated,
  onGoToOverview,
  onToast,
}: ScheduleTabProps) {
  const [songToAdd, setSongToAdd] = useState<string>(songs[0]?.id || "");
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [editingKeyIdx, setEditingKeyIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [showNewWeekModal, setShowNewWeekModal] = useState(false);
  const [newLabel, setNewLabel] = useState("Semana 5");
  const [newTitle, setNewTitle] = useState("Culto de Celebração");
  const [newRehearsal, setNewRehearsal] = useState("Qui 04/02");
  const [newService, setNewService] = useState("Dom 07/02");

  const wk = weeks.find((w) => w.id === selectedWeekId) || weeks[0];

  function isMemberAvailableInWeek(memberId: string, weekId: string) {
    const av = availability.find(
      (a) => a.userId === memberId && a.weekId === weekId
    );
    return av ? av.thuOk && av.sunOk : true;
  }

  async function saveWeekPatch(
    weekId: string,
    payload: {
      roster?: Record<string, string>;
      setlist?: SetlistEntry[];
      ministerName?: string;
    }
  ) {
    setSaving(true);
    try {
      const res = await fetch(`/api/weeks/${weekId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Não foi possível atualizar a escala.");
        return;
      }
      await onUpdated();
    } catch {
      onToast("Erro de conexão ao salvar escala.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignRole(roleName: string, memberName: string) {
    if (!wk) return;
    const nextRoster = { ...wk.roster, [roleName]: memberName };
    const nextMinister =
      roleName === "Ministro" && memberName ? memberName : wk.ministerName;
    await saveWeekPatch(wk.id, {
      roster: nextRoster,
      ministerName: nextMinister,
    });
    if (roleName === "Ministro" && memberName) {
      onToast(`Ministro definido como ${memberName} — tons atualizados!`);
    } else {
      onToast("Escala atualizada!");
    }
  }

  async function handleAddSong() {
    if (!wk) return;
    const chosenId = songToAdd || songs[0]?.id;
    if (!chosenId) return;
    if (wk.setlist.some((item) => item.songId === chosenId)) {
      onToast("Esta música já está no setlist deste dia.");
      return;
    }
    const defaultMinister = wk.ministerName || wk.roster.Ministro || "";
    await saveWeekPatch(wk.id, {
      setlist: [...wk.setlist, { songId: chosenId, minister: defaultMinister }],
    });
    onToast("Música adicionada ao culto!");
  }

  async function handleChangeSongMinister(idx: number, minister: string) {
    if (!wk) return;
    const next = wk.setlist.map((item, i) =>
      i === idx ? { ...item, minister } : item
    );
    await saveWeekPatch(wk.id, { setlist: next });
    if (minister) {
      const sg = songs.find((s) => s.id === wk.setlist[idx]?.songId);
      const foundKey = sg?.keys.find((k) => k.minister === minister);
      if (foundKey) {
        onToast(`Tom ${foundKey.key} puxado do mural para ${minister}!`);
      } else {
        onToast(`${minister} não possui tom tagueado no mural para esta música.`);
      }
    }
  }

  async function handleRemoveSong(idx: number) {
    if (!wk) return;
    const next = wk.setlist.filter((_, i) => i !== idx);
    await saveWeekPatch(wk.id, { setlist: next });
  }

  async function handleSaveInlineKey(
    song: SongItem,
    minister: string,
    rawKey: string
  ) {
    const cleanKey = rawKey.trim();
    if (!cleanKey) {
      onToast("Digite o tom antes de salvar (ex: G, E, Bb).");
      return;
    }
    const formattedKey =
      cleanKey.charAt(0).toUpperCase() + cleanKey.slice(1);
    setSaving(true);
    try {
      const nextKeys = [...song.keys];
      const existingIdx = nextKeys.findIndex((k) => k.minister === minister);
      if (existingIdx >= 0) {
        nextKeys[existingIdx] = { minister, key: formattedKey };
      } else {
        nextKeys.push({ minister, key: formattedKey });
      }
      const res = await fetch(`/api/songs/${song.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keys: nextKeys }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao salvar tom no mural.");
        return;
      }
      setKeyDrafts((prev) => {
        const copy = { ...prev };
        delete copy[`${song.id}:${minister}`];
        return copy;
      });
      setEditingKeyIdx(null);
      await onUpdated();
      onToast(`Tom ${formattedKey} salvo no mural para ${minister}!`);
    } catch {
      onToast("Erro de conexão ao salvar tom.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateWeek(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/weeks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthId,
          label: newLabel,
          title: newTitle,
          rehearsalDate: newRehearsal,
          serviceDate: newService,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao criar semana.");
        return;
      }
      await onUpdated();
      setShowNewWeekModal(false);
      onToast("Nova semana adicionada!");
    } catch {
      onToast("Erro de conexão.");
    } finally {
      setSaving(false);
    }
  }

  if (!wk) {
    return (
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 text-sm text-[var(--muted)]">
        Nenhuma semana cadastrada ainda.
      </div>
    );
  }

  const unavailCount = members.filter(
    (m) => !isMemberAvailableInWeek(m.id, wk.id)
  ).length;
  const filledCount = ROLES_ORDER.filter((r) => Boolean(wk.roster[r])).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-1">
            <h2 className="text-xl font-bold">
              Montagem de Escala & Setlist — {formatMonthLabel(monthId)}
            </h2>
            <MonthSwitcher
              monthId={monthId}
              loading={loadingMonth}
              onChangeMonth={onChangeMonth}
            />
            <span className="badge-info px-2.5 py-0.5 rounded-full text-xs font-semibold">
              Somente Líder
            </span>
          </div>
          <p className="text-sm text-[var(--muted)]">
            Cada função exibe <strong>apenas</strong> integrantes aptos na
            função e sem indisponibilidade na semana (Quinta + Domingo livres).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewWeekModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-85 text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Semana
          </button>
          <button
            type="button"
            onClick={onGoToOverview}
            className="px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold hover:opacity-95 transition"
          >
            Ver Visão Geral do Mês
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Week List */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)] px-1">
            Semanas (Ensaio Qui + Culto Dom)
          </div>
          <div className="space-y-2">
            {weeks.map((w) => {
              const active = w.id === wk.id;
              const filled = ROLES_ORDER.filter((r) =>
                Boolean(w.roster[r])
              ).length;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectWeek(w.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition ${
                    active
                      ? "bg-[var(--card)] border-[var(--primary)] shadow-sm"
                      : "bg-[var(--card)] border-[var(--border)] hover:opacity-90"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold">
                      {w.label} • {w.serviceDate}
                    </span>
                    <span className="text-xs text-[var(--muted)]">
                      {filled}/{ROLES_ORDER.length} funções
                    </span>
                  </div>
                  <div className="text-sm font-semibold">{w.title}</div>
                  <div className="text-xs text-[var(--muted)] mt-1">
                    Ensaio: {w.rehearsalDate} • Ministro Principal:{" "}
                    {w.ministerName || "A definir"}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Selected Week Editor */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-[var(--border)]">
              <div>
                <h3 className="text-base font-bold">
                  {wk.label} — {wk.title} ({wk.serviceDate})
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  Ensaio {wk.rehearsalDate} ({wk.rehearsalTime}) + Culto{" "}
                  {wk.serviceDate} ({wk.serviceTime}) • {unavailCount}{" "}
                  indisponível(is) oculto(s) das listas
                </p>
              </div>
              <span className="badge-info px-2.5 py-1 rounded-full text-xs font-medium">
                {filledCount}/{ROLES_ORDER.length} escalados
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ROLES_ORDER.map((roleName) => {
                const assigned = wk.roster[roleName] || "";
                const eligibleMembers = members.filter(
                  (m) =>
                    m.status === "ACTIVE" &&
                    m.roles.includes(roleName) &&
                    isMemberAvailableInWeek(m.id, wk.id)
                );
                const blockedForRole = members.filter(
                  (m) =>
                    m.status === "ACTIVE" &&
                    m.roles.includes(roleName) &&
                    !isMemberAvailableInWeek(m.id, wk.id)
                );

                return (
                  <div
                    key={roleName}
                    className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[var(--muted)]">
                        {roleName}
                      </label>
                      <span
                        className={`text-xs font-medium ${
                          eligibleMembers.length
                            ? "text-emerald-500"
                            : "text-rose-500"
                        }`}
                      >
                        {eligibleMembers.length} disponível(is)
                      </span>
                    </div>

                    <select
                      value={assigned}
                      disabled={saving || eligibleMembers.length === 0}
                      onChange={(e) =>
                        handleAssignRole(roleName, e.target.value)
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-sm disabled:opacity-60"
                    >
                      <option value="">
                        {eligibleMembers.length === 0
                          ? "Ninguém disponível para esta função"
                          : "— Selecionar disponível —"}
                      </option>
                      {eligibleMembers.map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                    </select>

                    {blockedForRole.length > 0 && (
                      <div className="text-xs text-[var(--muted)]">
                        Indisponíveis (ocultos):{" "}
                        {blockedForRole
                          .map((b) => b.name.split(" ")[0])
                          .join(", ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Setlist Builder */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-bold">
                  Músicas da Semana (Setlist)
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  Escolha o ministro de cada música individualmente — o tom é
                  puxado automaticamente do Mural de Repertório.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={songToAdd || songs[0]?.id || ""}
                  onChange={(e) => setSongToAdd(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
                >
                  {songs.map((sg) => (
                    <option key={sg.id} value={sg.id}>
                      {sg.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={saving || songs.length === 0}
                  onClick={handleAddSong}
                  className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
                >
                  + Adicionar
                </button>
              </div>
            </div>

            {wk.setlist.length === 0 ? (
              <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--muted)]">
                Nenhuma música adicionada ainda.
              </div>
            ) : (
              <div className="space-y-2">
                {wk.setlist.map((entry, idx) => {
                  const sg = songs.find((s) => s.id === entry.songId);
                  if (!sg) return null;
                  const songMinister = entry.minister || wk.ministerName || "";
                  const mk = songMinister
                    ? sg.keys.find((k) => k.minister === songMinister)
                    : undefined;

                  const ministerOptions = Array.from(
                    new Set([
                      ...members
                        .filter(
                          (m) =>
                            m.status === "ACTIVE" &&
                            (m.roles.includes("Ministro") ||
                              m.accessLevel === "Ministro" ||
                              m.accessLevel === "Líder")
                        )
                        .map((m) => m.name),
                      ...sg.keys.map((k) => k.minister),
                    ])
                  );

                  return (
                    <div
                      key={`${entry.songId}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]"
                    >
                      <div className="flex items-center gap-3 min-w-[200px]">
                        <span className="w-6 h-6 rounded-md bg-[var(--card)] border border-[var(--border)] text-xs font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div>
                          <div className="text-sm font-semibold">{sg.title}</div>
                          <div className="text-xs text-[var(--muted)]">
                            {sg.artist} • {sg.bpm}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={songMinister}
                          disabled={saving}
                          onChange={(e) =>
                            handleChangeSongMinister(idx, e.target.value)
                          }
                          title="Ministro desta música"
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs font-medium"
                        >
                          <option value="">— Ministro da música —</option>
                          {ministerOptions.map((minName) => {
                            const hasKey = sg.keys.find(
                              (k) => k.minister === minName
                            );
                            return (
                              <option key={minName} value={minName}>
                                {minName}
                                {hasKey ? ` (Tom: ${hasKey.key})` : " (sem tom no mural)"}
                              </option>
                            );
                          })}
                        </select>

                        {songMinister ? (
                          mk && editingKeyIdx !== idx ? (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                setKeyDrafts((prev) => ({
                                  ...prev,
                                  [`${sg.id}:${songMinister}`]: mk.key,
                                }));
                                setEditingKeyIdx(idx);
                              }}
                              title="Clique para alterar o tom deste ministro"
                              className="badge-info inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold hover:opacity-85 transition"
                            >
                              <span>Tom: {mk.key}</span>
                              <Pencil className="w-3 h-3 opacity-80" />
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                disabled={saving}
                                value={
                                  keyDrafts[`${sg.id}:${songMinister}`] ??
                                  mk?.key ??
                                  ""
                                }
                                onChange={(e) =>
                                  setKeyDrafts((prev) => ({
                                    ...prev,
                                    [`${sg.id}:${songMinister}`]:
                                      e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSaveInlineKey(
                                      sg,
                                      songMinister,
                                      keyDrafts[`${sg.id}:${songMinister}`] ??
                                        mk?.key ??
                                        ""
                                    );
                                  } else if (e.key === "Escape") {
                                    setEditingKeyIdx(null);
                                  }
                                }}
                                placeholder="Tom (ex: G)"
                                className="w-24 px-2 py-1 rounded-lg bg-[var(--card)] border border-amber-500/50 text-xs"
                              />
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  handleSaveInlineKey(
                                    sg,
                                    songMinister,
                                    keyDrafts[`${sg.id}:${songMinister}`] ??
                                      mk?.key ??
                                      ""
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold hover:opacity-95"
                              >
                                Salvar tom
                              </button>
                              {mk && (
                                <button
                                  type="button"
                                  onClick={() => setEditingKeyIdx(null)}
                                  className="p-1 text-[var(--muted)] hover:text-[var(--fg)]"
                                  title="Cancelar"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )
                        ) : (
                          <span className="badge-warning px-2.5 py-1 rounded-lg text-xs font-semibold">
                            Defina o ministro
                          </span>
                        )}

                        <span
                          className={`${levelBadgeClass(
                            sg.level
                          )} px-2.5 py-1 rounded-lg text-xs font-medium`}
                        >
                          {sg.level}
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleRemoveSong(idx)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          title="Remover música"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal: Nova Semana */}
      {showNewWeekModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreateWeek}
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Adicionar Nova Semana</h3>
              <button
                type="button"
                onClick={() => setShowNewWeekModal(false)}
                className="p-1 text-[var(--muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Semana</label>
                <input
                  required
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Título</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Ensaio (Quinta)
                </label>
                <input
                  required
                  value={newRehearsal}
                  onChange={(e) => setNewRehearsal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Culto (Domingo)
                </label>
                <input
                  required
                  value={newService}
                  onChange={(e) => setNewService(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
            >
              Criar Semana
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
