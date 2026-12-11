
import { Component, output, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../services/language.service';

export interface CheckinData {
    mood: string;
    sleepHours: number;
    sleepQuality: string;
    waterLitres: number;
    stepCount: number;
    foods: string[];
    symptoms: string;
    // New Computed Clinical Data
    clinicalScore: number; 
    riskFlags: string[];
}

@Component({
  selector: 'app-checkin-wizard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './checkin-wizard.component.html'
})
export class CheckinWizardComponent {
  closeWizard = output<void>();
  checkinCompleted = output<CheckinData>();
  
  langService = inject(LanguageService);
  t = this.langService.t;

  // State
  currentStep = signal(1);
  totalSteps = 5; 
  isAnalyzing = signal(false);
  analysisProgress = signal(0);
  analysisText = signal('');

  // Data Inputs
  selectedMood = signal<string>(''); 
  sleepHours = signal<number>(7);
  sleepQuality = signal<string>('avg');
  waterLitres = signal<number>(1.5);
  stepCount = signal<number>(3000);
  selectedFoods = signal<string[]>([]);
  symptoms = signal<string>('');

  // Options
  moodOptions = [
    { value: 'great', labelKey: 'moodGreat' },
    { value: 'good', labelKey: 'moodGood' },
    { value: 'neutral', labelKey: 'moodNeutral' },
    { value: 'sad', labelKey: 'moodSad' },
    { value: 'awful', labelKey: 'moodAwful' }
  ];

  foodOptions = [
    { value: 'light', labelKey: 'foodLight' },
    { value: 'healthy', labelKey: 'foodHealthy' },
    { value: 'heavy', labelKey: 'foodHeavy' },
    { value: 'fastfood', labelKey: 'foodFast' }
  ];

  nextStep() {
    if (this.currentStep() < this.totalSteps) {
      this.currentStep.update(v => v + 1);
    } else {
      this.runClinicalAnalysis();
    }
  }

  prevStep() {
    if (this.currentStep() > 1) {
      this.currentStep.update(v => v - 1);
    }
  }

  toggleFood(foodValue: string) {
    this.selectedFoods.update(foods => {
      if (foods.includes(foodValue)) return foods.filter(f => f !== foodValue);
      return [...foods, foodValue];
    });
  }

  // --- ROBUST CLINICAL LOGIC RESTORED ---
  runClinicalAnalysis() {
    this.isAnalyzing.set(true);
    let progress = 0;

    // Simulate Deep Analysis Stages
    const interval = setInterval(() => {
        progress += 5;
        this.analysisProgress.set(progress);

        if (progress < 30) this.analysisText.set('Correlacionando padrão de sono e humor...');
        else if (progress < 60) this.analysisText.set('Analisando marcadores de inflamação dietética...');
        else if (progress < 90) this.analysisText.set('Calculando índice de risco clínico...');
        else this.analysisText.set('Finalizando relatório...');

        if (progress >= 100) {
            clearInterval(interval);
            this.finalizeData();
        }
    }, 100); // 2 seconds total processing time
  }

  finalizeData() {
      // 1. Calculate Clinical Score (0-100, where 100 is best)
      // Ensure numerical comparison works by coercing inputs to Number
      const sleepH = Number(this.sleepHours());
      const waterL = Number(this.waterLitres());
      const steps = Number(this.stepCount());

      let score = 100;
      const risks: string[] = [];

      // Mood Impact
      if (this.selectedMood() === 'awful') score -= 30;
      if (this.selectedMood() === 'sad') score -= 15;

      // Sleep Impact
      if (sleepH < 5) {
          score -= 20;
          risks.push('Privação de Sono Crônica');
      } else if (sleepH < 6.5) {
          score -= 10;
      }

      // Diet Impact
      if (this.selectedFoods().includes('fastfood') && this.selectedFoods().includes('heavy')) {
          score -= 15;
          risks.push('Sobrecarga Gástrica');
      }

      // Hydration
      if (waterL < 1.0) {
          score -= 10;
          risks.push('Desidratação Leve');
      }

      // Symptoms
      if (this.symptoms().length > 5) {
          score -= 20; // Penalize for having typed symptoms
          risks.push('Sintomatologia Ativa');
      }

      // Cap Score
      score = Math.max(0, Math.min(100, score));

      // 2. Prepare Payload with STRICT TYPES
      const payload: CheckinData = {
          mood: this.selectedMood() || 'neutral',
          sleepHours: sleepH,
          sleepQuality: this.sleepQuality(),
          waterLitres: waterL,
          stepCount: steps,
          foods: this.selectedFoods(),
          symptoms: this.symptoms(),
          clinicalScore: score,
          riskFlags: risks
      };

      // 3. Emit Result
      this.checkinCompleted.emit(payload);
  }

  cancel() {
    this.closeWizard.emit();
  }
}
