
import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { FEATURE_ACCESS, PlanType } from '../models/saas.types';

@Injectable({
  providedIn: 'root'
})
export class PermissionService {
  authService = inject(AuthService);

  // Store temporary access tokens (e.g., 'video-room' after a single payment)
  private temporaryPermissions = signal<string[]>([]);

  /**
   * Grants temporary access to a feature, bypassing plan checks.
   * Used for "Pay-per-view" / Marketplace logic.
   */
  grantTemporaryAccess(viewName: string) {
    this.temporaryPermissions.update(perms => [...perms, viewName]);
    console.log(`[PermissionService] Temporary access granted to: ${viewName}`);
  }

  /**
   * Checks if the current user has access to a specific view/feature.
   * Acts as a Guard/Middleware.
   * Logic: IF user == subscriber OR (user == free AND permission == granted) THEN allow
   */
  canAccess(viewName: string): boolean {
    const user = this.authService.currentUser();
    
    // 1. If no user, only login/register allowed
    if (!user) return false;

    // 2. Check temporary permissions (Priority over Plan)
    // This solves the bug where Free users were blocked after paying
    if (this.temporaryPermissions().includes(viewName)) {
        return true;
    }

    // 3. Check if the view is restricted by plan
    const allowedPlans = FEATURE_ACCESS[viewName];

    // 4. If view is not in the list, assume it's public
    if (!allowedPlans) return true;

    // 5. Check if user's plan is in the allowed list
    const hasAccess = allowedPlans.includes(user.planId);

    if (!hasAccess) {
      console.warn(`[PermissionService] Access Denied to ${viewName}. User Plan: ${user.planId}`);
    }

    return hasAccess;
  }

  /**
   * Returns a user-friendly reason why access was denied (for toast/modal)
   */
  getUpgradeReason(viewName: string): string {
    return `The feature '${viewName}' requires a Premium/Basic subscription or a single pass payment.`;
  }
}
