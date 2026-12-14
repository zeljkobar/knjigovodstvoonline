import { IrmsError } from "./irms-client";

type XmlValue=string|number|Record<string,unknown>|XmlValue[];
const numericNames=new Set(["Ukupno-BrojLica","Ukupno-BrutoIznos","TeretOsiguraonika-Porez","TeretOsiguraonika-PIO","TeretOsiguraonika-RFZO","TeretOsiguraonika-ZZZ","TeretIsplatioca-PIO","TeretIsplatioca-RFZO","TeretIsplatioca-ZZZ","TeretIsplatioca-FondRada","Unos-OsnovID","Index","Unos-BrutoOsnov","Unos-TeretOsiguranikaPorez","Unos-TeretOsiguranikaPIO","Unos-TeretOsiguranikaRFZO","Unos-TeretOsiguranikaZZZ","Unos-TeretIsplatiocaPIO","Unos-TeretIsplatiocaRFZO","Unos-TeretIsplatiocaZZZ","Unos-TeretIsplatiocaFondRada","UkupanBrojZaposlenih","BrojZaposlenihInvalida","Osnovica","Stopa","Iznos"]);
const strings=new Set(["Unos-PIB","Unos-PrezimeIIme","Unos-Osnov","Unos-PeriodOd","Unos-PeriodDo"]);
const groups=new Set(["Ukupno","TeretOsiguraonika","TeretIsplatioca","PojedinacniObracun","Unos","DoprinosZbogNezaposljavanjaInvalida"]);
const fail=()=>{throw new IrmsError("IOPPD_XML_UNSUPPORTED");};
function decode(text:string){
 if(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(text))return fail();
 return text.replace(/&(#x[\da-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,(_,entity:string)=>{
  if(entity[0]==="#"){const code=entity[1]==="x"?parseInt(entity.slice(2),16):Number(entity.slice(1));if(!Number.isInteger(code)||code<32||code>0x10ffff||code>=0xd800&&code<=0xdfff)return fail();return String.fromCodePoint(code);}
  return ({amp:"&",lt:"<",gt:">",quot:'"',apos:"'"} as Record<string,string>)[entity];
 });
}
/** Restricted parser for the application's IOPPD XML. No DTDs, external entities or dynamic code. */
export function ioppdXmlValues(xml:string,expectedRoot="Izvjestaj"):Record<string,unknown>{
 if(typeof xml!=="string"||Buffer.byteLength(xml)>2*1024*1024||/<!/.test(xml)||!/^\w+$/.test(expectedRoot))return fail();
 const source=xml.replace(/^\uFEFF/,"").replace(/^\s*<\?xml\s[^?]*\?>/,"").trim();
 const tokens=source.match(/<[^>]+>|[^<]+/g)??[];let index=0,nodes=0;
 function parse(root=false,depth=0):{name:string;value:XmlValue}{
  if(depth>6||++nodes>100000)return fail();const token=tokens[index++]??"",start=token.match(/^<([A-Za-z][\w.-]*)(\s[^<>]*?)?\s*(\/?)>$/);if(!start)return fail();
  const name=start[1],attrs=(start[2]??"").trim();
  if(root?name!==expectedRoot:!groups.has(name)&&!numericNames.has(name)&&!strings.has(name))return fail();
  if(attrs&&(!root||attrs.replace(/xmlns(?::[\w-]+)?\s*=\s*(?:"[^"]*"|'[^']*')/g,"").trim()))return fail();
  if(start[3]){if(name==="PojedinacniObracun")return{name,value:{Unos:[]}};return fail();}
  const children:Record<string,unknown>={};let text="",hasChildren=false;
  while(index<tokens.length&&!tokens[index].startsWith("</")){
   if(tokens[index].startsWith("<")){hasChildren=true;const child=parse(false,depth+1);if(child.name==="Unos"){
    if(name!=="PojedinacniObracun")return fail();(children.Unos??=[] as XmlValue[]);(children.Unos as XmlValue[]).push(child.value);
   }else{if(Object.hasOwn(children,child.name))return fail();children[child.name]=child.value;}}
   else text+=tokens[index++];
  }
  if(tokens[index++]!==`</${name}>`)return fail();
  if(hasChildren||root||groups.has(name)){if(text.trim())return fail();if(name==="PojedinacniObracun")children.Unos??=[];return{name,value:children};}
  const decoded=decode(text.trim());
  if(numericNames.has(name)){if(!/^\d{1,12}(?:\.\d{1,4})?$/.test(decoded))return fail();return{name,value:Number(decoded)};}
  if(name==="Unos-PIB"&&!/^\d{13}$/.test(decoded))return fail();
  return{name,value:decoded};
 }
 const root=parse(true);if(index!==tokens.length)return fail();
 const value=root.value as Record<string,unknown>;
 for(const key of ["Ukupno","PojedinacniObracun","DoprinosZbogNezaposljavanjaInvalida"])if(!Object.hasOwn(value,key))return fail();
 return value;
}
export function assertIoppdDefinition(version:Record<string,unknown>,definition:Record<string,unknown>){
 const root=String(definition.xmlRoot??"");
 if(!/^IOPPD(?:v|_v)?\d/i.test(String(version.code??""))||!/^\w+$/.test(root)||root.length>80||Array.isArray(definition.calcRegistry)&&definition.calcRegistry.length)throw new IrmsError("IOPPD_VERSION_UNSUPPORTED");
 return root;
}
