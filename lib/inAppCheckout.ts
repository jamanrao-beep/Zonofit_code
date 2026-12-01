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

/** Opens the Pine Labs page inside the app and resolves when that screen closes. */
export function openInAppCheckout(
  redirectUrl: string,
  orderId?: string | null,
  details?: CheckoutDetails
): Promise<void> {
  return new Promise((resolve) => {
    if (pending) pending.done();
    const rawAmount = details?.amountPaise;
    pending = {
      redirectUrl,
      orderId: orderId || null,
      amountPaise: typeof rawAmount === "number" && Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : null,
      description: details?.description?.trim() || null,
      done: () => {
        pending = null;
        resolve();
      },
    };
    try {
      router.push("/payment/checkout");
    } catch (err) {
      pending = null;
      resolve();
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
export function finishInAppCheckout(): void {
  pending?.done();
}
