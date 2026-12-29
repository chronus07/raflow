"use client";

import React, { useEffect, useState } from "react";
import {
  ALL_MINISTRY_ROLES,
  DEFAULT_AI_CRITERIA,
  formatMonthLabel,
  getEffectiveMinister,
  getRequiredMemberRole,
  isRoleFilled,
  NO_ROLE_LABEL,
  NO_ROLE_VALUE,
  ROLES_ORDER,
  type AiScheduleCriteria,
  type AvailabilityEntry,
  type GuestEntry,
  type PublicUser,
  type SetlistEntry,
  type SongItem,
  type WeekSchedule,
} from "@/lib/types";
import MonthSwitcher from "./MonthSwitcher";
import {
  CalendarDays,
  ExternalLink,
  ListMusic,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";

const WEEKDAYS_PT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function formatShortBrDate(date: Date): string {
  const wd = WEEKDAYS_PT[date.getUTCDay()] || "Dom";
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${wd} ${dd}/${mm}`;
}

function getMonthCalendarCells(monthId: string) {
  const [yStr, mStr] = monthId.split("-");
  const year = Number(yStr) || 2027;
  const monthIdx = (Number(mStr) || 1) - 1;
  const firstDow = new Date(Date.UTC(year, monthIdx, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();

  const cells: Array<{
    day: number | null;
    ddmm: string;
    dateObj?: Date;
  }> = [];

  for (let i = 0; i < firstDow; i++) {
    cells.push({ day: null, ddmm: "" });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(Date.UTC(year, monthIdx, d));
    const dd = String(d).padStart(2, "0");
    const mm = String(monthIdx + 1).padStart(2, "0");
    cells.push({ day: d, ddmm: `${dd}/${mm}`, dateObj: dt });
  }
  return cells;
}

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
  const [showCalendar, setShowCalendar] = useState(true);
  const [showWeekModal, setShowWeekModal] = useState(false);
  const [editingWeek, setEditingWeek] = useState<WeekSchedule | null>(null);
  const [newLabel, setNewLabel] = useState("Semana 5");
  const [newTitle, setNewTitle] = useState("Culto de Celebração");
  const [newRehearsal, setNewRehearsal] = useState("Qui 04/02");
  const [newRehearsalTime, setNewRehearsalTime] = useState("20:00");
  const [newService, setNewService] = useState("Dom 07/02");
  const [newServiceTime, setNewServiceTime] = useState("19:00");

  const wk = weeks.find((w) => w.id === selectedWeekId) || weeks[0];

  const [hasGuest, setHasGuest] = useState(false);
  const [guestDrafts, setGuestDrafts] = useState<GuestEntry[]>([]);
  const [isGuestMinistry, setIsGuestMinistry] = useState(false);
  const [guestMinistryDraft, setGuestMinistryDraft] = useState("");
  const [customSongDraft, setCustomSongDraft] = useState("");
  const [moisesUrlDraft, setMoisesUrlDraft] = useState("");
  const [aiCriteria, setAiCriteria] = useState<AiScheduleCriteria>({
    ...DEFAULT_AI_CRITERIA,
  });
  const [showAiCriteriaModal, setShowAiCriteriaModal] = useState(false);
  const [savingCriteria, setSavingCriteria] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiProgress, setAiProgress] = useState(0);
  const [applyingAi, setApplyingAi] = useState(false);

  useEffect(() => {
    if (!generatingAi) {
      setAiProgress(0);
      return;
    }
    setAiProgress(10);
    const interval = setInterval(() => {
      setAiProgress((prev) => {
        if (prev >= 92) return prev;
        const step = prev < 45 ? 7 : prev < 75 ? 4 : 2;
        return Math.min(92, prev + step);
      });
    }, 300);
    return () => clearInterval(interval);
  }, [generatingAi]);
  const [aiPreviewMode, setAiPreviewMode] = useState<"byDay" | "matrix">(
    "byDay"
  );
  const [aiPreview, setAiPreview] = useState<{
    summary: string;
    warnings: string[];
    weeks: Array<{
      weekId: string;
      label: string;
      title: string;
      serviceDate: string;
      roster: Record<string, string>;
      notes?: string;
    }>;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/ai-criteria")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.criteria) {
          setAiCriteria(data.criteria);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const existing = wk?.guests ?? [];
    setHasGuest(existing.length > 0);
    setGuestDrafts(
      existing.length > 0 ? existing : [{ name: "", role: "Violão" }]
    );
    setIsGuestMinistry(Boolean(wk?.guestMinistry));
    setGuestMinistryDraft(wk?.guestMinistry ?? "");
    setMoisesUrlDraft(wk?.moisesUrl ?? "");
  }, [wk?.id, wk?.guests, wk?.guestMinistry, wk?.moisesUrl]);

  function isMemberAvailableInWeek(memberId: string, weekId: string) {
    const av = availability.find(
      (a) => a.userId === memberId && a.weekId === weekId
    );
    return av ? av.thuOk && av.sunOk : true;
  }

  async function handleSaveAiCriteria(e: React.FormEvent) {
    e.preventDefault();
    setSavingCriteria(true);
    try {
      const res = await fetch("/api/ai-criteria", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ criteria: aiCriteria }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao salvar critérios da IA.");
        return;
      }
      setAiCriteria(data.criteria);
      setShowAiCriteriaModal(false);
      onToast("Critérios da IA salvos!");
    } catch {
      onToast("Erro de conexão ao salvar critérios.");
    } finally {
      setSavingCriteria(false);
    }
  }

  async function handleGenerateAiSchedule() {
    setGeneratingAi(true);
    try {
      const res = await fetch("/api/schedule/generate-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthId, criteria: aiCriteria }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Não foi possível gerar a escala com IA.");
        return;
      }
      setAiPreview(data.preview);
    } catch {
      onToast("Erro de conexão ao consultar a IA.");
    } finally {
      setGeneratingAi(false);
    }
  }

  async function handleApplyAiSchedule() {
    if (!aiPreview) return;
    setApplyingAi(true);
    try {
      const res = await fetch("/api/schedule/apply-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthId,
          weeks: aiPreview.weeks.map((w) => ({
            weekId: w.weekId,
            roster: w.roster,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao aplicar escala da IA.");
        return;
      }
      setAiPreview(null);
      await onUpdated();
      onToast("Escala gerada pela IA aplicada ao mês!");
    } catch {
      onToast("Erro de conexão ao aplicar escala.");
    } finally {
      setApplyingAi(false);
    }
  }

  async function saveWeekPatch(
    weekId: string,
    payload: {
      label?: string;
      title?: string;
      rehearsalDate?: string;
      rehearsalTime?: string;
      serviceDate?: string;
      serviceTime?: string;
      roster?: Record<string, string>;
      guests?: GuestEntry[];
      guestMinistry?: string;
      moisesUrl?: string;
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
      roleName === "Ministro" && memberName && memberName !== NO_ROLE_VALUE
        ? memberName
        : wk.ministerName;
    await saveWeekPatch(wk.id, {
      roster: nextRoster,
      ministerName: nextMinister,
    });
    if (roleName === "Ministro" && memberName && memberName !== NO_ROLE_VALUE) {
      onToast(`Ministro definido como ${memberName} — tons atualizados!`);
    } else if (memberName === NO_ROLE_VALUE) {
      onToast(`${roleName} marcado como "${NO_ROLE_LABEL}".`);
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

  function openAddWeekForDate(dateObj?: Date) {
    setEditingWeek(null);
    const nextNum = weeks.length + 1;
    setNewLabel(`Semana ${nextNum}`);
    if (dateObj) {
      const dow = dateObj.getUTCDay();
      const serviceStr = formatShortBrDate(dateObj);
      // Suggest Thursday of the same week (if Sunday -> -3d, if Friday -> -1d, if Saturday -> -2d, else same day)
      const offsetToThu = dow === 0 ? -3 : dow >= 4 ? 4 - dow : -1;
      const rehDate = new Date(
        Date.UTC(
          dateObj.getUTCFullYear(),
          dateObj.getUTCMonth(),
          dateObj.getUTCDate() + offsetToThu
        )
      );
      setNewService(serviceStr);
      setNewRehearsal(formatShortBrDate(rehDate));
      setNewTitle(dow === 0 ? "Culto de Domingo" : `Culto de ${WEEKDAYS_PT[dow]}`);
    } else {
      setNewService("Dom 07/02");
      setNewRehearsal("Qui 04/02");
      setNewTitle("Culto de Celebração");
    }
    setNewRehearsalTime("20:00");
    setNewServiceTime("19:00");
    setShowWeekModal(true);
  }

  function openEditWeekModal(w: WeekSchedule) {
    setEditingWeek(w);
    setNewLabel(w.label);
    setNewTitle(w.title);
    setNewRehearsal(w.rehearsalDate);
    setNewRehearsalTime(w.rehearsalTime);
    setNewService(w.serviceDate);
    setNewServiceTime(w.serviceTime);
    setShowWeekModal(true);
  }

  async function handleSaveWeekModal(e: React.FormEvent) {
    e.preventDefault();
    if (editingWeek) {
      await saveWeekPatch(editingWeek.id, {
        label: newLabel,
        title: newTitle,
        rehearsalDate: newRehearsal,
        rehearsalTime: newRehearsalTime,
        serviceDate: newService,
        serviceTime: newServiceTime,
      });
      setShowWeekModal(false);
      setEditingWeek(null);
      onToast("Dia de culto atualizado!");
      return;
    }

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
          rehearsalTime: newRehearsalTime,
          serviceDate: newService,
          serviceTime: newServiceTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao criar dia de culto.");
        return;
      }
      await onUpdated();
      setShowWeekModal(false);
      onToast("Novo dia de culto adicionado ao mês!");
    } catch {
      onToast("Erro de conexão.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteWeek(w: WeekSchedule) {
    setSaving(true);
    try {
      const res = await fetch(`/api/weeks/${w.id}`, { method: "DELETE" });
      if (!res.ok) {
        onToast("Erro ao excluir dia de culto.");
        return;
      }
      setShowWeekModal(false);
      setEditingWeek(null);
      await onUpdated();
      onToast(`Culto "${w.serviceDate}" excluído do mês.`);
    } catch {
      onToast("Erro de conexão.");
    } finally {
      setSaving(false);
    }
  }

  const calendarCells = getMonthCalendarCells(monthId);

  const unavailCount = wk
    ? members.filter((m) => !isMemberAvailableInWeek(m.id, wk.id)).length
    : 0;
  const requiredCount = wk
    ? ROLES_ORDER.filter((r) => wk.roster[r] !== NO_ROLE_VALUE).length
    : ROLES_ORDER.length;
  const filledCount = wk
    ? ROLES_ORDER.filter((r) => isRoleFilled(wk.roster[r])).length
    : 0;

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
            Marque ou altere os dias de culto no calendário e escale apenas
            integrantes disponíveis na semana.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCalendar((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition ${
              showCalendar
                ? "bg-[var(--primary)]/15 border-[var(--primary)] text-[var(--fg)]"
                : "bg-[var(--surface)] border-[var(--border)]"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            {showCalendar ? "Ocultar Calendário" : "Calendário de Cultos"}
          </button>
          <button
            type="button"
            onClick={() => openAddWeekForDate()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-85 text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo Culto
          </button>
          <button
            type="button"
            onClick={() => setShowAiCriteriaModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-85 text-xs font-medium"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Critérios da IA
          </button>
          <button
            type="button"
            disabled={generatingAi || weeks.length === 0}
            onClick={handleGenerateAiSchedule}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 text-xs font-semibold transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {generatingAi ? "Gerando com IA..." : "Gerar Escala com IA"}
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

      {/* Monthly Service Calendar */}
      {showCalendar && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">
                Calendário de Cultos — {formatMonthLabel(monthId)}
              </h3>
              <p className="text-xs text-[var(--muted)]">
                Clique em um dia vazio para <strong>adicionar um culto</strong>{" "}
                (ex: Sexta-feira) ou clique em um dia marcado para{" "}
                <strong>modificar / excluir</strong>.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--primary)] text-[var(--primary-fg)] font-semibold">
                Dia de Culto ({weeks.length})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center">
            {WEEKDAYS_PT.map((wd) => (
              <div
                key={wd}
                className="text-xs font-bold text-[var(--muted)] py-1"
              >
                {wd}
              </div>
            ))}
            {calendarCells.map((cell, idx) => {
              if (!cell.day) {
                return <div key={`empty-${idx}`} className="h-14 rounded-xl" />;
              }
              const matchedWeek = weeks.find((w) =>
                w.serviceDate.includes(cell.ddmm)
              );
              return (
                <button
                  key={cell.ddmm}
                  type="button"
                  onClick={() =>
                    matchedWeek
                      ? openEditWeekModal(matchedWeek)
                      : openAddWeekForDate(cell.dateObj)
                  }
                  className={`h-14 p-1.5 rounded-xl border text-left flex flex-col justify-between transition ${
                    matchedWeek
                      ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)] shadow-sm"
                      : "bg-[var(--surface)] border-[var(--border)] hover:border-[var(--primary)]"
                  }`}
                >
                  <span className="text-xs font-bold leading-none">
                    {cell.day}
                  </span>
                  {matchedWeek ? (
                    <span className="text-xs font-medium truncate leading-tight opacity-95">
                      {matchedWeek.serviceTime} • {matchedWeek.title}
                    </span>
                  ) : (
                    <span className="text-xs text-[var(--muted)] opacity-60 leading-none">
                      + culto
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!wk ? (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 text-center space-y-3">
          <div className="text-sm text-[var(--muted)]">
            Nenhum dia de culto marcado em {formatMonthLabel(monthId)}.
          </div>
          <button
            type="button"
            onClick={() => openAddWeekForDate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar Dia de Culto
          </button>
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Week List */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)] px-1">
            Cultos do Mês ({weeks.length})
          </div>
          <div className="space-y-2">
            {weeks.map((w) => {
              const active = w.id === wk.id;
              const required = ROLES_ORDER.filter(
                (r) => w.roster[r] !== NO_ROLE_VALUE
              ).length;
              const filled = ROLES_ORDER.filter((r) =>
                isRoleFilled(w.roster[r])
              ).length;
              return (
                <div
                  key={w.id}
                  onClick={() => onSelectWeek(w.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onSelectWeek(w.id);
                  }}
                  className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer ${
                    active
                      ? "bg-[var(--card)] border-[var(--primary)] shadow-sm"
                      : "bg-[var(--card)] border-[var(--border)] hover:opacity-90"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold">
                      {w.label} • {w.serviceDate}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[var(--muted)]">
                        {w.guestMinistry ? "Convidado" : `${filled}/${required}`}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditWeekModal(w);
                        }}
                        title="Modificar ou excluir este dia de culto"
                        className="p-1 rounded-md text-[var(--muted)] hover:text-[var(--primary)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-sm font-semibold">{w.title}</div>
                  <div className="text-xs text-[var(--muted)] mt-1">
                    {w.guestMinistry
                      ? `Ensaio: ${w.rehearsalDate} • Ministério Convidado: ${w.guestMinistry}`
                      : `Ensaio: ${w.rehearsalDate} • Ministro Principal: ${getEffectiveMinister(w) || "A definir"}`}
                  </div>
                </div>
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
                {isGuestMinistry
                  ? "Ministério Convidado"
                  : `${filledCount}/${requiredCount} escalados`}
              </span>
            </div>

            {/* Ministério de Louvor Convidado */}
            <div className="mb-4 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isGuestMinistry}
                  disabled={saving}
                  onChange={async (e) => {
                    const checked = e.target.checked;
                    setIsGuestMinistry(checked);
                    if (!checked && wk.guestMinistry) {
                      setGuestMinistryDraft("");
                      await saveWeekPatch(wk.id, { guestMinistry: "" });
                      onToast(
                        "Ministério de Louvor Convidado desmarcado — escala liberada!"
                      );
                    }
                  }}
                  className="w-4 h-4 rounded accent-[var(--primary)]"
                />
                <span className="text-sm font-semibold">
                  Ministério de Louvor Convidado
                </span>
              </label>

              {isGuestMinistry && (
                <div className="space-y-2">
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <input
                      type="text"
                      value={guestMinistryDraft}
                      onChange={(e) => setGuestMinistryDraft(e.target.value)}
                      placeholder="Digite o nome do ministério de louvor que irá ministrar"
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-sm"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        const clean = guestMinistryDraft.trim();
                        if (!clean) {
                          onToast(
                            "Digite o nome do ministério de louvor convidado."
                          );
                          return;
                        }
                        await saveWeekPatch(wk.id, { guestMinistry: clean });
                        onToast(`Ministério convidado "${clean}" salvo!`);
                      }}
                      className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                    >
                      {saving ? "Salvando..." : "Salvar"}
                    </button>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    As opções individuais abaixo ficam bloqueadas enquanto{" "}
                    <strong>Ministério de Louvor Convidado</strong> estiver
                    marcado.
                  </p>
                </div>
              )}
            </div>

            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-3 transition ${
                isGuestMinistry ? "opacity-50 pointer-events-none select-none" : ""
              }`}
            >
              {ROLES_ORDER.map((roleName) => {
                const assigned = wk.roster[roleName] || "";
                const requiredRole = getRequiredMemberRole(roleName);
                const otherBackingNames = roleName.startsWith("Backing")
                  ? new Set(
                      (["Backing 1", "Backing 2", "Backing 3"] as const)
                        .filter((slot) => slot !== roleName)
                        .map((slot) => wk.roster[slot])
                        .filter(Boolean)
                    )
                  : null;
                const eligibleMembers = members.filter(
                  (m) =>
                    m.status === "ACTIVE" &&
                    m.roles.includes(requiredRole) &&
                    isMemberAvailableInWeek(m.id, wk.id) &&
                    (!otherBackingNames || !otherBackingNames.has(m.name))
                );
                const blockedForRole = members.filter(
                  (m) =>
                    m.status === "ACTIVE" &&
                    m.roles.includes(requiredRole) &&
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
                      disabled={saving || isGuestMinistry}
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
                      <option value={NO_ROLE_VALUE}>{NO_ROLE_LABEL}</option>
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

            {/* Convidados da Semana */}
            {!isGuestMinistry && (
              <div className="mt-4 pt-4 border-t border-[var(--border)] space-y-3">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hasGuest}
                  disabled={saving}
                  onChange={async (e) => {
                    const checked = e.target.checked;
                    setHasGuest(checked);
                    if (checked) {
                      if (guestDrafts.length === 0) {
                        setGuestDrafts([{ name: "", role: "Violão" }]);
                      }
                    } else if (wk.guests.length > 0) {
                      await saveWeekPatch(wk.id, { guests: [] });
                      onToast("Convidados removidos deste culto.");
                    }
                  }}
                  className="w-4 h-4 rounded accent-[var(--primary)]"
                />
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  <UserPlus className="w-4 h-4 text-[var(--primary)]" />
                  Haverá convidado neste culto?
                </span>
              </label>

              {hasGuest && (
                <div className="space-y-2.5 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                  {guestDrafts.map((g, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                    >
                      <input
                        type="text"
                        value={g.name}
                        onChange={(e) =>
                          setGuestDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Nome do convidado"
                        className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-sm"
                      />
                      <select
                        value={g.role}
                        onChange={(e) =>
                          setGuestDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, role: e.target.value } : item
                            )
                          )
                        }
                        className="w-full sm:w-44 px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-sm"
                      >
                        {ALL_MINISTRY_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          setGuestDrafts((prev) =>
                            prev.length > 1
                              ? prev.filter((_, i) => i !== idx)
                              : [{ name: "", role: "Violão" }]
                          )
                        }
                        title="Remover convidado"
                        className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setGuestDrafts((prev) => [
                          ...prev,
                          { name: "", role: "Violão" },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs font-medium hover:opacity-85"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar outro convidado
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        const clean = guestDrafts
                          .map((g) => ({
                            name: g.name.trim(),
                            role: g.role,
                          }))
                          .filter((g) => Boolean(g.name));
                        if (clean.length === 0) {
                          onToast("Digite o nome do convidado antes de salvar.");
                          return;
                        }
                        await saveWeekPatch(wk.id, { guests: clean });
                        onToast("Convidado(s) salvo(s) na escala!");
                      }}
                      className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                    >
                      {saving ? "Salvando..." : "Salvar Convidados"}
                    </button>
                  </div>
                </div>
              )}
              </div>
            )}
          </div>

          {/* Setlist Builder */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-bold">
                  Músicas da Semana (Setlist)
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  {isGuestMinistry
                    ? "Digite o nome das músicas que o ministério de louvor convidado irá ministrar."
                    : "Escolha o ministro de cada música individualmente — o tom é puxado automaticamente do Mural de Repertório."}
                </p>
              </div>

              {isGuestMinistry ? (
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    value={customSongDraft}
                    onChange={(e) => setCustomSongDraft(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const title = customSongDraft.trim();
                        if (!title || !wk) return;
                        const next = [
                          ...wk.setlist,
                          {
                            songId: `custom_${Date.now()}`,
                            customTitle: title,
                          },
                        ];
                        setCustomSongDraft("");
                        await saveWeekPatch(wk.id, { setlist: next });
                        onToast("Música adicionada ao setlist!");
                      }
                    }}
                    placeholder="Digite o nome da música..."
                    className="flex-1 sm:w-60 px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
                  />
                  <button
                    type="button"
                    disabled={saving || !customSongDraft.trim()}
                    onClick={async () => {
                      const title = customSongDraft.trim();
                      if (!title || !wk) return;
                      const next = [
                        ...wk.setlist,
                        {
                          songId: `custom_${Date.now()}`,
                          customTitle: title,
                        },
                      ];
                      setCustomSongDraft("");
                      await saveWeekPatch(wk.id, { setlist: next });
                      onToast("Música adicionada ao setlist!");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold disabled:opacity-60"
                  >
                    + Adicionar
                  </button>
                </div>
              ) : (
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
              )}
            </div>

            {/* Link da Playlist no Moises */}
            <div className="mb-4 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <ListMusic className="w-4 h-4 text-[var(--primary)]" />
                  Playlist do Moises (Semana)
                </label>
                {wk.moisesUrl && (
                  <a
                    href={wk.moisesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                  >
                    Abrir playlist salva
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <input
                  type="url"
                  value={moisesUrlDraft}
                  onChange={(e) => setMoisesUrlDraft(e.target.value)}
                  placeholder="Cole aqui o link da playlist do app Moises (ex: https://moises.ai/...)"
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    await saveWeekPatch(wk.id, {
                      moisesUrl: moisesUrlDraft.trim(),
                    });
                    onToast(
                      moisesUrlDraft.trim()
                        ? "Link da playlist do Moises salvo!"
                        : "Link da playlist do Moises removido."
                    );
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {saving ? "Salvando..." : "Salvar Link"}
                </button>
                {wk.moisesUrl && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      setMoisesUrlDraft("");
                      await saveWeekPatch(wk.id, { moisesUrl: "" });
                      onToast("Link da playlist removido.");
                    }}
                    className="px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs text-rose-500 hover:bg-rose-500/10"
                  >
                    Limpar
                  </button>
                )}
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
                  if (entry.customTitle || (isGuestMinistry && !sg)) {
                    return (
                      <div
                        key={`${entry.songId}-${idx}`}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 rounded-md bg-[var(--card)] border border-[var(--border)] text-xs font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="text-sm font-semibold">
                            {entry.customTitle || sg?.title}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveSong(idx)}
                          title="Remover do setlist"
                          className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  }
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
                            {sg.artist}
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
      )}

      {/* Modal: Adicionar / Editar / Excluir Dia de Culto */}
      {showWeekModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveWeekModal}
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingWeek
                  ? `Editar Culto — ${editingWeek.serviceDate}`
                  : "Adicionar Dia de Culto"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowWeekModal(false);
                  setEditingWeek(null);
                }}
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
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium mb-1">
                  Data do Ensaio
                </label>
                <input
                  required
                  value={newRehearsal}
                  onChange={(e) => setNewRehearsal(e.target.value)}
                  placeholder="Ex: Qui 07/01"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Hora</label>
                <input
                  required
                  value={newRehearsalTime}
                  onChange={(e) => setNewRehearsalTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium mb-1">
                  Data do Culto
                </label>
                <input
                  required
                  value={newService}
                  onChange={(e) => setNewService(e.target.value)}
                  placeholder="Ex: Sex 08/01 ou Dom 10/01"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Hora</label>
                <input
                  required
                  value={newServiceTime}
                  onChange={(e) => setNewServiceTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {editingWeek && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleDeleteWeek(editingWeek)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-semibold hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir Culto
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
              >
                {editingWeek ? "Salvar Alterações" : "Criar Dia de Culto"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Critérios da IA */}
      {showAiCriteriaModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-3 sm:p-4 z-50">
          <form
            onSubmit={handleSaveAiCriteria}
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 w-full max-w-lg max-h-[90dvh] overflow-y-auto space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-4 h-4 text-[var(--primary)]" />
                  Critérios da IA para Escala
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  Personalize as regras que o agente Gemini seguirá ao gerar a
                  escala. As indisponibilidades e funções sempre são respeitadas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAiCriteriaModal(false)}
                className="p-1 text-[var(--muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs space-y-1.5">
                <div className="font-bold text-[var(--fg)]">
                  Regras implícitas garantidas automaticamente:
                </div>
                <ul className="text-[var(--muted)] space-y-1 list-disc list-inside">
                  <li>
                    Quem marcou <strong>indisponibilidade</strong> (Quinta ou
                    Domingo) nunca é escalado naquela semana.
                  </li>
                  <li>
                    <strong>Máximo de 1 função por pessoa no mesmo culto</strong>{" "}
                    (ex.: nunca coloca o mesmo músico no teclado e no baixo ao
                    mesmo tempo).
                  </li>
                  <li>
                    <strong>Vocais:</strong> a IA escala apenas{" "}
                    <strong>1 Ministro e 2 Backings</strong> (o 3º Backing fica
                    livre para eventos especiais preenchidos manualmente).
                  </li>
                  <li>
                    Respeita apenas as <strong>funções cadastradas</strong> de
                    cada integrante.
                  </li>
                  <li>
                    Ignora cultos com <strong>Ministério Convidado</strong> e
                    vagas marcadas como <em>Não terá na escala</em>.
                  </li>
                </ul>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Prompt com os critérios da liderança
                </label>
                <textarea
                  rows={6}
                  value={aiCriteria.customInstructions}
                  onChange={(e) =>
                    setAiCriteria((prev) => ({
                      ...prev,
                      customInstructions: e.target.value,
                    }))
                  }
                  placeholder="Escreva aqui como a IA deve montar a escala. Ex.: Usar 2 backings por culto; equilibrar a quantidade de cultos no mês; evitar semanas seguidas para o mesmo músico; no culto de Santa Ceia priorizar..."
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs leading-relaxed"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAiCriteriaModal(false)}
                className="px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingCriteria}
                className="px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold disabled:opacity-60"
              >
                {savingCriteria ? "Salvando..." : "Salvar Critérios"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Progresso da Geração de Escala com IA */}
      {generatingAi && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center animate-pulse">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold">
                  Gerando Escala com IA...
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  {formatMonthLabel(monthId)} • Aguarde alguns segundos
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--muted)] font-medium">
                  {aiProgress < 30
                    ? "Analisando cultos, funções e indisponibilidades..."
                    : aiProgress < 65
                      ? "Consultando agente Gemini com seus critérios..."
                      : aiProgress < 88
                        ? "Equilibrando escalas e evitando conflitos..."
                        : "Validando regras implícitas e montando Overview..."}
                </span>
                <span className="font-bold text-emerald-500">
                  {aiProgress}%
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${aiProgress}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Prévia (Overview) da Escala Gerada por IA */}
      {aiPreview && (() => {
        const previewCounts: Record<string, number> = {};
        aiPreview.weeks.forEach((pw) => {
          ROLES_ORDER.forEach((r) => {
            const name = pw.roster[r];
            if (name && name !== NO_ROLE_VALUE) {
              previewCounts[name] = (previewCounts[name] || 0) + 1;
            }
          });
        });
        const sortedCounts = Object.entries(previewCounts).sort(
          (a, b) => b[1] - a[1]
        );

        return (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center p-2 sm:p-4 z-50">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 w-full max-w-4xl max-h-[92dvh] flex flex-col gap-3 shadow-2xl overflow-hidden">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
              <h3 className="text-sm sm:text-base font-bold inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Overview — {formatMonthLabel(monthId)}</span>
              </h3>
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg bg-[var(--surface)] p-0.5 border border-[var(--border)] text-xs">
                  <button
                    type="button"
                    onClick={() => setAiPreviewMode("byDay")}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      aiPreviewMode === "byDay"
                        ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                        : "text-[var(--muted)]"
                    }`}
                  >
                    Por Dia
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiPreviewMode("matrix")}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      aiPreviewMode === "matrix"
                        ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                        : "text-[var(--muted)]"
                    }`}
                  >
                    Tabela
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setAiPreview(null)}
                  className="p-1.5 text-[var(--muted)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
              {aiPreview.summary && (
                <p className="text-xs text-[var(--muted)]">
                  {aiPreview.summary}
                </p>
              )}

              {sortedCounts.length > 0 && (
                <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)] mb-1.5">
                    Distribuição no mês (prévia)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {sortedCounts.map(([name, cnt]) => (
                      <span
                        key={name}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs"
                      >
                        <span className="font-medium">{name}</span>
                        <span className="font-bold text-[var(--primary)]">
                          {cnt}x
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {aiPreview.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
                  <div className="font-bold text-amber-500">Observações:</div>
                  {aiPreview.warnings.map((w, i) => (
                    <div key={i} className="text-[var(--fg)]">
                      • {w}
                    </div>
                  ))}
                </div>
              )}

              {aiPreviewMode === "byDay" ? (
                aiPreview.weeks.map((pw) => (
                  <div
                    key={pw.weekId}
                    className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <div className="text-xs font-bold">
                        {pw.label} • {pw.serviceDate} — {pw.title}
                      </div>
                      {pw.notes && (
                        <span className="text-[11px] text-[var(--muted)]">
                          {pw.notes}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-xs">
                      {ROLES_ORDER.map((r) => {
                        const val = pw.roster[r];
                        if (val === NO_ROLE_VALUE) return null;
                        return (
                          <div
                            key={r}
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] flex items-center justify-between gap-2"
                          >
                            <span className="text-[var(--muted)] shrink-0">
                              {r}:
                            </span>
                            <span
                              className={`font-semibold text-right truncate ${
                                val ? "" : "text-amber-500"
                              }`}
                            >
                              {val || "Em aberto"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                  <table className="w-full text-left border-collapse min-w-[650px] text-xs">
                    <thead>
                      <tr className="bg-[var(--surface)] border-b border-[var(--border)] text-[var(--muted)]">
                        <th className="py-2 px-3 font-medium">Função</th>
                        {aiPreview.weeks.map((pw) => (
                          <th key={pw.weekId} className="py-2 px-3 font-semibold">
                            {pw.label} • {pw.serviceDate}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {ROLES_ORDER.map((r) => (
                        <tr key={r}>
                          <td className="py-2 px-3 font-semibold text-[var(--muted)]">
                            {r}
                          </td>
                          {aiPreview.weeks.map((pw) => {
                            const val = pw.roster[r];
                            return (
                              <td key={pw.weekId} className="py-2 px-3">
                                {val === NO_ROLE_VALUE ? (
                                  <span className="text-[var(--muted)] italic">
                                    Não terá
                                  </span>
                                ) : val ? (
                                  <span className="font-medium">{val}</span>
                                ) : (
                                  <span className="text-amber-500">
                                    Em aberto
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={applyingAi}
                onClick={() => setAiPreview(null)}
                className="flex-1 sm:flex-none px-4 py-2.5 sm:py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium"
              >
                Descartar
              </button>
              <button
                type="button"
                disabled={applyingAi}
                onClick={handleApplyAiSchedule}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {applyingAi ? "Aplicando..." : "Aplicar Escala no Mês"}
              </button>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
