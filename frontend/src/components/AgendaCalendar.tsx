"use client";

import React, { useMemo } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatAgeBR,
  formatTimeBR,
  toISODateLocal,
  WEEKDAYS_PT,
} from "@/lib/formatters";
import type { Appointment, AppointmentStatus } from "@/lib/types";

const STATUS_DOT_COLOR: Record<AppointmentStatus, string> = {
  AGENDADA: "bg-sky-500",
  CONFIRMADA: "bg-emerald-500",
  REALIZADA: "bg-brand-600",
  FALTOU: "bg-amber-500",
  CANCELADA: "bg-rose-400",
};

const STATUS_CHIP_STYLE: Record<AppointmentStatus, string> = {
  AGENDADA: "bg-sky-50 text-sky-900 border-sky-200",
  CONFIRMADA: "bg-emerald-50 text-emerald-900 border-emerald-200",
  REALIZADA: "bg-brand-50 text-brand-900 border-brand-200",
  FALTOU: "bg-amber-50 text-amber-900 border-amber-200",
  CANCELADA: "bg-rose-50 text-rose-800 border-rose-200 line-through opacity-75",
};

interface AgendaCalendarProps {
  selectedDate: string; // YYYY-MM-DD
  viewScope: "day" | "week";
  expanded?: boolean;
  monthAppointments: Appointment[];
  onSelectDate: (isoDate: string) => void;
  onQuickCreateOnDate?: (isoDate: string) => void;
}

function parseISODate(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { year: y, month: m - 1, day: d };
}

function formatMonthYearPT(year: number, monthIndex: number): string {
  const d = new Date(year, monthIndex, 1, 12, 0, 0);
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(d);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function getWeekRangeISO(selectedIso: string): { start: string; end: string } {
  const { year, month, day } = parseISODate(selectedIso);
  const d = new Date(year, month, day, 12, 0, 0);
  const jsDay = d.getDay(); // 0=Dom..6=Sáb
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(year, month, day + diffToMonday, 12, 0, 0);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 12, 0, 0);
  return {
    start: toISODateLocal(monday),
    end: toISODateLocal(sunday),
  };
}

export function AgendaCalendar({
  selectedDate,
  viewScope,
  expanded = false,
  monthAppointments,
  onSelectDate,
  onQuickCreateOnDate,
}: AgendaCalendarProps) {
  const { year, month } = parseISODate(selectedDate);
  const todayISO = useMemo(() => toISODateLocal(new Date()), []);
  const weekRange = useMemo(() => getWeekRangeISO(selectedDate), [selectedDate]);

  // Agrupa consultas do mês por YYYY-MM-DD no fuso America/Sao_Paulo
  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appt of monthAppointments) {
      const iso = toISODateLocal(new Date(appt.start_time));
      const list = map.get(iso) ?? [];
      list.push(appt);
      map.set(iso, list);
    }
    return map;
  }, [monthAppointments]);

  // Gera 42 células (6 semanas x 7 dias, Domingo a Sábado)
  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1, 12, 0, 0);
    const startOffset = firstDay.getDay(); // 0 = Domingo
    const gridStart = new Date(year, month, 1 - startOffset, 12, 0, 0);

    const days: {
      iso: string;
      dayNumber: number;
      inCurrentMonth: boolean;
      ariaLabel: string;
    }[] = [];

    for (let i = 0; i < 42; i++) {
      const d = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i,
        12,
        0,
        0
      );
      const iso = toISODateLocal(d);
      const labelDate = new Intl.DateTimeFormat("pt-BR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(d);
      days.push({
        iso,
        dayNumber: d.getDate(),
        inCurrentMonth: d.getMonth() === month,
        ariaLabel: labelDate,
      });
    }
    return days;
  }, [year, month]);

  const navigateMonth = (delta: number) => {
    const target = new Date(year, month + delta, 1, 12, 0, 0);
    onSelectDate(toISODateLocal(target));
  };

  return (
    <section
      aria-label="Calendário visual da agenda"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      {/* Cabeçalho do mês */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900 sm:text-lg">
          {formatMonthYearPT(year, month)}
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => navigateMonth(-1)}
            aria-label="Mês anterior"
            className="rounded-lg border border-slate-300 p-1.5 text-slate-700 transition hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onSelectDate(todayISO)}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => navigateMonth(1)}
            aria-label="Próximo mês"
            className="rounded-lg border border-slate-300 p-1.5 text-slate-700 transition hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Dias da semana */}
      <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">
        {WEEKDAYS_PT.map((w) => (
          <div key={w.value} className="py-1" title={w.label}>
            {w.short}
          </div>
        ))}
      </div>

      {/* Grade de dias */}
      <div className="grid grid-cols-7 gap-1" role="grid" aria-label="Dias do mês">
        {calendarDays.map((cell) => {
          const dayAppts = appointmentsByDate.get(cell.iso) ?? [];
          const activeCount = dayAppts.filter((a) => a.status !== "CANCELADA").length;
          const isSelected = cell.iso === selectedDate;
          const isToday = cell.iso === todayISO;
          const inSelectedWeek =
            viewScope === "week" &&
            cell.iso >= weekRange.start &&
            cell.iso <= weekRange.end;

          const countText =
            dayAppts.length === 0
              ? "sem consultas"
              : dayAppts.length === 1
                ? "1 consulta"
                : `${dayAppts.length} consultas`;

          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onSelectDate(cell.iso)}
              aria-pressed={isSelected}
              aria-label={`${cell.ariaLabel} — ${countText}`}
              className={`group relative flex flex-col items-stretch rounded-xl border p-1.5 text-left transition ${
                expanded ? "min-h-[96px] sm:min-h-[112px]" : "min-h-[62px] sm:min-h-[72px]"
              } ${
                isSelected
                  ? "border-brand-600 bg-brand-50/90 ring-2 ring-brand-500/30"
                  : inSelectedWeek
                    ? "border-brand-200 bg-brand-50/35 hover:border-brand-400"
                    : cell.inCurrentMonth
                      ? "border-slate-200/80 bg-white hover:border-brand-300 hover:bg-slate-50"
                      : "border-transparent bg-slate-50/70 text-slate-400 hover:border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    isSelected
                      ? "bg-brand-600 text-white"
                      : isToday
                        ? "bg-slate-900 text-white"
                        : cell.inCurrentMonth
                          ? "text-slate-800"
                          : "text-slate-400"
                  }`}
                >
                  {cell.dayNumber}
                </span>

                {dayAppts.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      activeCount > 0
                        ? "bg-brand-100 text-brand-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                    title={`${dayAppts.length} consulta(s)`}
                  >
                    {dayAppts.length}
                  </span>
                )}
              </div>

              {/* Prévia das consultas no modo expandido (Somente Calendário) */}
              {expanded && dayAppts.length > 0 ? (
                <div className="mt-1.5 space-y-1 overflow-hidden">
                  {dayAppts.slice(0, 3).map((appt) => {
                    const ageTxt = formatAgeBR(appt.patient_age_years, appt.patient_birth_date);
                    return (
                    <div
                      key={appt.id}
                      className={`truncate rounded border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_CHIP_STYLE[appt.status]}`}
                      title={
                        appt.type === "PROCEDIMENTO"
                          ? `${formatTimeBR(appt.start_time)} — Exame: ${appt.procedure_name ?? "Procedimento"} (${appt.patient_name}${ageTxt ? `, ${ageTxt}` : ""})`
                          : `${formatTimeBR(appt.start_time)} — ${appt.patient_name}${ageTxt ? ` (${ageTxt})` : ""}`
                      }
                    >
                      <span className="font-mono font-bold">
                        {formatTimeBR(appt.start_time)}
                      </span>{" "}
                      {appt.type === "PROCEDIMENTO"
                        ? `[Exame] ${appt.procedure_name?.split(" ")[0] ?? ""}`
                        : `${appt.patient_name.split(" ")[0]}${ageTxt ? ` (${ageTxt})` : ""}`}
                    </div>
                    );
                  })}
                  {dayAppts.length > 3 && (
                    <div className="px-1 text-[10px] font-semibold text-brand-700">
                      +{dayAppts.length - 3} mais
                    </div>
                  )}
                </div>
              ) : (
                /* Indicadores compactos por status */
                dayAppts.length > 0 && (
                  <div className="mt-auto flex flex-wrap items-center gap-1 pt-1.5">
                    {dayAppts.slice(0, 4).map((appt) => (
                      <span
                        key={appt.id}
                        className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_COLOR[appt.status]}`}
                        title={
                          appt.type === "PROCEDIMENTO"
                            ? `${formatTimeBR(appt.start_time)} — Exame: ${appt.procedure_name ?? ""} (${appt.patient_name})`
                            : `${formatTimeBR(appt.start_time)} — ${appt.patient_name}`
                        }
                      />
                    ))}
                    {dayAppts.length > 4 && (
                      <span className="text-[9px] font-bold text-slate-500">
                        +{dayAppts.length - 4}
                      </span>
                    )}
                  </div>
                )
              )}
            </button>
          );
        })}
      </div>

      {/* Legenda de status + atalho para agendar no dia selecionado */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-500" /> Agendada
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Confirmada
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-brand-600" /> Realizada
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Faltou
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-400" /> Cancelada
          </span>
        </div>

        {onQuickCreateOnDate && (
          <button
            type="button"
            onClick={() => onQuickCreateOnDate(selectedDate)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 transition hover:bg-brand-100"
          >
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Agendar neste dia
          </button>
        )}
      </div>
    </section>
  );
}
