import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';

const APP_NAME = 'Sahvasa';

/**
 * Search settings for a public page, in its route's `data.seo`. Pages without it are app pages: kept out of
 * search (noindex; the web server also sends X-Robots-Tag for them, see deploy/Caddyfile).
 */
export interface RouteSeo {
  /** The whole browser/search title, instead of "<route title> · Sahvasa". */
  title?: string;
  /** The search-result snippet; the one in index.html when left out. */
  description?: string;
}

/**
 * On every navigation: the browser tab title ("<route title> · Sahvasa"), and for search engines the page's
 * description, its canonical address (public pages) or noindex (everything else).
 */
@Injectable({ providedIn: 'root' })
export class AppTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);
  /** index.html's description, put back on public pages that don't have their own. */
  private readonly defaultDescription = this.meta.getTag('name="description"')?.content ?? '';

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const seo = this.seoOf(snapshot.root);
    const page = this.buildTitle(snapshot);
    this.title.setTitle(seo?.title ?? (page ? `${page} · ${APP_NAME}` : APP_NAME));

    if (seo) {
      this.meta.updateTag({ name: 'description', content: seo.description ?? this.defaultDescription });
      this.meta.updateTag({ name: 'robots', content: 'index, follow' });
      this.setCanonical(snapshot.url);
    } else {
      this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
      this.setCanonical(null);
    }
  }

  /** The deepest `data.seo` on the active route. */
  private seoOf(route: ActivatedRouteSnapshot): RouteSeo | undefined {
    let seo: RouteSeo | undefined;
    for (let r: ActivatedRouteSnapshot | null = route; r; r = r.firstChild) {
      seo = (r.data['seo'] as RouteSeo | undefined) ?? seo;
    }
    return seo;
  }

  /** `<link rel="canonical">`: this page's own address without query or fragment; none on app pages. */
  private setCanonical(url: string | null): void {
    const head = this.document.head;
    let link = head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (url === null) {
      link?.remove();
      return;
    }
    if (!link) {
      link = this.document.createElement('link');
      link.rel = 'canonical';
      head.appendChild(link);
    }
    const path = url.split(/[?#]/)[0] || '/';
    link.href = this.document.location.origin + path;
  }
}
