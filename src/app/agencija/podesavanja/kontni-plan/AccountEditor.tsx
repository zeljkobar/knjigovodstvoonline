"use client";

import type { Konto } from "@prisma/client";
import { updateGlobalAccount } from "../../actions";
import { EditDialog } from "../EditDialog";

type Account = Pick<Konto, "id" | "sifra" | "naziv" | "tip_konta" | "sinteticki_konto" |
  "normalni_saldo" | "analitika_obavezna" | "koristi_radnu_jedinicu">;

export function AccountEditor({ account, query }: { account: Account; query: string }) {
  return (
    <EditDialog title={`Izmijeni konto ${account.sifra}`}>
      <form className="global-account-edit-form" action={updateGlobalAccount}>
        <input name="konto_id" type="hidden" value={account.id} />
        <input name="q" type="hidden" value={query} />
        <label>
          <span>Naziv</span>
          <input name="naziv" defaultValue={account.naziv} required />
        </label>
        <label>
          <span>Tip</span>
          <select name="tip_konta" defaultValue={account.tip_konta}>
            <option value="analiticko">Analitičko</option>
            <option value="sinteticko">Sintetičko</option>
          </select>
        </label>
        <label>
          <span>Roditelj</span>
          <input
            name="sinteticki_konto"
            defaultValue={account.sinteticki_konto ?? ""}
          />
        </label>
        <label>
          <span>Saldo</span>
          <select name="normalni_saldo" defaultValue={account.normalni_saldo ?? ""}>
            <option value="">-</option>
            <option value="D">Duguje</option>
            <option value="P">Potražuje</option>
          </select>
        </label>
        <label className="single-checkbox">
          <input
            name="analitika_obavezna"
            type="checkbox"
            defaultChecked={account.analitika_obavezna}
          />
          <span>Analitika</span>
        </label>
        <label className="single-checkbox">
          <input
            name="koristi_radnu_jedinicu"
            type="checkbox"
            defaultChecked={account.koristi_radnu_jedinicu}
          />
          <span>RJ</span>
        </label>
        <button className="table-button" type="submit">
          Sačuvaj
        </button>
      </form>
    </EditDialog>
  );
}
