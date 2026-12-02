export const bankAccount = { id: "acc-bank-1", type: "BANK", name: "Conta Principal", balance: 4250.43, currencyCode: "BRL" };
export const creditAccount = { id: "acc-card-1", type: "CREDIT", name: "Cartão Platinum", balance: 850, creditData: { creditLimit: 5000 } };
export const bankExpense = { id: "tx-bank-1", date: "2026-09-10", description: "Supermercado Central", amount: 120.5, type: "DEBIT", status: "POSTED" };
export const cardPurchase = { id: "tx-card-1", date: "2026-09-11", description: "POSTO SHELL", amount: 200, type: "DEBIT", status: "POSTED" };
export const refund = { id: "tx-card-2", date: "2026-09-12", description: "Estorno compra", amount: 50, type: "CREDIT", status: "POSTED" };
