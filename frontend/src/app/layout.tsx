import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";

export const metadata: Metadata = {
  title: "CuidaíMed — Gestão Clínica, Agenda e Receita Digital",
  description:
    "Plataforma SaaS multi-clínica para gestão de médicos, pacientes, agenda de consultas, prontuário eletrônico mínimo e receita digital ICP-Brasil.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
