import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, getStoredToken, setSelectedTenantId, setStoredToken } from '../services/api';
import { AuthUser, Organization } from '../types';

const LANG_KEY = 'kottrav_language';
const LANG_CHOSEN_KEY = 'kottrav_language_chosen';

interface AuthContextValue {
  user: AuthUser | null;
  organization: Organization | null;
  loading: boolean;
  preferredLanguage: 'en' | 'ta';
  hasChosenLanguage: boolean;
  chooseLanguage: (lang: 'en' | 'ta') => Promise<void>;
  login: (email: string, password: string) => Promise<AuthUser>;
  loginWithOtp: (phone: string, otp: string) => Promise<AuthUser>;
  registerOrganization: (payload: Record<string, unknown>) => Promise<AuthUser>;
  logout: () => void;
  setLanguage: (lang: 'en' | 'ta') => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [loading, setLoading] = useState(true);
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'ta'>(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === 'ta' ? 'ta' : 'en';
  });
  const [hasChosenLanguage, setHasChosenLanguage] = useState<boolean>(() => {
    return localStorage.getItem(LANG_CHOSEN_KEY) === 'true';
  });

  const syncChosenLanguageToServer = async (lang: 'en' | 'ta') => {
    try {
      await apiFetch('/auth/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ languagePreference: lang }),
      });
    } catch {
      // Ignore if unauthenticated or transient error
    }
  };

  const chooseLanguage = async (lang: 'en' | 'ta') => {
    localStorage.setItem(LANG_KEY, lang);
    localStorage.setItem(LANG_CHOSEN_KEY, 'true');
    setPreferredLanguage(lang);
    setHasChosenLanguage(true);
    if (getStoredToken()) {
      await syncChosenLanguageToServer(lang);
      setUser((prev) => (prev ? { ...prev, languagePreference: lang } : prev));
    }
  };

  const refreshMe = async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setOrganization(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{ user: any; organization: Organization | null }>('/auth/me');
      if (data.user) {
        const chosen = localStorage.getItem(LANG_CHOSEN_KEY) === 'true';
        const savedLang = localStorage.getItem(LANG_KEY);
        const effectiveLang: 'en' | 'ta' =
          chosen && (savedLang === 'en' || savedLang === 'ta')
            ? savedLang
            : data.user.languagePreference || 'en';

        setUser({
          id: data.user._id || data.user.id,
          name: data.user.name,
          email: data.user.email,
          phone: data.user.phone,
          role: data.user.role,
          organizationId: data.user.organizationId || null,
          artisanId: data.user.artisanId || null,
          assignedClusters: data.user.assignedClusters || [],
          languagePreference: effectiveLang,
        });
        setPreferredLanguage(effectiveLang);
        setOrganization(data.organization);
      }
    } catch {
      setStoredToken(null);
      setUser(null);
      setOrganization(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshMe();
  }, []);

  const applyPostAuthLanguage = async (authUser: AuthUser): Promise<AuthUser> => {
    const chosen = localStorage.getItem(LANG_CHOSEN_KEY) === 'true';
    const saved = localStorage.getItem(LANG_KEY);
    if (chosen && (saved === 'en' || saved === 'ta') && saved !== authUser.languagePreference) {
      await syncChosenLanguageToServer(saved);
      return { ...authUser, languagePreference: saved };
    }
    if (!chosen && authUser.languagePreference) {
      setPreferredLanguage(authUser.languagePreference);
    }
    return authUser;
  };

  const login = async (email: string, password: string) => {
    const data = await apiFetch<{
      token: string;
      user: AuthUser;
      organization: Organization | null;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(data.token);
    if (data.user.role !== 'super_admin') {
      setSelectedTenantId(null);
    }
    const finalUser = await applyPostAuthLanguage(data.user);
    setUser(finalUser);
    setOrganization(data.organization);
    return finalUser;
  };

  const loginWithOtp = async (phone: string, otp: string) => {
    const data = await apiFetch<{
      token: string;
      user: AuthUser;
      organization: Organization | null;
    }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    });
    setStoredToken(data.token);
    const finalUser = await applyPostAuthLanguage(data.user);
    setUser(finalUser);
    setOrganization(data.organization);
    return finalUser;
  };

  const registerOrganization = async (payload: Record<string, unknown>) => {
    const data = await apiFetch<{
      token: string;
      user: AuthUser;
      organization: Organization | null;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(data.token);
    setSelectedTenantId(null);
    const finalUser = await applyPostAuthLanguage(data.user);
    setUser(finalUser);
    setOrganization(data.organization);
    return finalUser;
  };

  const logout = () => {
    setStoredToken(null);
    setSelectedTenantId(null);
    setUser(null);
    setOrganization(null);
    queryClient.clear();
  };

  const setLanguage = async (lang: 'en' | 'ta') => {
    await chooseLanguage(lang);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        loading,
        preferredLanguage,
        hasChosenLanguage,
        chooseLanguage,
        login,
        loginWithOtp,
        registerOrganization,
        logout,
        setLanguage,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
