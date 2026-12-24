const $ = s => document.querySelector(s);
const form = $('#resolve-form'), input = $('#input'), btn = $('#resolve-btn');
const progress = $('#progress'), result = $('#result'), notice = $('#notice');
let pollTimer, countdownTimer;
const humanSize = n => n < 1048576 ? `${(n/1024).toFixed(0)} KB` : `${(n/1048576).toFixed(1)} MB`;
const showNotice = msg => { notice.textContent = msg; notice.classList.remove('hidden'); };
const hideNotice = () => notice.classList.add('hidden');
function showProgress(stage, detail='Procesando de forma segura...') { progress.classList.remove('hidden'); $('#stage').textContent=stage; $('#detail').textContent=detail; }
function stopTimers(){clearTimeout(pollTimer);clearInterval(countdownTimer)}
function renderFile(file, ownerToken) {
  progress.classList.add('hidden'); result.classList.remove('hidden');
  const expires = Number(file.expiresAt);
  result.innerHTML = `<div class="result-head"><span class="kicker">ARCHIVO ENCONTRADO</span><span class="status-pill">● DISPONIBLE</span></div>
    <div class="file-name"></div><div class="meta"><div>Formato<b class="format"></b></div><div>Tamaño<b class="size"></b></div><div>Vigencia<b class="remaining">12:00</b></div></div>
    <div class="actions"><a class="download" href="/api/download/${encodeURIComponent(file.id)}">DESCARGAR</a><button class="delete" type="button">ELIMINAR ARCHIVO</button></div>`;
  result.querySelector('.file-name').textContent=file.name;
  result.querySelector('.format').textContent=file.extension || file.mime;
  result.querySelector('.size').textContent=humanSize(file.size);
  const key=`owner:${file.id}`; if(ownerToken) sessionStorage.setItem(key,ownerToken);
  const tick=()=>{const left=Math.max(0,expires-Date.now());result.querySelector('.remaining').textContent=`${String(Math.floor(left/60000)).padStart(2,'0')}:${String(Math.floor(left%60000/1000)).padStart(2,'0')}`;if(left<=0){stopTimers();renderExpired()}};
  tick();countdownTimer=setInterval(tick,250);
  result.querySelector('.delete').addEventListener('click',async()=>{
    if(!confirm('¿Eliminar este archivo ahora? Esta acción no se puede deshacer.'))return;
    const token=sessionStorage.getItem(key);
    try{const r=await fetch(`/api/files/${file.id}`,{method:'DELETE',headers:{Authorization:`Bearer ${token||''}`}});
      const data=await r.json();if(!r.ok)throw new Error(data.error||'No se pudo eliminar.');
      sessionStorage.removeItem(key);stopTimers();renderDeleted();
    }catch(e){showNotice(e.message)}
  });
}
function renderDeleted(){result.innerHTML='<div class="deleted"><h3>ARCHIVO ELIMINADO</h3><p>El archivo se ha eliminado correctamente y su enlace ya no está disponible.</p></div>';result.classList.remove('hidden')}
function renderExpired(){result.innerHTML='<div class="deleted"><h3>ENLACE EXPIRADO</h3><p>El tiempo de disponibilidad ha terminado. El archivo ha sido eliminado del almacenamiento temporal.</p></div>';result.classList.remove('hidden')}
async function poll(id, ownerToken){
  try{const r=await fetch(`/api/status/${id}`),data=await r.json();if(!r.ok)throw new Error(data.error);
    if(data.state==='processing'){showProgress(data.stage);pollTimer=setTimeout(()=>poll(id,ownerToken),700);return}
    if(data.state==='available'){const file={id:data.file.id,...data.file};renderFile(file,ownerToken);return}
    if(data.state==='error')throw new Error(data.error||'Error de procesamiento.');
  }catch(e){progress.classList.add('hidden');showNotice(e.message);btn.disabled=false}
}
form.addEventListener('submit',async e=>{
  e.preventDefault();stopTimers();hideNotice();result.classList.add('hidden');btn.disabled=true;
  showProgress('Validando entrada','Comprobando el código o URL...');
  try{const r=await fetch('/api/resolve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:input.value})});
    const data=await r.json();if(!r.ok)throw new Error(data.error||'No se pudo iniciar la resolución.');
    await poll(data.id,data.ownerToken);
  }catch(e){progress.classList.add('hidden');showNotice(e.message)}
  finally{btn.disabled=false}
});
