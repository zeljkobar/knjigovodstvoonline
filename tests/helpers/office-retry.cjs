/* eslint-disable @typescript-eslint/no-require-imports -- Isolated, rollback-only fiscal API simulation. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

module.exports = async function checkRetry({tx,firm,ctx,options,unit,vat,draft,remote,fiscal,svc,actionLoad,
  proxy,user,year,salesActions,Redirect,ApiError,counts}) {
  const {renderToStaticMarkup}=require("react-dom/server");
  const {sourceLoader}=require("./source-loader.cjs");
  const load=sourceLoader({
    "@/lib/prisma":{prisma:proxy},
    "@/lib/auth":{getCurrentUser:async()=>user},
    "@/lib/permissions":{hasPermission:async()=>true},
    "@/lib/work-context":{readWorkContext:async()=>({firmaId:firm.id,poslovnaGodinaId:year.id})},
    "@/app/agencija/robno/_shared":{getInventoryContext:async()=>({allowed:true,firma:firm,user})},
    "@/components/InvoiceAdvancePanel":{InvoiceAdvancePanel:()=>null},
    "@/lib/direct-portal":{requireDirectPortalContext:async()=>({user,year,firma:firm,
      readiness:{blocksChanges:false},permissionKeys:new Set(["fiskalizacija:post"])})}
  });
  async function render(id,token) {
    for(const path of ["agencija/robno/izlazne-fakture","portal/fakture"]) {
      const page=load("src/app/"+path+"/[id]/page.tsx").default;
      const html=renderToStaticMarkup(await page({params:Promise.resolve({id}),searchParams:Promise.resolve({razmjena:token})}));
      if (!token) {
        assert.ok(html.includes("Provjeri status"),path);
        assert.ok(!html.includes("Ponovi fiskalizaciju")&&!html.includes("Obriši nacrt"),path);
      } else {
        assert.ok(html.includes("Ponovi fiskalizaciju")&&html.includes(token)&&html.includes('name="confirm_retry"'),path);
      }
    }
  }
  const service = await tx.artikal.create({data:{agencija_id:ctx.agencijaId,firma_id:firm.id,sifra:"QA",
    naziv:"Test",jedinica_mjere_id:unit.id,pdv_stopa_id:vat.id,usluga:true,prati_zalihe:false}});
  const read = id => tx.fiskalniIzlazniRacun.findUniqueOrThrow({where:{id}});
  const {fiscalRetryState} = actionLoad("src/lib/fiscal-retry.ts");
  const original = fiscal.fiscalizeInvoice;
  let calls=0, checks=0, exchange=randomUUID(), mode="tls";
  fiscal.fiscalizeInvoice = async (id,confirmation,actor,token) => {
    calls++;
    const data=remote.get(id);
    if (!token) {
      assert.equal(data.status,"ReadyForFiscalization");
      data.status="FiscalizationPending";
      data.iic=id.replaceAll("-","").toUpperCase();
      throw new ApiError("INTERNAL_SERVER_ERROR","Simulated TLS EOF");
    }
    assert.equal(token,exchange);
    assert.equal(confirmation,"FISCALIZE_TEST:"+id);
    return original(id);
  };
  fiscal.checkFiscalization = async id => {
    checks++;
    const data=remote.get(id);
    if (mode==="archive") Object.assign(data,{status:"Fiscalized",jikr:randomUUID(),qrCodeData:"https://local.invalid/qr"});
    return {data:{invoiceId:id,iic:data.iic,status:data.status,retryExchangeId:mode==="tls"?exchange:null}};
  };
  async function form(id,op,token) {
    const f=new FormData();
    for(const [k,v] of Object.entries({firma_id:firm.id,faktura_id:id,reviewed:"yes",confirmation:"CONFIRM_TEST",
      expected_updated_at:(await read(id)).updated_at.toISOString(),fiscal_operation:op})) f.set(k,v);
    if(token){f.set("retry_exchange_id",token);f.set("confirm_retry","yes");}
    return f;
  }
  const submit = (formData,context=ctx)=>svc.fiscalizeOutgoingInvoiceDocument({context,formData,options});
  const create = async () => {
    const id=await draft(false,1,null,"2026-10-14",service.id);
    const result=await submit(await form(id,"first"));
    assert.equal(result.errorCode,"INTERNAL_SERVER_ERROR");
    assert.equal((await read(id)).fiscal_status,"FiscalizationPending");
    return id;
  };
  const id=await create(), initial=await read(id);
  await tx.fiskalniIzlazniRacun.update({where:{id},data:{fiscal_status:"FiscalizationFailed"}});
  assert.equal(fiscalRetryState(await read(id)).review,true);
  await render(id);
  const reviewForm=await form(id,"check");
  await assert.rejects(submit(reviewForm,{...ctx,firmaId:randomUUID()}));
  assert.equal(checks,0);
  await assert.rejects(salesActions.fiscalizeOutgoingInvoice(reviewForm),e=>e instanceof Redirect&&e.url.endsWith("razmjena="+exchange));
  await render(id,exchange);
  const prepared=await read(id);
  assert.equal(fiscalRetryState(prepared,exchange).retryId,exchange);
  assert.equal(calls,1);
  const no=await form(id,"retry",exchange);
  no.delete("confirm_retry");
  await assert.rejects(submit(no),e=>e.code==="potvrda");
  const stale=await form(id,"retry",exchange);
  stale.set("expected_updated_at","2024-01-01T00:00:00.000Z");
  await assert.rejects(submit(stale),e=>e.code==="stale_potvrda");
  const old=exchange;
  exchange=randomUUID();
  assert.equal((await submit(await form(id,"retry",old))).errorCode,"FISCAL_RETRY_STALE");
  assert.equal(calls,1);
  assert.equal((await submit(await form(id,"check"))).retryExchangeId,exchange);
  const confirmed=await form(id,"retry",exchange);
  await assert.rejects(salesActions.fiscalizeOutgoingInvoice(confirmed),e=>e instanceof Redirect&&e.url.includes("zavrsena"));
  const result=await read(id);
  assert.equal(result.fiscal_status,"Fiscalized");
  assert.ok(result.jikr && result.nalog_id);
  assert.equal(result.iic,prepared.iic);
  assert.equal(result.fiscal_api_invoice_id,initial.fiscal_api_invoice_id);
  assert.equal(result.idempotency_key,initial.idempotency_key);
  assert.equal(result.issued_at.getTime(),initial.issued_at.getTime());
  await assert.rejects(salesActions.fiscalizeOutgoingInvoice(confirmed),e=>e instanceof Redirect);
  assert.equal((await read(id)).nalog_id,result.nalog_id);
  assert.equal(await tx.salesDocumentPayment.count({where:{fiskalni_izlazni_racun_id:id}}),1);
  assert.deepEqual(counts(),[1,1]);
  assert.equal(calls,2);
  console.log("PASS legacy HTTP 500, permissions, explicit confirmation, stale form, exchange rotation, one invoice, payment and journal");
  const second=await create();
  mode="unknown";
  assert.equal((await submit(await form(second,"check"))).errorCode,"FISCALIZATION_OUTCOME_UNKNOWN");
  const other=remote.get((await read(second)).fiscal_api_invoice_id);
  const company=other.companyId;
  other.companyId=randomUUID();
  assert.equal((await submit(await form(second,"check"))).errorCode,"FISCAL_IDENTITY_MISMATCH");
  other.companyId=company;
  other.totalGrossAmount++;
  assert.equal((await submit(await form(second,"check"))).errorCode,"FISCAL_IDENTITY_MISMATCH");
  other.totalGrossAmount--;
  mode="archive";
  assert.equal((await submit(await form(second,"check"))).status,"fiscalized");
  assert.equal((await read(second)).jikr,other.jikr);
  assert.deepEqual(counts(),[2,1]);
  assert.equal(calls,3);
  const third=await create();
  const pending=remote.get((await read(third)).fiscal_api_invoice_id);
  pending.status="ReadyForFiscalization";
  pending.iic=null;
  assert.equal((await submit(await form(third,"check"))).errorCode,"FISCAL_READY_TO_SUBMIT");
  assert.equal(calls,4,"A check must not send even a ready invoice");
  fiscal.fiscalizeInvoice=async()=>{
    const error=new ApiError("VALIDATION_ERROR","Test validation"); error.status=400; throw error;
  };
  assert.equal((await submit(await form(third,"first"))).errorCode,"VALIDATION_ERROR");
  assert.equal((await read(third)).fiscal_status,"FiscalizationFailed");
  console.log("PASS portal unknown outcome, mismatched company and amount, recovery from archive without submission");
};
