
import { Injectable, signal, computed } from '@angular/core';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'alert';
  timestamp: Date;
  read: boolean;
  action?: string; // e.g., 'profile', 'telemedicine'
  actionData?: any;
}

@Injectable({
  providedIn: 'root'
})
export class NotificationService {
  private _notifications = signal<AppNotification[]>([
    {
      id: '1',
      title: 'Resultado Disponível',
      message: 'Seu hemograma completo foi processado pela IA.',
      type: 'success',
      timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2), // 2 hours ago
      read: false,
      action: 'profile', // Navigate to profile/records
      actionData: { tab: 'records' }
    },
    {
      id: '2',
      title: 'Consulta Confirmada',
      message: 'Agendamento com Dra. Sarah Smith para amanhã às 14h.',
      type: 'info',
      timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24), // 1 day ago
      read: true
    },
    {
      id: '3',
      title: 'Alerta de Saúde',
      message: 'Seu monitoramento detectou qualidade de sono baixa por 3 dias.',
      type: 'warning',
      timestamp: new Date(Date.now() - 1000 * 60 * 30), // 30 mins ago
      read: false,
      action: 'checkin'
    }
  ]);

  // Public Signals
  notifications = this._notifications.asReadonly();
  
  unreadCount = computed(() => 
    this._notifications().filter(n => !n.read).length
  );

  add(notification: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) {
    const newNotif: AppNotification = {
      ...notification,
      id: Date.now().toString(),
      timestamp: new Date(),
      read: false
    };
    this._notifications.update(list => [newNotif, ...list]);
  }

  markAsRead(id: string) {
    this._notifications.update(list => 
      list.map(n => n.id === id ? { ...n, read: true } : n)
    );
  }

  markAllAsRead() {
    this._notifications.update(list => 
      list.map(n => ({ ...n, read: true }))
    );
  }

  clearAll() {
    this._notifications.set([]);
  }
}
