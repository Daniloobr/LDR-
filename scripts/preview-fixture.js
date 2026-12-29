import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { openStore } from '../store.js';
import { transform, localDate, shiftDate } from '../transform.js';
import { parseAdvancedGoal } from '../goals-v2.js';
import { manualPr } from '../prs.js';

// Somente para inspeção visual. Usa uma pasta temporária própria e dados fictícios.
const directory=mkdtempSync(join(tmpdir(),'ldr-preview-'));
const path=join(directory,'preview.sqlite');
const today=localDate(new Date(),'America/Sao_Paulo');
const store=openStore(path);
const activities=[0,2,4,7].map((d,i)=>({activityId:100+i,startTimeLocal:shiftDate(today,-d)+' 08:00:00',
  activityType:{typeKey:'running'},distance:[5000,6500,4200,8000][i],duration:[1530,2040,1350,2600][i]}));
store.saveSnapshot(transform({start:shiftDate(today,-29),today,zone:'America/Sao_Paulo',at:new Date().toISOString(),activities,
  sleep:[0,1,2].map(d=>({calendarDate:shiftDate(today,-d),sleepTimeSeconds:27000}))}));
for (const [distance,time,days] of [['5000','26:10',20],['5000','25:30',5],['1000','4:45',3]]) {
  store.savePr(manualPr(new URLSearchParams({sport:'running',distance,time,date:shiftDate(today,-days)})));
}
for (const data of [
  {title:'Correr 20 km na semana',metric:'distance',sport:'running',target:'20',period:'weekly'},
  {title:'Sono médio de 7 horas',metric:'sleep',sport:'all',target:'420',period:'monthly'},
  {title:'5 km em 25 minutos',metric:'pr_time',sport:'running',target:'1500',prDistance:'5000',period:'custom'}
]) {
  const form=new URLSearchParams({...data,direction:'at_least',start:shiftDate(today,-6),end:shiftDate(today,20)});
  store.saveGoal(parseAdvancedGoal(form,store.prs()));
}
store.close();
const child=spawn(process.execPath,['server.js'],{stdio:'inherit',env:{...process.env,PORT:process.env.PORT || '4321',
  HOST:'127.0.0.1',LDR_DB_PATH:path,LDR_STORE:'sqlite',GARMIN_API_KEY:'',GARMIN_PERSONAL_API_KEY:''}});
child.on('exit',code=>{rmSync(directory,{recursive:true,force:true});process.exitCode=code || 0;});
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>child.kill());
