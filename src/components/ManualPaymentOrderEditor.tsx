import type { Virman } from "@prisma/client";
import { ManualPaymentOrderForm } from "./ManualPaymentOrderForm";
import {
  manualPaymentOrderAmountInput,
  manualPaymentOrderStatuses
} from "@/lib/manual-payment-orders";
import { dateInputValue } from "@/lib/payroll";

type InitialOrder = Pick<
  Virman,
  | "id"
  | "status"
  | "naziv_sablona"
  | "nalogodavac_naziv"
  | "nalogodavac_mjesto"
  | "nalogodavac_racun"
  | "svrha_placanja"
  | "primalac_naziv"
  | "primalac_mjesto"
  | "primalac_racun"
  | "iznos"
  | "sifra_placanja"
  | "model_zaduzenja"
  | "poziv_na_broj_zaduzenja"
  | "model_odobrenja"
  | "poziv_na_broj_odobrenja"
  | "datum_valute"
>;

export function ManualPaymentOrderEditor({
  initialOrder,
  canCreate,
  canUpdate,
  canExport,
  locked
}: {
  initialOrder: InitialOrder;
  canCreate: boolean;
  canUpdate: boolean;
  canExport: boolean;
  locked: boolean;
}) {
  const isNew = !initialOrder.id;
  const isTemplate = initialOrder.status === manualPaymentOrderStatuses.template;
  const canEditCurrent = isNew ? canCreate : canUpdate;
  const canSaveDraft = !locked && (isTemplate ? canCreate : canEditCurrent);
  const canSaveTemplate = isTemplate ? canUpdate : canCreate;
  const canPreparePrint = canExport && canSaveDraft;
  const disabled = !(canEditCurrent || canCreate || (isTemplate && canUpdate));

  return (
    <section className="admin-panel manual-payment-order-editor">
      <div className="panel-header manual-payment-order-editor-header">
        <div>
          <h3>{isTemplate ? "Šablon virmana" : isNew ? "Novi virman" : "Nacrt virmana"}</h3>
          <span>Podatke možete korigovati prije čuvanja i štampe.</span>
        </div>
      </div>

      <ManualPaymentOrderForm>
        {initialOrder.id ? <input name="id" type="hidden" value={initialOrder.id} /> : null}

        <div className="manual-payment-order-tools">
          <label className="manual-payment-order-template-name">
            <span>Naziv šablona</span>
            <input
              defaultValue={initialOrder.naziv_sablona ?? ""}
              disabled={!canSaveTemplate}
              name="naziv_sablona"
              placeholder="npr. Mjesečna članarina"
            />
          </label>
          {!disabled && (
            <small className="manual-payment-order-shortcuts">
              <span>
                <span><kbd>Enter</kbd> sljedeće polje</span>
                <span><kbd>Shift + Enter</kbd> novi red u svrsi plaćanja</span>
              </span>
              {(canSaveDraft || canSaveTemplate) && (
                <span>
                  {canSaveDraft && <span><kbd>F8</kbd> {isTemplate ? "napravi nacrt" : "sačuvaj nacrt"}</span>}
                  {canPreparePrint && <span><kbd>F9</kbd> sačuvaj i pripremi štampu</span>}
                  {canSaveTemplate && <span><kbd>F10</kbd> {isTemplate ? "sačuvaj izmjene šablona" : "sačuvaj šablon"}</span>}
                </span>
              )}
            </small>
          )}
        </div>

        <div className="payroll-payment-order-form">
          <div className="payroll-payment-order-form-title">KREDITNI NALOG</div>

          <div className="payroll-payment-order-form-group payroll-payment-order-form-payer">
            <label>
              <input defaultValue={initialOrder.nalogodavac_naziv} disabled={disabled} name="nalogodavac_naziv" />
              <span>Nalogodavac — naziv</span>
            </label>
            <label>
              <input defaultValue={initialOrder.nalogodavac_mjesto ?? ""} disabled={disabled} name="nalogodavac_mjesto" />
              <span>Nalogodavac — mjesto</span>
            </label>
          </div>

          <label className="payroll-payment-order-form-payer-account">
            <input defaultValue={initialOrder.nalogodavac_racun ?? ""} disabled={disabled} name="nalogodavac_racun" />
            <span>Broj računa nalogodavca</span>
          </label>

          <label className="payroll-payment-order-form-purpose">
            <textarea defaultValue={initialOrder.svrha_placanja} disabled={disabled} name="svrha_placanja" rows={3}
              title="Enter za sljedeće polje · Shift + Enter za novi red" />
            <span>Svrha plaćanja</span>
          </label>

          <div className="payroll-payment-order-form-row payroll-payment-order-form-debit">
            <label>
              <input defaultValue={initialOrder.model_zaduzenja ?? ""} disabled={disabled} name="model_zaduzenja" />
              <span>Model</span>
            </label>
            <label>
              <input defaultValue={initialOrder.poziv_na_broj_zaduzenja ?? ""} disabled={disabled} name="poziv_na_broj_zaduzenja" />
              <span>Poziv na broj zaduženja</span>
            </label>
          </div>

          <div className="payroll-payment-order-form-row payroll-payment-order-form-amount">
            <label>
              <input defaultValue={manualPaymentOrderAmountInput(initialOrder.iznos)} disabled={disabled} inputMode="decimal" min="0" name="iznos" step="0.01" type="number" />
              <span>Iznos (EUR)</span>
            </label>
            <label>
              <input defaultValue={initialOrder.sifra_placanja ?? ""} disabled={disabled} name="sifra_placanja" />
              <span>Šifra transakcije</span>
            </label>
          </div>

          <div className="payroll-payment-order-form-group payroll-payment-order-form-recipient">
            <label>
              <input defaultValue={initialOrder.primalac_naziv} disabled={disabled} name="primalac_naziv" />
              <span>Primalac — naziv</span>
            </label>
            <label>
              <input defaultValue={initialOrder.primalac_mjesto ?? ""} disabled={disabled} name="primalac_mjesto" />
              <span>Primalac — mjesto</span>
            </label>
          </div>

          <label className="payroll-payment-order-form-recipient-account">
            <input defaultValue={initialOrder.primalac_racun ?? ""} disabled={disabled} name="primalac_racun" />
            <span>Broj računa primaoca</span>
          </label>

          <div className="payroll-payment-order-form-row payroll-payment-order-form-credit">
            <label>
              <input defaultValue={initialOrder.model_odobrenja ?? ""} disabled={disabled} name="model_odobrenja" />
              <span>Model</span>
            </label>
            <label>
              <input defaultValue={initialOrder.poziv_na_broj_odobrenja ?? ""} disabled={disabled} name="poziv_na_broj_odobrenja" />
              <span>Poziv na broj odobrenja</span>
            </label>
          </div>

          <label className="payroll-payment-order-form-date">
            <input defaultValue={dateInputValue(initialOrder.datum_valute)} disabled={disabled} name="datum_valute" type="date" />
            <span>Datum valute</span>
          </label>
        </div>

        {locked && !isTemplate ? (
          <p className="admin-message">Poslovna godina je zaključana. Virman se može samo pregledati.</p>
        ) : null}

        <div className="accounting-ui button-row manual-payment-order-actions">
          {canSaveDraft ? (
            <button className="secondary-button" name="intent" type="submit" value="draft" aria-keyshortcuts="F8">
              {isTemplate ? "Napravi nacrt iz šablona" : "Sačuvaj nacrt"}
            </button>
          ) : null}
          {canSaveTemplate ? (
            <button className="secondary-button" name="intent" type="submit" value="template" aria-keyshortcuts="F10">
              {isTemplate ? "Sačuvaj izmjene šablona" : "Sačuvaj kao šablon"}
            </button>
          ) : null}
          {canPreparePrint ? (
            <button className="primary-button" name="intent" type="submit" value="print" aria-keyshortcuts="F9">
              Sačuvaj i pripremi štampu
            </button>
          ) : null}
        </div>
      </ManualPaymentOrderForm>
    </section>
  );
}
