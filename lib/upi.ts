/**
 * Free payments: a standard UPI deep link (NPCI "upi://pay") to your own UPI
 * ID. Any UPI app (GPay, PhonePe, Paytm, BHIM) opens it; there is no gateway
 * fee and no sign-up. The shop then types the 12-digit UTR from their app and
 * an admin ticks it off against the bank statement.
 * Razorpay (lib/razorpay.ts) is an optional upgrade for automatic confirmation.
 */
export function upiConfigured() {
  return !!process.env.UPI_VPA;
}

export function upiLink(amountInr: number, ref: string): string {
  const params = new URLSearchParams({
    pa: process.env.UPI_VPA ?? '',
    pn: process.env.UPI_PAYEE_NAME ?? 'sweetspots.tech',
    am: amountInr.toFixed(2),
    cu: 'INR',
    tn: `sweetspots.tech ${ref}`,
  });
  return `upi://pay?${params.toString()}`;
}

export const UTR_PATTERN = /^\d{12}$/;
