import { router } from "expo-router";

export interface CheckoutDetails {
  amountPaise?: number | null;
  description?: string | null;
}

type PendingCheckout = {
  redirectUrl: string;
  orderId: string | null;
  amountPaise: number | null;
  description: string | null;
  done: () => void;
};

let pending: PendingCheckout | null = null;
let closeCheckoutScreen: (() => void) | null = null;

/** Registers the mounted checkout screen's close function so deep-link returns can dismiss it cleanly. */
export function registerCheckoutCloser(fn: (() => void) | null): void {
  closeCheckoutScreen = fn;
}

/** Opens the Pine Labs page inside the app and resolves when that screen closes. */
export function openInAppCheckout(
  redirectUrl: string,
  orderId?: string | null,
  details?: CheckoutDetails
): Promise<void> {
  return new Promise((resolve) => {
    if (pending) pending.done();
    let settled = false;
    const rawAmount = details?.amountPaise;
    pending = {
      redirectUrl,
      orderId: orderId || null,
      amountPaise: typeof rawAmount === "number" && Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : null,
      description: details?.description?.trim() || null,
      done: () => {
        if (settled) return;
        settled = true;
        pending = null;
        resolve();
      },
    };
    try {
      router.push("/payment/checkout");
    } catch (err) {
      if (!settled) {
        settled = true;
        pending = null;
        resolve();
      }
      console.warn("[Payment] Could not open in-app checkout", err);
    }
  });
}

export function readCheckoutUrl(): string | null {
  return pending?.redirectUrl ?? null;
}

export function readCheckoutOrderId(): string | null {
  return pending?.orderId ?? null;
}

export function readCheckoutDetails(): CheckoutDetails {
  return {
    amountPaise: pending?.amountPaise ?? null,
    description: pending?.description ?? null,
  };
}

/** Resolves the waiting pay action. Safe to call more than once. */
export function finishInAppCheckout(options?: { dismissScreen?: boolean }): void {
  const current = pending;
  const closer = closeCheckoutScreen;
  if (options?.dismissScreen && closer) {
    closeCheckoutScreen = null;
    closer();
    if (current) {
      setTimeout(() => current.done(), 50);
    }
    return;
  }
  current?.done();
}
