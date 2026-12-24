const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const labels = {categories:"Categorías",services:"Servicios",professionals:"Profesionales",products:"Productos",gallery:"Galería",reviews:"Testimonios",customers:"Clientes"};
const fields = {
 categories:[["name","Nombre","text",true],["description","Descripción","textarea"],["sort_order","Orden","number"],["active","Activo","checkbox"]],
 services:[["name","Nombre","text",true],["category_id","Categoría","category"],["description","Descripción","textarea"],["price","Precio","number"],["duration_minutes","Duración (min)","number"],["image_url","URL de imagen","url"],["active","Activo","checkbox"]],
 professionals:[["name","Nombre","text",true],["bio","Biografía","textarea"],["photo_url","URL de foto","url"],["specialties","Especialidades","text"],["schedule_json","Horario semanal (JSON: 0=domingo…6=sábado)","textarea"],["active","Activo","checkbox"]],
 products:[["name","Nombre","text",true],["description","Descripción","textarea"],["price","Precio","number"],["stock","Inventario","number"],["image_url","URL de imagen","url"],["active","Activo","checkbox"]],
 gallery:[["image_url","URL de imagen","url",true],["caption","Descripción","text"],["active","Activo","checkbox"]],
 reviews:[["customer_name","Nombre del cliente","text",true],["rating","Calificación (1–5)","number"],["body","Testimonio","textarea",true],["active","Visible","checkbox"]],
 customers:[["name","Nombre","text",true],["email","Correo","email"],["phone","Teléfono","text"]]
};
let cache = {};
async function api(url, options={}) {
 const r=await fetch(url,{...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const data=await r.json().catch(()=>({}));
 if(!r.ok) throw new Error(data.error||"Error en la solicitud.");
 return data;
}
function showLogin(){ $("#login-view").hidden=false;$("#dashboard-view").hidden=true;$("#logout").hidden=true; }
function showDashboard(){ $("#login-view").hidden=true;$("#dashboard-view").hidden=false;$("#logout").hidden=false; }
$("#login-form").addEventListener("submit",async e=>{
 e.preventDefault();$("#login-message").textContent="Verificando…";
 try{await api("/api/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});showDashboard();await refreshAll();}
 catch(err){$("#login-message").textContent=err.message;}
});
$("#logout").addEventListener("click",async()=>{const button=$("#logout");button.disabled=true;try{await api("/api/logout",{method:"POST"});$("#login-form").reset();$("#login-message").textContent="Sesión cerrada.";showLogin();}catch(err){$("#admin-message").textContent=err.message;}finally{button.disabled=false;}});
async function checkSession(){try{const s=await api("/api/admin/session");if(s.authenticated){showDashboard();await refreshAll();}else showLogin();}catch{showLogin();}}
async function refreshAll(){await loadStats();await loadBookings();for(const key of Object.keys(fields))await loadTable(key);await loadSettings();}
async function loadStats(){const s=await api("/api/admin/overview");$("#stats").innerHTML=Object.entries({Reservas:s.bookings,"Pendientes":s.pending,Servicios:s.services,Profesionales:s.professionals,Productos:s.products,Clientes:s.customers}).map(([k,v])=>`<div class="stat"><strong>${v}</strong><span>${k}</span></div>`).join("");}
async function loadBookings(){
 const rows=await api("/api/admin/bookings");
 $("#panel-bookings").innerHTML=`<div class="panel-toolbar"><h2>Reservas</h2><button class="mini-btn" id="refresh-bookings">ACTUALIZAR ↻</button></div><div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Servicio</th><th>Profesional</th><th>Fecha / hora</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>${rows.map(b=>`<tr><td>${esc(b.customer_name)}<br>${esc(b.email)}<br>${esc(b.phone)}</td><td>${esc(b.service_name)}</td><td>${esc(b.professional_name)}</td><td>${esc(b.date)} · ${esc(b.time)}</td><td><span class="status ${esc(b.status)}">${esc(b.status)}</span></td><td><div class="actions"><button class="mini-btn" data-booking-action="confirmed" data-id="${b.id}" ${b.status==="confirmed"?"disabled":""}>Confirmar</button><button class="mini-btn" data-booking-action="cancelled" data-id="${b.id}" ${b.status==="cancelled"?"disabled":""}>Cancelar</button><button class="mini-btn" data-booking-action="completed" data-id="${b.id}" ${b.status==="completed"?"disabled":""}>Completar</button><button class="mini-btn" data-booking-edit="${b.id}" data-date="${esc(b.date)}" data-time="${esc(b.time)}">Reprogramar</button><button class="mini-btn danger" data-booking-delete="${b.id}">Eliminar</button></div></td></tr>`).join("")||'<tr><td colspan="6">Todavía no hay reservas.</td></tr>'}</tbody></table></div><div id="booking-editor"></div>`;
 $("#refresh-bookings").addEventListener("click",async()=>{try{await loadBookings();$("#admin-message").textContent="Reservas actualizadas.";}catch(e){$("#admin-message").textContent=e.message;}});
 $("#panel-bookings").querySelectorAll("[data-booking-action]").forEach(btn=>btn.addEventListener("click",async()=>{
  const action=btn.dataset.bookingAction;
  if(action==="cancelled"&&!confirm("¿Confirmas la cancelación de esta reserva?"))return;
  btn.disabled=true;
  try{await api("/api/admin/bookings/"+btn.dataset.id,{method:"PATCH",body:JSON.stringify({status:action})});await loadBookings();await loadStats();$("#admin-message").textContent="Reserva actualizada.";}
  catch(e){btn.disabled=false;$("#admin-message").textContent=e.message;}
 }));
 $("#panel-bookings").querySelectorAll("[data-booking-delete]").forEach(btn=>btn.addEventListener("click",async()=>{
  if(!confirm("¿Eliminar definitivamente esta reserva?"))return;
  btn.disabled=true;
  try{await api("/api/admin/bookings/"+btn.dataset.bookingDelete,{method:"DELETE"});await loadBookings();await loadStats();$("#admin-message").textContent="Reserva eliminada.";}
  catch(err){btn.disabled=false;$("#admin-message").textContent=err.message;}
 }));
 $("#panel-bookings").querySelectorAll("[data-booking-edit]").forEach(btn=>btn.addEventListener("click",()=>{
  const target=$("#booking-editor");
  target.innerHTML=`<section class="editor"><h3>Reprogramar reserva #${btn.dataset.bookingEdit}</h3><form id="reschedule-form" class="editor-form"><label>Fecha<input name="date" type="date" value="${btn.dataset.date}" required></label><label>Hora<input name="time" type="time" value="${btn.dataset.time}" required></label><div class="editor-actions"><button class="button">GUARDAR CAMBIOS</button><button class="mini-btn" type="button" id="cancel-reschedule">CERRAR</button></div></form></section>`;
  $("#cancel-reschedule").addEventListener("click",()=>target.innerHTML="");
  $("#reschedule-form").addEventListener("submit",async e=>{
   e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
   try{await api("/api/admin/bookings/"+btn.dataset.bookingEdit,{method:"PATCH",body:JSON.stringify(data)});await loadBookings();$("#admin-message").textContent="Reserva reprogramada.";}
   catch(err){$("#admin-message").textContent=err.message;}
  });
 }));
}
async function loadTable(table){
 const rows=await api("/api/admin/"+table);cache[table]=rows;
 const cols=fields[table].slice(0,table==="services"?5:4);
 $("#panel-"+table).innerHTML=`<div class="panel-toolbar"><h2>${labels[table]}</h2><button class="button small" data-add="${table}">AÑADIR +</button></div><div class="table-wrap"><table><thead><tr>${cols.map(f=>`<th>${f[1]}</th>`).join("")}<th>Acciones</th></tr></thead><tbody>${rows.map(row=>`<tr>${cols.map(f=>`<td>${f[2]==="checkbox"?(row[f[0]]?"Activo":"Inactivo"):esc(row[f[0]])}</td>`).join("")}<td><div class="actions"><button class="mini-btn" data-edit="${table}" data-id="${row.id}">Editar</button><button class="mini-btn danger" data-delete="${table}" data-id="${row.id}">Eliminar</button></div></td></tr>`).join("")||`<tr><td colspan="${cols.length+1}">No hay registros todavía.</td></tr>`}</tbody></table></div><div id="editor-${table}"></div>`;
 $("#panel-"+table).querySelector("[data-add]").addEventListener("click",()=>openEditor(table,null));
 $("#panel-"+table).querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>openEditor(table,rows.find(x=>x.id===Number(b.dataset.id)))));
 $("#panel-"+table).querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("¿Eliminar este registro?"))return;try{await api("/api/admin/"+table+"/"+b.dataset.id,{method:"DELETE"});await loadTable(table);}catch(e){$("#admin-message").textContent=e.message;}}));
}
function openEditor(table,row){
 const target=$("#editor-"+table), specs=fields[table];
 target.innerHTML=`<section class="editor"><h3>${row?"Editar":"Nuevo"} · ${labels[table]}</h3><form class="editor-form">${specs.map(([key,label,type,required])=>{
 const value=row?.[key]??(type==="checkbox"?1:"");
 if(type==="checkbox")return `<label><input style="display:inline;width:auto" name="${key}" type="checkbox" ${value?"checked":""}> ${label}</label>`;
 if(type==="category")return `<label>${label}<select name="${key}">${(cache.categories||[]).map(c=>`<option value="${c.id}" ${String(value)===String(c.id)?"selected":""}>${esc(c.name)}</option>`).join("")}</select></label>`;
 if(type==="textarea")return `<label class="wide">${label}<textarea name="${key}" ${required?"required":""}>${esc(value)}</textarea></label>`;
 return `<label>${label}<input name="${key}" type="${type}" value="${esc(value)}" ${required?"required":""} ${type==="number"?'step="any"':""}></label>`;
 }).join("")}<div class="editor-actions"><button class="button" type="submit">GUARDAR</button><button class="mini-btn" type="button" data-cancel>CANCELAR</button></div></form></section>`;
 target.querySelector("[data-cancel]").addEventListener("click",()=>target.innerHTML="");
 target.querySelector("form").addEventListener("submit",async e=>{
  e.preventDefault();const data={};
  for(const [key,label,type] of specs){const input=e.currentTarget.elements[key];if(!input)continue;data[key]=type==="checkbox"?(input.checked?1:0):type==="number"?(input.value===""?0:Number(input.value)):input.value;}
  try{await api("/api/admin/"+table+(row?"/"+row.id:""),{method:row?"PATCH":"POST",body:JSON.stringify(data)});$("#admin-message").textContent="Cambios guardados.";await loadTable(table);}catch(err){$("#admin-message").textContent=err.message;}
 });
}
async function loadSettings(){
 const pub=await api("/api/public"),s=pub.settings;
 const keys=[["business_name","Nombre del negocio"],["tagline","Lema"],["hero_title","Título principal"],["hero_text","Texto principal"],["address","Dirección"],["phone","Teléfono"],["email","Correo"],["opening_hours","Horario"],["currency","Moneda"]];
 $("#panel-settings").innerHTML=`<h2>Configuración del negocio</h2><form class="settings-form">${keys.map(([k,l])=>`<label>${l}<input name="${k}" value="${esc(s[k]||"")}"></label>`).join("")}<div class="wide"><button class="button">GUARDAR CONFIGURACIÓN</button></div></form>`;
 $("#panel-settings").querySelector("form").addEventListener("submit",async e=>{e.preventDefault();try{await api("/api/admin/settings",{method:"PUT",body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});$("#admin-message").textContent="Configuración guardada."; }catch(err){$("#admin-message").textContent=err.message;}});
}
document.querySelectorAll(".tab").forEach(btn=>btn.addEventListener("click",()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===btn));document.querySelectorAll(".panel").forEach(x=>x.hidden=x.id!=="panel-"+btn.dataset.tab);}));
checkSession();