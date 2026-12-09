"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  apiFetch,
  clearTokens,
  getStoredClinicId,
  getStoredTokens,
  storeClinicId,
  storeTokens,
} from "./api";
import type { ClinicMembershipSummary, ClinicRole, TokenResponse, UserProfile } from "./types";

interface AuthContextValue {
  user: UserProfile | null;
  activeClinic: ClinicMembershipSummary | null;
  activeClinicId: string | null;
  role: ClinicRole | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    account_name: string;
    clinic_name: string;
    clinic_phone?: string;
    user_name: string;
    email: string;
    password: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  switchClinic: (clinicId: string) => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeClinicId, setActiveClinicId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const syncClinicSelection = useCallback((profile: UserProfile) => {
    const saved = getStoredClinicId();
    const validSaved = profile.clinics.find((c) => c.clinic_id === saved && c.is_active);
    const chosen = validSaved ?? profile.clinics[0] ?? null;
    if (chosen) {
      storeClinicId(chosen.clinic_id);
      setActiveClinicId(chosen.clinic_id);
    } else {
      setActiveClinicId(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setUser(null);
      setActiveClinicId(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await apiFetch<UserProfile>("/auth/me");
      setUser(profile);
      syncClinicSelection(profile);
    } catch {
      clearTokens();
      setUser(null);
      setActiveClinicId(null);
    } finally {
      setLoading(false);
    }
  }, [syncClinicSelection]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const applyTokenResponse = useCallback(
    (res: TokenResponse) => {
      storeTokens(res.access_token, res.refresh_token);
      setUser(res.user);
      syncClinicSelection(res.user);
    },
    [syncClinicSelection]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiFetch<TokenResponse>("/auth/login", {
        method: "POST",
        body: { email, password },
        skipAuth: true,
      });
      applyTokenResponse(res);
    },
    [applyTokenResponse]
  );

  const register = useCallback(
    async (payload: {
      account_name: string;
      clinic_name: string;
      clinic_phone?: string;
      user_name: string;
      email: string;
      password: string;
    }) => {
      const res = await apiFetch<TokenResponse>("/auth/register", {
        method: "POST",
        body: payload,
        skipAuth: true,
      });
      applyTokenResponse(res);
    },
    [applyTokenResponse]
  );

  const logout = useCallback(async () => {
    const { refreshToken } = getStoredTokens();
    try {
      if (refreshToken) {
        await apiFetch("/auth/logout", {
          method: "POST",
          body: { refresh_token: refreshToken },
          skipAuth: true,
        });
      }
    } catch {
      // ignora erro de rede ao encerrar sessão local
    } finally {
      clearTokens();
      setUser(null);
      setActiveClinicId(null);
    }
  }, []);

  const switchClinic = useCallback((clinicId: string) => {
    storeClinicId(clinicId);
    setActiveClinicId(clinicId);
  }, []);

  const activeClinic = useMemo(
    () => user?.clinics.find((c) => c.clinic_id === activeClinicId) ?? null,
    [user, activeClinicId]
  );

  const value: AuthContextValue = {
    user,
    activeClinic,
    activeClinicId,
    role: activeClinic?.role ?? null,
    loading,
    login,
    register,
    logout,
    switchClinic,
    refreshProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser utilizado dentro de AuthProvider.");
  }
  return ctx;
}
