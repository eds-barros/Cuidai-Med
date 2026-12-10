"use client";

import React from "react";
import { MapPin, Plus, Star, Trash2 } from "lucide-react";
import {
  ADDRESS_TYPE_LABELS,
  BRAZILIAN_UFS,
  formatCEPInput,
} from "@/lib/formatters";
import type { AddressType, PatientAddressInput } from "@/lib/types";

interface Props {
  addresses: PatientAddressInput[];
  onChange: (next: PatientAddressInput[]) => void;
}

const ADDRESS_TYPES: AddressType[] = [
  "RESIDENCIAL",
  "TRABALHO",
  "CORRESPONDENCIA",
  "OUTRO",
];

export function createEmptyAddress(isPrimary = false, type: AddressType = "RESIDENCIAL"): PatientAddressInput {
  return {
    address_type: type,
    label: ADDRESS_TYPE_LABELS[type],
    zip_code: "",
    street: "",
    number: "",
    complement: "",
    neighborhood: "",
    city: "",
    state: "SP",
    is_primary: isPrimary,
  };
}

export function PatientAddressesEditor({ addresses, onChange }: Props) {
  const handleAdd = () => {
    const hasResidencial = addresses.some((a) => a.address_type === "RESIDENCIAL");
    const nextType: AddressType = hasResidencial ? "TRABALHO" : "RESIDENCIAL";
    onChange([...addresses, createEmptyAddress(addresses.length === 0, nextType)]);
  };

  const handleRemove = (idx: number) => {
    const next = addresses.filter((_, i) => i !== idx);
    if (next.length > 0 && !next.some((a) => a.is_primary)) {
      next[0] = { ...next[0], is_primary: true };
    }
    onChange(next);
  };

  const handleSetPrimary = (idx: number) => {
    onChange(addresses.map((a, i) => ({ ...a, is_primary: i === idx })));
  };

  const updateField = <K extends keyof PatientAddressInput>(
    idx: number,
    field: K,
    value: PatientAddressInput[K]
  ) => {
    onChange(
      addresses.map((a, i) => {
        if (i !== idx) return a;
        const updated = { ...a, [field]: value };
        // Se mudou o tipo e o rótulo ainda era o padrão do tipo anterior, atualiza o rótulo automaticamente
        if (field === "address_type") {
          const prevDefault = ADDRESS_TYPE_LABELS[a.address_type];
          if (!a.label || a.label === prevDefault) {
            updated.label = ADDRESS_TYPE_LABELS[value as AddressType];
          }
        }
        return updated;
      })
    );
  };

  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <MapPin className="h-4 w-4 text-brand-600" aria-hidden="true" />
            Endereços do paciente ({addresses.length})
          </span>
          <p className="text-xs text-slate-500">
            Você pode cadastrar mais de um endereço (ex.: Residencial, Trabalho, Correspondência).
          </p>
        </div>

        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex items-center gap-1 rounded-lg border border-brand-300 bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Adicionar endereço
        </button>
      </div>

      {addresses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-center text-xs text-slate-500">
          Nenhum endereço adicionado ainda. Clique em <strong>+ Adicionar endereço</strong> para informar residencial, trabalho ou outros.
        </div>
      ) : (
        <div className="space-y-3">
          {addresses.map((addr, idx) => (
            <div
              key={idx}
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    Endereço {idx + 1}
                  </span>
                  {addr.is_primary ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-800">
                      <Star className="h-3 w-3 fill-brand-600 text-brand-600" aria-hidden="true" />
                      Principal
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSetPrimary(idx)}
                      className="text-[11px] font-semibold text-brand-700 hover:underline"
                    >
                      Definir como principal
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  aria-label={`Remover endereço ${idx + 1}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-800"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remover
                </button>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Tipo *
                  </label>
                  <select
                    value={addr.address_type}
                    onChange={(e) =>
                      updateField(idx, "address_type", e.target.value as AddressType)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {ADDRESS_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {ADDRESS_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Identificação
                  </label>
                  <input
                    type="text"
                    value={addr.label ?? ""}
                    onChange={(e) => updateField(idx, "label", e.target.value)}
                    placeholder="Ex.: Casa, Escritório"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    CEP
                  </label>
                  <input
                    type="text"
                    value={addr.zip_code ?? ""}
                    onChange={(e) =>
                      updateField(idx, "zip_code", formatCEPInput(e.target.value))
                    }
                    placeholder="00000-000"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-4">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700">
                    Logradouro (Rua / Av.) *
                  </label>
                  <input
                    type="text"
                    required
                    value={addr.street}
                    onChange={(e) => updateField(idx, "street", e.target.value)}
                    placeholder="Ex.: Rua Bela Cintra"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Número
                  </label>
                  <input
                    type="text"
                    value={addr.number ?? ""}
                    onChange={(e) => updateField(idx, "number", e.target.value)}
                    placeholder="1420 ou S/N"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-6">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Complemento
                  </label>
                  <input
                    type="text"
                    value={addr.complement ?? ""}
                    onChange={(e) => updateField(idx, "complement", e.target.value)}
                    placeholder="Apto, Bloco, Sala"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Bairro
                  </label>
                  <input
                    type="text"
                    value={addr.neighborhood ?? ""}
                    onChange={(e) => updateField(idx, "neighborhood", e.target.value)}
                    placeholder="Ex.: Consolação"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Cidade *
                  </label>
                  <input
                    type="text"
                    required
                    value={addr.city}
                    onChange={(e) => updateField(idx, "city", e.target.value)}
                    placeholder="São Paulo"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700">
                    UF *
                  </label>
                  <select
                    required
                    value={addr.state}
                    onChange={(e) => updateField(idx, "state", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                  >
                    {BRAZILIAN_UFS.map((uf) => (
                      <option key={uf} value={uf}>
                        {uf}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
