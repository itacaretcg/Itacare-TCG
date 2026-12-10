import {
  cancelPendingPayment as mpCancelPendingPayment,
  createOfficialPreference,
  createPixPayment,
  fetchPayment as mpFetchPayment,
  hasOpenOrApprovedPayment as mpHasOpenOrApprovedPayment,
  mpEnabled,
} from './mercadopago.js';

export interface PixChargeInput {
  externalReference: string;
  amount: number;
  description: string;
  payerEmail: string;
  payerFirstName: string;
  payerLastName: string;
  payerCpf: string;
  expiresAt: Date;
}

export interface PixChargeResult {
  paymentId: string;
  qrCode: string;
  expiresAt: string;
}

export interface CheckoutPreferenceInput {
  orderId: string;
  externalReference: string;
  items: { name: string; price: number; qty: number }[];
}

export interface CheckoutPreferenceResult {
  preferenceId: string;
  initPoint: string;
}

export interface GatewayPaymentStatus {
  id: string;
  status: string;
  externalReference?: string;
}

export interface PaymentGateway {
  readonly name: 'mercadopago';
  readonly enabled: boolean;
  createPixCharge(input: PixChargeInput): Promise<PixChargeResult>;
  createCheckoutPreference(input: CheckoutPreferenceInput): Promise<CheckoutPreferenceResult>;
  cancelPendingPayment(paymentId: string): Promise<boolean>;
  fetchPayment(paymentId: string): Promise<GatewayPaymentStatus>;
  hasOpenOrApprovedPayment(externalReference: string): Promise<boolean>;
}

export const mercadoPagoGateway: PaymentGateway = {
  name: 'mercadopago',
  get enabled() {
    return mpEnabled;
  },
  createPixCharge: (input) => createPixPayment(input),
  createCheckoutPreference: (input) =>
    createOfficialPreference({
      id: input.orderId,
      externalReference: input.externalReference,
      items: input.items,
    }),
  cancelPendingPayment: (paymentId) => mpCancelPendingPayment(paymentId),
  fetchPayment: (paymentId) => mpFetchPayment(paymentId),
  hasOpenOrApprovedPayment: (externalReference) => mpHasOpenOrApprovedPayment(externalReference),
};

let overrideGateway: PaymentGateway | null = null;

export function getActiveGateway(): PaymentGateway {
  return overrideGateway ?? mercadoPagoGateway;
}

export function setActiveGatewayForTests(gw: PaymentGateway | null): void {
  overrideGateway = gw;
}
