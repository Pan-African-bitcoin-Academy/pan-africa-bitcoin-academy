export interface PurchaseCsvRow {
  purchaseDate: string;
  portfolio: string;
  amountUsd: number;
  btcPrice: number;
  btcReceived: number;
  feesUsd: number;
  transactionId: string;
  source: string;
  notes: string;
  wallet: string;
  isInWallet: boolean;
  walletTransferDate: string | null;
}

function escapeCsvValue(value: string | number | boolean | null): string {
  return `"${String(value ?? '').replaceAll('"', '""')}"`;
}

export function buildPurchasesCsv(purchases: readonly PurchaseCsvRow[]): string {
  const rows: Array<Array<string | number | boolean | null>> = [
    [
      'Date',
      'Portfolio',
      'Amount USD',
      'BTC price USD',
      'BTC received',
      'Fees USD',
      'Transaction ID',
      'Source',
      'Notes',
      'Wallet',
      'In wallet',
      'Wallet transfer date',
    ],
    ...purchases.map((purchase) => [
      purchase.purchaseDate,
      purchase.portfolio,
      purchase.amountUsd,
      purchase.btcPrice,
      purchase.btcReceived,
      purchase.feesUsd,
      purchase.transactionId,
      purchase.source,
      purchase.notes,
      purchase.wallet,
      purchase.isInWallet,
      purchase.walletTransferDate,
    ]),
  ];

  return `\uFEFF${rows
    .map((row) => row.map(escapeCsvValue).join(','))
    .join('\r\n')}`;
}
