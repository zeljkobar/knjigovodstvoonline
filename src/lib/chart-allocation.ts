// Inputs are decimal strings. Never round a split or distribute a remainder implicitly.
export type Part = { code: string; amount: string };
export type SplitMap = Record<string,Part[]>;
export const decimal = (cents:number) => (cents<0?"-":"")+Math.trunc(Math.abs(cents)/100)+"."+String(Math.abs(cents)%100).padStart(2,"0");

export function allocation(parts: unknown, total: number) {
  if (!Array.isArray(parts) || !parts.length || parts.length>100 || !Number.isSafeInteger(total) || !total) return null;
  const result: {code:string; cents:number}[]=[];
  let remaining=Math.abs(total);
  const seen=new Set<string>();
  for(const part of parts) {
    if(!part || typeof part.code!=="string" || !/^\d{4,16}$/.test(part.code) || seen.has(part.code) ||
       typeof part.amount!=="string" || !/^\d{1,12}([.,]\d{1,2})?$/.test(part.amount.trim())) return null;
    const [whole,fraction=""]=part.amount.trim().split(/[.,]/);
    const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"));
    if(!cents || cents>remaining) return null;
    remaining-=cents;
    seen.add(part.code);
    result.push({code:part.code,cents:total<0?-cents:cents});
  }
  return remaining===0 ? result : null;
}
