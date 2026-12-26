"use client";

import React, { useState } from "react";
import {
  formatMonthLabel,
  getWeekConflictLabel,
  type AvailabilityEntry,
  type PublicUser,
  type WeekSchedule,
} from "@/lib/types";
import MonthSwitcher from "./MonthSwitcher";

interface UnavailabilityTabProps {
  user: PublicUser;
  monthId: string;
  loadingMonth: boolean;
  onChangeMonth: (nextMonthId: string) => void;
  weeks: WeekSchedule[];
  members: PublicUser[];
  availability: AvailabilityEntry[];
  onUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}

function fullDayLabel(dateStr: string, fallback: string): string {
  const abbr = (dateStr.split(" ")[0] || fallback).toLowerCase();
  const map: Record<string, string> = {
    dom: "Domingo",
    seg: "Segunda",
    ter: "Terça",
    qua: "Quarta",
    qui: "Quinta",
    sex: "Sexta",
    sáb: "Sábado",
    sab: "Sábado",
  };
  return map[abbr] || fallback;
}

export default function UnavailabilityTab({
  user,
  monthId,
  loadingMonth,
  onChangeMonth,
  weeks,
  members,
  availability,
  onUpdated,
  onToast,
}: UnavailabilityTabProps) {
  const isLeader = user.accessLevel === "Líder";
  const activeMembers = members.filter((m) => m.status === "ACTIVE");
  const [selectedMemberId, setSelectedMemberId] = useState<string>(user.id);
  const targetUser =
    (isLeader ? activeMembers.find((m) => m.id === selectedMemberId) : null) ||
    user;
  const isEditingOther = targetUser.id !== user.id;

  const [savingWeekId, setSavingWeekId] = useState<string | null>(null);
  const [savingWholeMonth, setSavingWholeMonth] = useState(false);
  const [togglingCell, setTogglingCell] = useState<string | null>(null);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});

  function getUserWeek(userId: string, weekId: string) {
    const entry = availability.find(
      (a) => a.userId === userId && a.weekId === weekId
    );
    const thuOk = entry ? entry.thuOk : true;
    const sunOk = entry ? entry.sunOk : true;
    const reason = entry?.reason || "";
    const availableForScale = thuOk && sunOk;
    return {
      thuOk,
      sunOk,
      reason,
      availableForScale,
      conflictLabel: getWeekConflictLabel(thuOk, sunOk),
    };
  }

  async function saveWeek(
    weekId: string,
    thuOk: boolean,
    sunOk: boolean,
    reason: string
  ) {
    setSavingWeekId(weekId);
    try {
      const res = await fetch("/api/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: targetUser.id,
          weekId,
          thuOk,
          sunOk,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao salvar disponibilidade.");
        return;
      }
      await onUpdated();
      if (data.removedFromRoles?.length > 0) {
        onToast(
          `Salvo! ${
            isEditingOther ? targetUser.name : "Você"
          } foi removido(a) automaticamente de ${data.removedFromRoles.join(
            ", "
          )} nesta semana.`
        );
      } else {
        onToast(
          isEditingOther
            ? `Disponibilidade de ${targetUser.name} salva!`
            : "Disponibilidade semanal salva!"
        );
      }
    } catch {
      onToast("Erro de conexão ao salvar.");
    } finally {
      setSavingWeekId(null);
    }
  }

  async function saveWholeMonth(available: boolean) {
    if (weeks.length === 0) return;
    setSavingWholeMonth(true);
    try {
      const res = await fetch("/api/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: targetUser.id,
          weekIds: weeks.map((w) => w.id),
          thuOk: available,
          sunOk: available,
          reason: available
            ? ""
            : isEditingOther
              ? "Mês inteiro indisponível (marcado pela liderança)"
              : "Mês inteiro indisponível",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao atualizar o mês inteiro.");
        return;
      }
      await onUpdated();
      onToast(
        available
          ? `${formatMonthLabel(monthId)} liberado para ${targetUser.name}!`
          : `Mês inteiro (${formatMonthLabel(monthId)}) marcado como indisponível para ${targetUser.name}.`
      );
    } catch {
      onToast("Erro de conexão ao salvar mês inteiro.");
    } finally {
      setSavingWholeMonth(false);
    }
  }

  async function toggleMatrixMemberWeek(
    member: PublicUser,
    weekId: string,
    currentlyAvailable: boolean
  ) {
    if (!isLeader) return;
    const cellKey = `${member.id}:${weekId}`;
    setTogglingCell(cellKey);
    try {
      const nextOk = !currentlyAvailable;
      const res = await fetch("/api/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: member.id,
          weekId,
          thuOk: nextOk,
          sunOk: nextOk,
          reason: nextOk ? "" : "Marcado pela liderança",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao alterar disponibilidade.");
        return;
      }
      await onUpdated();
      if (data.removedFromRoles?.length > 0) {
        onToast(
          `${member.name} marcado(a) como indisponível (removido(a) de ${data.removedFromRoles.join(", ")}).`
        );
      } else {
        onToast(
          nextOk
            ? `${member.name} liberado(a) para esta semana!`
            : `${member.name} marcado(a) como indisponível nesta semana.`
        );
      }
    } catch {
      onToast("Erro de conexão ao salvar.");
    } finally {
      setTogglingCell(null);
    }
  }

  const availWeeksCount = weeks.filter(
    (w) => getUserWeek(targetUser.id, w.id).availableForScale
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-1">
            <h2 className="text-xl font-bold">
              Disponibilidade Semanal — {formatMonthLabel(monthId)}
            </h2>
            <MonthSwitcher
              monthId={monthId}
              loading={loadingMonth}
              onChangeMonth={onChangeMonth}
            />
          </div>
          <p className="text-sm text-[var(--muted)]">
            Para entrar na escala de domingo, você precisa estar disponível{" "}
            <strong>nos dois dias da semana</strong>: Ensaio (Quinta){" "}
            <strong>e</strong> Culto (Domingo).
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2">
          {isLeader ? (
            <div className="space-y-1 sm:text-right">
              <label className="block text-xs text-[var(--muted)]">
                Integrante selecionado (Líder)
              </label>
              <select
                value={targetUser.id}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold min-w-[220px]"
              >
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.id === user.id ? " (Você)" : ""}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="text-right">
              <div className="text-xs text-[var(--muted)]">Logado como</div>
              <div className="text-sm font-semibold">
                {user.name} ({user.roles.join(", ") || user.accessLevel})
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingWholeMonth || weeks.length === 0}
              onClick={() => saveWholeMonth(false)}
              className="px-3 py-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-semibold disabled:opacity-60"
            >
              Marcar Mês Inteiro Indisponível
            </button>
            <button
              type="button"
              disabled={savingWholeMonth || weeks.length === 0}
              onClick={() => saveWholeMonth(true)}
              className="px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-xs font-semibold disabled:opacity-60"
            >
              Liberar Mês Inteiro
            </button>
          </div>
        </div>
      </div>

      <div className="p-3.5 rounded-xl badge-info flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>
          <strong>Regra automática da escala:</strong> Se você marcar
          indisponibilidade apenas na <strong>Quinta (Ensaio)</strong> ou apenas
          no <strong>Domingo (Culto)</strong>, a semana inteira fica bloqueada.
        </span>
        <span className="font-semibold">Quinta 20h + Domingo 19h</span>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
          <div className="text-xs text-[var(--muted)]">Semanas do mês</div>
          <div className="text-2xl font-bold mt-1">{weeks.length} semanas</div>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
          <div className="text-xs text-[var(--muted)]">
            Apto para escala (Qui + Dom livres)
          </div>
          <div className="text-2xl font-bold mt-1 text-emerald-500">
            {availWeeksCount} semanas
          </div>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
          <div className="text-xs text-[var(--muted)]">
            Indisponível na semana
          </div>
          <div className="text-2xl font-bold mt-1 text-rose-500">
            {weeks.length - availWeeksCount} semanas
          </div>
        </div>
      </div>

      {/* Weekly Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {weeks.map((w) => {
          const st = getUserWeek(targetUser.id, w.id);
          const draftKey = `${targetUser.id}:${w.id}`;
          const draftReason =
            reasonDrafts[draftKey] !== undefined
              ? reasonDrafts[draftKey]
              : st.reason;
          const isSaving = savingWeekId === w.id || savingWholeMonth;
          const isSameDay =
            w.rehearsalDate.trim().toLowerCase() ===
            w.serviceDate.trim().toLowerCase();
          const rehAbbr = w.rehearsalDate.split(" ")[0] || "Qui";
          const svcAbbr = w.serviceDate.split(" ")[0] || "Dom";
          const rehFull = fullDayLabel(w.rehearsalDate, "Quinta");
          const svcFull = fullDayLabel(w.serviceDate, "Domingo");

          const dayCards = isSameDay
            ? [
                {
                  key: "same",
                  title: `Culto & Ensaio • ${svcAbbr}`,
                  subtitle: `${w.serviceDate} (Ensaio às ${w.rehearsalTime} • Culto às ${w.serviceTime})`,
                  ok: st.availableForScale,
                  onToggle: () =>
                    saveWeek(
                      w.id,
                      !st.availableForScale,
                      !st.availableForScale,
                      draftReason
                    ),
                },
              ]
            : [
                {
                  key: "thu",
                  title: `Ensaio • ${rehAbbr}`,
                  subtitle: `${w.rehearsalDate} às ${w.rehearsalTime}`,
                  ok: st.thuOk,
                  onToggle: () =>
                    saveWeek(w.id, !st.thuOk, st.sunOk, draftReason),
                },
                {
                  key: "sun",
                  title: `Culto • ${svcAbbr}`,
                  subtitle: `${w.serviceDate} às ${w.serviceTime}`,
                  ok: st.sunOk,
                  onToggle: () =>
                    saveWeek(w.id, st.thuOk, !st.sunOk, draftReason),
                },
              ];

          return (
            <div
              key={w.id}
              className={`bg-[var(--card)] border rounded-2xl p-5 flex flex-col justify-between gap-4 transition ${
                st.availableForScale
                  ? "border-[var(--border)]"
                  : "border-rose-500/50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[var(--muted)] uppercase tracking-wider">
                    {w.label} • {w.title}
                  </div>
                  <div className="text-base font-bold mt-0.5">
                    {isSameDay
                      ? `${w.serviceDate} (Ensaio e Culto no mesmo dia)`
                      : `${w.rehearsalDate} (Ensaio) → ${w.serviceDate} (Culto)`}
                  </div>
                </div>
                <span
                  className={`${
                    st.availableForScale ? "badge-success" : "badge-danger"
                  } px-3 py-1 rounded-full text-xs font-semibold`}
                >
                  {st.availableForScale
                    ? "Apto para Escala"
                    : "Indisponível na Semana"}
                </span>
              </div>

              <div
                className={`grid grid-cols-1 ${
                  isSameDay ? "" : "sm:grid-cols-2"
                } gap-3`}
              >
                {dayCards.map((day) => (
                  <div
                    key={day.key}
                    className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${
                      day.ok
                        ? "border-emerald-500/35 bg-emerald-500/10"
                        : "border-rose-500/45 bg-rose-500/10"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{day.title}</span>
                        <span
                          className={`${
                            day.ok ? "badge-success" : "badge-danger"
                          } px-2 py-0.5 rounded-md text-xs font-semibold`}
                        >
                          {day.ok ? "Posso ir" : "Não posso ir"}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--muted)] mt-1">
                        {day.subtitle}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={day.onToggle}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border transition ${
                        day.ok
                          ? "bg-[var(--card)] border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15"
                          : "bg-[var(--card)] border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15"
                      }`}
                    >
                      {day.ok
                        ? 'Alterar para "Não posso ir"'
                        : 'Alterar para "Posso ir"'}
                    </button>
                  </div>
                ))}
              </div>

              {!st.availableForScale ? (
                <div className="space-y-2">
                  <div className="p-2.5 rounded-xl badge-danger text-xs">
                    <strong>
                      Bloqueado nesta semana (
                      {isSameDay ? `${svcFull} indisponível` : st.conflictLabel}
                      ):
                    </strong>{" "}
                    {isSameDay
                      ? "você marcou que não pode ir neste dia."
                      : "sem disponibilidade nos dois dias, não entra na escala."}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draftReason}
                      onChange={(e) =>
                        setReasonDrafts((prev) => ({
                          ...prev,
                          [draftKey]: e.target.value,
                        }))
                      }
                      placeholder="Motivo opcional (ex: viagem, faculdade)"
                      className="flex-1 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
                    />
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() =>
                        saveWeek(w.id, st.thuOk, st.sunOk, draftReason)
                      }
                      className="px-3 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--muted)]">
                  {isSameDay
                    ? `${svcFull} livre — você está apto(a) para ser escalado nesta semana.`
                    : `${rehFull} e ${svcFull} livres — você está apto(a) para ser escalado nesta semana.`}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Leader Team Availability Matrix */}
      {user.accessLevel === "Líder" && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 overflow-x-auto">
          <div className="mb-3">
            <h3 className="text-sm font-bold">
              Visão do Líder — Disponibilidade Semanal da Equipe (Qui + Dom)
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Apenas quem está livre na quinta e no domingo aparece como opção
              na Montagem de Escala • Clique em qualquer dia para alternar entre
              Livre e Indisponível.
            </p>
          </div>
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                <th className="py-2 pr-3 font-medium">Integrante</th>
                <th className="py-2 pr-3 font-medium">Funções</th>
                {weeks.map((w) => (
                  <th key={w.id} className="py-2 px-2 font-medium">
                    {w.label} ({w.rehearsalDate} / {w.serviceDate})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-xs">
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 pr-3 font-semibold">{m.name}</td>
                  <td className="py-2.5 pr-3 text-[var(--muted)]">
                    {m.roles.join(", ")}
                  </td>
                  {weeks.map((w) => {
                    const st = getUserWeek(m.id, w.id);
                    const sameDay =
                      w.rehearsalDate.trim().toLowerCase() ===
                      w.serviceDate.trim().toLowerCase();
                    const rehAbbr = w.rehearsalDate.split(" ")[0] || "Qui";
                    const svcAbbr = w.serviceDate.split(" ")[0] || "Dom";
                    const cellKey = `${m.id}:${w.id}`;
                    const cellBusy = togglingCell === cellKey;
                    return (
                      <td key={w.id} className="py-2.5 px-2">
                        <button
                          type="button"
                          disabled={cellBusy}
                          onClick={() =>
                            toggleMatrixMemberWeek(m, w.id, st.availableForScale)
                          }
                          className={`${
                            st.availableForScale
                              ? "badge-success"
                              : "badge-danger"
                          } inline-block px-2 py-0.5 rounded-md font-medium cursor-pointer hover:opacity-80 transition disabled:opacity-50`}
                          title={
                            st.reason
                              ? `${st.reason} • Clique para alternar`
                              : st.availableForScale
                                ? "Clique para marcar indisponível"
                                : "Clique para liberar"
                          }
                        >
                          {cellBusy
                            ? "Salvando..."
                            : st.availableForScale
                              ? sameDay
                                ? `Livre (${svcAbbr})`
                                : `Livre (${rehAbbr}+${svcAbbr})`
                              : sameDay
                                ? `Sem ${svcAbbr}`
                                : st.conflictLabel}
                        </button>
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
  );
}
