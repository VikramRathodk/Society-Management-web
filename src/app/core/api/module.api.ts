import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { environment } from '../../../environments/environment';
import { inlineErrors } from '../auth/error.interceptor';
import { AppModule, ModuleRequest, NewModuleRequest, Plan } from '../models';

/** The product's module catalog (backend `catalog` module, table app_module). */
@Injectable({ providedIn: 'root' })
export class ModuleApi {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiBaseUrl}/api`;

  /** Every module in display order; any signed-in user (the platform also gets prefix and order). */
  list() {
    return this.http.get<AppModule[]>(`${this.api}/modules`);
  }

  /** Public (the landing page's pricing): names and what is paid. */
  publicList() {
    return this.http.get<AppModule[]>(`${this.api}/public/modules`);
  }

  /** Platform: a new module (usually a planned one). */
  create(body: NewModuleRequest) {
    return this.http.post<AppModule>(`${this.api}/platform/modules`, body, { context: inlineErrors() });
  }

  /** Platform: name, category, status, paid or core. The code can't change. */
  update(code: string, body: ModuleRequest) {
    return this.http.put<AppModule>(`${this.api}/platform/modules/${code}`, body, { context: inlineErrors() });
  }

  /** Platform: which plans include a paid module (plans with "everything" always do). Answers every plan. */
  setPlans(code: string, planIds: number[]) {
    return this.http.put<Plan[]>(`${this.api}/platform/modules/${code}/plans`, { planIds }, { context: inlineErrors() });
  }
}
