import {CorrectionExchange} from '../components/CorrectionRelay';
import {PoseDeposeRanking} from './PoseDepose';
import {referenceForCourse,canScanCourse} from '../domain/correctionModels';
import {PunchScanner} from '../components/PunchScanner';
import {ViewportGrid,ViewportRanking} from '../components/ViewportPages';
import {useState,type CSSProperties,type ChangeEvent} from 'react';
import {Award,Check,Download,FileText,FileUp,History,Minus,Plus,ScanLine,Search,Trophy,Users,Map,Pencil} from 'lucide-react';
import {useStore} from '../store';
import {elapsed,formatTime,level,parseTime,studentLabels} from '../domain/engine';
import {rankRoute,routeKey,successPercent} from '../domain/successRanking';
import {participationRanking,courseCountLevel,falseControlsLevel,correctionQueue} from '../domain/rankingViews';
import {uid,type Run,type Session} from '../domain/types';
import {download} from '../services/download';
import {exportResultPDF,gradebookCSV,sortedSection,type ReportSection,type TableSort,type ResultReport} from '../services/resultExport';
import {now} from '../services/clock';
import {ResultTable} from '../components/ResultTable';
import {CourseTag,Dialog,Empty,Field,LevelBadge} from '../components/ui';
import {OfflineCorrectionBoard} from './OfflineCorrectionBoard';
import {QRScanDialog,QRShowDialog} from '../components/QRTransfer';
import {decodeTimingQR,encodePreparationQR} from '../services/qrTransfer';
import {teacherNumbers,createSessionPack} from '../domain/offline';
import {openTimes} from '../services/offlineTransfer';
import * as storage from '../services/storage';

function CourseResults({session,className,correctionOnly=false}:{session:Session;className:string;correctionOnly?:boolean}){
 const s=useStore(),labels=studentLabels(s.data.students);
 const [scope,setScope]=useState<'lesson'|'general'>('lesson'),[group,setGroup]=useState<'courses'|'students'>('courses'),[generalView,setGeneralView]=useState<'all'|'courses'|'beacons'|'students'>('all'),[lessonView,setLessonView]=useState<'corrections'|'rankings'>(()=>{if(sessionStorage.getItem('orun-open-ranking')===session.id){sessionStorage.removeItem('orun-open-ranking');return 'rankings';}return 'corrections';});
 const [punchScan,setPunchScan]=useState(false),[autoNextScan,setAutoNextScan]=useState(false);
 const [search,setSearch]=useState(''),[queueView,setQueueView]=useState<'pending'|'corrected'|'all'>('pending'),[edit,setEdit]=useState<Run|null>(null),[errors,setErrors]=useState(0),[editTime,setEditTime]=useState(false),[timeText,setTimeText]=useState(''),[history,setHistory]=useState(false),[reopen,setReopen]=useState(false),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[exporting,setExporting]=useState(false),[wideExport,setWideExport]=useState(true);
 const [sorts,setSorts]=useState<Record<string,TableSort>>({});
 const [selectedCorrectionCard,setSelectedCorrectionCard]=useState(''),[selectedRankingCard,setSelectedRankingCard]=useState(''),[selectedRankingStudent,setSelectedRankingStudent]=useState('');
 const [qrScanner,setQRScanner]=useState(false),[merging,setMerging]=useState(false),[preparation,setPreparation]=useState<{post:'A'|'B';frames:string[]}|null>(null);
 const rankingMode=lessonView==='rankings';
 const isCentral=s.offline?.post==='C'&&s.offline.sessionId===session.id;
 const centralRuns=s.data.runs.filter(r=>r.sessionId===session.id&&r.end!==undefined);
 const pendingCards=centralRuns.filter(r=>r.errors===null);
 const pendingTimes=(s.data.offlineCorrections||[]).filter(c=>c.sessionId===session.id&&!centralRuns.some(r=>r.studentId===c.studentId&&r.courseId===c.courseId));
 const importTimings=async(pack:Parameters<typeof storage.mergeOfflineTimes>[0])=>{
  if(merging)return;setMerging(true);
  try{const outcome=await storage.mergeOfflineTimes(pack);await s.refresh();s.notify(`Chronos ${pack.post} reçus : ${outcome.added} nouveau(x) · ${outcome.withoutCorrection} carton(s) encore à corriger.`);}
  finally{setMerging(false);}
 };
 const importTimingFile=async(event:ChangeEvent<HTMLInputElement>)=>{
  const file=event.target.files?.[0];event.target.value='';if(!file||!s.offline)return;
  try{if(file.size>3*1024*1024)throw new Error('Fichier de chronos trop volumineux.');await importTimings(await openTimes(await file.text(),s.offline));}
  catch(e){s.notify((e as Error).message);}
 };
 const showPreparation=(post:'A'|'B')=>{
  try{if(!s.offline?.transferKey)throw new Error('Leçon non préparée.');const ids=post==='A'?s.offline.groupA:s.offline.groupB;
   if(!ids?.length)throw new Error('Ce groupe ne contient aucun élève.');
   setPreparation({post,frames:encodePreparationQR(createSessionPack(s.data,session.id,post,ids,s.offline.transferKey))});
  }catch(e){s.notify((e as Error).message);}
 };
 const scanControls=<div className="results-qr-actions">
  <button className="button primary" type="button" disabled={merging} onClick={()=>setQRScanner(true)}><ScanLine size={19}/>Scanner les chronos A / B</button>
  <details className="results-transfer-tools"><summary>Transferts / QR</summary><div>{isCentral&&<><CorrectionExchange session={session}/><button type="button" className="button" onClick={()=>showPreparation('A')}><ScanLine size={17}/>QR Tablette A</button>{(s.offline?.groupB?.length??0)>0&&<button type="button" className="button" onClick={()=>showPreparation('B')}><ScanLine size={17}/>QR Tablette B</button>}</>}<label className="button offline-file-button"><FileUp size={16}/>Importer les chronos (AirDrop)<input className="sr-only" type="file" aria-label="Importer les chronos par fichier" accept=".json,.oruntimes,application/json" onChange={e=>void importTimingFile(e)}/></label></div></details>
 </div>;
 const qrControl=isCentral&&qrScanner&&<QRScanDialog title="Récupérer les chronos A / B" kind="T" onPayload={async payload=>{
  if(!s.offline)throw new Error('Configurez le poste C.');await importTimings(await decodeTimingQR(payload,s.offline,s.data));
 }} onClose={()=>setQRScanner(false)}/>;
 const prepControl=preparation&&<QRShowDialog title={`Préparation · Tablette ${preparation.post}`} frames={preparation.frames} onClose={()=>setPreparation(null)}/>;

 const classLessons=s.data.sessions.filter(l=>l.className===className||l.studentIds.some(id=>s.data.students.some(p=>p.id===id&&p.className===className))).slice().sort((a,b)=>a.date.localeCompare(b.date)||s.data.sessions.indexOf(a)-s.data.sessions.indexOf(b));
 const lessonNumber=Math.max(1,classLessons.findIndex(l=>l.id===session.id)+1);
 const classIds=new Set(s.data.students.filter(p=>p.className===className).map(p=>p.id));
 const classRuns=s.data.runs.filter(r=>classIds.has(r.studentId));
 const all=classRuns.filter(r=>rankingMode&&scope==='general'||r.sessionId===session.id),rows=correctionQueue(all);
 const matches=(id:string)=>!!labels.get(id)?.toLowerCase().includes(search.toLowerCase());
 const visibleRows=rows.filter(r=>matches(r.studentId)),pending=rows.filter(r=>r.errors===null).length;
 const runsByRoute=new globalThis.Map<string,Run[]>();
 for(const run of rows){
  const key=routeKey(run);
  const group=runsByRoute.get(key);
  if(group)group.push(run);else runsByRoute.set(key,[run]);
 }
 const groups=Array.from(runsByRoute,([key,runs])=>{return {key,course:runs[0].courseSnapshot,runs,ranking:rankRoute(runs).filter(t=>matches(t.run.studentId))};});
 const overall=participationRanking(rows,generalView==='beacons'?'beacons':'general').filter(t=>matches(t.studentId));
 if(scope==='general'){
  const seen=new Set(overall.map(row=>row.studentId));
  for(const pupil of s.data.students.filter(p=>p.className===className&&matches(p.id)&&!seen.has(p.id))){
   overall.push({studentId:pupil.id,rank:null,passages:0,expected:0,found:0,errors:0,averageErrors:0,averageTime:0,pending:0,lessons:0});
  }
 }
 const inQueue=(r:Run)=>queueView==='all'||(queueView==='pending'?r.errors===null:r.errors!==null);
 const profileRows=visibleRows.filter(inQueue);
 const correctionGroups=groups.slice().sort((a,b)=>Number(!a.runs.some(r=>r.errors===null))-Number(!b.runs.some(r=>r.errors===null))||Math.min(...a.runs.filter(inQueue).map(r=>r.end!))-Math.min(...b.runs.filter(inQueue).map(r=>r.end!)));
 const availableCorrectionGroups=correctionGroups.filter(g=>g.runs.some(r=>matches(r.studentId)&&inQueue(r)));
 const activeCorrectionKey=availableCorrectionGroups.some(g=>g.key===selectedCorrectionCard)?selectedCorrectionCard:availableCorrectionGroups[0]?.key||'';
 const choose=(r:Run)=>{setAutoNextScan(false);setPunchScan(false);setEdit(r);setErrors(r.errors??0);setTimeText(formatTime(elapsed(r),true));setEditTime(false);setReopen(false);setReason('');};
 const routeBest=(r:Run)=>rankRoute(classRuns.filter(x=>x.sessionId===r.sessionId&&x.end!==undefined&&routeKey(x)===routeKey(r)))[0]?.run.id===r.id;
 const metricTitle=generalView==='courses'?'Classement par carte':generalView==='students'?'Classement par élève':generalView==='beacons'?'Classement balises':'Classement général';
 const metricRule=generalView==='courses'?'Bonnes balises en priorité, puis temps de la carte. Le meilleur passage de chaque élève est retenu.':generalView==='students'?'Toutes les cartes de chaque élève, avec les bonnes balises, les fautes et le temps.':generalView==='beacons'?'Total de bonnes balises, puis temps moyen par carte pour départager.':'Nombre de cartes en priorité, puis total de bonnes balises, puis temps moyen par parcours.';
 const lastCounted=Math.max(0,...classLessons.map((l,i)=>rows.some(r=>r.sessionId===l.id&&r.errors!==null)?i+1:0));
 const detail=(t:typeof overall[number])=>`${t.passages} cartes · ${t.errors} balises fausses · ${formatTime(t.averageTime,true)}`;
 const rankingSections=():ReportSection[]=>generalView==='courses'?groups.map(g=>({title:`${g.course.name} · ${g.course.controls} balises`,columns:['Rang','Élève','Balises fausses','Temps','Niveau'],rows:g.ranking.map(t=>[t.rank,labels.get(t.run.studentId)!,t.run.errors!,formatTime(elapsed(t.run),true),level(t.run)??'—']),sortValues:g.ranking.map(t=>[t.rank,labels.get(t.run.studentId)!,t.run.errors!,elapsed(t.run),level(t.run)]),tones:g.ranking.map(t=>[null,null,falseControlsLevel(t.run.errors!),null,null])})):generalView==='students'?overall.map(t=>{const runs=visibleRows.filter(r=>r.studentId===t.studentId);return {title:labels.get(t.studentId)!,columns:['Leçon','Carte','Balises fausses','Temps'],rows:runs.map(r=>[s.data.sessions.find(l=>l.id===r.sessionId)?.name||'Leçon',r.courseSnapshot.name,r.errors??'À corriger',formatTime(elapsed(r),true)]),sortValues:runs.map(r=>[s.data.sessions.find(l=>l.id===r.sessionId)?.date||'',r.courseSnapshot.name,r.errors,elapsed(r)]),tones:runs.map(r=>[null,null,r.errors===null?null:falseControlsLevel(r.errors),null])};}):[{title:metricTitle,columns:['Rang','Élève','Cartes','Balises fausses','Temps moyen','Réussite','Leçons'],rows:overall.map(t=>[t.rank??'—',labels.get(t.studentId)!,t.passages||(t.pending?'À corriger':'—'),t.passages?t.errors:t.pending?'À corriger':'—',t.passages?formatTime(t.averageTime,true):'—',successPercent(t.found,t.expected),t.lessons||'—']),sortValues:overall.map(t=>[t.rank,labels.get(t.studentId)!,t.passages||null,t.passages?t.errors:null,t.passages?t.averageTime:null,t.expected?t.found/t.expected:null,t.lessons||null]),tones:overall.map(t=>[null,null,t.passages?courseCountLevel(t.passages):null,t.passages?falseControlsLevel(t.errors):null,null,null,null])}];
 const sections=rankingSections();
 const activeRankingKey=groups.some(g=>g.key===selectedRankingCard)?selectedRankingCard:groups[0]?.key||'';
 const activeStudentTitle=sections.some(v=>v.title===selectedRankingStudent)?selectedRankingStudent:sections[0]?.title||'';
 const changeSort=(key:string,column:number)=>setSorts(old=>({...old,[key]:{column,direction:old[key]?.column===column&&old[key].direction==='asc'?'desc':'asc'}}));
 const renderTable=(section:ReportSection,key:string)=><ResultTable section={section} sort={sorts[key]} onSort={column=>changeSort(key,column)}/>;
 const renderRankingTable=(section:ReportSection,key:string)=><ViewportRanking section={section} sort={sorts[key]} onSort={column=>changeSort(key,column)}/>;
 const makeReport=():ResultReport=>({title:className,subtitle:rankingMode&&scope==='general'?`${metricTitle} · jusqu’à la leçon ${lastCounted||'—'}`:`${/^le[cç]on\s*\d+/i.test(session.name)?session.name:`Leçon ${lessonNumber} · ${session.name}`}${rankingMode?' · '+metricTitle:' · Correction'}`,note:rankingMode?'Meilleur passage corrigé retenu pour chaque carte.':'Cartes terminées, dans l’ordre des arrivées.',sections:rankingMode?sections.map((section,i)=>sortedSection(section,sorts[`${generalView}-${i}`])):[{title:queueView==='pending'?'À corriger':queueView==='corrected'?'Corrigés':'Tous les résultats',columns:['Élève','Carte','Balises fausses','Temps'],rows:profileRows.map(r=>[labels.get(r.studentId)!,r.courseSnapshot.name,r.errors??'À corriger',formatTime(elapsed(r),true)])}]});
 const save=async(next=false,scannedErrors?:number,scanNext=false)=>{if(!edit||busy)return;let milliseconds:number|undefined;try{if(editTime)milliseconds=parseTime(timeText);}catch(e){s.notify((e as Error).message);return;}setBusy(true);if(await s.command({kind:'correct',id:uid(),at:now(),runId:edit.id,errors:scannedErrors??errors,expectedRevision:edit.revision,milliseconds})){const another=next?profileRows.find(r=>r.id!==edit.id&&r.errors===null&&(!scanNext||canScanCourse(r.courseSnapshot))):null;if(another){choose(another);if(scanNext){setAutoNextScan(true);setPunchScan(true);}}else setEdit(null);}setBusy(false);};
 const card=(r:Run)=><button title={`${labels.get(r.studentId)} · ${r.courseSnapshot.name} · ${formatTime(elapsed(r),true)}`} className={`correction-profile correction-summary ${r.errors===null?'uncorrected':'corrected'}`} key={r.id} aria-label={`Corriger ${labels.get(r.studentId)} · ${r.courseSnapshot.name}`} onClick={()=>choose(r)}><span className="profile-top"><span className="pupil-initial">{s.data.students.find(p=>p.id===r.studentId)?.firstName[0]}</span><span className="profile-state">{r.errors===null?'À CORRIGER':r.errors===0?'SANS FAUTE':'CORRIGÉ'}</span></span><strong className="profile-name">{labels.get(r.studentId)}</strong><span className="profile-course"><i style={{background:r.courseSnapshot.color}}/>{r.courseSnapshot.name}</span><span className="profile-result"><b>{formatTime(elapsed(r),true)}</b><span>{r.errors===null?'Valider les balises':`${r.errors} faute${r.errors>1?'s':''}`}</span></span><span className="profile-foot">{r.errors!==null&&routeBest(r)?<span className="personal-best"><Award size={14}/>Record de la carte</span>:<span>{r.errors===null?'Toucher pour corriger':'Toucher pour ajuster'}</span>}<LevelBadge value={level(r)}/></span></button>;
 const podium=(ranking:ReturnType<typeof rankRoute>)=><div className="podium-grid compact-podium">{ranking.filter(t=>t.rank<=3).slice(0,3).map(t=><div className={`podium-card podium-${t.rank}`} key={t.run.id}><span><Trophy size={16}/>TOP {t.rank}</span><strong>{labels.get(t.run.studentId)}</strong><p>{t.run.errors} balise(s) fausse(s) · {formatTime(elapsed(t.run),true)}</p></div>)}</div>;
 const [faults,setFaults]=useState(true);
 const waitingForTimes=pendingTimes.length>0||!centralRuns.length;
 const board=isCentral&&<div key={session.id} style={{display:rankingMode?'none':'contents'}}>
  <OfflineCorrectionBoard session={session}/>
 </div>;
 if(isCentral&&(!rankingMode||faults)){
  const numbers=teacherNumbers(s.data,session,className);
  const lessons=scope==='general'?classLessons:[session];
  const pupils=s.data.students.filter(p=>p.className===className&&(scope==='general'||session.studentIds.includes(p.id)));
  const scores=new globalThis.Map<string,number>();
  const keyOf=(item:{sessionId:string;studentId:string;courseId:string})=>JSON.stringify([item.sessionId,item.studentId,item.courseId]);
  for(const run of classRuns){
   if(run.end===undefined||run.errors===null)continue;
   const key=keyOf(run);
   scores.set(key,Math.min(scores.get(key)??Infinity,run.errors));
  }
  for(const carton of s.data.offlineCorrections||[]){
   const key=keyOf(carton);
   if(carton.attempt===1&&!scores.has(key))scores.set(key,carton.errors);
  }
  const totals=pupils.map(p=>{
   const counts:number[]=[];
   for(const lesson of lessons){
    if(!lesson.studentIds.includes(p.id))continue;
    for(const courseId of lesson.courseIds){
     const errors=scores.get(keyOf({sessionId:lesson.id,studentId:p.id,courseId}));
     if(errors!==undefined)counts.push(errors);
    }
   }
   return {id:p.id,count:counts.length,errors:counts.reduce((sum,n)=>sum+n,0)};
  }).sort((a,b)=>Number(!a.count)-Number(!b.count)||a.errors-b.errors||numbers[a.id]-numbers[b.id]);
  let rank=0;
  const report:ReportSection={title:'Fautes',columns:['Rang','Élève','N°','Cartes corrigées','Balises fausses'],
   rows:totals.map((t,i)=>{
    if(!i||t.errors!==totals[i-1].errors)rank=i+1;
    return [t.count?rank:'—',labels.get(t.id)!,numbers[t.id]??'—',t.count,t.count?t.errors:'—'];
   })};
  return <div className={rankingMode?'results-page page-enter':'results-page page-enter c-results'}>
   <div className="results-commandbar"><div className="results-views workspace-switch primary-results-tabs" role="tablist" aria-label="Espace résultats">
    <button role="tab" aria-selected={!rankingMode} className={!rankingMode?'active':''} onClick={()=>setLessonView('corrections')}>Correction</button>
    <button role="tab" aria-selected={rankingMode} className={rankingMode?'active':''} onClick={()=>{setFaults(waitingForTimes);setLessonView('rankings');}}>Classement</button>
   </div>{scanControls}</div>
   {!rankingMode&&<div className="c-transfer-status" role="status" aria-label="État des transferts"><span><Check size={16}/>{centralRuns.length} chronos reçus</span><span className={pendingCards.length?'attention':''}>{pendingCards.length} cartons à corriger</span>{pendingTimes.length>0&&<span className="attention">{pendingTimes.length} chronos à recevoir</span>}<span>QR : {s.offline?.importedPosts?.join(' + ')||'aucun'}</span></div>}
   {board}
   {rankingMode&&<>
    <div className="results-filterbar results-ranking-filters">
     <div className="results-scope" role="tablist" aria-label="Périmètre des classements">
      <button role="tab" aria-selected={scope==='lesson'} className={scope==='lesson'?'active':''} onClick={()=>setScope('lesson')}>Cette leçon</button>
      <button role="tab" aria-selected={scope==='general'} className={scope==='general'?'active':''} onClick={()=>setScope('general')}>Toutes les leçons</button>
     </div>
     <div className="results-views filter-modes"><button className="active" aria-pressed="true">Fautes</button><button onClick={()=>setFaults(false)}>Classements avec chronos</button></div>
    </div>
    <p className="pd-rule">Classement provisoire par nombre croissant de fautes. Seuls les cartons enregistrés comptent.</p>
    {renderRankingTable(report,'faults')}
   </>}
   {qrControl}{prepControl}
  </div>;
 }
 return <div className="results-page page-enter">{board}<div className="print-banner"><strong>{className}</strong><span>{makeReport().subtitle}</span></div>
<div className="results-commandbar"><div className="results-views workspace-switch primary-results-tabs" role="tablist" aria-label="Espace résultats"><button role="tab" aria-selected={!rankingMode} className={!rankingMode?'active':''} onClick={()=>{setLessonView('corrections');setSearch('');}}>Correction <span>{classRuns.filter(r=>r.sessionId===session.id&&r.end!==undefined&&r.errors===null).length}</span></button><button role="tab" aria-selected={rankingMode} className={rankingMode?'active':''} onClick={()=>{setLessonView('rankings');setSearch('');}}>Classement</button></div>

 <div className="list-toolbar"><div className="head-actions">{isCentral&&scanControls}{!rankingMode&&<button className="button history-button" onClick={()=>setHistory(true)}><History size={17}/>Historique des corrections</button>}<button className="button" disabled={!visibleRows.length||busy} onClick={async()=>{setBusy(true);try{await exportResultPDF(makeReport(),`ORun_${scope}_${session.date}.pdf`);}catch(e){s.notify((e as Error).message);}finally{setBusy(false);}}}><FileText size={18}/>PDF</button><button className="button primary" disabled={!visibleRows.length} onClick={()=>setExporting(true)}><Download size={18}/>iDoceo</button></div></div></div>
 {!rankingMode?<><div className="results-filterbar"><div className="results-views filter-modes" role="tablist" aria-label="Organisation des résultats"><button role="tab" aria-selected={group==='courses'} className={group==='courses'?'active':''} onClick={()=>{setGroup('courses');setSearch('');}}><Map size={17}/>Par carte</button><button role="tab" aria-selected={group==='students'} className={group==='students'?'active':''} onClick={()=>{setGroup('students');setSearch('');}}><Users size={17}/>Par élève</button></div><div className="queue-tabs" role="tablist" aria-label="File de correction">{([['pending','À corriger',pending],['corrected','Corrigés',rows.length-pending],['all','Tous',rows.length]] as const).map(([id,title,count])=><button key={id} role="tab" aria-selected={queueView===id} className={queueView===id?'active':''} onClick={()=>setQueueView(id)}>{title}<span>{count}</span></button>)}</div></div>
 {group==='courses'&&availableCorrectionGroups.length>0&&<div className="results-card-rail" role="group" aria-label="Cartes à corriger"><span className="rail-caption">Cartes</span>{availableCorrectionGroups.map(g=><button type="button" key={g.key} aria-pressed={activeCorrectionKey===g.key} className={activeCorrectionKey===g.key?'active':''} style={{'--card-color':g.course.color} as CSSProperties} onClick={()=>setSelectedCorrectionCard(g.key)}><i aria-hidden="true"/>{g.course.name}<small>{g.runs.filter(inQueue).length}</small></button>)}</div>}
 {group==='students'&&<div className="results-student-toolbar"><label className="search"><Search size={17}/><input aria-label="Rechercher un résultat" placeholder="Rechercher un élève…" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>}
 {group==='courses'?availableCorrectionGroups.filter(g=>g.key===activeCorrectionKey).map(g=><section className="route-correction" key={g.key}><div className="route-title"><h2><CourseTag course={g.course}/></h2><span>{g.runs.filter(r=>r.errors===null).length} à corriger · {g.runs.filter(r=>r.errors!==null).length} corrigés</span></div><ViewportGrid key={g.key+queueView} className="correction-grid" overview minWidth={130} maxColumns={7} minTileHeight={64} mobileRowHeight={100} label="Pages des corrections">{g.runs.filter(r=>matches(r.studentId)&&inQueue(r)).map(card)}</ViewportGrid></section>):<ViewportGrid key={queueView+search} className="pupil-correction-grid" overview rowHeight={180} label="Pages des élèves à corriger">{[...new Set(profileRows.map(r=>r.studentId))].map(id=><section className="pupil-correction" key={id}><h2>{labels.get(id)}</h2>{profileRows.filter(r=>r.studentId===id).map(r=><button className="pupil-course-row" key={r.id} aria-label={`Corriger ${labels.get(id)} · ${r.courseSnapshot.name}`} onClick={()=>choose(r)}><CourseTag course={r.courseSnapshot}/><span>{r.errors===null?'À corriger':`${r.errors} balise(s) fausse(s)`}</span><b>{formatTime(elapsed(r),true)}</b></button>)}</section>)}</ViewportGrid>}
 {!profileRows.length&&rows.length>0&&<Empty title={queueView==='pending'?'Tout est corrigé !':'Aucun résultat dans cette vue.'}><p>{queueView==='pending'?'Les prochaines arrivées apparaîtront ici automatiquement.':'Choisissez une autre file de correction.'}</p></Empty>}</>:<><div className="results-filterbar results-ranking-filters"><div className="results-scope" role="tablist" aria-label="Périmètre des classements"><button role="tab" aria-label="Classement de cette leçon" aria-selected={scope==='lesson'} className={scope==='lesson'?'active':''} onClick={()=>setScope('lesson')}>Cette leçon</button><button role="tab" aria-label="Classement de toutes les leçons" aria-selected={scope==='general'} className={scope==='general'?'active':''} onClick={()=>setScope('general')}>Toutes les leçons</button></div><div className="ranking-view-tabs results-views filter-modes" role="tablist" aria-label="Type de classement">{isCentral&&<button role="tab" aria-selected={false} onClick={()=>setFaults(true)}>Fautes</button>}{([['all','Général'],['courses','Par carte'],['beacons','Balises'],['students','Par élève']] as const).map(([id,title])=><button role="tab" key={id} aria-selected={generalView===id} className={generalView===id?'active':''} onClick={()=>{setGeneralView(id);setSearch('');}}>{title}</button>)}</div></div>
 {generalView==='courses'?<>{groups.length>0&&<div className="results-card-rail" role="group" aria-label="Cartes du classement"><span className="rail-caption">Cartes</span>{groups.map(g=><button type="button" key={g.key} aria-pressed={activeRankingKey===g.key} className={activeRankingKey===g.key?'active':''} style={{'--card-color':g.course.color} as CSSProperties} onClick={()=>setSelectedRankingCard(g.key)}><i aria-hidden="true"/>{g.course.name}</button>)}</div>}{sections.map((section,i)=>({section,i})).filter(({i})=>groups[i]?.key===activeRankingKey).map(({section,i})=><section className="route-ranking" key={groups[i].key}><div className="route-title"><h2>{section.title}</h2></div>{podium(groups[i].ranking)}{renderRankingTable(section,`${generalView}-${i}`)}</section>)}</>:generalView==='students'?<><div className="results-student-toolbar"><label className="search"><Search size={17}/><input aria-label="Rechercher un résultat" placeholder="Rechercher un élève…" value={search} onChange={e=>setSearch(e.target.value)}/></label>{sections.length>0&&<label className="results-student-select"><span>Élève</span><select aria-label="Élève du classement" value={activeStudentTitle} onChange={e=>setSelectedRankingStudent(e.target.value)}>{sections.map(section=><option key={section.title} value={section.title}>{section.title}</option>)}</select></label>}</div>{sections.map((section,i)=>({section,i})).filter(({section})=>section.title===activeStudentTitle).map(({section,i})=><section className="student-ranking" key={section.title}><h2>{section.title}</h2>{renderRankingTable(section,`${generalView}-${i}`)}</section>)}</>:<>{overall.some(t=>t.rank!==null)&&<div className="podium-grid compact-podium">{overall.filter(t=>t.rank!==null&&t.rank<=3).slice(0,3).map(t=><div key={t.studentId} className={`podium-card podium-${t.rank}`}><span><Trophy size={16}/>TOP {t.rank}</span><strong>{labels.get(t.studentId)}</strong><p>{detail(t)}</p></div>)}</div>}{renderRankingTable(sections[0],`${generalView}-0`)}{overall.some(t=>t.pending>0)&&<p className="pending-summary">{overall.reduce((n,t)=>n+t.pending,0)} chrono(s) reçu(s) mais carton(s) à corriger : exclus du classement provisoire.</p>}</>}

 </>}
 {!visibleRows.length&&<Empty title={search?'Aucun élève trouvé.':'Les résultats arrivent avec les élèves.'}><p>Les cartes terminées apparaîtront ici.</p></Empty>}
 {edit&&<Dialog wide={punchScan} title={`Résultat · ${labels.get(edit.studentId)}`} onClose={()=>setEdit(null)}>
  {punchScan?<PunchScanner saving={busy} key={edit.id} autoStart={autoNextScan} onApplyNext={profileRows.some(r=>r.id!==edit.id&&r.errors===null&&canScanCourse(r.courseSnapshot))?count=>void save(true,count,true):undefined} commitLabel="Enregistrer les points" initialModel={edit.courseSnapshot.correction?.model??'cards-6'} initialReference={referenceForCourse(edit.courseSnapshot)} onCancel={()=>setPunchScan(false)} onApply={count=>{setErrors(count);setPunchScan(false);void save(false,count);}}/>:<><div className="correction-header"><CourseTag course={edit.courseSnapshot}/>
   {!editTime?<button type="button" className="correction-time-edit" aria-label="Modifier le chrono" onClick={()=>setEditTime(true)}><strong className="mono">{formatTime(elapsed(edit),true)}</strong><span>✎ Modifier</span></button>
    :<label className="correction-time-input"><span>Corriger le temps (mm:ss.d)</span><input aria-label="Temps corrigé" autoFocus inputMode="decimal" value={timeText} onChange={e=>setTimeText(e.target.value)} placeholder="01:24.5"/></label>}
  </div>
  <button type="button" className="button danger" disabled={busy} onClick={async()=>{
    if(!window.confirm(`Supprimer le passage de ${labels.get(edit.studentId)} sur ${edit.courseSnapshot.name}, avec son chrono et sa correction ?`))return;
    setBusy(true);
    try{if(await s.command({kind:'removeResult',id:uid(),at:now(),runId:edit.id,expectedRevision:edit.revision})){setEdit(null);s.notify('Passage supprimé.');}}finally{setBusy(false);}
   }}>Supprimer ce passage</button>
  {edit.manualTimeMs!==undefined&&<p className="muted compact">Chrono corrigé manuellement : l’historique conserve la modification.</p>}
  {canScanCourse(edit.courseSnapshot)&&<button className="button" onClick={()=>setPunchScan(true)}><ScanLine size={18}/>Scanner le carton · expérimental</button>}
  <div className="control-count"><span>Balises fausses</span><div className="stepper"><button aria-label="Retirer une erreur" disabled={errors<=0} onClick={()=>setErrors(errors-1)}><Minus size={18}/></button><input aria-label="Nombre de balises fausses" type="number" min={0} max={edit.courseSnapshot.controls} value={errors} onChange={e=>setErrors(Math.max(0,Math.min(edit.courseSnapshot.controls,Math.trunc(+e.target.value))))}/><button aria-label="Ajouter une erreur" disabled={errors>=edit.courseSnapshot.controls} onClick={()=>setErrors(errors+1)}><Plus size={18}/></button></div></div>
  <div className="error-shortcuts">{Array.from({length:Math.min(12,edit.courseSnapshot.controls)+1},(_,i)=><button data-faults={i} aria-pressed={errors===i} className={errors===i?'active':''} key={i} aria-label={`${i} balise${i>1?'s':''} fausse${i>1?'s':''}`} onClick={()=>setErrors(i)}>{i}</button>)}</div>
  <div className="correction-preview"><strong>{errors} balise(s) fausse(s)</strong><LevelBadge value={level({...edit,errors})}/></div>
  <div className="dialog-actions"><button className="button" disabled={busy} onClick={()=>void save(true)}>Enregistrer & suivant</button><button className="button primary" disabled={busy} onClick={()=>void save()}>Enregistrer le résultat</button></div>
  <details onToggle={e=>setReopen(e.currentTarget.open)}><summary>Annuler cette arrivée</summary>{reopen&&<><p className="muted compact">Le chrono reprendra depuis le départ initial.</p><Field label="Motif"><input value={reason} onChange={e=>setReason(e.target.value)}/></Field><button className="button" disabled={!reason.trim()||busy} onClick={async()=>{setBusy(true);if(await s.command({kind:'reopen',id:uid(),at:now(),runId:edit.id,reason}))setEdit(null);setBusy(false);}}>Réouvrir le passage</button></>}</details></>}
 </Dialog>}
 {exporting&&<Dialog title="Exporter vers iDoceo" onClose={()=>setExporting(false)}><p>{scope==='general'?'Cumul de toutes les leçons disponibles':'Résultats de cette leçon'} · {className}</p><div className="export-options"><button className={wideExport?'active':''} onClick={()=>setWideExport(true)}><Users size={23}/><strong>Une ligne par élève</strong><small>Fautes, temps et niveau par carte.</small></button><button className={!wideExport?'active':''} onClick={()=>setWideExport(false)}><Map size={23}/><strong>Détail des cartes</strong><small>Une ligne par carte effectuée.</small></button></div><p className="muted compact">Les niveaux 1 à 4 proviennent de vos barèmes. Sans barème, le niveau reste vide : aucune évaluation n’est inventée.</p><div className="dialog-actions"><button className="button primary" onClick={()=>{download(`ORun_iDoceo_${scope}_${session.date}.csv`,gradebookCSV(s.data,visibleRows,wideExport),'text/csv;charset=utf-8');setExporting(false);s.notify('Fichier iDoceo téléchargé. Associez les colonnes lors de l’import.');}}><Download size={17}/>Télécharger pour iDoceo</button></div></Dialog>}
 {history&&<Dialog wide title="Historique des corrections" onClose={()=>setHistory(false)}>
  <p className="history-intro">Une erreur de saisie ? Ouvrez un résultat pour modifier les balises ou le chrono. Le classement sera recalculé automatiquement.</p>
  <div className="history-list">{all.filter(r=>r.end!==undefined&&r.errors!==null).slice().sort((a,b)=>(b.end??0)-(a.end??0)).map(r=><div className="history-row" key={r.id}>
   <div className="history-student"><strong>{labels.get(r.studentId)}</strong><span>{r.courseSnapshot.name} · {r.errors} faute{r.errors!==1?'s':''} · {formatTime(elapsed(r),true)}</span></div>
   <button type="button" className="button history-edit" onClick={()=>{setHistory(false);choose(r);}}><Pencil size={16}/>Modifier</button>
  </div>)}</div>
  {!all.some(r=>r.end!==undefined&&r.errors!==null)&&<Empty title="Aucune correction enregistrée."/>}
  <details className="history-audit"><summary>Voir les modifications précédentes</summary><div className="audit-list">{s.data.audit.filter(a=>a.runId&&all.some(r=>r.id===a.runId)).slice().reverse().map(a=><div key={a.id}><strong>{labels.get(all.find(r=>r.id===a.runId)!.studentId)}</strong><p>{a.detail}</p><small>{new Date(a.at).toLocaleString('fr-FR')} · {a.actor}</small></div>)}</div></details>
 </Dialog>}
 {qrControl}{prepControl}
 </div>;
}

export function LessonResults(props:Parameters<typeof CourseResults>[0]){
 const s=useStore(),[pose,setPose]=useState(!!props.session.poseDepose&&!s.data.runs.some(r=>r.sessionId===props.session.id));
 const available=props.session.poseDepose||s.data.sessions.some(l=>l.poseDeposeTasks?.length&&(!l.className||l.className===props.className));
 return <>{available&&<div className="pd-results-choice" role="group" aria-label="Rubrique du classement"><button className={`button ${!pose?'active':''}`} aria-pressed={!pose} onClick={()=>setPose(false)}>Course d’orientation</button><button className={`button ${pose?'active':''}`} aria-pressed={pose} onClick={()=>setPose(true)}>Pose-dépose</button></div>}{pose&&available?<PoseDeposeRanking session={props.session} className={props.className}/>:<CourseResults {...props}/>}</>;
}
