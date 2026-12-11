import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { UserProfile, PlanType } from "@/types/database";

interface AuthState {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  biometricChallenge: boolean;

  // Actions
  setUser: (user: UserProfile) => void;
  logout: () => void;
  upgradePlan: (plan: PlanType) => void;
  setBiometricVerified: (verified: boolean) => void;
  setLoading: (loading: boolean) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      biometricChallenge: false,

      setUser: (user) =>
        set({
          user,
          isAuthenticated: true,
          isLoading: false,
        }),

      logout: () =>
        set({
          user: null,
          isAuthenticated: false,
          biometricChallenge: false,
        }),

      upgradePlan: (plan) =>
        set((state) => ({
          user: state.user ? { ...state.user, planId: plan } : null,
        })),

      setBiometricVerified: (verified) =>
        set((state) => ({
          user: state.user
            ? { ...state.user, biometricVerified: verified }
            : null,
        })),

      setLoading: (loading) => set({ isLoading: loading }),
    }),
    {
      name: "clyro-med-auth",
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
