
import { Component, output, signal, inject, OnInit, OnDestroy, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../services/language.service';
import { AuthService } from '../../services/auth.service';

type RoomStatus = 'waiting' | 'connected' | 'ended';
type MessageType = 'text' | 'file';

interface ChatMessage {
    id: number;
    sender: 'me' | 'doc' | 'system';
    content: string;
    type: MessageType;
    fileName?: string;
    timestamp: Date;
}

@Component({
  selector: 'app-video-room',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './video-room.component.html'
})
export class VideoRoomComponent implements OnInit, OnDestroy {
  exitRoom = output<void>();
  
  langService = inject(LanguageService);
  authService = inject(AuthService);
  t = this.langService.t;

  // Plan Check
  isPremium = computed(() => this.authService.currentUser()?.planId === 'premium');
  
  // Logic updated: Basic users can also upload files
  canUpload = computed(() => {
      const plan = this.authService.currentUser()?.planId;
      return plan === 'basic' || plan === 'premium';
  });

  // Connection State
  status = signal<RoomStatus>('waiting');
  isMicOn = signal(true);
  isCamOn = signal(true);
  isChatOpen = signal(false);
  
  // Confirmation Modal
  showLeaveConfirm = signal(false);

  // Test Indicators
  micLevel = signal(0); // 0 to 100
  audioInterval: any;

  // Timer for connected duration
  seconds = signal(0);
  timerInterval: any;

  // Mock Data for the Doctor (simulating data passed from the booking flow)
  doctorName = signal('Dr. Sarah Smith');
  doctorSpecialty = signal('vidSpecialty'); // Key for translation
  doctorImage = signal('https://picsum.photos/seed/doc1/200/200');

  // Chat State
  messages = signal<ChatMessage[]>([]);
  newMessage = signal('');

  ngOnInit() {
    // Simulate peripheral check in waiting room
    setTimeout(() => {
        // Ready state simulation
    }, 1500);

    // Simulate Mic Audio Level
    this.audioInterval = setInterval(() => {
        if (this.isMicOn()) {
            // Random fluctuation for visual effect
            const baseLevel = 30;
            const fluctuation = Math.random() * 50;
            this.micLevel.set(baseLevel + fluctuation);
        } else {
            this.micLevel.set(0);
        }
    }, 150);
  }

  ngOnDestroy() {
    if (this.timerInterval) clearInterval(this.timerInterval);
    if (this.audioInterval) clearInterval(this.audioInterval);
  }

  joinRoom() {
    this.status.set('connected');
    this.startTimer();
    
    // Welcome message
    setTimeout(() => {
        this.addMessage('doc', 'Olá, como posso ajudar hoje?');
    }, 1000);
  }

  startTimer() {
    this.timerInterval = setInterval(() => {
      this.seconds.update(s => s + 1);
    }, 1000);
  }

  toggleMic() {
    this.isMicOn.update(v => !v);
  }

  toggleCam() {
    this.isCamOn.update(v => !v);
  }

  toggleChat() {
    this.isChatOpen.update(v => !v);
  }

  // New: Show confirmation instead of immediate leave
  leaveRoom() {
    this.showLeaveConfirm.set(true);
  }

  confirmLeave() {
    if (this.timerInterval) clearInterval(this.timerInterval);
    if (this.audioInterval) clearInterval(this.audioInterval);
    
    this.showLeaveConfirm.set(false);
    this.status.set('ended');
    
    setTimeout(() => {
        this.exitRoom.emit();
    }, 1000);
  }

  cancelLeave() {
      this.showLeaveConfirm.set(false);
  }

  formatTime(totalSeconds: number): string {
    const m = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const s = (totalSeconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  // Chat Logic
  sendMessage() {
    if (!this.newMessage().trim()) return;
    
    this.addMessage('me', this.newMessage());
    this.newMessage.set('');

    // Mock response
    setTimeout(() => {
        this.addMessage('doc', 'Entendi.');
    }, 2000);
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    
    // Permission Check using new computed signal
    if (!this.canUpload()) {
        this.addMessage('system', this.t().msgRestrictedFile);
        input.value = ''; // Reset input
        return;
    }

    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      
      // Here we simulate the upload process
      // In a real app, you would upload 'file' to Supabase Storage/S3 here
      
      setTimeout(() => {
          // Using 'system' sender to maintain the specific file attachment styling
          this.addMessage('system', this.t().chatSystemFile, 'file', file.name);
          
          // Reset input so the same file can be selected again if needed
          input.value = '';
      }, 500);
    }
  }

  addMessage(sender: 'me' | 'doc' | 'system', content: string, type: MessageType = 'text', fileName?: string) {
    this.messages.update(msgs => [
        ...msgs, 
        { 
            id: Date.now(), 
            sender, 
            content, 
            type,
            fileName,
            timestamp: new Date() 
        }
    ]);
  }
}
