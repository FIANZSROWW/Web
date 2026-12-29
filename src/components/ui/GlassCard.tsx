import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

type GlassCardProps = HTMLMotionProps<'div'> & {
  /** Matikan efek hover (angkat + membesar) jika perlu. */
  hover?: boolean;
};

/**
 * Kartu kaca dengan animasi masuk (fade + naik + skala) saat terlihat di layar,
 * dan efek hover halus. Memakai Motion (motion/react).
 * Kartu bersaudara otomatis muncul berurutan (stagger).
 */
export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(function GlassCard(
  { children, hover = true, transition, ...rest },
  forwardedRef
) {
  const reduce = useReducedMotion();
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [fx, setFx] = useState({ delay: 0, lift: 3, scale: 1.018 });

  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      innerRef.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) (forwardedRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
    },
    [forwardedRef]
  );

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const siblings = el.parentElement
      ? Array.from(el.parentElement.children as HTMLCollection).filter((c: Element) => c.classList.contains('apple-card'))
      : [];
    const index = Math.max(0, siblings.indexOf(el));
    const wide = el.getBoundingClientRect().width > 640; // panel lebar: hover dibuat sangat halus
    setFx({ delay: Math.min(index, 6) * 0.07, lift: wide ? 1 : 3, scale: wide ? 1.003 : 1.018 });
  }, []);

  return (
    <motion.div
      ref={setRef}
      initial={reduce ? false : { opacity: 0, y: 28, scale: 0.97 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.75, ease: EASE_OUT, delay: fx.delay, ...transition }}
      whileHover={
        hover && !reduce
          ? { y: -fx.lift, scale: fx.scale, transition: { duration: 0.28, ease: EASE_OUT } }
          : undefined
      }
      {...rest}
    >
      {children}
    </motion.div>
  );
});

export default GlassCard;
