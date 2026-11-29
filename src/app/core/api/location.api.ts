import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { environment } from '../../../environments/environment';

/** A state or union territory of India. */
export interface IndiaState {
  /** ISO 3166-2:IN code without the prefix, e.g. "MH". */
  code: string;
  name: string;
  unionTerritory: boolean;
}

/** Reference lists for address forms (public, no sign-in needed). */
@Injectable({ providedIn: 'root' })
export class LocationApi {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiBaseUrl}/api/public/locations`;

  /** States first, then union territories, each alphabetically. */
  states() {
    return this.http.get<IndiaState[]>(`${this.api}/states`);
  }

  /** The main cities of one state, alphabetically. */
  cities(stateCode: string) {
    return this.http.get<string[]>(`${this.api}/cities`, { params: new HttpParams().set('state', stateCode) });
  }
}
