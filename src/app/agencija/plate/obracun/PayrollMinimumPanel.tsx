import { savePayrollMinimumInput } from "../actions";
import { money } from "@/lib/payroll";
import { minimumInput } from "@/lib/payroll-minimum";
import type { payrollMinimumControls } from "@/lib/payroll-minimum-control";

type Controls = Awaited<ReturnType<typeof payrollMinimumControls>>;
export function PayrollMinimumPanel({ controls, calculationId, editable }: {controls: Controls; calculationId: string; editable: boolean}) {
  if (!controls.length) return null;
  return <section className="embedded-panel payroll-controls-panel">
    <h4>Kontrola minimalne neto zarade — Euro model</h4>
    <p>Nivo pripada radnom mjestu. Relevantni neto se poredi prije administrativnih obustava.
      Standardna kontrola sabira osnovnu zaradu 001 i ranije proknjižene isplate za isti mjesec;
      dodaci po drugim šiframa se ne uključuju automatski. Ako treba izdvojiti dio osnovne zarade
      (npr. prema potvrđenom sastavu primanja), unesite manji relevantni neto i navedite osnov.
      Potvrdite sastav i primjenjivi osnov.
      Obrada uz doplatu dodaje razliku na posljednju stavku 001 svim radnicima s potvrđenim manjkom. Naknade i ručno izdvojeni neto traže ručnu korekciju. Obična obrada računa iznova bez doplate.</p>
    <p><a href="/agencija/plate/ugovori/radna-mjesta">Dopuni zahtijevani nivo radnog mjesta</a></p>
    <div className="table-wrapper"><table className="data-table"><thead><tr>
      <th>Radnik</th><th>Nivo / zaštićeni nivo</th><th>Relevantni neto</th><th>Minimum</th><th>Razlika</th><th>Za isplatu poslije obustava</th><th>Kontrola</th>
    </tr></thead><tbody>{controls.map(({workerId,name,result})=><tr key={workerId}>
      <td>{name}</td><td>{result.level ?? "Nedostaje"} / {result.protectedLevel ?? "—"}</td>
      <td>{money(result.relevantNetCents)}</td><td>{result.minimumCents === null ? "—" : money(result.minimumCents)}</td>
      <td>{result.shortfallCents === null ? "—" : money(result.shortfallCents)}</td><td>{money(result.payoutCents)}</td>
      <td>{result.status === "OK" ? "U redu" : result.issues.join(" ")}</td>
    </tr>)}</tbody></table></div>
    {editable ? controls.map(control=>{
      const input=minimumInput(control.input);
      return <details key={control.workerId} className="settings-card"><summary>Osnov kontrole: {control.name}</summary>
        <form action={savePayrollMinimumInput} className="admin-form">
          <input type="hidden" name="obracun_id" value={calculationId}/>
          <input type="hidden" name="obracun_radnik_id" value={control.workerId}/>
          <input type="hidden" name="minimalac_verzija" value={control.version}/>
          <label><span>Vrsta rada/naknade</span><select name="minimalac_vrsta" defaultValue={input.kind ?? "STANDARD"}>
            <option value="STANDARD">Standardni rad</option><option value="EKVIVALENT_PUNOG">Vrijeme izjednačeno sa punim</option><option value="NAKNADA">Naknada (uključujući porodiljsko/roditeljsko)</option>
          </select></label>
          <label><span>Zaštita u 2027. za zaposlenje 31.08.2026. kod istog poslodavca</span>
            <select name="minimalac_zastita" defaultValue={input.protection ?? ""} required><option value="">Potrebna provjera</option><option value="DA">Primjenjuje se, uključujući ponovno zaposlenje na istim poslovima</option><option value="NE">Ne primjenjuje se — navesti razlog</option></select></label>
          <label><span>Zaštićeni nivo iz sistematizacije/ugovora na dan 31.08.2026.</span>
            <select name="minimalac_istorijski_nivo" defaultValue={input.historicalLevel ?? ""}><option value="">Nije primjenjivo</option>{[1,2,3,4,5,6,7,8].map(level=><option value={level} key={level}>{level}</option>)}</select></label>
          <label className="single-checkbox"><input type="checkbox" name="minimalac_isti_poslovi" defaultChecked={input.sameWork ?? false}/><span>Potvrđujem iste ili pretežno iste poslove, i nakon promjene naziva/ponovnog zaposlenja.</span></label>
          <label className="single-checkbox"><input type="checkbox" name="minimalac_srazmjera" defaultChecked={input.proportionalConfirmed ?? false}/><span>Potvrđen je osnov srazmjere za nepuno vrijeme/dio mjeseca ili poseban osnov naknade.</span></label>
          <label><span>Relevantni neto (€): opciono izdvajanje za standardni rad, obavezno za naknadu</span><input name="minimalac_neto" inputMode="decimal" defaultValue={input.relevantNetCents == null ? "" : (input.relevantNetCents/100).toFixed(2)}/></label>
          <label><span>Samo za naknadu: potvrđeni minimum naknade (€)</span><input name="minimalac_naknada_minimum" inputMode="decimal" defaultValue={input.benefitMinimumCents == null ? "" : (input.benefitMinimumCents/100).toFixed(2)}/></label>
          <label className="form-wide"><span>Osnov i dokaz (ugovor/sistematizacija, zaštita, sastav neta, naknada/refundacija)</span><textarea name="minimalac_osnov" maxLength={2000} required defaultValue={input.evidence ?? ""}/></label>
          <label className="single-checkbox form-wide"><input name="minimalac_potvrda" type="checkbox" required/><span>Potvrđujem podatke i sastav relevantnog neta. Čuvanje zahtijeva ponovni obračun.</span></label>
          <button>Sačuvaj osnov kontrole</button>
        </form>
      </details>;
    }) : null}
  </section>;
}
