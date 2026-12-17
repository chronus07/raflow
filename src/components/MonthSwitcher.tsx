"use client";

import React from "react";
import { formatMonthLabel, shiftMonth } from "@/lib/types";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface MonthSwitcherProps {
  monthId: string;
  loading?: boolean;
  onChangeMonth: (nextMonthId: string) => void;
}

export default function MonthSwitcher({
  monthId,
  loading,
  onChangeMonth,
}: MonthSwitcherProps) {
  return (
    <div className="inline-flex items-center gap-1 bg-[var(--surface)] border border-[var(--border)] rounded-xl p-1">
      <button
        type="button"
        disabled={loading}
        onClick={() => onChangeMonth(shiftMonth(monthId, -1))}
        title="Mês anterior"
        className="w-7 h-7 rounded-lg hover:bg-[var(--card)] flex items-center justify-center transition disabled:opacity-50"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <span className="px-2.5 text-xs font-bold min-w-[116px] text-center">
        {loading ? "Carregando..." : formatMonthLabel(monthId)}
      </span>
      <button
        type="button"
        disabled={loading}
        onClick={() => onChangeMonth(shiftMonth(monthId, 1))}
        title="Próximo mês"
        className="w-7 h-7 rounded-lg hover:bg-[var(--card)] flex items-center justify-center transition disabled:opacity-50"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
