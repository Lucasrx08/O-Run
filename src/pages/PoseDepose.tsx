import {TilePages} from '../components/ViewportPages';
import {beaconNumbers,threeBeaconNumbers,fourBeaconNumbers} from '../domain/punchScan';
import {idoceoColors} from '../domain/rankingViews';
import {poseDeposeLevel} from '../domain/poseDepose';
import {PoseDeposeReview} from './PoseDeposeReview';
import {useState,useLayoutEffect,useRef,type CSSProperties} from 'react';
import {Check,Flag,Users,ClipboardCheck,Trophy,Undo2,FileText,Download} from 'lucide-react';
import {configCommand,useStore} from '../store';
import {studentLabels} from '../domain/engine';
import {assignPoseDepose,judgePoseDepose,poseDeposeBeacons,poseDeposeRanking,comparePoseDeposeStudents,poseGroups,poseGroupKey,poseGroupColor,editPoseGroup} from '../domain/poseDepose';
import type {Session,PoseDeposeTask} from '../domain/types';
import {exportResultPDF} from '../services/resultExport';
import {download} from '../services/download';
import {csvCell} from '../domain/csv';
import {Dialog} from '../components/ui';

export function PoseDeposeRanking({session,className}:{session:Session;className:string}){
 const s=useStore(),[all,setAll]=useState(false),labels=studentLabels(s.data.students),rows=poseDeposeRanking(s.data,className,all?undefined:session.id);
 const [exportingPDF,setExportingPDF]=useState(false);
 const scope=all?'Toutes les leçons':session.name;
 const filename=['ORun','Pose-dépose',className,scope,...(all?[]:[session.date])].join('_').replace(/[^\p{L}\p{N}_.-]+/gu,'_');
 const percent=(value:number|null)=>value===null?'':(Math.floor(value*10)/10).toLocaleString('fr-FR');
 async function pdf(){
  setExportingPDF(true);
  try{
   const ratio=(correct:number,evaluated:number)=>evaluated?correct+' / '+evaluated:'—';
   await exportResultPDF({title:'Classement pose-dépose',subtitle:className+' · '+scope+(all?'':' · '+session.date),
    note:'1 point par balise correcte. Seules les balises évaluées comptent.',
    sections:[{title:'Résultats',columns:['Rang','Élève','Pose','Vérification','Total','Réussite'],
     rows:rows.map(r=>[r.rank||'—',r.student.firstName+' '+r.student.lastName,ratio(r.pose,r.posePossible),ratio(r.verification,r.verificationPossible),ratio(r.total,r.possible),r.possible?percent(r.percentage)+' %':'—']),
     tones:rows.map(r=>[null,null,null,null,null,poseDeposeLevel(r.total,r.possible)])}]},filename+'.pdf');
  }catch(e){s.notify((e as Error).message);}finally{setExportingPDF(false);}
 }
 function csv(){
  const columns=['Nom','Prénom','Classe','Périmètre','Rang','Pose correcte','Pose évaluée','Vérification correcte','Vérification évaluée','Total correct','Total évalué','Réussite (%)'];
  const values=rows.map(r=>[r.student.lastName,r.student.firstName,className,scope,r.rank||'',r.posePossible?r.pose:'',r.posePossible||'',r.verificationPossible?r.verification:'',r.verificationPossible||'',r.possible?r.total:'',r.possible||'',percent(r.percentage)]);
  download(filename+'_iDoceo.csv','\uFEFF'+[columns,...values].map(line=>line.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');
 }
 const [details,setDetails]=useState(false);
 const [page,setPage]=useState(0);
 const [capacity,setCapacity]=useState({columns:2,lines:15});
 const area=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  if(!area.current||typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(([{contentRect:box}])=>{
   const columns=box.width>=(details?980:710)?2:1;
   const lines=Math.max(1,Math.floor((box.height-45)/(details?50:26)));
   setCapacity({columns,lines});
  });
  observer.observe(area.current);
  return ()=>observer.disconnect();
 },[details]);
 const perPage=capacity.lines*capacity.columns;
 const pages=Math.max(1,Math.ceil(rows.length/perPage)),current=Math.min(page,pages-1);
 const visible=rows.slice(current*perPage,(current+1)*perPage);
 const mid=Math.ceil(visible.length/2);
 const halves=capacity.columns===2&&visible.length>capacity.lines?[visible.slice(0,mid),visible.slice(mid)]:[visible];
 return <section className={details?"pd-ranking pd-expanded":"pd-ranking pd-compact"}><div className="pd-ranking-head"><h2>Classement pose-dépose</h2><div className="workspace-switch" role="group" aria-label="Périmètre pose-dépose"><button className={!all?'active':''} aria-pressed={!all} onClick={()=>{setAll(false);setPage(0);}}>Cette leçon</button><button className={all?'active':''} aria-pressed={all} onClick={()=>{setAll(true);setPage(0);}}>Toutes les leçons</button></div><div className="head-actions"><button className="button" disabled={!rows.length||exportingPDF} onClick={pdf}><FileText size={18}/>PDF</button><button className="button primary" disabled={!rows.length} onClick={csv}><Download size={18}/>iDoceo</button></div></div><div className="pd-navigate">
  <button className="text-button" aria-pressed={details} onClick={()=>{setDetails(!details);setPage(0);}}>{details?'Vue compacte':'Voir le détail'}</button>
  <span>Justes / évaluées</span>
  {pages>1&&<><button className="button" disabled={!current} aria-label="Élèves précédents" onClick={()=>setPage(current-1)}>‹</button>
   <b>{current+1} / {pages}</b><button className="button" disabled={current===pages-1} aria-label="Élèves suivants" onClick={()=>setPage(current+1)}>›</button></>}
 </div><div className="pd-tables" ref={area} style={{gridTemplateColumns:'repeat('+halves.length+',minmax(0,1fr))'}}>{halves.map((part,i)=><div className="pd-table-wrap" key={i}><table><caption className="sr-only">{all?'Cumul des leçons':'Cette leçon'} · pose-dépose · partie {i+1}</caption><thead><tr><th>Rang</th><th>Élève</th><th>Pose</th><th>Vérif.</th><th>{details?'Total correct / évalué':'Total'}</th></tr></thead><tbody>{part.map(r=><tr key={r.student.id}><td>{r.possible?r.rank:'—'}</td><th scope="row" title={labels.get(r.student.id)}>{labels.get(r.student.id)}</th><td><strong>{r.posePossible?`${r.pose} / ${r.posePossible}`:'—'}</strong>{r.posePossible>0&&<small className="pd-score-detail">{r.poseGood} juste{r.poseGood>1?'s':''} · {r.posePossible-r.poseGood} fausse{r.posePossible-r.poseGood>1?'s':''}</small>}</td><td><strong>{r.verificationPossible?`${r.verification} / ${r.verificationPossible}`:'—'}</strong>{r.verificationPossible>0&&<small className="pd-score-detail">{r.verificationGood} juste{r.verificationGood>1?'s':''} · {r.verificationPossible-r.verificationGood} fausse{r.verificationPossible-r.verificationGood>1?'s':''}</small>}</td><td className="pd-total" style={{background:poseDeposeLevel(r.total,r.possible)?idoceoColors[poseDeposeLevel(r.total,r.possible)!]:'#f0eeea'}}><strong>{r.possible?`${r.total} / ${r.possible}`:'—'}</strong><small className="pd-score-detail">{r.percentage===null?'Aucune balise validée':`${(Math.floor(r.percentage*10)/10).toLocaleString('fr-FR')} %`}</small></td></tr>)}</tbody></table></div>)}</div>{!rows.length&&<p>Aucun élève dans cette classe.</p>}</section>;
}
export function PoseDepose({session,className}:{session:Session;className:string}){
 const s=useStore(),[view,setView]=useState<'pose'|'verification'|'bilan'|'ranking'>('pose'),[students,setStudents]=useState<string[]>([]),[beacons,setBeacons]=useState<number[]>([]),[busy,setBusy]=useState(false),[replace,setReplace]=useState(false),[edit,setEdit]=useState<PoseDeposeTask|null>(null),[error,setError]=useState(''),[pupilSearch,setPupilSearch]=useState('');
 const labels=studentLabels(s.data.students),pupils=s.data.students.filter(p=>session.studentIds.includes(p.id)&&p.className===className).sort(comparePoseDeposeStudents),tasks=session.poseDeposeTasks||[];
 const [groupEdit,setGroupEdit]=useState<{original:string[];ids:string[];tasks:PoseDeposeTask[]}|null>(null),[groupError,setGroupError]=useState('');
 const configured=session.courseIds.map(id=>s.data.courses.find(c=>c.id===id)?.correction).map(c=>c&&(c.model==='cards-3'?threeBeaconNumbers:c.model==='cards-4'?fourBeaconNumbers:c.model==='cards-6'||c.model==='legacy-6'?beaconNumbers:[])[c.reference-1]);
 const available=configured.length&&configured.every((row):row is number[]=>!!row)?[...new Set([...configured.flat()])].sort((a,b)=>a-b):poseDeposeBeacons;
 const savedGroups=poseGroups(session),selectedGroup=savedGroups.find(g=>g.key===poseGroupKey(students));
 const editGroup=async()=>{if(!groupEdit)return;setGroupError('');try{const next=editPoseGroup(session,groupEdit.original,groupEdit.ids,groupEdit.tasks);if(await save(next,`Groupe corrigé · ${names(groupEdit.original)} → ${names(groupEdit.ids)}`)){setStudents([...groupEdit.ids]);setBeacons([]);setGroupEdit(null);s.notify('Groupe modifié. Les balises et les validations sont conservées ; les points sont recalculés.');}}catch(e){setGroupError((e as Error).message);}};
 const names=(ids:string[])=>ids.map(id=>labels.get(id)||'Élève').sort((a,b)=>a.localeCompare(b,'fr',{sensitivity:'base',numeric:true})).join(' + ');
 const save=async(next:Session,detail:string)=>{
  if(busy)return false;setBusy(true);setError('');
  try{return await s.command(configCommand({...s.data,sessions:s.data.sessions.map(l=>l.id===session.id?next:l)},`Pose-dépose · ${detail}`));}
  finally{setBusy(false);}
 };
 const assign=async(confirm=false)=>{
  if(view!=='pose'&&view!=='verification')return;
  const occupied=tasks.some(t=>beacons.includes(t.beacon)&&(view==='pose'?t.placers.length:t.verifiers.length)&&poseGroupKey(view==='pose'?t.placers:t.verifiers)!==poseGroupKey(students));
  if(occupied&&!confirm){setReplace(true);return;}
  try{if(await save(assignPoseDepose(session,view,beacons,students),`${view==='pose'?'Pose':'Vérification'} · ${beacons.join(', ')} · ${names(students)}`)){setStudents([]);setBeacons([]);setPupilSearch('');setReplace(false);setPanel(view==='pose'?'pupils':'beacons');s.notify('Attribution enregistrée.');}}catch(e){setError((e as Error).message);setReplace(false);}
 };
 const switchView=(v:typeof view)=>{setView(v);setPanel(v==='verification'?'beacons':'pupils');setStudents([]);setBeacons([]);setError('');setPupilSearch('');};
 const chosen=(n:number)=>beacons.includes(n);
 const [panel,setPanel]=useState<'pupils'|'beacons'|'groups'>('pupils');
 const pupilTiles=<section className="pd-panel"><h3>{view==='pose'?'1. Choisir les poseurs':'2. Choisir les vérificateurs'} <small>1 à 3 élèves</small></h3><input className="pd-search" type="search" aria-label="Rechercher un élève en pose-dépose" placeholder="Rechercher un prénom…" value={pupilSearch} onChange={e=>setPupilSearch(e.target.value)}/><TilePages key={pupilSearch} className="pd-pupils" width={104} height={44} label="Élèves">{pupils.filter(p=>`${p.firstName} ${p.lastName}`.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(pupilSearch.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase())).map(p=><button type="button" className={students.includes(p.id)?'pd-pupil selected':'pd-pupil'} key={p.id} aria-pressed={students.includes(p.id)} disabled={busy||view==='verification'&&tasks.some(t=>beacons.includes(t.beacon)&&t.placers.includes(p.id))} onClick={()=>{if(students.includes(p.id))setStudents(students.filter(id=>id!==p.id));else if(students.length<3)setStudents([...students,p.id]);else s.notify('Trois élèves maximum par groupe.');}}>{labels.get(p.id)}{students.includes(p.id)&&<Check size={15}/>}</button>)}</TilePages></section>;
 const tasksByBeacon=new Map(tasks.map(task=>[task.beacon,task]));
 const remaining=available.filter(n=>{
  const task=tasksByBeacon.get(n);
  return view==='pose'?!task:!!task&&!task.verifiers.length;
 });
 const beaconTiles=<section className="pd-panel"><h3>{view==='pose'?'2. Choisir les balises':'1. Choisir les balises à vérifier'} <small>{remaining.length} disponible{remaining.length>1?'s':''}</small></h3><TilePages className="pd-beacons" width={54} height={46} label="Balises">{remaining.map(n=>{const t=tasksByBeacon.get(n);return <button type="button" key={n} aria-label={`Balise ${n}${t?` · posée par ${names(t.placers)}${t.verifiers.length?` · vérifiée par ${names(t.verifiers)}`:''}`:' · non attribuée'}`} aria-pressed={chosen(n)} style={t?{'--group-color':poseGroupColor(view==='verification'&&t.verifiers.length?t.verifiers:t.placers)} as CSSProperties:undefined} className={`pd-beacon ${chosen(n)?'selected':''} ${t?'assigned group-colored':''}`} disabled={busy||view==='pose'&&!students.length||view==='verification'&&(!t||students.some(id=>t.placers.includes(id)))} onClick={()=>{setBeacons(chosen(n)?beacons.filter(b=>b!==n):[...beacons,n]);}}><strong>{n}</strong><small>{t?(view==='pose'?'Attribuée':t.verifiers.length?'Vérif. attribuée':'À vérifier'):'Libre'}</small></button>;})}</TilePages><p className="pd-help">{!remaining.length?(view==='pose'?'Toutes les balises sont attribuées en pose.':'Aucune balise en attente de vérificateurs.'):view==='pose'?'Une balise peut être attribuée à un seul groupe de poseurs.':'Les poseurs ne peuvent pas vérifier leur propre balise.'}</p></section>;
 const verdict=async(pose:boolean|null,check:boolean|null)=>{if(!edit)return;try{if(await save(judgePoseDepose(session,edit.beacon,edit.revision,pose,check),`Validation balise ${edit.beacon} · pose ${pose===null?'à valider':pose?'+1':'0'} · vérification ${check===null?'à valider':check?'+1':'0'}`))setEdit(null);}catch(e){setError((e as Error).message);}};
 return <div className="pd-page page-enter" data-panel={panel}><div className="pd-toolbar"><div className="workspace-switch" role="tablist" aria-label="Étapes pose-dépose">{([['pose','Pose',Flag],['verification','Vérification',Users],['bilan','Validation',ClipboardCheck],['ranking','Classement',Trophy]] as const).map(([key,label,Icon])=><button type="button" role="tab" key={key} aria-selected={view===key} className={view===key?'active':''} onClick={()=>switchView(key)}><Icon size={17}/>{label}</button>)}</div><span className="pd-progress">{tasks.length}/{available.length} attribuées · {tasks.filter(t=>t.placementValid!==null&&(!t.verifiers.length||t.verificationValid!==null)).length}/{tasks.length} validées</span></div>
 {(view==='pose'||view==='verification')&&<><div className="pd-mobile-steps">
  <button aria-pressed={panel==='pupils'} onClick={()=>setPanel('pupils')}>Élèves · {students.length}</button>
  <button aria-pressed={panel==='beacons'} onClick={()=>setPanel('beacons')}>Balises · {beacons.length}</button>
  <button aria-pressed={panel==='groups'} onClick={()=>setPanel('groups')}>Groupes · {savedGroups.length}</button>
 </div><section className="pd-group-reuse" aria-label="Groupes réutilisables"><div><strong>Mes groupes</strong><span>{savedGroups.length?`${savedGroups.length} groupes enregistrés`:'Après la première attribution'}</span><div className="pd-group-actions">{selectedGroup&&<button type="button" className="text-button" disabled={busy} onClick={()=>{setGroupError('');setGroupEdit({original:[...selectedGroup.ids],ids:[...selectedGroup.ids],tasks:structuredClone(tasks)});}}>Modifier ce groupe</button>}<button type="button" className="text-button" onClick={()=>{setStudents([]);setBeacons([]);setPanel('pupils');}}>Nouveau groupe</button></div></div><TilePages className="pd-group-chips" width={148} height={46} label="Groupes">{savedGroups.map((g,i)=><button type="button" key={g.key} title={names(g.ids)} aria-label={`Reprendre le groupe ${names(g.ids)}`} aria-pressed={poseGroupKey(students)===g.key} disabled={busy||view==='verification'&&tasks.some(t=>beacons.includes(t.beacon)&&g.ids.some(id=>t.placers.includes(id)))} style={{'--group-color':g.color} as CSSProperties} onClick={()=>{setStudents([...g.ids]);setPanel('beacons');setPupilSearch('');}}><b>G{i+1}</b><span>{names(g.ids)}</span></button>)}</TilePages></section><div className={`pd-assignment ${view}`}>{view==='pose'?<>{pupilTiles}{beaconTiles}</>:<>{beaconTiles}{pupilTiles}</>}</div><div className="pd-assignment-bar" style={students.length?{'--group-color':poseGroupColor(students)} as CSSProperties:undefined}><div><strong>{students.length?names(students):'Choisir un groupe'}</strong><span>{beacons.length?`Balise${beacons.length>1?'s':''} ${[...beacons].sort((a,b)=>a-b).join(', ')}`:'Puis choisir une ou plusieurs balises'}</span></div><button type="button" className="button primary" disabled={busy||!students.length||!beacons.length} onClick={()=>void assign()}><Check size={18}/>{view==='pose'?'Attribuer la pose':'Attribuer la vérification'}</button></div></>}
 {view==='bilan'&&<PoseDeposeReview session={session} names={names} busy={busy} save={save} onOptions={task=>{setEdit(structuredClone(task));setError('');}}/>}
 {view==='ranking'&&<PoseDeposeRanking session={session} className={className}/>}
 {error&&<p className="form-error" role="alert">{error}</p>}
 {groupEdit&&<Dialog title="Modifier le groupe" onClose={()=>{if(!busy)setGroupEdit(null);}}><p><b>Groupe actuel :</b> {names(groupEdit.original)}</p><p>Choisissez 1 à 3 élèves. Cette correction s’applique à toutes les poses et vérifications de ce groupe dans cette leçon.</p><p>Les balises et les résultats validés sont conservés. Les points sont attribués aux nouveaux membres et retirés aux élèves remplacés.</p><div className="pd-group-editor" role="group" aria-label="Membres du groupe">{pupils.map(p=><button type="button" key={p.id} className={`pd-pupil ${groupEdit.ids.includes(p.id)?'selected':''}`} aria-pressed={groupEdit.ids.includes(p.id)} disabled={busy||!groupEdit.ids.includes(p.id)&&groupEdit.ids.length>=3} onClick={()=>setGroupEdit({...groupEdit,ids:groupEdit.ids.includes(p.id)?groupEdit.ids.filter(id=>id!==p.id):[...groupEdit.ids,p.id]})}>{labels.get(p.id)}{groupEdit.ids.includes(p.id)&&<Check size={15}/>}</button>)}</div><p><b>Nouveau groupe :</b> {names(groupEdit.ids)||'Choisissez au moins un élève'}</p>{groupError&&<p className="form-error" role="alert">{groupError}</p>}<div className="dialog-actions"><button className="button" disabled={busy} onClick={()=>setGroupEdit(null)}>Annuler</button><button className="button primary" disabled={busy||!groupEdit.ids.length||poseGroupKey(groupEdit.ids)===poseGroupKey(groupEdit.original)} onClick={()=>void editGroup()}>Enregistrer le groupe</button></div></Dialog>}
 {replace&&<Dialog title="Remplacer l’attribution ?" onClose={()=>setReplace(false)}><p>Une des balises sélectionnées est déjà attribuée. Le nouveau groupe remplacera l’ancien pour ce rôle. Les validations de la pose et de la vérification seront remises à zéro si le groupe change.</p><div className="dialog-actions"><button className="button" onClick={()=>setReplace(false)}>Annuler</button><button className="button primary" disabled={busy} onClick={()=>void assign(true)}>Remplacer l’attribution</button></div></Dialog>}
 {edit&&<Dialog title={`Valider la balise ${edit.beacon}`} onClose={()=>{setEdit(null);setError('');}}><p><b>Pose :</b> {names(edit.placers)}<br/><b>Vérification :</b> {names(edit.verifiers)||'Non attribuée'}</p><p>Le score indiqué est attribué à chacun des élèves du groupe.</p>{edit.verifiers.length?<div className="pd-verdicts">{([{p:true,v:true,label:'Pose juste · vérification juste',detail:'+1 aux poseurs · +1 aux vérificateurs'},{p:false,v:true,label:'Pose fausse · vérification juste',detail:'0 aux poseurs · +1 aux vérificateurs'},{p:true,v:false,label:'Pose juste · vérification fausse',detail:'+1 aux poseurs · 0 aux vérificateurs'},{p:false,v:false,label:'Les deux groupes ont faux',detail:'0 aux poseurs · 0 aux vérificateurs'}]).map(o=><button className="button" key={o.label} disabled={busy} onClick={()=>void verdict(o.p,o.v)}>{o.label}<small>{o.detail}</small></button>)}</div>:<div className="dialog-actions"><button className="button" disabled={busy} onClick={()=>void verdict(false,null)}>Pose fausse · 0</button><button className="button primary" disabled={busy} onClick={()=>void verdict(true,null)}>Pose juste · +1</button></div>}<div className="dialog-actions"><button className="text-button" disabled={busy} onClick={()=>void verdict(null,null)}><Undo2 size={16}/>Annuler la validation</button><button className="text-button" disabled={busy} onClick={async()=>{const current=session.poseDeposeTasks?.find(t=>t.beacon===edit.beacon);if(current?.revision!==edit.revision){setError('Cette balise a changé. Rouvrez sa validation.');return;}if(await save({...session,poseDeposeTasks:tasks.filter(t=>t.beacon!==edit.beacon)},`Attribution retirée · balise ${edit.beacon}`))setEdit(null);}}>Libérer la balise</button></div>{error&&<p className="form-error" role="alert">{error}</p>}</Dialog>}
 </div>;
}
