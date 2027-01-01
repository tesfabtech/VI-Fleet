import { useEffect, useRef, useState } from 'react';

/**
 * Reusable Intersection Observer hook for scroll-triggered animations
 * Triggers when element enters viewport
 */
export interface UseInViewOptions {
  /**
   * Trigger only once (default: true)
   */
  once?: boolean;
  
  /**
   * Percentage of element that must be visible (0 to 1)
   * Default: 0.2 (20%)
   */
  threshold?: number;
  
  /**
   * Root margin to trigger animation slightly before element enters
   * Default: '0px 0px -100px 0px' (triggers 100px before bottom edge)
   */
  rootMargin?: string;
  
  /**
   * Delay before triggering animation (ms)
   * Default: 0
   */
  delay?: number;
  
  /**
   * Start visible if element is already in viewport on mount
   * Default: false
   */
  initiallyVisible?: boolean;
}

export function useInView<T extends HTMLElement = HTMLDivElement>(
  options: UseInViewOptions = {}
) {
  const {
    once = true,
    threshold = 0.2,
    rootMargin = '0px 0px -100px 0px',
    delay = 0,
    initiallyVisible = false,
  } = options;

  const ref = useRef<T>(null);
  const [isInView, setIsInView] = useState(initiallyVisible);
  const [hasTriggered, setHasTriggered] = useState(initiallyVisible);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    // If already triggered and once=true, don't observe
    if (once && hasTriggered) return;

    // Check for reduced motion preference
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    if (prefersReducedMotion) {
      setIsInView(true);
      setHasTriggered(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (delay > 0) {
              setTimeout(() => {
                setIsInView(true);
                setHasTriggered(true);
              }, delay);
            } else {
              setIsInView(true);
              setHasTriggered(true);
            }

            // Unobserve if once=true
            if (once) {
              observer.unobserve(element);
            }
          } else if (!once) {
            setIsInView(false);
          }
        });
      },
      {
        threshold,
        rootMargin,
      }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [once, threshold, rootMargin, delay, hasTriggered]);

  return { ref, isInView, hasTriggered };
}

/**
 * Hook for staggered child animations
 * Returns index-based delay for sequential reveals
 */
export function useStaggeredInView<T extends HTMLElement = HTMLDivElement>(
  index: number,
  options: UseInViewOptions & { staggerDelay?: number } = {}
) {
  const { staggerDelay = 80, ...inViewOptions } = options;
  
  const { ref, isInView, hasTriggered } = useInView<T>({
    ...inViewOptions,
    delay: (inViewOptions.delay || 0) + (index * staggerDelay),
  });

  return { ref, isInView, hasTriggered };
}
