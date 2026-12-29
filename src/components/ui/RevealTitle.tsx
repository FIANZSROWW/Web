import React, { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/** Cari elemen yang benar-benar di-scroll (mis. <main> di dashboard); jika tidak ada, pakai window. */
function findScroller(el: HTMLElement): HTMLElement | Window {
  let node = el.parentElement;
  while (node && node !== document.body) {
    const overflowY = getComputedStyle(node).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
    node = node.parentElement;
  }
  return window;
}

type RevealTag = 'h1' | 'h2' | 'h3' | 'h4' | 'p' | 'div' | 'span';

interface RevealTitleProps extends React.HTMLAttributes<HTMLElement> {
  as?: RevealTag;
  /** Teks judul (harus string biasa). */
  children: string;
  /** Jeda antar kata (detik). */
  stagger?: number;
  /** Tunda sebelum mulai (detik). */
  delay?: number;
}

/**
 * Judul yang muncul kata demi kata saat di-scroll (GSAP + ScrollTrigger).
 * Kata dirender sebagai elemen React biasa, jadi aman dari bentrok dengan render React.
 */
export const RevealTitle: React.FC<RevealTitleProps> = ({
  as = 'h2',
  children,
  className,
  stagger = 0.07,
  delay = 0,
  ...rest
}) => {
  const ref = useRef<HTMLElement | null>(null);
  const words = String(children).split(/\s+/).filter(Boolean);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const targets = el.querySelectorAll('.reveal-word-inner');
    if (!targets.length) return;

    const ctx = gsap.context(() => {
      gsap.set(targets, { yPercent: 118, rotate: 5, opacity: 0 });
      gsap.to(targets, {
        yPercent: 0,
        rotate: 0,
        opacity: 1,
        duration: 0.95,
        ease: 'power4.out',
        stagger,
        delay,
        scrollTrigger: {
          trigger: el,
          scroller: findScroller(el),
          start: 'top 90%',
          once: true,
        },
      });
    }, el);

    return () => ctx.revert();
  }, [children, stagger, delay]);

  const Tag = as as React.ElementType;
  return (
    <Tag ref={ref} className={className} aria-label={String(children)} {...rest}>
      {words.map((word, i) => (
        <React.Fragment key={i}>
          {i > 0 ? ' ' : null}
          <span className="reveal-word" aria-hidden="true">
            <span className="reveal-word-inner">{word}</span>
          </span>
        </React.Fragment>
      ))}
    </Tag>
  );
};

export default RevealTitle;
