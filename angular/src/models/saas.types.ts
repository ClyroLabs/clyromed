
// Alinhado ao enum plan_type do schema.sql ('free', 'basic', 'premium',
// 'enterprise'). PLANS_CONFIG/FEATURE_ACCESS ainda não definem entradas
// para 'enterprise' — decisão de precificação, fora desta etapa.
export type PlanType = 'free' | 'basic' | 'premium' | 'enterprise';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'patient' | 'doctor' | 'admin';
  planId: PlanType;
  avatar?: string;
}

// CONFIGURAÇÃO FINANCEIRA DO MARKETPLACE
export const PLATFORM_FEE_PERCENTAGE = 0.15; // 15% Take Rate

// Maps specific views/features to the plans that have access to them
export const FEATURE_ACCESS: Record<string, PlanType[]> = {
  'dashboard': ['free', 'basic', 'premium'],
  'profile': ['free', 'basic', 'premium'],
  
  // ATUALIZADO: Telemedicina agora é aberta (Marketplace)
  'telemedicine': ['free', 'basic', 'premium'], 
  
  'video-room': ['basic', 'premium'],   
  
  // GRANULAR FEATURES
  'ai-insights': ['premium'],           
  'file-upload': ['basic', 'premium'],  
  'hd-video': ['premium'],              
  
  // ATUALIZADO: Admin acessível por rota para todos, bloqueio será por senha no componente
  'admin': ['free', 'basic', 'premium']                  
};

export const PLANS_CONFIG = {
  free: {
    label: 'Free',
    price: 0,
    telemedCoverage: 0, // No coverage, pays full price
    features: ['Digital Records', 'Basic Profile', 'Manual Check-in']
  },
  basic: {
    label: 'Basic',
    price: 49,
    telemedCoverage: 70, // FIXED: Exactly R$ 70.00 discount
    features: ['Telemedicine (SD)', 'Smart Triage', 'File Sharing', 'Digital Records']
  },
  premium: {
    label: 'Premium',
    price: 99,
    telemedCoverage: 150, // FIXED: Exactly R$ 150.00 discount (Increased from 100)
    features: ['Unlimited Video (HD)', 'Deep AI Insights', 'File Sharing', 'Priority Support']
  }
};
