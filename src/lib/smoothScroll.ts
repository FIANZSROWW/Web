import { useEffect } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Smooth scroll (Lenis) yang tersambung ke GSAP ScrollTrigger.
 * - target = window  -> halaman biasa (login, viewer, dan dashboard di layar kecil)
 * - target = elemen  -> area konten dashboard di layar >= md (yang punya overflow-y-auto)
 */
export function createSmoothScroll(target: HTMLElement | Window = window) {
  const isWindow = target === window;
  const lenis = new Lenis({
    wrapper: isWindow ? undefined : (target as HTMLElement),
    content: isWindow ? undefined : (target as HTMLElement),
    duration: 1.15,
    easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    wheelMultiplier: 0.95,
  });

  lenis.on('scroll', ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  return () => {
    gsap.ticker.remove(tick);
    lenis.destroy();
  };
}

/**
 * Pasang smooth scroll untuk satu halaman.
 * - tanpa argumen            : scroll window (halaman biasa)
 * - argumen = elemen         : scroll di elemen itu pada layar >= md (dashboard), window di layar kecil
 * - argumen = null           : elemen belum dirender -> tunggu, jangan pasang apa pun
 *   (supaya Lenis versi window tidak menelan scroll bawaan di dalam <main>)
 */
export function useSmoothScroll(scroller?: HTMLElement | null) {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (scroller === null) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const mq = window.matchMedia('(min-width: 768px)');
    let destroy: (() => void) | null = null;

    const setup = () => {
      if (destroy) destroy();
      destroy = createSmoothScroll(scroller && mq.matches ? scroller : window);
      ScrollTrigger.refresh();
    };

    setup();
    mq.addEventListener('change', setup);
    return () => {
      mq.removeEventListener('change', setup);
      if (destroy) destroy();
    };
  }, [scroller]);
}
