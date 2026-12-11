
import { Component, output, signal, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormGroup } from '@angular/forms';
import { LanguageService, Language } from '../../services/language.service';
import { AuthService, AuthProvider } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './login.component.html'
})
export class LoginComponent {
  // Inputs
  isReturning = input<boolean>(false);

  // Outputs
  registerRequested = output<void>();
  loginSuccess = output<void>();
  adminRequested = output<void>();
  
  langService = inject(LanguageService);
  authService = inject(AuthService);
  
  t = this.langService.t;
  currentLang = this.langService.currentLang;

  loginForm: FormGroup;
  
  // States
  isLoading = signal(false);
  activeSocialProvider = signal<AuthProvider | null>(null);

  constructor(private fb: FormBuilder) {
    this.loginForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]]
    });
  }

  changeLang(lang: Language) {
    this.langService.setLanguage(lang);
  }

  onSubmit() {
    if (this.loginForm.valid) {
      this.isLoading.set(true);
      
      this.authService.loginWithEmail(this.loginForm.value).subscribe({
        next: () => {
          this.isLoading.set(false);
          this.loginSuccess.emit();
        },
        error: () => this.isLoading.set(false)
      });
    } else {
      this.loginForm.markAllAsTouched();
    }
  }

  onSocialLogin(provider: 'google' | 'facebook') {
    if (this.activeSocialProvider() || this.isLoading()) return;

    this.activeSocialProvider.set(provider);

    const authObservable = provider === 'google' 
      ? this.authService.loginWithGoogle()
      : this.authService.loginWithFacebook();

    authObservable.subscribe({
      next: (success) => {
        this.activeSocialProvider.set(null);
        if (success) {
          this.loginSuccess.emit();
        }
      },
      error: (err) => {
        console.error(err);
        this.activeSocialProvider.set(null);
      }
    });
  }

  hasError(field: string): boolean {
    const control = this.loginForm.get(field);
    return !!(control && control.invalid && (control.dirty || control.touched));
  }
}
