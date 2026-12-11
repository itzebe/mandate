export type Token = {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  multiplier?: number;
  isin?: string;
  iconUrl?: string;
};

export type MandateInput = {
  perTxCapUsdc: number;
  dailyCapUsdc: number;
  portfolioCapUsdc: number;
  maxWeightBps: number;
  expiryDays: number;
};

export type Action = {
  type: "buy" | "revoke";
  token?: string; // real Base token address (identifier)
  usdc?: number;
  symbol?: string;
  label?: string;
};

export type ActionResult = {
  index: number;
  type: string;
  symbol: string | null;
  usdc: number | null;
  status: "allowed" | "blocked" | "info";
  reason: string;
  txRef: string;
  gasUsed: string;
  event?: { token: string; usdcIn: string; tokenOut: string; dailySpentAfter: string } | null;
};

export type SimResult = {
  engine: string;
  account: string;
  digest: string;
  fundedUsdc: number;
  mandate: MandateInput;
  prices?: Record<string, number>;
  priceSource?: string;
  allowlist: { address: string; symbol: string }[];
  actions: ActionResult[];
  final: {
    dailySpentUsdc: number;
    revoked: boolean;
    usdcBalance: number;
    positions: { address: string; symbol: string; notionalUsdc: number; balance: string }[];
  };
  notes: string[];
};
