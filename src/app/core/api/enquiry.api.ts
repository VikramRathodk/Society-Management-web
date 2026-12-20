import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { inlineErrors } from '../auth/error.interceptor';

/** What the website's contact form sends. `website` is a hidden trap field that people leave empty. */
export interface EnquiryRequest {
  name: string;
  email: string | null;
  phone: string | null;
  societyName: string | null;
  city: string | null;
  message: string;
  website?: string;
}

/** An enquiry as the super admin sees it. */
export interface Enquiry {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  societyName: string | null;
  city: string | null;
  message: string;
  createdAt: string;
  handledAt: string | null;
}

/** The website's contact form, and the super admin's list of what came in. */
@Injectable({ providedIn: 'root' })
export class EnquiryApi {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiBaseUrl}/api`;

  send(body: EnquiryRequest) {
    return this.http.post<void>(`${this.api}/public/enquiries`, body, { context: inlineErrors() });
  }

  list() {
    return this.http.get<Enquiry[]>(`${this.api}/enquiries`);
  }

  openCount() {
    return this.http
      .get<{ open: number }>(`${this.api}/enquiries/open-count`)
      .pipe(map((r) => r.open));
  }

  setHandled(id: number, handled: boolean) {
    return this.http.post<Enquiry>(`${this.api}/enquiries/${id}/handled`, null, {
      params: { handled },
    });
  }
}
