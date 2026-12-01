import {describe,it,expect} from 'vitest';
import {createClass,addClassStudents,createLesson} from '../src/domain/classroom';
import {emptyData} from '../src/domain/demo';
import {apply,elapsed,parseTime} from '../src/domain/engine';
import {validateSessionPack,alphabeticalStudents,splitAlphabetical,createSessionPack,importSessionPack,exportTimes,mergeTimes} from '../src/domain/offline';
import type {Data,OfflineConfig,Student} from '../src/domain/types';
import {openTimes,sealTimes} from '../src/services/offlineTransfer';

function fixture(){
 let data=createClass(emptyData(),'3e Alphas',()=> 'seq');
 const names=['Martin','André','Zola','Bernard','Garcia','Durand','Petit'];
 const pupils:Student[]=names.map((lastName,i)=>({id:`student-${i}`,firstName:'Élève',lastName,className:'3e Alphas'}));
 data=addClassStudents(data,'3e Alphas',pupils);
 const created=createLesson(data,'3e Alphas','Leçon test','2026-10-24',undefined,(()=>{let n=0;return ()=>`id-${++n}`})(),{cards:6,controls:6});
 return {data:created.data,session:created.session,pupils};
}
const transferKey='ab'.repeat(32);

describe('Séance hors ligne A/B/C',()=>{
 it('répartit les élèves en deux moitiés alphabétiques équilibrées',()=>{
  const {data,session}=fixture();
  const sorted=alphabeticalStudents(data,session.id).map(s=>s.lastName);
  expect(sorted).toEqual(['André','Bernard','Durand','Garcia','Martin','Petit','Zola']);
  const split=splitAlphabetical(data,session.id);
  expect(split.A).toHaveLength(4);expect(split.B).toHaveLength(3);
  expect(split.A.map(id=>data.students.find(s=>s.id===id)!.lastName)).toEqual(sorted.slice(0,4));
  const moved=splitAlphabetical(data,session.id,split.A.slice(0,3));
  expect(moved.A).toHaveLength(3);expect(moved.B).toHaveLength(4);
 });
 it('prépare chaque tablette avec les mêmes identifiants de classe, de cartes et d’élèves',()=>{
  const {data,session}=fixture(),split=splitAlphabetical(data,session.id);
  const p=createSessionPack(data,session.id,'A',split.A,transferKey);
  const imported=importSessionPack(emptyData(),p);
  expect(imported.config).toMatchObject({post:'A',studentIds:split.A,sessionId:session.id});
  expect(imported.data.students.map(s=>s.id)).toEqual(split.A);
  expect(imported.data.students.every(s=>s.lastName.length===1)).toBe(true);
  expect(imported.data.sessions[0].courseIds).toEqual(session.courseIds);
  expect(imported.data.courses).toHaveLength(6);
 });
 it('installe A et B sur le même iPad dans les deux sens et exporte chaque groupe séparément',()=>{
  const {data,session}=fixture(),split=splitAlphabetical(data,session.id);
  for(const [first,second] of [['A','B'],['B','A']] as const){
   const preparation1=createSessionPack(data,session.id,first,split[first],transferKey);
   const preparation2=createSessionPack(data,session.id,second,split[second],transferKey);
   const one=importSessionPack(emptyData(),preparation1);
   const studentId=split[first][0],courseId=session.courseIds[0];
   const started=apply(one.data,{kind:'start',id:'op-1',at:100000,sessionId:session.id,courseId,students:[studentId],runIds:['run-1']});
   const ended=apply(started,{kind:'stop',id:'op-2',at:250000,runId:'run-1'});
   const both=importSessionPack(ended,preparation2,one.config);
   expect(both.config.post).toBe('AB');
   expect(new Set(both.config.studentIds)).toEqual(new Set(session.studentIds));
   expect(both.data.runs.map(r=>r.id)).toEqual(['run-1']);
   expect(both.data.sessions[0].studentIds).toHaveLength(7);
   expect(exportTimes(both.data,both.config,'A').post).toBe('A');
   expect(exportTimes(both.data,both.config,'B').post).toBe('B');
   expect(exportTimes(both.data,both.config,first).runs.map(r=>r.id)).toEqual(['run-1']);
   expect(exportTimes(both.data,both.config,second).runs).toHaveLength(0);
   expect(()=>importSessionPack(both.data,{...preparation1,transferKey:'cd'.repeat(32)},both.config)).toThrow(/incompatible/);
  }
 });
 it('fusionne les temps reçus après les corrections, sans doublons ni écrasement',()=>{
  const {data,session}=fixture(),split=splitAlphabetical(data,session.id);
  const central:OfflineConfig={post:'C',sessionId:session.id,studentIds:session.studentIds,groupA:split.A,groupB:split.B,transferKey};
  const p=createSessionPack(data,session.id,'A',split.A,transferKey);
  const tablet=importSessionPack(emptyData(),p);
  const studentId=split.A[0],courseId=session.courseIds[0];
  const start=apply(tablet.data,{kind:'start',id:'op-start',at:100000,sessionId:session.id,courseId,students:[studentId],runIds:['run-1']});
  const ended=apply(start,{kind:'stop',id:'op-stop',at:460000,runId:'run-1'});
  const corrected=apply(data,{kind:'offlineCorrect',id:'correction-1',at:470000,sessionId:session.id,studentId,courseId,attempt:1,errors:2});
  expect(corrected.runs).toHaveLength(0);expect(corrected.offlineCorrections).toHaveLength(1);
  const packet=exportTimes(ended,tablet.config);
  const merged=mergeTimes(corrected,central,packet);
  expect(merged.added).toBe(1);expect(merged.matched).toBe(1);
  expect(merged.data.runs[0]).toMatchObject({id:'run-1',errors:2,start:100000,end:460000});
  const again=mergeTimes(merged.data,central,packet);
  expect(again.added).toBe(0);expect(again.data.runs).toHaveLength(1);
  expect(again.data.offlineCorrections).toEqual(corrected.offlineCorrections);
  const retouched=apply(again.data,{kind:'offlineCorrect',id:'correction-time',at:480000,sessionId:session.id,studentId,courseId,attempt:1,errors:1,milliseconds:84500});
  expect(retouched.runs[0].errors).toBe(1);
  expect(elapsed(retouched.runs[0])).toBe(84500);
  expect(retouched.audit.at(-1)?.detail).toContain('Chrono rectifié');
 });
 it('rejette les fichiers mal affectés et les chronos modifiés',()=>{
  const {data,session}=fixture(),split=splitAlphabetical(data,session.id);
  const c:OfflineConfig={post:'C',sessionId:session.id,studentIds:session.studentIds,groupA:split.A,groupB:split.B,transferKey};
  const bad={kind:'orun-times-v1',post:'A',sessionId:session.id,createdAt:5,runs:[{id:'r',studentId:split.B[0],courseId:session.courseIds[0],start:100,end:200,pauses:[]}]};
  expect(()=>mergeTimes(data,c,bad)).toThrow(/mauvaise tablette/);
  expect(()=>mergeTimes(data,c,{...bad,sessionId:'autre'})).toThrow(/autre leçon/);
 });
 it('chiffre les fichiers de temps et refuse une autre clé de séance',async()=>{
  const {data,session}=fixture(),split=splitAlphabetical(data,session.id);
  const a:OfflineConfig={post:'A',sessionId:session.id,studentIds:split.A,transferKey};
  const c:OfflineConfig={post:'C',sessionId:session.id,studentIds:session.studentIds,groupA:split.A,groupB:split.B,transferKey};
  const pack=exportTimes(data,a),sealed=await sealTimes(pack,a);
  expect(sealed).not.toContain('student-');
  expect(await openTimes(sealed,c)).toEqual(pack);
  await expect(openTimes(sealed,{...c,transferKey:'cd'.repeat(32)})).rejects.toThrow(/déchiffrer/);
 });
});
it('corrige les temps saisis en minutes:secondes et rejette les valeurs invalides',()=>{
 expect(parseTime('01:24.5')).toBe(84500);expect(parseTime('1:24,5')).toBe(84500);
 expect(parseTime('13.2')).toBe(13200);
 expect(()=>parseTime('01:75')).toThrow();
 expect(()=>parseTime('abc')).toThrow();
});

it('supprime seulement la leçon ciblée, en gardant les autres leçons et les élèves',()=>{
 const {data,session,pupils}=fixture();
 const second=createLesson(data,'3e Alphas','Leçon suivante','2026-11-03',undefined,(()=>{let n=0;return ()=>`next-${++n}`})());
 const run=apply(second.data,{kind:'start',id:'start-delete-test',at:100000,sessionId:session.id,courseId:session.courseIds[0],students:[pupils[0].id],runIds:['run-delete-test']});
 expect(()=>apply(run,{kind:'deleteLesson',id:'delete-blocked',at:120000,sessionId:session.id,baseVersion:run.version})).toThrow(/Arrêtez les chronos/);
 const finished=apply(run,{kind:'stop',id:'stop-delete-test',at:140000,runId:'run-delete-test'});
 const removed=apply(finished,{kind:'deleteLesson',id:'delete-session',at:150000,sessionId:session.id,baseVersion:finished.version});
 expect(removed.sessions).toHaveLength(1);
 expect(removed.sessions[0].name).toBe('Leçon suivante');
 expect(removed.students).toHaveLength(pupils.length);
 expect(removed.courses).toHaveLength(6);
 expect(removed.runs).toHaveLength(0);
});
it('un QR A sur l’appareil enseignant conserve toutes les classes et les noms complets',()=>{const {data,session}=fixture(),split=splitAlphabetical(data,session.id);const prepared={...data,sessions:data.sessions.map(s=>({...s,deviceKey:transferKey,deviceMode:3 as const}))};const pack=createSessionPack(prepared,session.id,'A',split.A,transferKey);const result=importSessionPack(prepared,pack);expect(result.data.students).toEqual(data.students);expect(result.data.sessions[0].studentIds).toEqual(session.studentIds);expect(result.config.studentIds).toEqual(split.A);});

it('conserve les numéros de la liste initiale sur B seul puis après ajout de A',()=>{
 const {data,session}=fixture(),groups=splitAlphabetical(data,session.id,['student-0','student-3']);
 const b=importSessionPack(emptyData(),createSessionPack(data,session.id,'B',groups.B,transferKey));
 const numbers=b.data.sessions[0].classNumbers!;
 for(const id of groups.B)expect(numbers[id]).toBe(data.students.findIndex(p=>p.id===id)+1);
 const ab=importSessionPack(b.data,createSessionPack(data,session.id,'A',groups.A,transferKey),b.config);
 data.students.forEach((p,i)=>expect(ab.data.sessions[0].classNumbers![p.id]).toBe(i+1));
});

it('conserve le numéro 24 après trois absences et le transmet à la tablette B',async()=>{
 const {createClass,addClassStudents,createLesson}=await import('../src/domain/classroom');
 const {emptyData}=await import('../src/domain/demo');
 const name='Classe entière';
 const pupils=Array.from({length:24},(_,i)=>({id:'s'+(i+1),firstName:'Élève',lastName:String(i+1).padStart(2,'0'),className:name}));
 const d=addClassStudents(createClass(emptyData(),name),name,pupils);
 const {data,session}=createLesson(d,name,'CO','2026-12-01',undefined,undefined,{cards:5,controls:4,correctionModel:'cards-4',attendance:{s1:'absent',s3:'dispensed',s6:'absent'}});
 expect(session.studentIds).toHaveLength(21);
 expect(session.classNumbers?.s24).toBe(24);
 const pack=createSessionPack(data,session.id,'B',['s24'],'ab'.repeat(32));
 expect(validateSessionPack(pack).session.classNumbers).toEqual({s24:24});
});
