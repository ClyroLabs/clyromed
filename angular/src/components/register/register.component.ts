
import { Component, output, signal, inject, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormGroup } from '@angular/forms';
import { LanguageService } from '../../services/language.service';
import { AuthService } from '../../services/auth.service';

// Updated to match SQL Enum requirements
type UserRole = 'patient' | 'doctor';
type VerificationStatus = 'pending' | 'scanning' | 'success' | 'error';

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

  // Biometric Verification (Mock)
  runBiometricVerification() {
    this.verificationStatus.set('scanning');

    // Simulate AI facial recognition analysis
    setTimeout(() => {
      // 95% success rate simulation
      const success = Math.random() > 0.05;
      this.verificationStatus.set(success ? 'success' : 'error');
    }, 3000);
  }

  retakePhoto() {
    this.capturedPhoto.set(null);
    this.verificationStatus.set('pending');
  }

  // Final Submit
  onSubmit() {
    if (this.canSubmit) {
      this.isLoading.set(true);

      const payload = {
        role: this.selectedRole(),
        ...this.form.value,
        photo: this.capturedPhoto(),
        // Metadata is implicit in the top level fields now for the API
      };

      console.log('Registering with payload:', payload);

      console.log('Registering with payload:', payload);

      this.authService.signUp(payload).subscribe({
        next: (response) => {
          this.isLoading.set(false);
          alert('Registration successful! Please check your email.');
          this.loginRequested.emit();
        },
        error: (err) => {
          console.error('Registration error', err);
          this.isLoading.set(false);
          alert(this.t().bioError || 'Erro ao registrar user. Tente novamente.');
        }
      });
    }
  }

  // Check if can submit (for button state)
  get canSubmit(): boolean {
    return this.form.valid &&
      this.capturedPhoto() !== null &&
      this.verificationStatus() === 'success' &&
      !this.isLoading();
  }
}
