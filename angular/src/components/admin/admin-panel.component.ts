
import { Component, output, signal, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../services/language.service';

interface AdminUser {
  id: number;
  name: string;
  email: string;
  plan: string;
  paymentStatus: 'paid' | 'overdue';
  isBlocked: boolean;
  avatar: string;
}

interface SupportTicket {
    id: string;
    userName: string;
    plan: 'Premium' | 'Basic' | 'Free';
    priority: number; // 1 (High), 2 (Med), 3 (Low)
    subject: string;
    createdAt: Date;
    waitHours: number;
}

// New Interface for Split Payment Visualization
interface FinancialTransaction {
    id: string;
    type: 'Marketplace' | 'Subscription';
    user: string;
    doctor: string;
    totalAmount: number;
    platformFee: number; // 15%
    doctorNet: number;   // 85%
    status: 'Captured' | 'Pending';
    date: Date;
}

@Component({
  selector: 'app-admin-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-panel.component.html'
})
export class AdminPanelComponent {
  logout = output<void>();
  
  langService = inject(LanguageService);
  t = this.langService.t;

  // --- AUTHENTICATION STATE ---
  isAuthenticated = signal(false);
  passwordInput = signal('');
  authError = signal(false);

  activeTab = signal<'users' | 'support' | 'finance'>('users');

  users = signal<AdminUser[]>([
    { id: 1, name: 'Alex Johnson', email: 'alex@company.com', plan: 'Premium', paymentStatus: 'paid', isBlocked: false, avatar: 'https://picsum.photos/seed/u1/40/40' },
    { id: 2, name: 'Maria Garcia', email: 'maria@studio.com', plan: 'Basic', paymentStatus: 'overdue', isBlocked: false, avatar: 'https://picsum.photos/seed/u2/40/40' },
    { id: 3, name: 'John Smith', email: 'john@tech.com', plan: 'Free', paymentStatus: 'paid', isBlocked: true, avatar: 'https://picsum.photos/seed/u3/40/40' },
    { id: 4, name: 'Sarah Connor', email: 'sarah@sky.net', plan: 'Premium', paymentStatus: 'paid', isBlocked: false, avatar: 'https://picsum.photos/seed/u4/40/40' },
  ]);

  // Mock Support Tickets
  private _tickets = signal<SupportTicket[]>([
      { id: 'T-101', userName: 'John Smith', plan: 'Free', priority: 3, subject: 'Login issue', createdAt: new Date(Date.now() - 3600000 * 2), waitHours: 2 },
      { id: 'T-102', userName: 'Sarah Connor', plan: 'Premium', priority: 1, subject: 'Payment failed', createdAt: new Date(Date.now() - 3600000 * 0.5), waitHours: 0.5 }, 
      { id: 'T-103', userName: 'Maria Garcia', plan: 'Basic', priority: 2, subject: 'Chat not working', createdAt: new Date(Date.now() - 3600000 * 1), waitHours: 1 },
      { id: 'T-104', userName: 'Alex Johnson', plan: 'Premium', priority: 1, subject: 'Urgent medical Q', createdAt: new Date(Date.now() - 3600000 * 4), waitHours: 4 } 
  ]);

  // Mock Financial Data
  transactions = signal<FinancialTransaction[]>([
      { 
          id: 'TX-9001', type: 'Marketplace', user: 'John Smith (Free)', doctor: 'Dr. Sarah Smith', 
          totalAmount: 350.00, platformFee: 52.50, doctorNet: 297.50, 
          status: 'Captured', date: new Date(Date.now() - 3600000 * 1) 
      },
      { 
          id: 'TX-9002', type: 'Marketplace', user: 'Guest User', doctor: 'Dr. John Doe', 
          totalAmount: 420.00, platformFee: 63.00, doctorNet: 357.00, 
          status: 'Captured', date: new Date(Date.now() - 3600000 * 5) 
      },
      { 
          id: 'TX-9003', type: 'Subscription', user: 'Alex Johnson', doctor: 'N/A', 
          totalAmount: 99.00, platformFee: 99.00, doctorNet: 0.00, 
          status: 'Captured', date: new Date(Date.now() - 3600000 * 24) 
      }
  ]);

  sortedTickets = computed(() => {
      return [...this._tickets()].sort((a, b) => {
          if (a.priority !== b.priority) {
              return a.priority - b.priority;
          }
          return a.createdAt.getTime() - b.createdAt.getTime();
      });
  });

  // --- ACTIONS ---

  verifyPassword() {
      // Hardcoded for demo purposes
      if (this.passwordInput() === 'admin') {
          this.isAuthenticated.set(true);
          this.authError.set(false);
      } else {
          this.authError.set(true);
          this.passwordInput.set('');
          setTimeout(() => this.authError.set(false), 2000);
      }
  }

  toggleBlock(userId: number) {
    this.users.update(list => 
      list.map(u => u.id === userId ? { ...u, isBlocked: !u.isBlocked } : u)
    );
  }

  setTab(tab: 'users' | 'support' | 'finance') {
      this.activeTab.set(tab);
  }

  getPriorityLabel(prio: number) {
      if (prio === 1) return 'prioHigh';
      if (prio === 2) return 'prioMed';
      return 'prioLow';
  }
}
