"use client";

import { useState } from "react";
import { PartnerSearchInput, type PartnerResult } from "./PartnerSearchInput";

type Props = {
  disabled: boolean;
  initialChoice: string | null;
  initialForwarder: PartnerResult | null;
  directAccount: string;
  forwarderAccount: string;
};

export function KufImportCreditor({ disabled, initialChoice, initialForwarder, directAccount, forwarderAccount }: Props) {
  const [choice, setChoice] = useState(initialChoice ?? "");
  return <>
    <label>
      <span>Obaveza za carinu i uvozni PDV</span>
      <select name="carinska_obaveza" value={choice} onChange={event => setChoice(event.target.value)}
        required disabled={disabled}>
        <option value="">Izaberite kome plaćate</option>
        <option value="CARINA">Direktno Upravi carina · {directAccount}</option>
        <option value="SPEDITER">Špediteru · {forwarderAccount}</option>
      </select>
    </label>
    {choice === "SPEDITER" &&
      <PartnerSearchInput name="spediter_id" label="Špediter koji je platio dažbine"
        initialPartner={initialForwarder} linkToInvoice={false} disabled={disabled} required />}
  </>;
}
