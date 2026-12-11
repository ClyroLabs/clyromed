
import { Component, inject, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LanguageService } from '../../services/language.service';
import { GamificationService } from '../../services/gamification.service';

@Component({
  selector: 'app-challenges',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './challenges.component.html'
})
export class ChallengesComponent {
  requestCheckin = output<void>(); // Emit event when Check-in challenge is clicked

  langService = inject(LanguageService);
  gameService = inject(GamificationService);
  t = this.langService.t;

  // Signals direct from service
  challenges = this.gameService.challenges;
  totalPoints = this.gameService.totalPoints;
  earnedPoints = this.gameService.earnedPoints;
  progressPercentage = this.gameService.challengeProgress;

  toggleChallenge(id: number) {
    const challenge = this.challenges().find(c => c.id === id);
    
    // Special Logic for Check-in Challenge (chal4)
    if (challenge?.labelKey === 'chal4') {
        // If not completed, open the wizard instead of just checking the box
        if (!challenge.completed) {
            this.requestCheckin.emit();
            return;
        }
        // If already completed, allow unchecking (Undo) for testing/correction
    }
    
    this.gameService.toggleChallenge(id);
  }
}
