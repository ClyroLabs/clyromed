
import { Component, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LoginComponent } from './components/login/login.component';
import { RegisterComponent } from './components/register/register.component';
import { PatientDashboardComponent } from './components/dashboard/patient-dashboard.component';
import { TelemedicineComponent } from './components/telemed/telemedicine.component';
import { AdminPanelComponent } from './components/admin/admin-panel.component';
import { VideoRoomComponent } from './components/telemed/video-room.component';
import { UserProfileComponent } from './components/profile/user-profile.component';
import { SubscriptionPlansComponent } from './components/plans/subscription-plans.component';
import { LanguageService } from './services/language.service';
import { PermissionService } from './services/permission.service';

type AuthView = 'login' | 'register' | 'dashboard' | 'telemedicine' | 'admin' | 'video-room' | 'profile' | 'plans';
export type TelemedMode = 'marketplace' | 'vip';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    LoginComponent,
    RegisterComponent,
    PatientDashboardComponent,
    TelemedicineComponent,
    AdminPanelComponent,
    VideoRoomComponent,
    UserProfileComponent,
    SubscriptionPlansComponent
  ],
  templateUrl: './app.component.html',
  styles: [`
    :host {
      display: block;
      min-height: 100vh;
    }
  `]
})
export class AppComponent {
  currentView = signal<AuthView>('login');

  // State to control Telemedicine Context (Marketplace vs VIP)
  telemedMode = signal<TelemedMode>('marketplace');

  isReturningUser = signal<boolean>(false);

  langService = inject(LanguageService);
  permissionService = inject(PermissionService);

  containerClass = computed(() => {
    if (this.currentView() === 'video-room') {
      return 'w-full h-screen absolute inset-0';
    }
    if (['telemedicine', 'admin', 'profile', 'plans', 'dashboard'].includes(this.currentView())) {
      return 'max-w-[1800px] w-[95%]';
    }
    return 'max-w-md w-full';
  });

  constructor() { }

  toggleView(view: AuthView, extraData?: any) {

    // Views públicas não precisam de verificação de permissão
    const publicViews: AuthView[] = ['login', 'register', 'plans', 'admin'];

    // SaaS Middleware Check - apenas para views protegidas
    if (!publicViews.includes(view) && !this.permissionService.canAccess(view)) {
      console.log('Redirecting to plans due to insufficient permissions');
      this.currentView.set('plans');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Handle Telemed Mode Passing
    if (view === 'telemedicine' && extraData?.mode) {
      this.telemedMode.set(extraData.mode);
    } else if (view === 'telemedicine') {
      // Default fallback
      this.telemedMode.set('marketplace');
    }

    this.currentView.set(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  onLoginSuccess() {
    this.currentView.set('dashboard');
  }

  logout() {
    this.isReturningUser.set(true);
    this.currentView.set('login');
  }

  get t() {
    return this.langService.t();
  }
}
