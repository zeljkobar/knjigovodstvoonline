export const postingBatchSize = 10;

export type PostingSettlement = {
  statementNumber: string;
  partnerName: string;
  document: string;
  cents: number;
  reason: string;
};

export type PostingIssue = {
  id: string;
  number: string | null;
  kind: "skipped" | "error";
  reason: string;
};

export type PostingBatch = {
  posted: number;
  issues: PostingIssue[];
  stopped?: string;
};
