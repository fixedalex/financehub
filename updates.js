'use strict';

function initUpdates(){
 if(!('serviceWorker' in navigator)){
  $('update').disabled=true;
  $('updateStatus').textContent='Automatische Updates benötigen einen Service Worker.';
  return;
 }
 let registration,firstController=!!navigator.serviceWorker.controller,reloadRequested=false;
 let lastCheck=0;
 const status=$('updateStatus');
 function showWaiting(installed=false){
  if(installed||registration?.waiting)status.textContent='Ein Update ist bereit. Jetzt übernehmen oder FinanceHub vollständig schließen und wieder öffnen.';
 }
 function observe(worker){
  if(!worker)return;
  const updateStatus=()=>{
   if(!navigator.serviceWorker.controller)return;
   if(worker.state==='installed')showWaiting(true);
   if(worker.state==='redundant'&&!registration.waiting)
    status.textContent='Update nicht vollständig geladen. Die vorhandene Version bleibt aktiv.';
  };
  worker.addEventListener('statechange',updateStatus);
  updateStatus();
 }
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(firstController&&reloadRequested&&!busy&&!unlocking&&!ocrJob&&!importing)location.reload();
  else if(firstController)status.textContent='Die neue Version ist aktiv. Nach dem nächsten Öffnen erscheint sie in diesem Fenster.';
  firstController=true;reloadRequested=false;
 });
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
  registration=reg;
  showWaiting();
  observe(reg.installing);
  reg.addEventListener('updatefound',()=>observe(reg.installing));
  const check=(force=false)=>{
   const now=Date.now();
   if((!force&&now-lastCheck<60000)||document.hidden)return;
   lastCheck=now;
   reg.update().then(()=>showWaiting()).catch(()=>{});
  };
  check();
  window.addEventListener('focus',()=>check());
  window.addEventListener('online',()=>check(true));
  document.addEventListener('visibilitychange',()=>check());
 }).catch(()=>{
  status.textContent='Service Worker konnte nicht eingerichtet werden. Offlinezugriff prüfen.';
 });
 $('update').onclick=async()=>{
  if(!registration){status.textContent='Updateprüfung wird noch vorbereitet.';return}
  try{
   if(!registration.waiting)await registration.update();
   const waiting=registration.waiting;
   if(!waiting){
    status.textContent=registration.installing?'Update wird geladen.':'Kein Update zur Übernahme bereit.';
    return;
   }
   if(busy||unlocking||ocrJob||importing){
    showWaiting();
    return;
   }
   if(!confirm('FinanceHub jetzt aktualisieren? Ungespeicherte Eingaben in diesem Fenster gehen verloren.'))return;
   reloadRequested=true;
   waiting.postMessage({type:'FINANCEHUB_ACTIVATE_UPDATE'});
  }catch(error){status.textContent='Updateprüfung fehlgeschlagen. Die vorhandene Version bleibt aktiv.'}
 };
}
