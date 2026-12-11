
import { Component, ElementRef, ViewChild, AfterViewInit, signal, inject, effect, output, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../services/language.service';
import { AuthService } from '../../services/auth.service';
import { GamificationService } from '../../services/gamification.service';
import { NotificationService, AppNotification } from '../../services/notification.service';
import { CheckinWizardComponent, CheckinData } from '../checkin/checkin-wizard.component';
import { ChallengesComponent } from '../gamification/challenges.component';
import { HealthTrendChartComponent, DailyCheckin } from './health-trend-chart.component';
import { NeuralCalibrationComponent, CalibrationResult } from '../neural/neural-calibration.component';

interface SupportMessage {
    id: number;
    text: string;
    isUser: boolean;
}

@Component({
  selector: 'app-patient-dashboard',
  standalone: true,
  imports: [
    CommonModule, 
    FormsModule, 
    CheckinWizardComponent, 
    ChallengesComponent,
    HealthTrendChartComponent,
    NeuralCalibrationComponent
  ],
  templateUrl: './patient-dashboard.component.html'
})
export class PatientDashboardComponent {
  // Outputs
  navigateTo = output<{ view: string, data?: any }>();
  logout = output<void>();

  // Injections
  langService = inject(LanguageService);
  authService = inject(AuthService);
  gameService = inject(GamificationService);
  notificationService = inject(NotificationService);
  t = this.langService.t;

  // --- MODULE 3: GAMIFICATION SIGNALS ---
  // Accessing reactive signals from the service
  xp = this.gameService.xp;
  currentRank = this.gameService.currentRank;
  nextRank = this.gameService.nextRank;
  progressToNext = this.gameService.progressToNextLevel;
  streak = this.gameService.streak;
  level = this.gameService.level; // Fixed: now available
  
  // Notification Signals
  notifications = this.notificationService.notifications;
  unreadCount = this.notificationService.unreadCount;

  // User Data
  userName = 'Alex';
  
  // Dashboard State
  showCheckInModal = signal(false);
  showNotificationsPanel = signal(false);
  
  // --- MODULE 1: INPUT DATA (Reactivity) ---
  statMood = signal<string>('moodNeutral');
  statSleep = signal<string>('--');
  statWater = signal<string>('--');
  statSteps = signal<number | string>('--');

  // Chart Data State
  checkinHistory = signal<DailyCheckin[]>([
    { date: 'Seg', mood: 'neutral' },
    { date: 'Ter', mood: 'good' },
    { date: 'Qua', mood: 'sad' },
    { date: 'Qui', mood: 'good' },
    { date: 'Sex', mood: 'great' },
  ]);
  
  // --- MODULE 2: HEALTH THERMOMETER (Logic) ---
  healthStatus = signal<'green' | 'yellow' | 'red'>('green');
  healthMessageKey = signal<'msgGreen' | 'msgYellow' | 'msgRed'>('msgGreen');
  showThermometerModal = signal(false);
  
  // Other Modals
  showBmiModal = signal(false);
  showTicketModal = signal(false);
  showNeuralModal = signal(false);
  showNeuralCalibration = signal(false);

  // BMI Logic
  height = signal<number | null>(null);
  weight = signal<number | null>(null);
  bmiResult = signal<string | null>(null);
  bmiStatus = signal<string>('');
  bmiColor = signal<string>('text-white');

  // Support & Neural Data
  isSupportOpen = signal(false); 
  supportMessageInput = signal('');
  supportMessages = signal<SupportMessage[]>([
      { id: 1, text: 'Olá, Alex! Sou seu assistente Clyro. Em que posso ajudar hoje?', isUser: false }
  ]);
  ticketSubject = signal('');
  ticketMessage = signal('');
  neuralData = signal<CalibrationResult>({ stressLevel: 12, fatigueLevel: 10, cardiacCoherence: 88 });

  // Plan Helper
  userPlan = computed(() => this.authService.currentUser()?.planId || 'free');
  isFreePlan = computed(() => this.userPlan() === 'free');
  isPremium = computed(() => this.userPlan() === 'premium');

  // Support Config Logic
  supportConfig = computed(() => {
      const plan = this.userPlan();
      switch (plan) {
          case 'premium': 
              return { 
                  channel: 'chat', 
                  slaKey: 'supSla12', // 12h Email Backup
                  btnLabelKey: 'supVipBtn', 
                  iconColor: 'text-yellow-400', 
                  bgClass: 'bg-gradient-to-r from-yellow-600 to-yellow-800 border-yellow-500', 
                  isVip: true,
                  hasQueue: false,
                  iconType: 'chat'
              };
          case 'basic': 
              return { 
                  channel: 'chat', 
                  slaKey: 'supSla24', // 24h Email Backup
                  btnLabelKey: 'supBasicBtn', 
                  iconColor: 'text-cyan-400', 
                  bgClass: 'bg-gradient-to-r from-cyan-600 to-blue-600 border-cyan-500', 
                  isVip: false,
                  hasQueue: true,
                  iconType: 'chat'
              };
          default: // Free
              return { 
                  channel: 'email', 
                  slaKey: 'supSla36', // 36h Email Only
                  btnLabelKey: 'supEmailBtn', 
                  iconColor: 'text-white', 
                  // Updated color to be more visible/apparent
                  bgClass: 'bg-gradient-to-r from-slate-700 to-slate-600 border-slate-500 hover:from-slate-600 hover:to-slate-500', 
                  isVip: false,
                  hasQueue: false,
                  iconType: 'email'
              };
      }
  });

  // --- NOTIFICATION LOGIC ---
  toggleNotifications() {
      this.showNotificationsPanel.update(v => !v);
  }

  handleNotificationClick(notif: AppNotification) {
      this.notificationService.markAsRead(notif.id);
      if (notif.action === 'checkin') {
          this.openCheckIn();
      } else if (notif.action) {
          this.navigateTo.emit({ view: notif.action, data: notif.actionData });
      }
      this.showNotificationsPanel.set(false);
  }

  markAllRead() { this.notificationService.markAllAsRead(); }

  formatTimeAgo(date: Date): string {
      const diff = Math.floor((new Date().getTime() - date.getTime()) / 1000);
      if (diff < 60) return this.t().notifNow;
      if (diff < 3600) return `${Math.floor(diff / 60)}${this.t().notifMinAgo}`;
      if (diff < 86400) return `${Math.floor(diff / 3600)}${this.t().notifHourAgo}`;
      return `${Math.floor(diff / 86400)}${this.t().notifDayAgo}`;
  }

  // --- CORE LOGIC: CHECK-IN COMPLETION ---
  
  handleCheckinComplete(data: CheckinData) {
      // 1. Close Input Modal
      this.closeCheckIn();
      
      // 2. Update Visual Stats (The Dashboard)
      this.updateDashboardStats(data);

      // 3. Process Logic: Health Thermometer (Risk Analysis)
      this.evaluateHealthRisk(data);

      // 4. Process Logic: Gamification (Rewards)
      this.gameService.processCheckinRewards(data);

      // 5. Feedback: Open Thermometer Result with delay for smooth transition
      setTimeout(() => {
          this.showThermometerModal.set(true);
      }, 600); 
  }

  updateDashboardStats(data: CheckinData) {
      this.statSleep.set(`${data.sleepHours}h`);
      this.statWater.set(`${(data.waterLitres || 0).toFixed(1)}L`);
      this.statSteps.set(data.stepCount || 0);
      
      const moodMap: Record<string, string> = {
          'great': 'moodGreat', 'good': 'moodGood', 'neutral': 'moodNeutral', 'sad': 'moodSad', 'awful': 'moodAwful'
      };
      this.statMood.set(moodMap[data.mood] || 'moodNeutral');

      this.checkinHistory.update(current => {
          const filtered = current.filter(c => c.date !== 'Hoje');
          return [...filtered, { date: 'Hoje', mood: data.mood }];
      });
  }

  evaluateHealthRisk(data: CheckinData) {
      // Business Logic from Prompt:
      // Red: Sleep < 4 OR Mood == 'awful' OR Symptoms > 2 (using string length/presence as proxy)
      
      const isSleepCritical = data.sleepHours < 4;
      const isMoodCritical = data.mood === 'awful';
      const hasSevereSymptoms = data.riskFlags.length >= 2; // Using risk flags calculated in wizard

      if (isSleepCritical || isMoodCritical || hasSevereSymptoms) {
          this.healthStatus.set('red');
          this.healthMessageKey.set('msgRed');
      } 
      else if (data.sleepHours < 6 || data.mood === 'sad') {
          this.healthStatus.set('yellow');
          this.healthMessageKey.set('msgYellow');
      } 
      else {
          this.healthStatus.set('green');
          this.healthMessageKey.set('msgGreen');
      }
  }

  // --- ACTIONS ---
  openCheckIn() { this.showCheckInModal.set(true); }
  closeCheckIn() { this.showCheckInModal.set(false); }
  
  openThermometer() { this.showThermometerModal.set(true); }
  closeThermometer() { this.showThermometerModal.set(false); }

  handleThermometerAction(action: 'consult' | 'subscribe') {
      this.closeThermometer();
      if (action === 'consult') this.goToMarketplace();
      if (action === 'subscribe') this.navigateTo.emit({ view: 'plans' });
  }

  // --- TOOLS ---
  openRecords() { this.navigateTo.emit({ view: 'profile' }); }
  openBmi() { this.showBmiModal.set(true); }
  closeBmi() { this.showBmiModal.set(false); }
  
  openNeural() {
      if (!this.isPremium()) {
          this.navigateTo.emit({ view: 'plans' });
          return;
      }
      this.showNeuralCalibration.set(true);
  }
  closeNeural() { this.showNeuralModal.set(false); }
  closeCalibration() { this.showNeuralCalibration.set(false); }
  handleCalibrationComplete(result: CalibrationResult) {
      this.showNeuralCalibration.set(false);
      this.neuralData.set(result);
      this.showNeuralModal.set(true);
  }

  // --- NAVIGATION ---
  goToMarketplace() { this.navigateTo.emit({ view: 'telemedicine', data: { mode: 'marketplace' } }); }
  goToVip() { this.isFreePlan() ? this.navigateTo.emit({ view: 'plans' }) : this.navigateTo.emit({ view: 'telemedicine', data: { mode: 'vip' } }); }
  goToEmergency() { this.isPremium() ? this.navigateTo.emit({ view: 'video-room' }) : this.goToMarketplace(); }
  goToProfile() { this.navigateTo.emit({ view: 'profile' }); }
  goToPlans() { this.navigateTo.emit({ view: 'plans' }); }
  onLogout() { this.logout.emit(); }

  // --- SUPPORT ---
  toggleSupport() {
      const config = this.supportConfig();
      if (config.channel === 'email') {
          this.showTicketModal.set(true);
      } else {
          this.isSupportOpen.update(v => !v);
          // Initial greeting logic based on Plan
          if (!this.supportMessages().some(m => m.id === 999)) {
              setTimeout(() => {
                  let initialText = 'Olá! Como posso ajudar?';
                  if (config.hasQueue) initialText = 'Você está na fila de espera (Posição #4). Um atendente falará com você em breve.';
                  if (config.isVip) initialText = 'Bem-vindo ao Suporte VIP. Conectando agente dedicado agora...';
                  
                  this.supportMessages.update(msgs => [...msgs, { id: 999, text: initialText, isUser: false }]);
              }, 500);
          }
      }
  }
  closeTicketModal() { this.showTicketModal.set(false); }
  submitTicket() { 
      const sla = this.supportConfig().slaKey; // e.g. supSla36
      alert(`${this.t().ticketSent}12345. (${this.t()[sla]})`); 
      this.closeTicketModal(); 
  }
  sendSupportMessage() {
      const txt = this.supportMessageInput().trim();
      if (!txt) return;
      this.supportMessages.update(msgs => [...msgs, { id: Date.now(), text: txt, isUser: true }]);
      this.supportMessageInput.set('');
      
      // Auto-reply logic
      setTimeout(() => {
          const config = this.supportConfig();
          let reply = '';
          
          if (config.isVip) {
              reply = 'Entendido. Estou verificando seu histórico prioritário. Um momento.';
          } else if (config.hasQueue) {
              reply = 'Sua mensagem foi registrada. Tempo estimado de espera: 15 minutos.';
          } else {
              // Should not happen as Free uses Email modal, but fallback just in case
              reply = 'Por favor utilize o formulário de ticket para seu plano.';
          }
          
          this.supportMessages.update(msgs => [...msgs, { id: Date.now()+1, text: reply, isUser: false }]);
      }, 1000);
  }

  // BMI Calc
  calculateBMI() {
    const h = this.height();
    const w = this.weight();
    if (h && w) {
      const hM = h / 100;
      const bmi = w / (hM * hM);
      this.bmiResult.set(bmi.toFixed(1));
      if (bmi < 18.5) { this.bmiStatus.set(this.t().bmiUnder); this.bmiColor.set('text-yellow-400'); }
      else if (bmi < 25) { this.bmiStatus.set(this.t().bmiNormal); this.bmiColor.set('text-green-400'); }
      else if (bmi < 30) { this.bmiStatus.set(this.t().bmiOver); this.bmiColor.set('text-orange-400'); }
      else { this.bmiStatus.set(this.t().bmiObese); this.bmiColor.set('text-red-500'); }
    }
  }
}
