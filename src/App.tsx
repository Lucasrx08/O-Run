import {LessonAttendance} from './components/LessonAttendance';
import {PoseDepose} from './pages/PoseDepose';
import {useEffect,useState} from 'react';
import {ArrowLeft,Check,ChevronRight,Copy,LockKeyhole,Pencil,Settings,Timer,Monitor} from 'lucide-react';
import {useStore,configCommand} from './store';
import {classNames,copyLesson,type LessonTemplate} from './domain/classroom';
import {Classes,ClassDetail} from './pages/Classrooms';
import {LessonCards} from './pages/LessonCards';
import {RunBoard} from './pages/RunBoard';
import {LessonResults} from './pages/LessonResults';
import {LessonDevices} from './pages/LessonDevices';
import {TabletKiosk} from './pages/TabletKiosk';
import {SettingsPage} from './pages/Settings';
import {Dialog,Empty,Field} from './components/ui';

import {Share2} from 'lucide-react';
function ShareApp(){
 const [open,setOpen]=useState(false),[qr,setQr]=useState('');
 const url=new URL(import.meta.env.BASE_URL,location.href.split(/[?#]/)[0]).href;
 useEffect(()=>{if(open)import('qrcode').then(({default:qr})=>qr.toDataURL(url,{width:256})).then(setQr).catch(()=>setQr(''));},[open,url]);
 return <><button className="icon-button share-app" aria-label="Partager O’Run" onClick={()=>setOpen(true)}><Share2 size={20}/></button>{open&&<Dialog title="Partager O’Run" onClose={()=>setOpen(false)}><div className="share-content">{qr&&<img src={qr} alt="QR code pour ouvrir O’Run" width="256" style={{maxWidth:'100%'}}/>}<p>Scanne ce code avec l’autre tablette pour ouvrir O’Run.</p><a href={url}>{url}</a></div></Dialog>}</>;
}
export default function App(){
 const s=useStore();
 const [className,setClassName]=useState<string|null>(()=>sessionStorage.getItem('orun-active-class')),[tab,setTab]=useState<'lessons'|'students'>(()=>sessionStorage.getItem('orun-class-tab')==='students'?'students':'lessons');
 const [lessonView,setLessonView]=useState<'devices'|'cards'|'field'|'results'|'pose-depose'|null>(null),[clipboard,setClipboard]=useState<LessonTemplate|null>(null);
 const [teacherAccess,setTeacherAccess]=useState(false),[stationSettings,setStationSettings]=useState(false);
 const [poseEnabled,setPoseEnabled]=useState(false),[metadata,setMetadata]=useState(false),[name,setName]=useState(''),[date,setDate]=useState(''),[saving,setSaving]=useState(false);
 const teacher=s.role==='teacher',session=s.data.sessions.find(l=>l.id===s.sessionId);
 const inferredClass=session?.className||s.data.students.find(p=>session?.studentIds.includes(p.id))?.className||classNames(s.data)[0]||'';
 const currentClass=className&&classNames(s.data).includes(className)?className:inferredClass,active=s.data.runs.filter(r=>r.end===undefined);
 const workMode=s.role==='departure'?'departures':s.role==='arrival'?'arrivals':s.mode;
 const central=s.offline?.post==='C'&&s.offline.sessionId===session?.id;
 const tabletSession=['A','B','AB'].includes(s.offline?.post||'')?s.data.sessions.find(l=>l.id===s.offline?.sessionId):undefined;
 const pupilTablet=!!tabletSession;
 const field=teacher?(lessonView?(central&&lessonView==='field'?'results':workMode==='control'?'results':['departures','arrivals'].includes(workMode)?'field':lessonView):null):'field';
 const postLabel=s.offline?.post==='AB'?`iPad A + B · ${s.offline.studentIds.length} élèves`:s.offline?.post==='A'||s.offline?.post==='B'?`iPad ${s.offline.post} · ${s.offline.studentIds.length} élèves`:s.offline?.post==='C'?'Poste C · Corrections':workMode==='arrivals'?'Poste d’arrivée':workMode==='departures'?'Poste de départ':workMode==='control'?'Poste de pilotage':'';

 useEffect(()=>{if(className)sessionStorage.setItem('orun-active-class',className);else sessionStorage.removeItem('orun-active-class');sessionStorage.setItem('orun-class-tab',tab);},[className,tab]);
 useEffect(()=>{setTeacherAccess(false);setStationSettings(false);},[s.offline?.post,s.offline?.sessionId]);
 const home=()=>{setStationSettings(false);setClassName(null);setLessonView(null);s.go('home');};
 const openClass=(n:string)=>{setClassName(n);setLessonView(null);setTab(s.data.students.some(p=>p.className===n)?'lessons':'students');s.go('home');};
 const openLesson=(id:string)=>{const chosen=s.data.sessions.find(l=>l.id===id);s.setSessionId(id);setLessonView(workMode==='control'||(!chosen?.poseDepose&&s.offline?.post==='C'&&s.offline.sessionId===id)?'results':workMode==='departures'||workMode==='arrivals'||(['A','B','AB'].includes(s.offline?.post||'')&&s.offline?.sessionId===id)?'field':chosen?.poseDepose||!chosen?.deviceMode?'cards':'devices');s.go('home');};
 useEffect(()=>{if(['departures','arrivals','control'].includes(s.view)){setClassName(inferredClass);setLessonView(s.view==='control'?'results':'field');}},[s.view,inferredClass]);
 const jumpToRun=()=>{const r=active[0];if(!r)return;s.setSessionId(r.sessionId);setClassName(s.data.students.find(p=>p.id===r.studentId)?.className||'');setLessonView('field');s.go('home');};
 if(pupilTablet&&!teacherAccess&&tabletSession)return <TabletKiosk session={tabletSession} onUnlock={()=>{s.setSessionId(tabletSession.id);setTeacherAccess(true);setClassName(tabletSession.className||inferredClass);setLessonView('field');s.go('home');}}/>;
 // Les élèves restent dans le kiosque ; les réglages sont accessibles après le code enseignant.
 // Le déverrouillage ouvre seulement les commandes des chronos et de leur transfert QR.
 if(pupilTablet&&teacherAccess&&tabletSession)return <div className="app terrain-mode tablet-teacher-mode">
  <header className="app-header"><div className="header-inner"><span className="brand"><img src="./logo.svg" alt=""/><strong>O’Run<span>.</span></strong></span><div className="header-actions"><span className="post-badge">{postLabel}</span><button className="button" onClick={()=>setStationSettings(v=>!v)}>{stationSettings?'Retour aux chronos':'Changer de poste / leçon'}</button><button className="button kiosk-lock-button" onClick={()=>setTeacherAccess(false)}><LockKeyhole size={17}/>Verrouiller la vue élèves</button></div></div></header>
  <main id="main" className={`main-content ${stationSettings?'station-settings-content':'field-content'}`}>{stationSettings?<SettingsPage onManage={home}/>:<RunBoard key={tabletSession.id+inferredClass} session={tabletSession} className={tabletSession.className||inferredClass}/>}</main>
  {s.notice&&<div className="toast" role="status"><Check size={19}/><span>{s.notice}</span></div>}
 </div>;
 return <div className={`app ${field&&session?.poseDepose?'has-pose-depose':''} ${s.view!=='settings'?'screen-workspace':''} ${field&&s.view!=='settings'?'lesson-workspace':''} ${field==='field'&&s.view!=='settings'?'terrain-mode':''}`}><a className="skip" href="#main">Aller au contenu</a>
 <header className="app-header"><div className="header-inner"><button className="brand" onClick={home} aria-label="O’Run accueil"><img src="./logo.svg" alt=""/><strong>O’Run<span>.</span><small>LE TERRAIN DE JEU</small></strong></button>{field&&session&&teacher&&<nav className="header-context" aria-label="Navigation de la leçon"><button className="icon-button" aria-label="Mes classes" title="Mes classes" onClick={home}><ArrowLeft size={16}/></button><button onClick={()=>openClass(currentClass)}>{currentClass}</button><ChevronRight size={14}/><h1>{session.name}</h1><button className="icon-button" aria-label="Modifier la leçon" onClick={()=>{setName(session.name);setDate(session.date);setPoseEnabled(!!session.poseDepose);setMetadata(true);}}><Pencil size={17}/></button><time dateTime={session.date}>{new Date(session.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}</time></nav>}<div className="header-actions">{postLabel&&<span className="post-badge">{postLabel}</span>}{pupilTablet&&teacherAccess&&<button className="button kiosk-lock-button" onClick={()=>{setTeacherAccess(false);setLessonView('field');s.go('home');}}><LockKeyhole size={17}/>Verrouiller la vue élèves</button>}{active.length>0&&<button className="live-pill" onClick={jumpToRun}><Timer size={15}/>{active.length} en course</button>}<span className="demo-tag">{s.room?'Partagé':'Local'}</span>{s.pending>0&&<button className="pending-pill" onClick={()=>s.go('settings')}>{s.pending} en attente</button>}{s.protectedData&&<button className="icon-button" aria-label="Verrouiller" onClick={s.lockNow}><LockKeyhole size={19}/></button>}<button className="icon-button" aria-label="Réglages" onClick={()=>s.go('settings')}><Settings size={21}/></button></div></div></header>
 <main id="main" tabIndex={-1} className={`main-content ${field==='field'?'field-content':''}`}>
 {s.view==='settings'?<><button className="back-link" onClick={()=>s.go('home')}><ArrowLeft size={16}/>Retour</button><SettingsPage onManage={home}/></>:teacher&&!className&&!lessonView?<><Classes open={openClass}/><ShareApp/></>:<>
 {teacher&&!field&&<nav className="breadcrumbs" aria-label="Fil d’Ariane"><button onClick={home}>Mes classes</button><ChevronRight size={14}/>{field?<><button onClick={()=>openClass(currentClass)}>{currentClass}</button><ChevronRight size={14}/><span>{session?.name}</span></>:<span>{currentClass}</span>}</nav>}
 {field?session?<><div className="page-heading lesson-heading lesson-heading-stable">{!teacher&&<div className="lesson-heading-meta"><div className="title-with-action"><h1>{session.name}</h1>{teacher&&<button className="icon-button" aria-label="Modifier la leçon" onClick={()=>{setName(session.name);setDate(session.date);setPoseEnabled(!!session.poseDepose);setMetadata(true);}}><Pencil size={17}/></button>}</div><p className="page-intro">{!teacher&&classNames(s.data).length>1?<select aria-label="Classe affichée" value={currentClass} onChange={e=>setClassName(e.target.value)}>{classNames(s.data).map(n=><option key={n}>{n}</option>)}</select>:currentClass}<span className="separator">·</span>{new Date(session.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long'})}</p></div>}
 {teacher&&<LessonAttendance key={session.id+currentClass} session={session} className={currentClass}/>}
 {teacher&&workMode==='complet'&&<div className="lesson-heading-controls"><button type="button" className={field==='devices'?'lesson-mode-shortcut active':'lesson-mode-shortcut'} onClick={()=>setLessonView('devices')}><Monitor size={16}/>{session.poseDepose?'Appareils':'Organisation'}</button>{<div className="section-tabs lesson-tabs" role="tablist" aria-label="Leçon"><button role="tab" aria-selected={field==='cards'} className={field==='cards'?'active':''} onClick={()=>setLessonView('cards')}>Cartes<span>{session.courseIds.length}</span></button>{!central&&<button role="tab" aria-selected={field==='field'} className={field==='field'?'active':''} onClick={()=>setLessonView('field')}>Départs & arrivées</button>}{session.poseDepose&&<button role="tab" aria-selected={field==='pose-depose'} className={field==='pose-depose'?'active':''} disabled={!session.deviceMode} title={!session.deviceMode?'Configurez les cartes puis les appareils pour continuer.':undefined} onClick={()=>setLessonView('pose-depose')}>Pose-dépose</button>}<button role="tab" aria-selected={field==='results'} className={field==='results'?'active':''} onClick={()=>setLessonView('results')}>{central?'Correction & résultats':'Résultats'}</button></div>}</div>}</div>

 {field==='pose-depose'?<PoseDepose key={session.id} session={session} className={currentClass}/>:field==='devices'?<LessonDevices key={session.id} session={session} onContinue={mode=>setLessonView(session.poseDepose?'pose-depose':mode===1?'field':'results')}/>:field==='cards'?<LessonCards key={session.id} session={session} className={currentClass} onCopy={()=>{setClipboard(copyLesson(s.data,session));s.notify('Leçon copiée. Ouvrez une classe pour la coller.');}} onStart={()=>setLessonView(session.poseDepose?'devices':session.deviceMode===1?'field':session.deviceMode?'results':'devices')} nextLabel={session.poseDepose?'Choisir les appareils':session.deviceMode?'Ouvrir ma leçon':'Choisir les appareils'}/>:field==='results'?<LessonResults key={session.id+currentClass+workMode} session={session} className={currentClass} correctionOnly={workMode==='control'||central}/>:<RunBoard key={session.id+currentClass} session={session} className={currentClass}/>}
 </>:<Empty title="Aucune leçon disponible."/>:<ClassDetail key={currentClass} className={currentClass} tab={tab} setTab={setTab} openLesson={openLesson} renamed={setClassName} clipboard={clipboard} setClipboard={setClipboard}/>}
 </>}
 </main><footer className="app-footer"><span>O’Run · Créé par L. RIGAUX · Le Bon Sauveur — Saint-Lô</span><span>{s.room?s.connection:'Enregistré sur cet appareil'}</span></footer>
 {s.notice&&<div className="toast" role="status"><Check size={19}/><span>{s.notice}</span></div>}
 {metadata&&session&&<Dialog title="Modifier la leçon" onClose={()=>setMetadata(false)}><form onSubmit={async e=>{e.preventDefault();if(saving)return;setSaving(true);if(name.trim()&&await s.command(configCommand({...s.data,sessions:s.data.sessions.map(l=>l.id===session.id?{...l,name:name.trim(),date,poseDepose:poseEnabled}:l)},'Leçon enregistrée'))){setMetadata(false);if(poseEnabled!==!!session.poseDepose)setLessonView('cards');}setSaving(false);}}><Field label="Nom de la leçon"><input autoFocus required value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="Date"><input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></Field><label className="pd-lesson-option"><input type="checkbox" checked={poseEnabled} onChange={e=>setPoseEnabled(e.target.checked)}/>Pose-dépose</label><div className="dialog-actions"><button className="button primary" disabled={saving}>Enregistrer</button></div></form></Dialog>}
 </div>;
}
