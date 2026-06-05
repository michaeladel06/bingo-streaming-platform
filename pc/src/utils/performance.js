/**
 * performance.js
 * Utility for preloading images and managing persistent cache
 */

export const preloadImage = (src) => {
  if (!src) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.src = src;
    img.onload = resolve;
    img.onerror = resolve; // Resolve anyway to not block
  });
};

export const persistentCache = {
  get: (key) => {
    try {
      const data = localStorage.getItem(key);
      if (!data) return null;
      const parsed = JSON.parse(data);
      return parsed;
    } catch (e) {
      return null;
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify({
        ...value,
        timestamp: Date.now()
      }));
    } catch (e) {
      console.warn('Cache write failed', e);
    }
  }
};

/**
 * useScrollRestore hook
 * Saves scroll position of a container or window
 */
import { useEffect } from 'react';

export const useScrollRestore = (key, ref = null) => {
  useEffect(() => {
    const saved = sessionStorage.getItem(`scroll_${key}`);
    if (saved) {
      const pos = parseInt(saved, 10);
      if (ref && ref.current) {
        ref.current.scrollTop = pos;
      } else {
        window.scrollTo(0, pos);
      }
    }

    const handleScroll = () => {
      const pos = ref && ref.current ? ref.current.scrollTop : window.scrollY;
      sessionStorage.setItem(`scroll_${key}`, pos.toString());
    };

    const target = ref && ref.current ? ref.current : window;
    target.addEventListener('scroll', handleScroll, { passive: true });
    return () => target.removeEventListener('scroll', handleScroll);
  }, [key, ref]);
};
