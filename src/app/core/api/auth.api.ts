import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { environment } from '../../../environments/environment';
import { inlineErrors } from '../auth/error.interceptor';
import { LoginRequest, LoginResponse } from '../models';

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/auth`;

  login(body: LoginRequest) {
    return this.http.post<LoginResponse>(`${this.baseUrl}/login`, body);
  }

  /** Mobile number or email; the answer is the same whether or not an account matches. */
  forgotPassword(login: string) {
    return this.http.post<{ message: string }>(`${this.baseUrl}/password-reset/request`, { login }, {
      context: inlineErrors(),
    });
  }

  /** The token from the emailed link and the new password. Errors are shown on the page. */
  resetPassword(token: string, newPassword: string) {
    return this.http.post<void>(`${this.baseUrl}/password-reset/confirm`, { token, newPassword }, {
      context: inlineErrors(),
    });
  }
}
