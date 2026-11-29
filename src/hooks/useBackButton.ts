import { useEffect, useRef } from 'react';

/**
 * Global back-button stack for Android system back button & swipe back gesture.
 * Maintains at most one active history state when any modal or sub-screen is open,
 * peeling layers off top-first on back navigation without accumulating deep history.
 */

type Handler = () => void;

interface StackItem {
  id: string;
  onBack: Handler;
}

const stack: StackItem[] = [];
let historyPushed = false;
let ignoringPopstate = false;

function syncHistory() {
  if (typeof window === 'undefined') return;

  if (stack.length > 0 && !historyPushed) {
    historyPushed = true;
    window.history.pushState({ ownpasswordsBack: true }, '');
  } else if (stack.length === 0 && historyPushed) {
    historyPushed = false;
    ignoringPopstate = true;
    window.history.back();
    setTimeout(() => {
      ignoringPopstate = false;
    }, 150);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignoringPopstate) {
      ignoringPopstate = false;
      return;
    }

    if (stack.length > 0) {
      const top = stack.pop();
      if (top) {
        top.onBack();
      }
      // If there are still items remaining in the stack, re-arm history so the next back press is caught
      if (stack.length > 0) {
        window.history.pushState({ ownpasswordsBack: true }, '');
        historyPushed = true;
      } else {
        historyPushed = false;
      }
    } else {
      historyPushed = false;
    }
  });
}

export function registerBackHandler(id: string, onBack: Handler): () => void {
  stack.push({ id, onBack });
  syncHistory();

  return () => {
    const idx = stack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      stack.splice(idx, 1);
      syncHistory();
    }
  };
}

export function useBackButton(active: boolean, onBack: Handler, id: string) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    return registerBackHandler(id, () => {
      onBackRef.current();
    });
  }, [active, id]);
}
