export type IrmsReturnRow = {
  id: string; type: string; number: string; period: string; model: string;
  created: string; submitted: string; amount: string; actor: string; status: string;
};
export type IrmsSnapshot = { pib: string; rows: IrmsReturnRow[]; syncedAt: string | null; lastTotal: number | null };
