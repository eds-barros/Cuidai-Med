import { describe, expect, it } from "vitest";
import {
  formatBRL,
  formatCPFInput,
  formatDateBR,
  formatPhoneInput,
  isValidCPF,
} from "@/lib/formatters";

describe("formatadores e validadores brasileiros (pt-BR)", () => {
  it("valida CPFs válidos e rejeita CPFs inválidos", () => {
    expect(isValidCPF("52998224725")).toBe(true);
    expect(isValidCPF("529.982.247-25")).toBe(true);
    expect(isValidCPF("111.111.111-11")).toBe(false);
    expect(isValidCPF("52998224720")).toBe(false);
  });

  it("formata CPF e telefone no padrão brasileiro", () => {
    expect(formatCPFInput("52998224725")).toBe("529.982.247-25");
    expect(formatPhoneInput("11987654321")).toBe("(11) 98765-4321");
    expect(formatPhoneInput("1132554100")).toBe("(11) 3255-4100");
  });

  it("formata moeda em BRL e data em dd/MM/yyyy", () => {
    expect(formatBRL(250.5)).toContain("250,50");
    expect(formatBRL(250.5)).toContain("R$");
    expect(formatDateBR("2026-12-09")).toBe("09/12/2026");
  });
});
