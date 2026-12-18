/** PU String50SType: count Unicode code points, independently of XML escaping. */
export function fiscalItemName(fullName: string): string {
  const name = fullName.trim();
  if (!name) throw new Error("Naziv stavke za fiskalizaciju ne može biti prazan.");
  const characters = [...name];
  if (characters.length <= 50) return name;
  const prefix = characters.slice(0, 50).join("");
  // Keep a complete final word when the next character is already a separator.
  if (/\s/u.test(characters[50])) return prefix.trimEnd();
  const separator = prefix.search(/\s+\S*$/u);
  return separator > 0 ? prefix.slice(0, separator).trimEnd() : prefix;
}

/** Copy only the outbound projection; local full names and print snapshots stay intact. */
export function fiscalInvoicePayload(payload: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(payload.items)) return payload;
  return {
    ...payload,
    items: payload.items.map((item: Record<string, unknown>, index: number) => {
      if (typeof item.name !== "string" || !item.name.trim()) {
        throw new Error(`Stavka ${index + 1}: naziv stavke za fiskalizaciju ne može biti prazan.`);
      }
      return { ...item, name: fiscalItemName(item.name) };
    })
  };
}
