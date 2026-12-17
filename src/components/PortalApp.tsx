"use client";

import React, { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  AvailabilityEntry,
  CategoryItem,
  PublicUser,
  SongItem,
  WeekSchedule,
} from "@/lib/types";
import OverviewTab from "./OverviewTab";
import UnavailabilityTab from "./UnavailabilityTab";
import ScheduleTab from "./ScheduleTab";
import MuralTab from "./MuralTab";
import AccessTab from "./AccessTab";
import {
  CalendarCheck,
  CalendarDays,
  LayoutGrid,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

type TabId = "overview" | "unavailability" | "schedule" | "mural" | "access";

interface PortalAppProps {
  initialUser: PublicUser;
  initialMonthId: string;
  initialWeeks: WeekSchedule[];
  initialSongs: SongItem[];
  initialCategories: CategoryItem[];
  initialMembers: PublicUser[];
  initialPendingUsers: PublicUser[];
  initialBlockedUsers: PublicUser[];
  initialAvailability: AvailabilityEntry[];
}

export default function PortalApp({
  initialUser,
  initialMonthId,
  initialWeeks,
  initialSongs,
  initialCategories,
  initialMembers,
  initialPendingUsers,
  initialBlockedUsers,
  initialAvailability,
}: PortalAppProps) {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser>(initialUser);
  const [monthId, setMonthId] = useState<string>(initialMonthId);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [weeks, setWeeks] = useState<WeekSchedule[]>(initialWeeks);
  const [songs, setSongs] = useState<SongItem[]>(initialSongs);
  const [categories, setCategories] = useState<CategoryItem[]>(initialCategories);
  const [members, setMembers] = useState<PublicUser[]>(initialMembers);
  const [pendingUsers, setPendingUsers] =
    useState<PublicUser[]>(initialPendingUsers);
  const [blockedUsers, setBlockedUsers] =
    useState<PublicUser[]>(initialBlockedUsers);
  const [availability, setAvailability] =
    useState<AvailabilityEntry[]>(initialAvailability);

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [selectedWeekId, setSelectedWeekId] = useState<string>(
    initialWeeks[0]?.id || ""
  );
  const [toast, setToast] = useState<string>("");

  const isLeader = user.accessLevel === "Líder";

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? "" : cur));
    }, 2800);
  }, []);

  const refreshPortal = useCallback(
    async (targetMonth?: string) => {
      const m = targetMonth || monthId;
      const res = await fetch(`/api/portal?month=${encodeURIComponent(m)}`, {
        cache: "no-store",
      });
      if (res.status === 401 || res.status === 403) {
        router.push("/login");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setUser(data.user);
      setMonthId(data.monthId || m);
      setWeeks(data.weeks);
      setSongs(data.songs);
      if (data.categories) setCategories(data.categories);
      setMembers(data.members);
      setPendingUsers(data.pendingUsers);
      setBlockedUsers(data.blockedUsers);
      setAvailability(data.availability);
      setSelectedWeekId((prev) =>
        data.weeks.some((w: WeekSchedule) => w.id === prev)
          ? prev
          : data.weeks[0]?.id || ""
      );
    },
    [monthId, router]
  );

  const handleChangeMonth = useCallback(
    async (nextMonthId: string) => {
      setLoadingMonth(true);
      try {
        await refreshPortal(nextMonthId);
      } finally {
        setLoadingMonth(false);
      }
    },
    [refreshPortal]
  );

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const tabs: Array<{
    id: TabId;
    label: string;
    icon: React.ReactNode;
    leaderOnly?: boolean;
    badge?: number;
  }> = [
    {
      id: "overview",
      label: "Visão Geral do Mês",
      icon: <CalendarDays className="w-3.5 h-3.5" />,
    },
    {
      id: "unavailability",
      label: "Indisponibilidades",
      icon: <CalendarCheck className="w-3.5 h-3.5" />,
    },
    {
      id: "schedule",
      label: "Montagem de Escala",
      icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
      leaderOnly: true,
    },
    {
      id: "mural",
      label: "Mural de Repertório",
      icon: <LayoutGrid className="w-3.5 h-3.5" />,
    },
    {
      id: "access",
      label: "Controle de Acesso",
      icon: <ShieldCheck className="w-3.5 h-3.5" />,
      leaderOnly: true,
      badge: pendingUsers.length,
    },
  ];

  const visibleTabs = tabs.filter((t) => !t.leaderOnly || isLeader);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--fg)]">
      {/* Top Navbar */}
      <header className="bg-[var(--card)] border-b border-[var(--border)] px-4 sm:px-6 py-3 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/raflow-logo.jpg"
              alt="RaFlow"
              className="w-9 h-9 rounded-xl object-cover border border-[var(--border)] shadow-sm"
            />
            <div>
              <div className="font-bold text-sm leading-tight">RaFlow</div>
              <div className="text-xs text-[var(--muted)]">
                Gestão de Escala & Repertório
              </div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5">
            {visibleTabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                    active
                      ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]"
                      : "bg-[var(--surface)] border-[var(--border)] hover:opacity-85"
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                  {t.badge !== undefined && t.badge > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-xs font-bold leading-none">
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold leading-tight">{user.name}</div>
              <div className="text-xs text-[var(--muted)]">
                {user.accessLevel}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-85 text-xs font-medium"
              title="Sair"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
        {activeTab === "overview" && (
          <OverviewTab
            user={user}
            monthId={monthId}
            loadingMonth={loadingMonth}
            onChangeMonth={handleChangeMonth}
            weeks={weeks}
            songs={songs}
            members={members}
            onEditWeek={(weekId) => {
              if (!isLeader) return;
              setSelectedWeekId(weekId);
              setActiveTab("schedule");
            }}
            onToast={showToast}
          />
        )}

        {activeTab === "unavailability" && (
          <UnavailabilityTab
            user={user}
            monthId={monthId}
            loadingMonth={loadingMonth}
            onChangeMonth={handleChangeMonth}
            weeks={weeks}
            members={members}
            availability={availability}
            onUpdated={() => refreshPortal()}
            onToast={showToast}
          />
        )}

        {activeTab === "schedule" && isLeader && (
          <ScheduleTab
            monthId={monthId}
            loadingMonth={loadingMonth}
            onChangeMonth={handleChangeMonth}
            weeks={weeks}
            songs={songs}
            members={members}
            availability={availability}
            selectedWeekId={selectedWeekId}
            onSelectWeek={setSelectedWeekId}
            onUpdated={() => refreshPortal()}
            onGoToOverview={() => setActiveTab("overview")}
            onToast={showToast}
          />
        )}

        {activeTab === "mural" && (
          <MuralTab
            user={user}
            songs={songs}
            categories={categories}
            members={members}
            onUpdated={() => refreshPortal()}
            onToast={showToast}
          />
        )}

        {activeTab === "access" && isLeader && (
          <AccessTab
            currentUser={user}
            members={members}
            pendingUsers={pendingUsers}
            blockedUsers={blockedUsers}
            onUpdated={refreshPortal}
            onToast={showToast}
          />
        )}
      </main>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-[var(--fg)] text-[var(--bg)] px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xl z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
