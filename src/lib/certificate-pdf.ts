import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {PDFDocument, rgb, StandardFonts} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type {Certificate} from './awards';

const asset = (name:string) => join(process.cwd(),'resources','certificate',name);

let characters:Promise<Set<number>>|undefined;
export async function nameFitsCertificate(name:string){
 const available=await (characters??=readFile(asset('InstrumentSerif-Italic.ttf')).then(bytes=>{
  return new Set(fontkit.create(bytes).characterSet);
 }));
 return [...name].every(letter=>available.has(letter.codePointAt(0)!));
}

export async function certificatePdf(certificate:Certificate) {
 const [background,fontBytes]=await Promise.all([
  readFile(asset(certificate.signed?'signed.png':'unsigned.png')),
  readFile(asset('InstrumentSerif-Italic.ttf'))
 ]);
 const pdf=await PDFDocument.create();
 pdf.registerFontkit(fontkit);
 const nameFont=await pdf.embedFont(fontBytes,{subset:true});
 const textFont=await pdf.embedFont(StandardFonts.Helvetica);
 const page=pdf.addPage([841.89,595.28]);
 const scale=page.getWidth()/1536;
 const inset=(page.getHeight()-1024*scale)/2;
 const image=await pdf.embedPng(background);
 const green=rgb(.015,.24,.052);
 const top=(px:number)=>page.getHeight()-inset-px*scale;
 page.drawImage(image,{x:0,y:inset,width:page.getWidth(),height:1024*scale});
 const name=certificate.name;
 let size=36;
 const maxWidth=980*scale;
 while(size>22&&nameFont.widthOfTextAtSize(name,size)>maxWidth)size--;
 let lines=[name];
 if(nameFont.widthOfTextAtSize(name,size)>maxWidth&&name.includes(' ')){
  const words=name.split(' ');
  const middle=words.reduce((best,_,i)=>i&&Math.abs(words.slice(0,i).join(' ').length-name.length/2)<Math.abs(words.slice(0,best).join(' ').length-name.length/2)?i:best,1);
  lines=[words.slice(0,middle).join(' '),words.slice(middle).join(' ')];
 }
 const maxText=Math.max(...lines.map(line=>nameFont.widthOfTextAtSize(line,size)));
 size*=Math.min(1,maxWidth/maxText);
 for(const [index,line] of lines.entries()){
  const width=nameFont.widthOfTextAtSize(line,size);
  page.drawText(line,{x:(page.getWidth()-width)/2,y:top(lines.length===1?468:441+index*44),size,font:nameFont,color:green});
 }
 const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Fortaleza'}).format(new Date(certificate.created_at));
 page.drawText(date,{x:768*scale,y:top(934),size:13,font:textFont,color:green});
 const centered=(value:string,y:number,n:number)=>page.drawText(value,{x:(page.getWidth()-textFont.widthOfTextAtSize(value,n))/2,y:top(y),size:n,font:textFont,color:green});
 if(!certificate.signed)centered('Versão demonstrativa · assinaturas gráficas pendentes',759,12);
 if(certificate.edition==='2026-virtual')centered('Participação demonstrativa na máquina virtual ECOPOINT',672,11);
 centered('Código de emissão '+certificate.id,973,8);
 pdf.setTitle('Certificado de participação sustentável – ECOPOINT');
 pdf.setProducer('ECOPOINT');
 return pdf.save();
}
