
import { Injectable, signal, computed } from '@angular/core';

export interface Challenge {
  id: number;
  labelKey: string;
  points: number;
  completed: boolean;
  type: 'sleep' | 'water' | 'steps' | 'mood';
}

export interface Rank {
  name: string;
  minXp: number;
  icon: string;
  color: string;
}

@Injectable({
  providedIn: 'root'
})
export class GamificationService {
  // --- STATE (Single Source of Truth) ---
  private _xp = signal<number>(2450);
  private _streak = signal<number>(12);
  
  // Ranks Configuration
  private ranks: Rank[] = [
    { name: 'Iniciado Neural', minXp: 0, icon: '🌱', color: 'text-gray-400' },
    { name: 'Bio-Hacker', minXp: 1000, icon: '🧬', color: 'text-cyan-400' },
    { name: 'Arquiteto Vital', minXp: 3000, icon: '⬢', color: 'text-blue-400' },
    { name: 'Mestre da Síntese', minXp: 6000, icon: '💠', color: 'text-purple-400' },
    { name: 'Entidade Suprema', minXp: 10000, icon: '👑', color: 'text-yellow-400' }
  ];

  // Weekly Challenges State
  private _challenges = signal<Challenge[]>([
    { id: 1, labelKey: 'chal1', points: 50, completed: false, type: 'sleep' }, // Sleep
    { id: 2, labelKey: 'chal2', points: 30, completed: false, type: 'water' }, // Water
    { id: 3, labelKey: 'chal3', points: 40, completed: false, type: 'steps' }, // Steps
    { id: 4, labelKey: 'chal4', points: 20, completed: false, type: 'mood' }  // Mood Checkin
  ]);

  // --- COMPUTED SIGNALS (Reactive Views) ---
  
  currentRank = computed(() => {
    const currentXp = this._xp();
    return [...this.ranks].reverse().find(r => currentXp >= r.minXp) || this.ranks[0];
  });

  // Critical Fix: Explicitly expose 'level' as a computed signal for the UI
  level = computed(() => {
    const r = this.currentRank();
    return this.ranks.findIndex(rank => rank.name === r.name) + 1;
  });

  nextRank = computed(() => {
    const currentXp = this._xp();
    return this.ranks.find(r => r.minXp > currentXp) || null;
  });
  
  progressToNextLevel = computed(() => {
    const next = this.nextRank();
    if (!next) return 100; // Max level
    
    const current = this.currentRank();
    const range = next.minXp - current.minXp;
    const gained = this._xp() - current.minXp;
    
    return Math.min(100, Math.max(0, (gained / range) * 100));
  });

  streakMultiplier = computed(() => {
    const s = this._streak();
    if (s >= 30) return 2.0;
    if (s >= 14) return 1.5;
    if (s >= 7) return 1.2;
    return 1.0;
  });

  totalPoints = computed(() => this._challenges().reduce((acc, c) => acc + c.points, 0));
  earnedPoints = computed(() => this._challenges().filter(c => c.completed).reduce((acc, c) => acc + c.points, 0));
  
  challengeProgress = computed(() => {
    if (this.totalPoints() === 0) return 0;
    return Math.round((this.earnedPoints() / this.totalPoints()) * 100);
  });

  // Public Accessors
  xp = this._xp.asReadonly();
  streak = this._streak.asReadonly();
  challenges = this._challenges.asReadonly();

  // --- BUSINESS LOGIC ---

  /**
   * Process Check-in Rewards. 
   * This handles the "Gamification" aspect (Consistency), separated from Health Logic.
   */
  processCheckinRewards(data: any) {
    let earnedXp = 50; // Base for just doing it
    
    // Consistency/Effort Bonuses
    if (data.sleepHours >= 7) {
        earnedXp += 30;
        this.completeChallengeByType('sleep');
    }
    if (data.waterLitres >= 2) {
        earnedXp += 20;
        this.completeChallengeByType('water');
    }
    if (data.stepCount >= 5000) {
        earnedXp += 20;
        this.completeChallengeByType('steps');
    }

    // Always complete the daily mood challenge
    this.completeChallengeByType('mood');

    // Apply Streak Multiplier
    const totalAward = Math.floor(earnedXp * this.streakMultiplier());
    
    this.addXp(totalAward);
    return totalAward;
  }

  addXp(amount: number) {
    this._xp.update(v => v + amount);
  }

  // Idempotent Challenge Toggle
  toggleChallenge(id: number, forceState?: boolean) {
    const challenge = this._challenges().find(c => c.id === id);
    if (!challenge) return;

    const isCompleting = forceState !== undefined ? forceState : !challenge.completed;

    // Only update if state changes to avoid point duplication loops
    if (isCompleting !== challenge.completed) {
        if (isCompleting) {
            this.addXp(challenge.points);
        } else {
            this.addXp(-challenge.points);
        }

        this._challenges.update(list => {
            return list.map(c => c.id === id ? { ...c, completed: isCompleting } : c);
        });
    }
  }

  private completeChallengeByType(type: 'sleep' | 'water' | 'steps' | 'mood') {
      const challenge = this._challenges().find(c => c.type === type);
      if (challenge) {
          this.toggleChallenge(challenge.id, true);
      }
  }
}
