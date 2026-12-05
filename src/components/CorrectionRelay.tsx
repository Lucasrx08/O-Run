import {useState} from 'react';
import {useStore} from '../store';
import {uid,type Session} from '../domain/types';
import {createSessionPack,validateSessionPack,type SessionPack} from '../domain/offline';
import {canScanCourse,referenceForCourse} from '../domain/correctionModels';
import {findPunchGrid} from '../domain/punchScan';
import {readCartonHeader} from '../domain/cartonIdentity';
import {correctionPrepFrames,correctionResultFrames,decodePreparationQR,readCorrectionResults,type CartonScore} from '../services/qrTransfer';
import {QRShowDialog,QRScanDialog} from './QRTransfer';
import {Dialog} from './ui';
import {PunchScanner} from './PunchScanner';

export function CorrectionExchange({session}:{session:Session}){
 const s=useStore(),[frames,setFrames]=useState<string[]>(),[reading,setReading]=useState(false);
 const pack=()=>{
  const key=session.deviceKey||s.offline?.transferKey;
  if(!key)throw Error('Enregistre d’abord la configuration des appareils.');
  return createSessionPack(s.data,session.id,'A',session.studentIds,key);
 };
 async function merge(raw:string){
  const rows=await readCorrectionResults(raw,pack());
  let added=0,duplicates=0;const conflicts:string[]=[];
  const existing=new Map<string,number>();
  for(const run of s.data.runs.filter(r=>r.sessionId===session.id&&r.errors!==null))existing.set(JSON.stringify([run.studentId,run.courseId]),run.errors!);
  for(const c of s.data.offlineCorrections||[])if(c.sessionId===session.id&&c.attempt===1)existing.set(JSON.stringify([c.studentId,c.courseId]),c.errors);
  for(const [studentId,courseId,errors] of rows){
   const key=JSON.stringify([studentId,courseId]),old=existing.get(key);
   if(old===errors){duplicates++;continue;}
   if(old!==undefined){conflicts.push([s.data.students.find(p=>p.id===studentId)?.firstName,s.data.courses.find(c=>c.id===courseId)?.name].join(' · '));continue;}
   if(!await s.command({kind:'offlineCorrect',id:uid(),at:Date.now(),sessionId:session.id,studentId,courseId,attempt:1,errors}))throw Error('Import interrompu. Scanne à nouveau ce QR pour le terminer.');
   existing.set(key,errors);added++;
  }
  setReport([added+' carton(s) ajouté(s)',duplicates+' déjà reçu(s)',...(conflicts.length?['Scores différents à vérifier en correction manuelle (score du Mac conservé) : '+conflicts.join(', ')]:[])].join(' · '));
 }
 const [report,setReport]=useState('');
 return <><button className="button" onClick={()=>{try{setFrames(correctionPrepFrames(pack()));}catch(e){s.notify((e as Error).message);}}}>Préparer les iPads de correction</button>
 <button className="button" onClick={()=>setReading(true)}>Recevoir les cartons corrigés</button>
 {frames&&<QRShowDialog title="Préparation des iPads de correction" frames={frames} onClose={()=>setFrames(undefined)}/>}
 {reading&&<QRScanDialog kind="R" title="Recevoir les cartons corrigés" onPayload={merge} onClose={()=>setReading(false)}/>}
 {report&&<Dialog title="Résultats reçus" onClose={()=>setReport('')}><p>{report}</p></Dialog>}</>;
}

const currentKey='orun-correction-relay-current-v1';
const scoresKey=(id:string)=>'orun-correction-relay-scores-v1:'+id;
function savedPack(){try{return validateSessionPack(JSON.parse(localStorage.getItem(currentKey)||'null'));}catch{return null;}}
function scores(id:string):CartonScore[]{return JSON.parse(localStorage.getItem(scoresKey(id))||'[]');}

export function CorrectionRelay(){
 const [open,setOpen]=useState(false),[prep,setPrep]=useState(false),[pack,setPack]=useState(savedPack);
 const [file,setFile]=useState<File>(),[student,setStudent]=useState(''),[course,setCourse]=useState(''),[scan,setScan]=useState(false);
 const [frames,setFrames]=useState<string[]>(),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [zeroBased,setZeroBased]=useState(false);
 const clear=()=>{setFile(undefined);setStudent('');setCourse('');setScan(false);};
 const available=pack?.courses.filter(canScanCourse)||[];
 const selected=available.find(c=>c.id===course);
 async function identify(f:File){
  clear();setBusy(true);setMessage('');
  const url=URL.createObjectURL(f);
  try{
   const img=new Image();img.src=url;await img.decode();
   const c=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(img.width,img.height));
   c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
   const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0,c.width,c.height);
   const pixels=ctx.getImageData(0,0,c.width,c.height);
   const sizes=new Set(available.map(c=>c.controls));
   for(const count of sizes){
    if(sizes.size>1&&!findPunchGrid(pixels.data,pixels.width,pixels.height,count))continue;
    const identity=readCartonHeader(pixels,count,zeroBased?0:1);
    const matches=available.filter(c=>c.controls===count&&referenceForCourse(c)===identity.card);
    if(matches.length===1)setCourse(matches[0].id);
    const pupil=pack?.students.find(p=>pack.session.classNumbers?.[p.id]===identity.pupil&&identity.pupil!==undefined);
    if(pupil)setStudent(pupil.id);
    if(identity.card||identity.pupil!==undefined)break;
   }
   setFile(f);
  }catch{setMessage('Photo illisible. Reprends le carton entier.');}finally{URL.revokeObjectURL(url);setBusy(false);}
 }
 function save(errors:number){
  if(!pack||!selected||!student)return;
  try{
   const rows=scores(pack.sessionId),prior=rows.find(([p,c])=>p===student&&c===course);
   if(prior&&prior[2]!==errors&&!window.confirm('Remplacer la correction déjà saisie sur cet iPad pour ce carton ?'))return;
   const next=rows.filter(([p,c])=>p!==student||c!==course);
   next.push([student,course,errors]);localStorage.setItem(scoresKey(pack.sessionId),JSON.stringify(next));
   clear();setMessage('Carton enregistré. Tu peux scanner le suivant.');
  }catch{setMessage('Enregistrement impossible sur cet appareil.');}
 }
 return <><button className="button" onClick={()=>{setOpen(true);if(!pack)setPrep(true);}}>Poste de correction iPad</button>
 {open&&<Dialog wide title="Poste de correction iPad" onClose={()=>{setOpen(false);clear();}}>
 {pack&&<><h3>{pack.session.name} · {pack.session.className}</h3>
 {scan&&selected&&file?<><p>N° {pack.session.classNumbers?.[student]} · {pack.students.find(p=>p.id===student)?.firstName} · {selected.name}</p>
 <PunchScanner initialPhoto={file} initialModel={selected.correction?.model} initialReference={referenceForCourse(selected)} onApply={save} onCancel={()=>setScan(false)}/></>:<>
 <label className="button primary">Photographier le carton entier<input hidden type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void identify(f);e.target.value='';}}/></label>
 {file?<><label className="field">Élève lu sur le carton<select value={student} onChange={e=>setStudent(e.target.value)}><option value="">Choisir le numéro</option>{pack.students.map(p=><option key={p.id} value={p.id}>N° {pack.session.classNumbers?.[p.id]} · {p.firstName} {p.lastName}</option>)}</select></label>
 <label className="field">Carte lue<select value={course} onChange={e=>setCourse(e.target.value)}><option value="">Choisir la carte</option>{available.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <button className="button primary" disabled={!student||!selected} onClick={()=>setScan(true)}>Confirmer et lire les poinçons</button></>:<label><input type="checkbox" checked={zeroBased} onChange={e=>setZeroBased(e.target.checked)}/> Carton ancien numéroté de 0 à 29</label>}
 <button className="button" disabled={!scores(pack.sessionId).length} onClick={async()=>{try{setFrames(await correctionResultFrames(pack,scores(pack.sessionId)));}catch(e){setMessage((e as Error).message);}}}>QR des résultats · {scores(pack.sessionId).length} carton(s)</button></>}</>}
 {!scan&&<button className="button" onClick={()=>setPrep(true)}>Scanner la préparation du Mac</button>}
 {message&&<p role="status">{message}</p>}
 {prep&&<QRScanDialog kind="C" title="Préparer le poste de correction" onPayload={async raw=>{const p=decodePreparationQR(raw);localStorage.setItem(currentKey,JSON.stringify(p));clear();setPack(p);setMessage('Leçon prête.');}} onClose={()=>setPrep(false)}/>}
 {frames&&<QRShowDialog title="Résultats à transférer au Mac" frames={frames} onClose={()=>setFrames(undefined)}/>}</Dialog>}</>;
}
