
import { Component, output, signal, inject, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../services/language.service';
import { AuthService } from '../../services/auth.service';
import { PermissionService } from '../../services/permission.service';
import { GeminiService } from '../../services/gemini.service';
import { VerificationService } from '../../services/verification.service';
import { PlanType, PLANS_CONFIG, PLATFORM_FEE_PERCENTAGE } from '../../models/saas.types';
import { TelemedMode } from '../../app.component';

type Currency = 'BRL' | 'USD' | 'EUR';
type PaymentMethod = 'card' | 'pix' | 'crypto';
type BookingStep = 'payment' | 'scheduling' | 'confirmed' | 'verification';

interface Doctor {
    id: number;
    name: string;
    specialtyKey: string;
    priceBrl: number;
    rating: number;
    imageUrl: string;
}

interface TimeSlot {
    id: string;
    date: string; // ISO
    time: string;
    isPremium: boolean;
}

interface SubscriptionBreakdown {
    targetPlan: PlanType;
    newPrice: number;
    currentPlanCredit: number;
    totalToPay: number;
    refundAmount: number;
    type: 'upgrade' | 'downgrade' | 'same';
}

@Component({
    selector: 'app-telemedicine',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './telemedicine.component.html'
})
export class TelemedicineComponent {
    // Mode input to determine if we are in Marketplace (Full Price) or VIP (Discounted)
    mode = input<TelemedMode>('marketplace');

    goBack = output<void>();
    navigateToVideo = output<void>();
    navigateToPlans = output<void>();

    langService = inject(LanguageService);
    authService = inject(AuthService);
    permissionService = inject(PermissionService);
    geminiService = inject(GeminiService);
    // NEW: Verification Service
    verificationService = inject(VerificationService);

    t = this.langService.t;

    currentPlan = computed(() => this.authService.currentUser()?.planId || 'free');
    plansData = PLANS_CONFIG;

    // --- SUBSCRIPTION LOGIC (Local) ---
    showSubPaymentModal = signal(false);
    showDowngradeModal = signal(false);
    subscriptionBreakdown = signal<SubscriptionBreakdown | null>(null);
    checkoutPlanDetails = computed(() => {
        const breakdown = this.subscriptionBreakdown();
        if (!breakdown) return null;
        return this.plansData[breakdown.targetPlan];
    });

    // --- TELEMEDICINE LOGIC ---
    selectedCurrency = signal<Currency>('BRL');
    symptoms = signal('');
    isAnalyzing = signal(false);
    suggestedSpecialty = signal<string | null>(null);

    selectedDoctor = signal<Doctor | null>(null);
    showPaymentModal = signal(false);
    isProcessingPayment = signal(false);
    paymentMethod = signal<PaymentMethod>('card');
    paymentSuccess = signal(false);

    // NEW: Booking Flow State - NOW INCLUDES 'verification'
    bookingStep = signal<BookingStep | 'verification'>('payment');
    availableSlots = signal<TimeSlot[]>([]);
    selectedSlot = signal<TimeSlot | null>(null);

    // NEW: Verification State
    verificationState = signal({
        step: 'photo' as 'photo' | 'document',
        photoUploaded: false,
        photoBlob: null as string | null,
        documentType: 'CPF' as 'CPF' | 'COREN',
        documentValue: '',
        isVerifying: false,
        isVerified: false,
        error: null as string | null
    });

    checkoutBreakdown = signal({
        docPrice: 0,
        coverageLimit: 0,
        totalToPay: 0,
        isFullyCovered: false,
        // Marketplace Split Data
        isMarketplace: false,
        platformFee: 0,
        doctorNet: 0
    });

    cardForm = { name: '', number: '', expiry: '', cvv: '' };
    selectedCrypto = signal('BTC');

    doctors: Doctor[] = [
        { id: 1, name: 'Dr. Sarah Smith', specialtyKey: 'specCardio', priceBrl: 350, rating: 4.9, imageUrl: 'https://picsum.photos/seed/doc1/200/200' },
        { id: 2, name: 'Dr. John Doe', specialtyKey: 'specNeuro', priceBrl: 420, rating: 4.8, imageUrl: 'https://picsum.photos/seed/doc2/200/200' },
        { id: 3, name: 'Dra. Ana Silva', specialtyKey: 'specDerma', priceBrl: 280, rating: 4.7, imageUrl: 'https://picsum.photos/seed/doc3/200/200' },
        { id: 4, name: 'Dr. Carlos Mendez', specialtyKey: 'specGeneral', priceBrl: 200, rating: 4.5, imageUrl: 'https://picsum.photos/seed/doc4/200/200' },
        // Expanded List
        { id: 5, name: 'Dra. Lisa Cuddy', specialtyKey: 'specGeneral', priceBrl: 250, rating: 4.9, imageUrl: 'https://picsum.photos/seed/doc5/200/200' },
        { id: 6, name: 'Dr. Gregory House', specialtyKey: 'specGeneral', priceBrl: 600, rating: 5.0, imageUrl: 'https://picsum.photos/seed/doc6/200/200' },
        { id: 7, name: 'Psic. Julia Stone', specialtyKey: 'specPsych', priceBrl: 150, rating: 4.8, imageUrl: 'https://picsum.photos/seed/doc7/200/200' },
        { id: 8, name: 'Nutri. Roberto Fit', specialtyKey: 'specNutri', priceBrl: 180, rating: 4.6, imageUrl: 'https://picsum.photos/seed/doc8/200/200' },
        { id: 9, name: 'Dr. Strange', specialtyKey: 'specNeuro', priceBrl: 500, rating: 4.9, imageUrl: 'https://picsum.photos/seed/doc9/200/200' },
        { id: 10, name: 'Dr. Bone Crusher', specialtyKey: 'specOrtho', priceBrl: 300, rating: 4.4, imageUrl: 'https://picsum.photos/seed/doc10/200/200' }
    ];

    // OPTIMIZATION: Use a pipe in HTML instead, or simple method.
    // Updated to be safer.
    getConvertedPrice(priceBrl: number): string {
        const currency = this.selectedCurrency();
        const rate = currency === 'USD' ? 5 : (currency === 'EUR' ? 6 : 1);
        const sym = currency === 'USD' ? '$' : (currency === 'EUR' ? '€' : 'R$');
        return `${sym} ${(priceBrl / rate).toFixed(0)}`;
    }

    // NEW: Helper for Discount Display
    getDiscountedPrice(priceBrl: number): string {
        const planId = this.currentPlan();
        // SAFE CHECK: Ensure plan exists in config, fallback to free (0 coverage)
        const coverage = (PLANS_CONFIG[planId] || PLANS_CONFIG.free).telemedCoverage || 0;
        const final = Math.max(0, priceBrl - coverage);
        return this.getConvertedPrice(final);
    }

    async analyzeSymptoms() {
        if (!this.symptoms()) return;
        this.isAnalyzing.set(true);
        this.suggestedSpecialty.set(null);

        try {
            // Use Gemini AI for medical triage context
            const specialtyKey = await this.geminiService.triageSymptoms(this.symptoms());

            // Map the returned key to the translation
            const translatedName = (this.t() as Record<string, string>)[specialtyKey] || this.t().specGeneral;
            this.suggestedSpecialty.set(translatedName);

        } catch (error) {
            console.error("Triage error", error);
            // Fallback
            this.suggestedSpecialty.set(this.t().specGeneral);
        } finally {
            this.isAnalyzing.set(false);
        }
    }

    setCurrency(curr: Currency) {
        this.selectedCurrency.set(curr);
    }

    // --- BOOKING FLOW WITH BIFURCATED LOGIC ---
    bookAppointment(doc: Doctor) {
        this.selectedDoctor.set(doc);

        // START VERIFICATION FIRST
        this.bookingStep.set('verification');
        this.verificationState.set({
            step: 'photo',
            photoUploaded: false,
            photoBlob: null,
            documentType: 'CPF', // default
            documentValue: '',
            isVerifying: false,
            isVerified: false,
            error: null
        });

        // Pre-calculate prices
        this.selectedSlot.set(null);

        const userPlanId = this.currentPlan();
        const price = doc.priceBrl;
        // SAFE ACCESS
        const planConfig = PLANS_CONFIG[userPlanId] || PLANS_CONFIG.free;

        let coverageLimit = 0;
        if (userPlanId !== 'free') {
            coverageLimit = planConfig?.telemedCoverage || 0;
        }

        const totalToPay = Math.max(0, price - coverageLimit);
        const platformFee = totalToPay * PLATFORM_FEE_PERCENTAGE;
        const doctorNet = totalToPay - platformFee;
        const isFullyCovered = totalToPay === 0;

        this.checkoutBreakdown.set({
            docPrice: price,
            coverageLimit: coverageLimit,
            totalToPay: totalToPay,
            isFullyCovered: isFullyCovered,
            isMarketplace: userPlanId === 'free',
            platformFee: platformFee,
            doctorNet: doctorNet
        });

        this.paymentMethod.set('card');
        this.paymentSuccess.set(false);
        this.showPaymentModal.set(true);
    }

    closePaymentModal() {
        this.showPaymentModal.set(false);
        this.selectedDoctor.set(null);
        this.bookingStep.set('payment');
    }

    // --- VERIFICATION LOGIC ---

    onPhotoSelected(event: any) {
        const file = event.target.files[0];
        if (!file) return;

        this.verificationState.update(s => ({ ...s, isVerifying: true, error: null }));

        const reader = new FileReader();
        reader.onload = (e) => {
            this.verificationState.update(s => ({ ...s, photoBlob: e.target?.result as string }));

            // Call Service
            this.verificationService.detectFace(file).then(res => {
                this.verificationState.update(s => ({ ...s, isVerifying: false }));

                if (res.detected) {
                    this.verificationState.update(s => ({ ...s, photoUploaded: true, step: 'document' }));
                } else {
                    this.verificationState.update(s => ({ ...s, error: 'Rosto não detectado. Tente novamente.' }));
                }
            });
        };
        reader.readAsDataURL(file);
    }

    verifyDocument() {
        const { documentType, documentValue } = this.verificationState();

        this.verificationState.update(s => ({ ...s, isVerifying: true, error: null }));

        if (documentType === 'CPF') {
            this.verificationService.verifyCPF(documentValue).then(res => {
                this.finishVerification(res.valid, 'CPF Inválido. Verifique os dígitos.');
            });
        } else {
            // Mocking UF for simplicity
            this.verificationService.verifyProfessionalId(documentType, documentValue, 'SP').then(res => {
                this.finishVerification(res.valid, 'Registro Profissional não encontrado.');
            });
        }
    }

    private finishVerification(isValid: boolean, errorMsg: string) {
        this.verificationState.update(s => ({ ...s, isVerifying: false }));

        if (isValid) {
            this.verificationState.update(s => ({ ...s, isVerified: true }));
            // Wait a distinct moment then move to payment
            setTimeout(() => {
                this.bookingStep.set('payment');
            }, 1000);
        } else {
            this.verificationState.update(s => ({ ...s, error: errorMsg }));
        }
    }

    setPaymentMethod(method: PaymentMethod) {
        this.paymentMethod.set(method);
    }

    processPayment() {
        this.isProcessingPayment.set(true);

        if (this.showSubPaymentModal()) {
            // SUBSCRIPTION FLOW (Existing logic)
            setTimeout(() => {
                this.isProcessingPayment.set(false);
                this.paymentSuccess.set(true);
                setTimeout(() => {
                    const breakdown = this.subscriptionBreakdown();
                    if (breakdown) this.authService.upgradePlan(breakdown.targetPlan);
                    this.closeSubPaymentModal();
                }, 1500);
            }, 2000);

        } else {
            // APPOINTMENT FLOW - NEW GATEKEEPING LOGIC
            const breakdown = this.checkoutBreakdown();
            const isFree = breakdown.isFullyCovered;
            const processingTime = isFree ? 1500 : 3000;

            setTimeout(() => {
                this.isProcessingPayment.set(false);
                this.paymentSuccess.set(true);

                // GATEKEEPING: Check User Plan for Next Step
                const plan = this.currentPlan();

                if (plan === 'premium') {
                    // PREMIUM: Immediate Access (Skip Calendar)
                    // Grant permission and go
                    this.permissionService.grantTemporaryAccess('video-room');
                    setTimeout(() => {
                        this.closePaymentModal();
                        this.navigateToVideo.emit();
                    }, 1500);
                } else {
                    // FREE/BASIC: Forced Scheduling (No Immediate Access)
                    // Generate slots starting D+1
                    this.generateSlots();

                    setTimeout(() => {
                        // CRITICAL FIX: Hide the success overlay so user can actually use the calendar
                        this.paymentSuccess.set(false);
                        // Transition to Scheduling Step inside same modal
                        this.bookingStep.set('scheduling');
                    }, 1500);
                }
            }, processingTime);
        }
    }

    // --- NEW: SCHEDULING LOGIC FOR FREE/BASIC ---

    generateSlots() {
        const today = new Date();
        // Start from tomorrow (D+1) to enforce "Not Immediate" rule
        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);

        const slots: TimeSlot[] = [];
        const times = ['09:00', '10:00', '14:00', '15:30', '16:00'];

        // Generate slots for next 3 days
        for (let i = 0; i < 3; i++) {
            const d = new Date(tomorrow);
            d.setDate(tomorrow.getDate() + i);
            const dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', weekday: 'short' });

            times.forEach((t, idx) => {
                slots.push({
                    id: `${i}-${idx}`,
                    date: dateStr,
                    time: t,
                    isPremium: idx === 0 // Mocking some premium slots that would be hidden in real query
                });
            });
        }
        this.availableSlots.set(slots);
    }

    selectSlot(slot: TimeSlot) {
        this.selectedSlot.set(slot);
    }

    confirmSchedule() {
        if (!this.selectedSlot()) return;

        // Save appointment mock
        const appointment = {
            doctor: this.selectedDoctor()?.name,
            date: this.selectedSlot()?.date,
            time: this.selectedSlot()?.time
        };

        // In a real app, send to backend here.
        // Saving to localStorage to simulate persistence in Profile
        const existing = JSON.parse(localStorage.getItem('clyro_appointments') || '[]');
        existing.push(appointment);
        localStorage.setItem('clyro_appointments', JSON.stringify(existing));

        // Move to Confirmation Screen
        this.bookingStep.set('confirmed');
    }

    finishBooking() {
        this.closePaymentModal();
        this.goBack.emit(); // Return to dashboard
    }

    // --- SUBSCRIPTION HANDLERS ---
    selectPlan(targetPlan: PlanType) {
        const currentPlan = this.currentPlan();
        if (targetPlan === currentPlan) return;

        // SAFE ACCESS
        const currentConfig = PLANS_CONFIG[currentPlan] || PLANS_CONFIG.free;
        const targetConfig = PLANS_CONFIG[targetPlan] || PLANS_CONFIG.free;

        const currentPrice = currentConfig.price;
        const targetPrice = targetConfig.price;
        let breakdown: SubscriptionBreakdown;

        if (targetPrice > currentPrice) {
            const credit = currentPrice;
            const toPay = Math.max(0, targetPrice - credit);
            breakdown = { targetPlan, newPrice: targetPrice, currentPlanCredit: credit, totalToPay: toPay, refundAmount: 0, type: 'upgrade' };
            this.subscriptionBreakdown.set(breakdown);
            this.paymentMethod.set('card');
            this.paymentSuccess.set(false);
            this.showSubPaymentModal.set(true);
        } else {
            const refund = Math.max(0, currentPrice - targetPrice);
            breakdown = { targetPlan, newPrice: targetPrice, currentPlanCredit: 0, totalToPay: 0, refundAmount: refund, type: 'downgrade' };
            this.subscriptionBreakdown.set(breakdown);
            this.showDowngradeModal.set(true);
        }
    }

    closeSubPaymentModal() {
        if (this.isProcessingPayment()) return;
        this.showSubPaymentModal.set(false);
        this.subscriptionBreakdown.set(null);
    }

    closeDowngradeModal() {
        this.showDowngradeModal.set(false);
        this.subscriptionBreakdown.set(null);
    }

    confirmDowngrade() {
        const target = this.subscriptionBreakdown()?.targetPlan || 'free';
        this.authService.upgradePlan(target);
        this.closeDowngradeModal();
    }
}
