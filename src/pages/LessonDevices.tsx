import {CorrectionExchange} from '../components/CorrectionRelay';
import './devices.css';
import {useState,useRef,useLayoutEffect} from 'react';
import {ArrowRight,Check,CheckCircle2,Monitor,ScanLine,Tablet,Users} from 'lucide-react';
import {useStore} from '../store';
import {alphabeticalStudents,createSessionPack,splitAlphabetical,teacherNumbers} from '../domain/offline';

import {encodePreparationQR} from '../services/qrTransfer';
import {QRShowDialog} from '../components/QRTransfer';
import type {Session} from '../domain/types';

const options=[{mode:1 as const,title:'1 appareil',detail:'Tout sur le même appareil : départs, arrivées, corrections et résultats.',Icon:Monitor},
 {mode:2 as const,title:'2 appareils',detail:'Un iPad A pour tous les chronos. Le poste C pour corriger.',Icon:Tablet},
 {mode:3 as const,title:'3 appareils',detail:'Deux iPads A/B, avec répartition alphabétique. Le poste C pour corriger.',Icon:Users}];

export function LessonDevices({session,onContinue}:{session:Session;onContinue:(mode:1|2|3)=>void}){
 const s=useStore(),students=alphabeticalStudents(s.data,session.id);
 const [chosen,setChosen]=useState<1|2|3>(session.deviceMode||1),[selectedA,setSelectedA]=useState<string[]|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[qr,setQR]=useState<{title:string;frames:string[]}|null>(null);
 const all=students.map(p=>p.id);
 const saved=session.deviceGroupA;
 const currentGroupA=selectedA?.filter(id=>all.includes(id))??(saved?.length&&saved.length<all.length&&saved.every(id=>all.includes(id))?saved:undefined);
 const [step,setStep]=useState(0);
 const numbers=teacherNumbers(s.data,session,session.className??students[0]?.className??'');
 const tabs=['Appareils','Groupes','QR codes','Démarrer'];
 const split=chosen===3?splitAlphabetical(s.data,session.id,currentGroupA):{A:all,B:[] as string[]};
 const configured=s.offline?.post==='C'&&s.offline.sessionId===session.id&&session.deviceMode===chosen&&
  (['A','B'] as const).every(group=>{
   const ids=(group==='A'?s.offline?.groupA:s.offline?.groupB)??[];
   return ids.length===split[group].length&&ids.every(id=>split[group].includes(id));
  });
 const configure=async(mode=chosen)=>{
  if(busy)return false;setBusy(true);setError('');
  try{
   if(!await s.configureDevices(session.id,mode,mode===3?split.A:undefined))return false;
   s.setSessionId(session.id);s.setMode('complet');setSelectedA(null);
   s.notify(`Mode ${mode} appareil${mode>1?'s':''} prêt pour cette leçon.`);
   return true;
  }catch(e){setError((e as Error).message);return false;}
  finally{setBusy(false);}
 };
 const showQR=async(post:'A'|'B')=>{
  try{
   const config=s.offline;
   if(!config||config.post!=='C'||config.sessionId!==session.id||!config.transferKey)throw new Error('Enregistrez le mode de la leçon avant de générer les QR codes.');
   const ids=post==='A'?config.groupA:config.groupB;
   if(!ids?.length)throw new Error('Ce groupe ne contient aucun élève.');
   const pack=createSessionPack(s.data,session.id,post,ids,config.transferKey);
   setQR({title:`Préparation · Tablette ${post}`,frames:encodePreparationQR(pack)});
  }catch(e){setError((e as Error).message);}
 };
 const startLabel=session.poseDepose?'Ouvrir pose-dépose':chosen===1?'Ouvrir ma leçon':configured?'Ouvrir la correction':'Enregistrer et ouvrir la correction';
 const start=async()=>{
  if(configured||await configure())onContinue(chosen);
 };
 const invalid=chosen>1&&(!split.A.length||(chosen===3&&!split.B.length));
 return <div className="lesson-devices setup">
  <div className="setup-tabs" role="tablist" aria-label="Préparation des appareils">
   {tabs.map((title,i)=><button key={title} role="tab" aria-selected={step===i} disabled={busy||(chosen===1&&(i===1||i===2))}
    onClick={()=>{setError('');setStep(i);}}><span>{i+1}</span>{title}</button>)}
  </div>
  <section className="setup-body" role="tabpanel" aria-label={tabs[step]}>
   {step===0&&<>
    <h2>Comment organiser les chronos ?</h2>
    <div className="setup-modes">{options.map(({mode,title,detail,Icon})=>
     <button key={mode} disabled={busy} aria-pressed={mode===chosen} onClick={()=>{
      if(mode!==chosen)setSelectedA(null);
      setChosen(mode);setError('');if(mode>1)setStep(1);
     }}>
      <Icon size={28}/><strong>{title}</strong><small>{detail}</small>
      {chosen===mode&&<CheckCircle2 size={21}/>}
     </button>)}</div>
    <p>Les iPads de correction supplémentaires se préparent dans « QR codes » en mode 2 ou 3 appareils.</p>
   </>}
   {step===1&&<>
    <h2>{chosen===3?'Répartition alphabétique':'Toute la classe sur A'}</h2>
    {chosen===3&&<p>Touche un élève pour le changer de tablette.</p>}
    <div className="setup-groups">{(['A','B'] as const).filter(post=>chosen===3||post==='A').map(post=>
     <Roster key={post} post={post} pupils={students.filter(p=>split[post].includes(p.id))} numbers={numbers}
      move={chosen===3&&!busy?id=>setSelectedA(post==='A'?split.A.filter(x=>x!==id):[...split.A,id]):undefined}/>
    )}</div>
   </>}
   {step===2&&<>
    <h2>Préparer les tablettes</h2>
    {configured?<><p>Sur chaque iPad, ouvre Réglages puis Appareil et scanne le QR de son poste.</p>
     <div className="setup-links">{(['A','B'] as const).filter(post=>split[post].length).map(post=>
      <button key={post} className="button" onClick={()=>showQR(post)}><ScanLine size={20}/>QR Tablette {post} · {split[post].length}</button>)}
      <CorrectionExchange session={session}/>
     </div></>:<p>Enregistre la répartition pour générer les QR correspondant à l’appel et aux groupes affichés.</p>}
   </>}
   {step===3&&<>
    <h2>{session.name}</h2>
    <div className="setup-summary">
     <strong>{students.length} élèves</strong>
     {chosen===1?'Chronos et correction sur cet appareil':<>Chronos A · {split.A.length} élèves{chosen===3&&<span>Chronos B · {split.B.length} élèves</span>}<span>Correction · Poste C</span></>}
    </div>
    {chosen>1&&<p>Vérifie que chaque tablette a scanné sa préparation avant les départs.</p>}
   </>}
  </section>
  {(error||invalid)&&<p role="alert" className="form-error">{error||'Prévois au moins un élève par tablette chrono.'}</p>}
  <footer className="setup-actions">
   {step>0&&<button className="button" disabled={busy} onClick={()=>setStep(chosen===1?0:step-1)}>Retour</button>}
   {step!==2&&<button className={chosen===1||step===3?'button primary':'button'} onClick={start} disabled={busy||invalid}><Check size={18}/>{startLabel}</button>}
   {chosen>1&&step<3&&<button className="button primary" disabled={busy||(invalid&&step>0)} onClick={async()=>{
    if(step===0)setStep(1);
    else if(!configured){if(await configure())setStep(2);}
    else setStep(step+1);
   }}>{step===0?'Groupes':!configured?'Enregistrer et préparer les QR':step===1?'QR codes':'Démarrer'}<ArrowRight size={17}/></button>}
  </footer>
  {qr&&<QRShowDialog title={qr.title} frames={qr.frames} onClose={()=>setQR(null)}/>}
 </div>;
}

function Roster({post,pupils,numbers,move}:{post:string;pupils:ReturnType<typeof alphabeticalStudents>;numbers:Record<string,number>;move?:(id:string)=>void}){
 const ref=useRef<HTMLDivElement>(null);
 const [page,setPage]=useState(0),[size,setSize]=useState(15);
 useLayoutEffect(()=>{
  if(!ref.current||typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(([{contentRect:r}])=>{
   const cols=Math.max(1,Math.floor((r.width+6)/145));
   setSize(cols*Math.max(1,Math.floor((r.height+6)/50)));
  });
  observer.observe(ref.current);return ()=>observer.disconnect();
 },[]);
 const pages=Math.max(1,Math.ceil(pupils.length/size)),current=Math.min(page,pages-1);
 return <section className="setup-roster">
  <header><b>{post}</b><strong>{pupils.length} élève{pupils.length>1?'s':''}</strong>
   {pages>1&&<><button aria-label={'Précédents '+post} disabled={!current} onClick={()=>setPage(current-1)}>‹</button>
    {current+1}/{pages}<button aria-label={'Suivants '+post} disabled={current===pages-1} onClick={()=>setPage(current+1)}>›</button></>}
  </header>
  <div ref={ref}>{pupils.slice(current*size,(current+1)*size).map(p=>
   <button key={p.id} disabled={!move} onClick={()=>move?.(p.id)} title={p.firstName+' '+p.lastName}>
    <b>{numbers[p.id]}</b><span>{p.firstName} {p.lastName.charAt(0)}.</span>
   </button>)}</div>
 </section>;
}
