import { describe, expect, it } from "vitest";
import {
  formatAgeBR,
  formatBRL,
  formatCEPInput,
  formatCentsBRL,
  formatCPFInput,
  formatDateBR,
  formatPhoneInput,
  isValidCPF,
  parseBRLToCents,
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
    expect(formatCentsBRL(185000)).toContain("1.850,00");
    expect(parseBRLToCents("1.250,50")).toBe(125050);
    expect(parseBRLToCents("R$ 95,00")).toBe(9500);
    expect(formatDateBR("2026-12-09")).toBe("09/12/2026");
  });

  it("formata CEP e idade do paciente em português", () => {
    expect(formatCEPInput("01415001")).toBe("01415-001");
    expect(formatAgeBR(38)).toBe("38 anos");
    expect(formatAgeBR(1)).toBe("1 ano");
    expect(formatAgeBR(null, null)).toBeNull();
  });
});
