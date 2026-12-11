
import { Component, output, signal, inject, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormGroup } from '@angular/forms';
import { LanguageService } from '../../services/language.service';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../environments/environment';

// Updated to match SQL Enum requirements
type UserRole = 'patient' | 'doctor';
// 'captured' = foto pronta, aguardando a verificação real no submit
// (a API exige JWT, que só existe depois do signUp).
type VerificationStatus = 'pending' | 'scanning' | 'captured' | 'success' | 'error';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './register.component.html'
})
export class RegisterComponent {
  @ViewChild('videoElement') videoElement!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasElement') canvasElement!: ElementRef<HTMLCanvasElement>;
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  loginRequested = output<void>();

  langService = inject(LanguageService);
  authService = inject(AuthService);
  t = this.langService.t;

  // State
  step = signal<number>(1);
  selectedRole = signal<UserRole | null>(null);
  isLoading = signal(false);

  // Biometric Verification State
  capturedPhoto = signal<string | null>(null);
  capturedBlob = signal<Blob | null>(null);
  livenessError = signal<string | null>(null);
  showCamera = signal(false);
  verificationStatus = signal<VerificationStatus>('pending');
  cameraStream: MediaStream | null = null;

  form: FormGroup;

  constructor(private fb: FormBuilder) {
    this.form = this.fb.group({
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      // Professional only fields
      crm: [''],
      specialty: ['']
    });
  }

  selectRole(role: UserRole) {
    this.selectedRole.set(role);

    if (role === 'doctor') {
      this.form.get('crm')?.setValidators(Validators.required);
      this.form.get('specialty')?.setValidators(Validators.required);
    } else {
      this.form.get('crm')?.clearValidators();
      this.form.get('specialty')?.clearValidators();
    }

    this.form.get('crm')?.updateValueAndValidity();
    this.form.get('specialty')?.updateValueAndValidity();

    // Add small delay for visual feedback before navigation
    setTimeout(() => {
      this.step.set(2);
    }, 200);
  }

  backToRole() {
    this.step.set(1);
    this.selectedRole.set(null);
  }

  backToForm() {
    this.stopCamera();
    this.step.set(2);
  }

  // Navigate from form to biometric step
  proceedToBiometric() {
    if (this.form.valid) {
      this.step.set(3);
    } else {
      this.form.markAllAsTouched();
    }
  }

  // Camera Methods
  async startCamera() {
    try {
      this.showCamera.set(true);
      this.cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 }
      });

      setTimeout(() => {
        if (this.videoElement?.nativeElement) {
          this.videoElement.nativeElement.srcObject = this.cameraStream;
        }
      }, 100);
    } catch (error) {
      console.error('Camera access error:', error);
      this.showCamera.set(false);
      alert(this.t().bioErrorCamera || 'Não foi possível acessar a câmera');
    }
  }

  stopCamera() {
    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach(track => track.stop());
      this.cameraStream = null;
    }
    this.showCamera.set(false);
  }

  capturePhoto() {
    if (!this.videoElement?.nativeElement || !this.canvasElement?.nativeElement) return;

    const video = this.videoElement.nativeElement;
    const canvas = this.canvasElement.nativeElement;
    const context = canvas.getContext('2d');

    if (context) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0);

      const photoData = canvas.toDataURL('image/jpeg', 0.8);
      this.capturedPhoto.set(photoData);
      this.stopCamera();

      // Start biometric verification
      this.runBiometricVerification();
    }
  }

  // File Upload Method
  triggerFileUpload() {
    this.fileInput?.nativeElement?.click();
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];

      // Validate file type
      if (!file.type.startsWith('image/')) {
        alert(this.t().bioErrorFileType || 'Por favor, selecione uma imagem');
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        this.capturedPhoto.set(e.target?.result as string);
        this.runBiometricVerification();
      };
      reader.readAsDataURL(file);
    }
  }

  // Verificação biométrica REAL (Etapa 5, B3) — sem mock.
  // A foto é apenas capturada aqui: a verificação exige JWT, que só
  // existe depois do signUp, por isso liveness + enroll acontecem
  // no onSubmit, com o token da sessão recém-criada. Falha de
  // liveness NÃO marca biometric_verified (fica false) e não há
  // fallback silencioso para "sucesso".
  runBiometricVerification() {
    this.verificationStatus.set('scanning');
    this.livenessError.set(null);
    const photo = this.capturedPhoto();
    if (!photo) {
      this.verificationStatus.set('error');
      return;
    }
    // Converte o dataURL (só para preview) em Blob para o upload.
    fetch(photo)
      .then((res) => res.blob())
      .then((blob) => {
        this.capturedBlob.set(blob);
        this.verificationStatus.set('captured');
      })
      .catch(() => this.verificationStatus.set('error'));
  }

  /** Chama liveness e, se aprovada, enroll — com o JWT da sessão. */
  private async verifyBiometricsWithApi(): Promise<boolean> {
    const blob = this.capturedBlob();
    if (!blob) return false;
    const token = await this.authService.getAccessToken();
    const form = new FormData();
    form.append('image', blob, 'selfie.jpg');
    const livenessRes = await fetch(`${environment.apiUrl}/biometrics/liveness`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const livenessBody = await livenessRes.json().catch(() => ({}));
    if (!livenessRes.ok || !livenessBody.liveness_verified) {
      this.livenessError.set(
        typeof livenessBody.detail === 'string'
          ? livenessBody.detail
          : 'Liveness reprovada. Tente novamente com boa iluminação, de frente para a câmera.'
      );
      this.verificationStatus.set('error');
      return false;
    }
    // Liveness aprovada: enroll grava o embedding e marca
    // biometric_verified=true no backend.
    const enrollForm = new FormData();
    enrollForm.append('image', blob, 'selfie.jpg');
    const userId = await this.authService.getCurrentUserId();
    if (userId) enrollForm.append('user_id', userId);
    const enrollRes = await fetch(`${environment.apiUrl}/biometrics/enroll`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: enrollForm,
    });
    if (!enrollRes.ok) {
      const body = await enrollRes.json().catch(() => ({}));
      this.livenessError.set(
        typeof body.detail === 'string' ? body.detail : 'Falha ao registrar a biometria.'
      );
      this.verificationStatus.set('error');
      return false;
    }
    this.verificationStatus.set('success');
    return true;
  }

  retakePhoto() {
    this.capturedPhoto.set(null);
    this.capturedBlob.set(null);
    this.livenessError.set(null);
    this.verificationStatus.set('pending');
  }

  // Final Submit — cria a conta e só então verifica a biometria
  // de verdade (liveness + enroll via API). Se a liveness falhar,
  // a conta existe mas biometric_verified permanece false e o
  // usuário é avisado para tentar de novo depois — sem fingir
  // verificação.
  onSubmit() {
    if (this.canSubmit) {
      this.isLoading.set(true);
      this.verificationStatus.set('scanning');

      const payload = {
        role: this.selectedRole(),
        ...this.form.value,
        // A foto NÃO vai no payload: base64 não é persistido
        // (Etapa 4) — a selfie vai para a API como arquivo.
      };

      this.authService.signUp(payload).subscribe({
        next: async () => {
          try {
            const verified = await this.verifyBiometricsWithApi();
            this.isLoading.set(false);
            if (verified) {
              alert('Registration successful! Please check your email.');
            } else {
              alert(
                'Conta criada, mas a verificação biométrica não foi concluída. ' +
                'Você poderá tentar novamente na página de biometria.'
              );
            }
            this.loginRequested.emit();
          } catch (err) {
            console.error('Biometrics verification error', err);
            this.isLoading.set(false);
            this.verificationStatus.set('error');
            this.livenessError.set('Não foi possível verificar a biometria agora. Tente novamente depois.');
            alert(
              'Conta criada, mas a verificação biométrica não foi concluída. ' +
              'Você poderá tentar novamente na página de biometria.'
            );
            this.loginRequested.emit();
          }
        },
        error: (err) => {
          console.error('Registration error', err);
          this.isLoading.set(false);
          this.verificationStatus.set('pending');
          alert(this.t().bioError || 'Erro ao registrar user. Tente novamente.');
        }
      });
    }
  }

  // Check if can submit (for button state)
  get canSubmit(): boolean {
    return this.form.valid &&
      this.capturedPhoto() !== null &&
      (this.verificationStatus() === 'captured' || this.verificationStatus() === 'success') &&
      !this.isLoading();
  }
}
