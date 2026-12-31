// Synthetic OFFICE invoice. Net unit price on the invoice, gross unit price in the fiscal API.
exports.officePdfFixture = function officePdfFixture(count = 1) {
  const date = new Date("2026-12-30T00:00:00Z");
  const issuer = { naziv: "PRIMJER DOO", pib: "00000001", pdvBroj: "ME00000001", adresa: "Ulica primjera 4", grad: "Bar",
    drzava: "Crna Gora", banka: "Demo banka", ziroRacun: "000-00000-00", email: "info@example.test" };
  const buyer = { naziv: "PROBNI KUPAC", pib: "00000002", grad: "Bar", drzava: "Crna Gora", email: "kupac@example.test" };
  const local = {
    id: "local", sales_channel: "OFFICE", firma_id: "firm", agencija_id: "agency", poslovna_godina_id: "year",
    status: "WAITING_KIF", fiscal_status: "Fiscalized", document_type: "INVOICE", vrsta_racuna: "NORMAL",
    fiscal_environment: "Production", fiscal_api_invoice_id: "remote", interni_broj: "IF-2026-0018",
    broj_racuna: "demo12345/18/2026/kasa12345", official_invoice_number: "demo12345/18/2026/kasa12345",
    iic: "0123456789ABCDEF0123456789ABCDEF", jikr: "00000000-0000-4000-8000-000000000018",
    qr_code_data: "https://example.test/verify?iic=DEMO&tin=00000001&crtd=2026-12-30T12:00:00&ord=18&bu=demo12345&cr=kasa12345&sw=demo&prc=3267.00",
    firma: { bankovni_racuni: [], fiscalCompanyLink: { fiscal_api_company_id: "company" } }, kupac: buyer,
    issuer_snapshot: issuer, buyer_snapshot: buyer, datum_racuna: date, datum_prometa: date, datum_valute: new Date("2027-01-06Z"),
    nacin_placanja: "BANK_TRANSFER", ukupno_osnovica: 2700 * count, ukupno_rabat: 0, iznos_avansa: 0,
    ukupno_izlazni_pdv: 567 * count, ukupno_sa_pdv: 3267 * count, poreske_stavke: [],
    stavke: Array.from({ length: count }, (_, i) => ({
      id: String(i), redni_broj: i + 1, naziv_artikla: "Računovodstvene usluge za 2026", sifra_artikla: "000003", jedinica_mjere: "kom",
      kolicina: 9, jedinicna_cijena_bez_pdv: 300, rabat_procenat: 0, pdv_stopa_sifra: "21", pdv_stopa_procenat: 21,
      osnovica: 2700, pdv_iznos: 567, ukupno_sa_pdv: 3267
    }))
  };
  const remote = {
    id: "remote", companyId: "company", environment: "Production", currency: "EUR", invoiceType: "Normal", status: "Fiscalized",
    officialInvoiceNumber: local.official_invoice_number, iic: local.iic, jikr: local.jikr, qrCodeData: local.qr_code_data,
    issueDateTime: "2026-12-30T12:00Z", buyer: { name: buyer.naziv, identificationNumber: buyer.pib, town: buyer.grad },
    items: local.stavke.map(line => ({ name: line.naziv_artikla, itemCode: line.sifra_artikla, quantity: 9, unitOfMeasure: "kom",
      unitPrice: 363, vatRate: 21, discountAmount: 0, netAmount: 2700, vatAmount: 567, grossAmount: 3267 })),
    payments: [{ paymentType: "BankAccount", amount: local.ukupno_sa_pdv }],
    totalNetAmount: local.ukupno_osnovica, totalVatAmount: local.ukupno_izlazni_pdv, totalGrossAmount: local.ukupno_sa_pdv
  };
  return { local, remote };
};
