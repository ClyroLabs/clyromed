
import { Component, output, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { LanguageService } from '../../services/language.service';
import { PLANS_CONFIG, PlanType } from '../../models/saas.types';

type PaymentMethod = 'card' | 'pix' | 'crypto';

interface SubscriptionBreakdown {
  targetPlan: PlanType;
  newPrice: number;
  currentPlanCredit: number; // If upgrading from paid
  totalToPay: number; // For Upgrade
  refundAmount: number; // For Downgrade
  type: 'upgrade' | 'downgrade' | 'same';
}

@Component({
  selector: 'app-subscription-plans',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './subscription-plans.component.html'
})
export class SubscriptionPlansComponent {
  goBack = output<void>();
  planUpgraded = output<void>();

  authService = inject(AuthService);
  langService = inject(LanguageService);
  t = this.langService.t;

  currentPlan = signal<PlanType>(this.authService.currentUser()?.planId || 'free');

  // Modals State
  showPaymentModal = signal(false);
  showDowngradeModal = signal(false);

  // Payment Gateway State
  selectedPlanForCheckout = signal<PlanType | null>(null);
  paymentMethod = signal<PaymentMethod>('card');
  isProcessingPayment = signal(false);
  paymentSuccess = signal(false);

  // Financial Logic (New)
  subscriptionBreakdown = signal<SubscriptionBreakdown | null>(null);

  // Forms
  cardForm = {
    name: '',
    number: '',
    expiry: '',
    cvv: ''
  };
  selectedCrypto = signal('BTC');

  // Config Data
  plansData = PLANS_CONFIG;

  // Computed helper for the checkout summary
  checkoutPlanDetails = computed(() => {
    const planId = this.selectedPlanForCheckout();
    if (!planId) return null;
    return this.plansData[planId];
  });

  /**
   * Triggered when user clicks a plan button.
   * Calculates the Pro-rata difference.
   */
  selectPlan(targetPlan: PlanType) {
    const currentPlan = this.currentPlan();
    if (targetPlan === currentPlan) return;

    const currentPrice = PLANS_CONFIG[currentPlan].price;
    const targetPrice = PLANS_CONFIG[targetPlan].price;

    let breakdown: SubscriptionBreakdown;

    if (targetPrice > currentPrice) {
      // UPGRADE SCENARIO (Charge Difference)
      const credit = currentPrice; // Using full month credit for simplicity
      const toPay = Math.max(0, targetPrice - credit);

      breakdown = {
        targetPlan,
        newPrice: targetPrice,
        currentPlanCredit: credit,
        totalToPay: toPay,
        refundAmount: 0,
        type: 'upgrade'
      };

      this.subscriptionBreakdown.set(breakdown);
      this.selectedPlanForCheckout.set(targetPlan);
      this.paymentMethod.set('card');
      this.paymentSuccess.set(false);
      this.showPaymentModal.set(true);

    } else {
      // DOWNGRADE SCENARIO (Possible Refund/Credit)
      const refund = Math.max(0, currentPrice - targetPrice);

      breakdown = {
        targetPlan,
        newPrice: targetPrice,
        currentPlanCredit: 0,
        totalToPay: 0,
        refundAmount: refund,
        type: 'downgrade'
      };

      this.subscriptionBreakdown.set(breakdown);
      this.showDowngradeModal.set(true);
    }
  }

  setPaymentMethod(method: PaymentMethod) {
    this.paymentMethod.set(method);
  }

  closePaymentModal() {
    if (this.isProcessingPayment()) return;
    this.showPaymentModal.set(false);
    this.selectedPlanForCheckout.set(null);
    this.subscriptionBreakdown.set(null);
    this.paymentSuccess.set(false);
  }

  closeDowngradeModal() {
    this.showDowngradeModal.set(false);
    this.subscriptionBreakdown.set(null);
  }

  confirmDowngrade() {
    const target = this.subscriptionBreakdown()?.targetPlan || 'free';
    this.processUpgrade(target);
    this.closeDowngradeModal();
  }

  /**
   * Simulates the payment processing and updates the user plan upon success.
   */
  processPayment() {
    this.isProcessingPayment.set(true);

    // Simulate API Latency
    setTimeout(() => {
      this.isProcessingPayment.set(false);
      this.paymentSuccess.set(true);

      // Finalize after success animation
      setTimeout(() => {
        const breakdown = this.subscriptionBreakdown();
        const targetPlan = breakdown?.targetPlan;

        // 1. Primeiro fechar modal e resetar estados
        this.showPaymentModal.set(false);
        this.selectedPlanForCheckout.set(null);
        this.subscriptionBreakdown.set(null);
        this.paymentSuccess.set(false);

        // 2. Depois atualizar o plano
        if (targetPlan) {
          this.authService.upgradePlan(targetPlan);
          this.currentPlan.set(targetPlan);
        }

        // 3. Por último, emitir evento de navegação
        this.planUpgraded.emit();
      }, 1500);
    }, 3000);
  }

  private processUpgrade(plan: PlanType) {
    this.authService.upgradePlan(plan);
    this.currentPlan.set(plan);
    this.planUpgraded.emit();
  }
}
