import { Component, DestroyRef, ElementRef, afterNextRender, inject, viewChild } from '@angular/core';
import { inView } from 'motion';

/**
 * The hero's full-bleed background: a short, silent loop of the Mumbai skyline at sunset (Pexels, free licence, no
 * attribution needed). Nothing sits on it: the text carries the message, the city sets the scene.
 * Decorative and hidden from assistive tech.
 *
 * Kept light on purpose:
 * - Phones get a 640×360 file (~1.7 MB), wider screens 960×540 (~3.7 MB); the poster shows until it plays.
 * - preload="none" until the page has rendered, so it never competes with the hero text.
 * - It pauses when scrolled off screen.
 * - Reduced motion: no playback at all; the poster (a still of the same scene) stays.
 * - `muted` is set as a property too: Angular only sets the attribute, which doesn't mute a video created
 *   by script, and Chrome then refuses to autoplay it.
 */
@Component({
  selector: 'app-landing-video',
  template: `
    <figure class="frame" aria-hidden="true">
      <video
        #video
        muted
        loop
        playsinline
        disablepictureinpicture
        preload="none"
        poster="hero/mumbai-poster.jpg"
        width="1280"
        height="720"
      >
        <source src="hero/mumbai-small.mp4" type="video/mp4" media="(max-width: 599.98px)" />
        <source src="hero/mumbai.mp4" type="video/mp4" />
      </video>
    </figure>
  `,
  styles: `
    // Fills the hero behind its text.
    :host {
      position: absolute;
      inset: 0;
      z-index: -1;
    }

    .frame {
      position: absolute;
      inset: 0;
      margin: 0;
      background: var(--app-brand-bar) url('/hero/mumbai-poster.jpg') center / cover no-repeat;

      // The navy wash: solid behind the text on the left, thinning to the right so the society shows; a
      // little darker at the bottom, where the trust strip follows.
      &::after {
        content: '';
        position: absolute;
        inset: 0;
        background:
          linear-gradient(90deg, rgb(10 22 40 / 0.92) 0%, rgb(10 22 40 / 0.78) 38%, rgb(10 22 40 / 0.2) 75%,
            rgb(10 22 40 / 0.1) 100%),
          linear-gradient(0deg, rgb(10 22 40 / 0.55) 0%, transparent 30%);
      }
    }

    video {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    // Stacked, centred text: an even wash so every line reads.
    @media (max-width: 959.98px) {
      .frame::after {
        background: rgb(10 22 40 / 0.78);
      }
    }
  `,
})
export class LandingVideo {
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const video = this.video().nativeElement;
      video.muted = true;
      video.defaultMuted = true;

      // Reduced motion: no playback, the poster stays.
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      video.preload = 'auto';

      // The hero is on screen at load, so start straight away rather than waiting for the first
      // visibility check (which some browsers deliver late); inView below pauses and resumes on scroll.
      this.play();

      const stop = inView(
        video,
        () => {
          this.play();
          return () => {
            video.pause();
          };
        },
        { amount: 0.25 },
      );
      destroyRef.onDestroy(() => {
        stop();
        video.pause();
      });
    });
  }

  private play(): void {
    const video = this.video().nativeElement;
    video.muted = true;
    video.play().catch(() => {
      // Autoplay refused (data saver, battery saver): the poster stays.
    });
  }
}
