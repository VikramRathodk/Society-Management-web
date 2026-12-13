import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { environment } from '../../../environments/environment';
import { inlineErrors } from '../auth/error.interceptor';
import {
  Access,
  AssignRoleRequest,
  ChangePasswordRequest,
  CreateUserRequest,
  EmailStatus,
  MeResponse,
  ResetPasswordRequest,
  RoleAssignment,
  UpdateProfileRequest,
  User,
} from '../models';

@Injectable({ providedIn: 'root' })
export class UserApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/users`;

  me() {
    return this.http.get<MeResponse>(`${this.baseUrl}/me`);
  }

  /** Omit `societyId` for every user the caller can see. */
  list(societyId?: number | null, context?: HttpContext) {
    const params: Record<string, number> = societyId != null ? { societyId } : {};
    return this.http.get<User[]>(this.baseUrl, { params, context });
  }

  get(id: number) {
    return this.http.get<User>(`${this.baseUrl}/${id}`);
  }

  /** Errors (duplicate phone, rank too low, ...) are shown on the form, not as a snackbar. */
  create(body: CreateUserRequest) {
    return this.http.post<User>(this.baseUrl, body, { context: inlineErrors() });
  }

  update(id: number, body: UpdateProfileRequest, context?: HttpContext) {
    return this.http.patch<unknown>(`${this.baseUrl}/${id}`, body, { context });
  }

  /** The caller's own password. Errors (wrong current password, ...) are shown on the form. */
  changePassword(body: ChangePasswordRequest) {
    return this.http.post<void>(`${this.baseUrl}/me/password`, body, { context: inlineErrors() });
  }

  /** Someone else's password, set by an admin. Errors (rank too low, ...) are shown in the dialog. */
  resetPassword(id: number, body: ResetPasswordRequest) {
    return this.http.post<void>(`${this.baseUrl}/${id}/password`, body, {
      context: inlineErrors(),
    });
  }

  /**
   * A new email for one's own account; it is mailed a link to confirm it. An invalid address (400) is shown
   * in the dialog; one already taken (409) or too many links (429) as a snackbar.
   */
  changeEmail(email: string) {
    return this.http.put<User>(`${this.baseUrl}/me/email`, { email });
  }

  /** Mails the confirmation link again (at most 3 an hour). */
  resendEmailConfirmation() {
    return this.http.post<User>(`${this.baseUrl}/me/email-confirmation`, {});
  }

  /** Platform only: vouches for someone's email when they cannot open the link. */
  markEmailConfirmed(id: number) {
    return this.http.post<User>(`${this.baseUrl}/${id}/email-confirmation/confirmed`, {});
  }

  /** Opening a confirmation link; works signed out. Errors are shown on the page. */
  confirmEmail(token: string) {
    return this.http.post<EmailStatus>(
      `${environment.apiBaseUrl}/api/email-confirmations/confirm`,
      { token },
      { context: inlineErrors() },
    );
  }

  deactivate(id: number) {
    return this.http.patch<unknown>(`${this.baseUrl}/${id}/deactivate`, {});
  }

  activate(id: number) {
    return this.http.patch<unknown>(`${this.baseUrl}/${id}/activate`, {});
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  roles(id: number) {
    return this.http.get<RoleAssignment[]>(`${this.baseUrl}/${id}/roles`);
  }

  permissions(id: number) {
    return this.http.get<Access>(`${this.baseUrl}/${id}/permissions`);
  }

  /** Errors are shown in the assign dialog, not as a snackbar. */
  assignRole(id: number, body: AssignRoleRequest) {
    return this.http.post<RoleAssignment>(`${this.baseUrl}/${id}/roles`, body, {
      context: inlineErrors(),
    });
  }

  removeRole(id: number, assignmentId: number) {
    return this.http.delete<void>(`${this.baseUrl}/${id}/roles/${assignmentId}`);
  }
}
