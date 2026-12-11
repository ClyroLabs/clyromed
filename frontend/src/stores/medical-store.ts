import { create } from "zustand";
import type { PredictiveRiskScore, MedicalSpecialty } from "@/types/database";
import { supabase } from "@/lib/supabase/client";

interface MedicalState {
  // Biometrics
  faceDetected: boolean;
  faceQuality: number;
  livenessScore: number;
  biometricStep: "idle" | "detecting" | "encoding" | "matching" | "verified" | "failed";

  // Predictive Diagnostics
  riskScores: PredictiveRiskScore[];
  overallRisk: number;
  lastAssessment: string | null;
  isAnalyzing: boolean;

  // Triage
  currentSymptoms: string;
  suggestedSpecialty: MedicalSpecialty | null;
  triageConfidence: number;

  // Actions
  setFaceDetection: (detected: boolean, quality?: number) => void;
  setBiometricStep: (step: MedicalState["biometricStep"]) => void;
  setLivenessScore: (score: number) => void;
  setRiskScores: (scores: PredictiveRiskScore[]) => void;
  setOverallRisk: (risk: number) => void;
  setAnalyzing: (analyzing: boolean) => void;
  setTriage: (specialty: MedicalSpecialty, confidence: number) => void;
  setSymptoms: (symptoms: string) => void;
  resetBiometrics: () => void;

  // Supabase Persistence
  saveAssessment: (userId: string) => Promise<void>;
  fetchLatestAssessment: (userId: string) => Promise<void>;
}

export const useMedicalStore = create<MedicalState>()((set, get) => ({
  // Biometrics
  faceDetected: false,
  faceQuality: 0,
  livenessScore: 0,
  biometricStep: "idle",

  // Predictive
  riskScores: [],
  overallRisk: 0,
  lastAssessment: null,
  isAnalyzing: false,

  // Triage
  currentSymptoms: "",
  suggestedSpecialty: null,
  triageConfidence: 0,

  // Actions
  setFaceDetection: (detected, quality = 0) =>
    set({ faceDetected: detected, faceQuality: quality }),

  setBiometricStep: (step) => set({ biometricStep: step }),

  setLivenessScore: (score) => set({ livenessScore: score }),

  setRiskScores: (scores) =>
    set({
      riskScores: scores,
      lastAssessment: new Date().toISOString(),
    }),

  setOverallRisk: (risk) => set({ overallRisk: risk }),

  setAnalyzing: (analyzing) => set({ isAnalyzing: analyzing }),

  setTriage: (specialty, confidence) =>
    set({ suggestedSpecialty: specialty, triageConfidence: confidence }),

  setSymptoms: (symptoms) => set({ currentSymptoms: symptoms }),

  resetBiometrics: () =>
    set({
      faceDetected: false,
      faceQuality: 0,
      livenessScore: 0,
      biometricStep: "idle",
    }),

  // Persistence Logic
  saveAssessment: async (userId) => {
    const { riskScores, overallRisk } = get();
    
    // Map risk scores to the Record<MedicalSpecialty, number> format expected by DB
    const riskMap: any = {};
    riskScores.forEach(rs => {
      riskMap[rs.specialty] = rs.score;
    });

    try {
      const { error } = await supabase
        .from("predictive_reports")
        .insert({
          user_id: userId,
          model_version: "v3.0-quantum",
          risk_scores: riskMap,
          recommendations: ["Check-in diário recomendado", "Hidratação aumentada"],
          shap_explanations: {}, // Placeholder
        });

      if (error) throw error;
      console.log("Assessment saved to Supabase");
    } catch (err) {
      console.error("Error saving assessment:", err);
    }
  },

  fetchLatestAssessment: async (userId) => {
    try {
      const { data, error } = await supabase
        .from("predictive_reports")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (error && error.code !== "PGRST116") throw error;
      
      if (data) {
        // Map back from Record to PredictiveRiskScore[]
        const scores: PredictiveRiskScore[] = Object.entries(data.risk_scores as any).map(([specialty, score]) => ({
          specialty: specialty as MedicalSpecialty,
          score: score as number,
          confidence: 0.95,
          topFactors: []
        }));

        set({
          riskScores: scores,
          lastAssessment: data.created_at,
          overallRisk: Math.max(...scores.map(s => s.score)) || 0
        });
      }
    } catch (err) {
      console.error("Error fetching assessment:", err);
    }
  }
}));
