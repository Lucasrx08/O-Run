import blank from '../assets/cartes3/cartons.pdf?url';
import key from '../assets/cartes3/corrige.pdf?url';
import punches from '../assets/cartes3/balises.pdf?url';
import photos from '../assets/cartes3/terrain.pdf?url';

const fourDocs=import.meta.glob<string>('../assets/cartes4/{IMG_*,Fiche*,Carton*}',{eager:true,query:'?url',import:'default'});

import terrain6 from '../assets/cartes6/terrain.pdf?url';
import blank6 from '../assets/cartes6/cartons.pdf?url';
import key6 from '../assets/cartes6/corrige.pdf?url';

export function CardDocuments({model}:{model?:string}){
 const n=model==='cards-3'?3:model==='cards-4'?4:model==='cards-6'?6:0;
 if(!n)return null;
 if(n===4)return <details><summary>Documents · Cartes 4 balises</summary><ul>{Object.entries(fourDocs).sort(([a],[b])=>a.localeCompare(b)).map(([path,url])=>{const filename=path.split('/').pop()!;return <li key={path}><a href={url} download={filename}>{filename}</a></li>;})}</ul></details>;
 const docs=n===3?[[blank,'Cartons vierges à imprimer'],[key,'Corrigé des 12 cartes'],[punches,'Poinçons des balises 31 à 72'],[photos,'Les 12 cartons poinçonnés sur le terrain']]:[[blank6,'Cartons vierges à imprimer'],[key6,'Fiche de correction des cartes']];
 if(n===6)docs.push([terrain6,'Les 6 cartons poinçonnés sur le terrain']);
 return <details><summary>Documents · Cartes {n} balises</summary><ul>{docs.map(([url,label])=><li key={url}><a href={url} download>{label} (PDF)</a></li>)}</ul></details>;
}
