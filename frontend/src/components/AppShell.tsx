"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CalendarDays,
  ClipboardList,
  FileSignature,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Stethoscope,
  Tags,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ROLE_LABELS } from "@/lib/formatters";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, activeClinic, activeClinicId, role, switchClinic, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, visible: true },
    { href: "/agenda", label: "Agenda", icon: CalendarDays, visible: true },
    { href: "/pacientes", label: "Pacientes", icon: Users, visible: true },
    {
      href: "/prontuario",
      label: "Prontuário (PEP)",
      icon: ClipboardList,
      visible: role === "MEDICO",
    },
    { href: "/medicos", label: "Médicos", icon: Stethoscope, visible: true },
    { href: "/especialidades", label: "Especialidades", icon: Tags, visible: true },
    { href: "/procedimentos", label: "Procedimentos", icon: FlaskConical, visible: true },
    {
      href: "/financeiro",
      label: "Financeiro",
      icon: Wallet,
      visible: role === "GESTOR" || role === "SECRETARIA",
    },
    { href: "/receitas", label: "Receitas", icon: FileSignature, visible: true },
    {
      href: "/clinica",
      label: "Clínica e Auditoria",
      icon: Building2,
      visible: role === "GESTOR",
    },
  ].filter((item) => item.visible);

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <a href="#conteudo-principal" className="skip-link">
        Pular para o conteúdo principal
      </a>

      {/* Barra lateral Desktop */}
      <aside
        aria-label="Navegação principal"
        className="no-print hidden w-72 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex"
      >
        <div className="border-b border-slate-200 px-6 py-5">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 font-bold text-white shadow-sm">
              CM
            </span>
            <div>
              <span className="block text-base font-bold tracking-tight text-slate-900">
                CuidaíMed
              </span>
              <span className="block text-xs text-slate-500">Gestão clínica multi-unidade</span>
            </div>
          </Link>
        </div>

        {/* Seletor Multi-clínica (RN-00 / RN-10) */}
        <div className="border-b border-slate-200 px-4 py-4">
          <label
            htmlFor="clinic-switcher-desktop"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500"
          >
            Clínica ativa
          </label>
          <select
            id="clinic-switcher-desktop"
            value={activeClinicId ?? ""}
            onChange={(e) => switchClinic(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:border-brand-600 focus:bg-white focus:outline-none"
          >
            {user?.clinics.map((c) => (
              <option key={c.clinic_id} value={c.clinic_id}>
                {c.clinic_name}
              </option>
            ))}
          </select>
          {role && (
            <span className="mt-2 inline-flex items-center rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-800">
              {ROLE_LABELS[role]}
            </span>
          )}
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-brand-50 text-brand-800"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 px-1">
            <p className="truncate text-sm font-semibold text-slate-900">{user?.name}</p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* Cabeçalho Mobile/Tablet */}
      <div className="flex min-h-screen flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu de navegação"
              className="rounded-lg p-2 text-slate-700 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div>
              <span className="block text-sm font-bold text-slate-900">CuidaíMed</span>
              <span className="block max-w-[180px] truncate text-xs text-slate-500">
                {activeClinic?.clinic_name}
              </span>
            </div>
          </div>

          {user && user.clinics.length > 1 && (
            <select
              aria-label="Selecionar clínica ativa"
              value={activeClinicId ?? ""}
              onChange={(e) => switchClinic(e.target.value)}
              className="max-w-[160px] rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-800"
            >
              {user.clinics.map((c) => (
                <option key={c.clinic_id} value={c.clinic_id}>
                  {c.clinic_name}
                </option>
              ))}
            </select>
          )}
        </header>

        {/* Drawer Mobile */}
        {mobileMenuOpen && (
          <div
            className="no-print fixed inset-0 z-50 bg-slate-900/50 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="flex h-full w-72 flex-col bg-white p-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <span className="text-base font-bold text-slate-900">CuidaíMed</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fechar menu"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="my-3 rounded-lg bg-slate-50 p-3">
                <p className="text-sm font-semibold text-slate-900">{user?.name}</p>
                <p className="text-xs text-slate-600">{role ? ROLE_LABELS[role] : ""}</p>
              </div>
              <nav className="flex-1 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                        active ? "bg-brand-50 text-brand-800" : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sair
              </button>
            </div>
          </div>
        )}

        <main
          id="conteudo-principal"
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-8"
        >
          {children}
        </main>

        {/* Navegação Inferior Mobile */}
        <nav
          aria-label="Atalhos mobile"
          className="no-print fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white py-2 lg:hidden"
        >
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-medium ${
                  active ? "text-brand-700" : "text-slate-500"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
