
import { Component, signal, inject, output, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../services/language.service';
import { GeminiService } from '../../services/gemini.service';

export interface CalibrationResult {
    stressLevel: number;
    fatigueLevel: number;
    cardiacCoherence: number;
}

@Component({
    selector: 'app-neural-calibration',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './neural-calibration.component.html'
})
export class NeuralCalibrationComponent implements OnInit, OnDestroy {
    close = output<void>();
    complete = output<CalibrationResult>();

    langService = inject(LanguageService);
    geminiService = inject(GeminiService);
    t = this.langService.t;

    step = signal<1 | 2 | 3 | 4>(1); // 4 = processing

    // Step 1: Scanner State
    isScanning = signal(false);
    scanProgress = signal(0);
    scanStatusText = signal('');
    scanInterval: any;
    bpm = signal(0);

    // Step 2: Upload State
    fileName = signal<string | null>(null);
    detectedMarkers = signal<string[]>([]);
    isAnalyzingDoc = signal(false); // New loading state for AI

    // Step 3: Self-Report State
    sleepRating = signal(50);
    stressRating = signal(50);

    ngOnInit() {
        // Init
    }

    ngOnDestroy() {
        if (this.scanInterval) clearInterval(this.scanInterval);
    }

    // STEP 1: SCANNER LOGIC
    startScan() {
        this.isScanning.set(true);
        let p = 0;

        this.scanInterval = setInterval(() => {
            p += 2;
            this.scanProgress.set(p);

            // Dynamic rPPG simulation
            this.bpm.set(Math.floor(65 + Math.random() * 15));

            if (p < 30) this.scanStatusText.set((this.t() as Record<string, string>)['calibScanning'] || 'Scanning...');
            else if (p < 60) this.scanStatusText.set((this.t() as Record<string, string>)['calibHeart'] || 'Analyzing heart...');
            else if (p < 90) this.scanStatusText.set((this.t() as Record<string, string>)['calibFatigue'] || 'Processing...');
            else this.scanStatusText.set('Finalizing...');

            if (p >= 100) {
                clearInterval(this.scanInterval);
                setTimeout(() => {
                    this.step.set(2);
                }, 500);
            }
        }, 100); // 5 seconds total
    }

    // STEP 2: UPLOAD LOGIC (Now using Gemini)
    async onFileSelected(event: Event) {
        const input = event.target as HTMLInputElement;
        if (input.files && input.files.length > 0) {
            const file = input.files[0];
            this.fileName.set(file.name);
            this.isAnalyzingDoc.set(true);
            this.detectedMarkers.set([]); // Clear previous

            // Call Gemini Service
            const markers = await this.geminiService.analyzeMedicalDocument(file);

            this.detectedMarkers.set(markers);
            this.isAnalyzingDoc.set(false);
        }
    }

    nextStep() {
        this.step.update(s => (s + 1) as any);
    }

    // STEP 3: FINISH & CALCULATION
    finish() {
        this.step.set(4); // Processing screen

        // Calculate results based on inputs + AI findings
        let stress = this.stressRating(); // 0-100 base from slider
        let fatigue = 100 - this.sleepRating();

        // Adjust based on AI findings (Step 2)
        const markers = this.detectedMarkers();
        const hasStressMarkers = markers.some(m => m.toLowerCase().includes('cortisol') || m.toLowerCase().includes('high'));
        const hasFatigueMarkers = markers.some(m => m.toLowerCase().includes('iron') || m.toLowerCase().includes('vit d'));

        if (hasStressMarkers) stress = Math.min(100, stress + 15);
        if (hasFatigueMarkers) fatigue = Math.min(100, fatigue + 15);

        // Adjust based on Biometrics (Step 1 - Simulated BPM high)
        if (this.bpm() > 90) stress = Math.min(100, stress + 10);

        const result: CalibrationResult = {
            stressLevel: Math.round(stress),
            fatigueLevel: Math.round(fatigue),
            cardiacCoherence: Math.max(0, Math.round(100 - (stress * 0.8)))
        };

        setTimeout(() => {
            this.complete.emit(result);
        }, 2000);
    }

    cancel() {
        this.close.emit();
    }
}
