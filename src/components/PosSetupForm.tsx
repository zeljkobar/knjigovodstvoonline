"use client";
import { AdminCode } from "@/components/account-security/AdminCode";
import { useState } from "react";
type Register={id:string;sifra:string;naziv:string;version:string;unitId:string;deviceId:string;operatorId:string};
export function PosSetupForm({firmaId,version,registers,defaultRegisterId,units,devices,operators,action}:{firmaId:string;version:string;registers:Register[];defaultRegisterId:string;units:{id:string;name:string;code:string}[];devices:{id:string;businessUnitId:string;internalCode:string;tcrCode?:string|null}[];operators:{id:string;operatorCode:string;firstName?:string|null;lastName?:string|null}[];action:(form:FormData)=>Promise<void>}) {
  const initial=registers.find(r=>r.id===defaultRegisterId)??registers[0];
  const [registerId,setRegisterId]=useState(initial?.id??"");const [unitId,setUnitId]=useState(initial?.unitId??"");const [deviceId,setDeviceId]=useState(initial?.deviceId??"");const [operatorId,setOperatorId]=useState(initial?.operatorId??"");
  const selected=registers.find(r=>r.id===registerId);
  let number = 1;
  while (registers.some(r => r.sifra.toUpperCase() === "KASA-" + number)) number++;
  const valid=units.some(x=>x.id===unitId)&&devices.some(x=>x.id===deviceId&&x.businessUnitId===unitId)&&operators.some(x=>x.id===operatorId);
  return <section className="admin-panel"><h3>Povezivanje POS kase</h3><form action={action} className="admin-form"><input type="hidden" name="firma_id" value={firmaId}/><input type="hidden" name="version" value={version}/><input type="hidden" name="enabled" value="true"/><input type="hidden" name="register_version" value={selected?.version??"new"}/>
    <label><span>Lokalna POS kasa</span><select name="register_id" value={registerId} onChange={e=>{const r=registers.find(x=>x.id===e.target.value);setRegisterId(e.target.value);setUnitId(r?.unitId??"");setDeviceId(r?.deviceId??"");setOperatorId(r?.operatorId??"");}}><option value="">+ Nova kasa</option>{registers.map(r=><option key={r.id} value={r.id}>{r.sifra} · {r.naziv}</option>)}</select></label>
    <label><span>Šifra kase u firmi</span><input key={"code"+registerId} name="code" maxLength={40} required readOnly={!!selected} defaultValue={selected?.sifra??"KASA-"+number}/></label>
    <label><span>Naziv kase</span><input key={"name"+registerId} name="name" required maxLength={100} defaultValue={selected?.naziv??"Kasa "+number}/></label>
    <label><span>Podrazumijevana za prodaju</span><input key={"default"+registerId} type="checkbox" name="default" defaultChecked={!defaultRegisterId || registerId===defaultRegisterId}/></label>
    <label><span>Fiskalna poslovna jedinica</span><select name="unit_id" required value={unitId} onChange={e=>{setUnitId(e.target.value);setDeviceId("");}}><option value="">Izaberite jedinicu</option>{units.map(x=><option key={x.id} value={x.id}>{x.name} · {x.code}</option>)}</select></label>
    <label><span>ENU uređaj izabrane jedinice</span><select name="device_id" required value={deviceId} onChange={e=>setDeviceId(e.target.value)}><option value="">Izaberite ENU</option>{devices.filter(x=>x.businessUnitId===unitId).map(x=><option key={x.id} value={x.id}>{x.internalCode} · {x.tcrCode??"bez fiskalnog koda"}</option>)}</select></label>
    <label><span>Fiskalni operater</span><select name="operator_id" required value={operatorId} onChange={e=>setOperatorId(e.target.value)}><option value="">Izaberite operatera</option>{operators.map(x=><option key={x.id} value={x.id}>{x.operatorCode} · {[x.firstName,x.lastName].filter(Boolean).join(" ")}</option>)}</select></label><div><AdminCode /><button type="submit" className="primary-button" disabled={!valid}>Sačuvaj i uključi POS</button></div></form><p>Biraju se samo aktivni fiskalni resursi ove firme. Ako nedostaju jedinica, njen ENU ili operater, dopunite fiskalno podešavanje firme.</p></section>;
}
