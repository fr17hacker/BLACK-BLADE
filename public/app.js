const $ = s => document.querySelector(s);
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let state=null;
const serviceFallback=[
 "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=1000&q=85",
 "https://images.unsplash.com/photo-1599351431202-1e0f0137899a?w=1000&q=85",
 "https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=1000&q=85",
 "https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=900&q=85"
];
const galleryFallback=[
 ["El presidente","https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=900&q=85"],
 ["En sesión","https://images.unsplash.com/photo-1599351431202-1e0f0137899a?w=900&q=85"],
 ["Acabado y estilo","https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=900&q=85"],
 ["El interior","https://images.unsplash.com/photo-1512690459411-b9245aed614b?w=900&q=85"],
 ["Detalle de precisión","https://images.unsplash.com/photo-1622286342621-4bd786c2447c?w=900&q=85"],
 ["Classic comfort","https://images.unsplash.com/photo-1517832606299-7ae9b720a186?w=900&q=85"],
 ["La forma","https://images.unsplash.com/photo-1593702295094-aea8c9a9a2f6?w=900&q=85"],
 ["El piso","https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?w=900&q=85"],
 ["The cut","https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=900&q=85"]
];
function img(url,alt){return '<img src="'+esc(url||"")+'" alt="'+esc(alt||"BLACK BLADE")+'" loading="lazy" onerror="this.style.opacity=0">';}
function renderServices(){
 const services=(state?.services||[]).filter(x=>x.active);
 const list=services.slice(0,5);
 if(!list.length){$("#services").innerHTML='<p class="empty">Los servicios se publicarán próximamente.</p>';return;}
 $("#services").innerHTML=list.map((x,i)=>'<article class="service-card '+(i>2?'wide':'')+'"><div class="service-photo">'+img(x.image_url||serviceFallback[i%3],x.name)+'<span class="service-number">0'+(i+1)+'</span></div><div class="service-body"><h3>'+esc(x.name)+'</h3><p>'+esc(x.description||"Servicio profesional BLACK BLADE, personalizado para tu estilo.")+'</p><div class="service-bottom"><strong>'+Number(x.price).toLocaleString("en-US",{maximumFractionDigits:2})+' $</strong><a href="#reservar" data-book="'+x.id+'">LIBRO →</a></div></div></article>').join("");
 $("#services").querySelectorAll("[data-book]").forEach(a=>a.addEventListener("click",()=>{const sel=$("#booking-service");if(sel)sel.value=a.dataset.book;}));
}
function renderGallery(){
 const items=(state?.gallery||[]).filter(x=>x.active);
 const list=items.length?items.slice(0,9).map((x,i)=>({caption:x.caption||"BLACK BLADE",url:x.image_url})):galleryFallback.map(([caption,url])=>({caption,url}));
 $("#gallery").innerHTML=list.map(x=>'<figure class="gallery-item">'+img(x.url,x.caption)+'<figcaption>'+esc(x.caption)+'</figcaption></figure>').join("");
}
function renderReviews(){
 const items=state?.reviews||[];
 const list=items.length?items:[{rating:5,body:"La experiencia BLACK BLADE se siente diferente. Atención, precisión y cuidado en cada detalle.",customer_name:"CLIENTE BLACK BLADE"}];
 let current=0;
 const paint=()=>{const x=list[current];$("#reviews").innerHTML='<article class="review-card"><div class="stars">'+("★".repeat(Math.max(0,Math.min(5,Number(x.rating)||0))))+'</div><blockquote>“'+esc(x.body)+'”</blockquote><strong>'+esc(x.customer_name)+'</strong></article>';$("#review-count").textContent=String(current+1).padStart(2,"0")+" / "+String(list.length).padStart(2,"0");};
 $("#review-prev").onclick=()=>{current=(current-1+list.length)%list.length;paint();};
 $("#review-next").onclick=()=>{current=(current+1)%list.length;paint();};
 paint();
}
async function load(){
 try{
  const r=await fetch("/api/public");if(!r.ok)throw new Error("No se pudo cargar el contenido.");state=await r.json();
  renderServices();renderGallery();renderReviews();
  const activeServices=(state.services||[]).filter(x=>x.active);
  $("#booking-service").innerHTML='<option value="">Elige un servicio</option>'+activeServices.map(x=>'<option value="'+x.id+'">'+esc(x.name)+' — '+Number(x.price).toFixed(2)+' $</option>').join("");
  $("#booking-professional").innerHTML='<option value="">Elige un barbero</option>'+(state.professionals||[]).filter(x=>x.active).map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("");
  const s=state.settings||{};
  $("#contact-address").textContent=s.address||"Dirección del establecimiento por configurar.";
  $("#contact-phone").textContent=s.phone||"Teléfono por configurar.";
  $("#contact-email").textContent=s.email||"Correo electrónico por configurar.";
  $("#contact-hours").textContent=s.opening_hours||"Horario por configurar.";
  $("#booking-phone").textContent=s.phone||"Llama o escribe para citas el mismo día.";
  $("#footer-contact").innerHTML=[s.address,s.phone,s.email].filter(Boolean).map(esc).join("<br>")||"Datos de contacto por configurar.";
  const date=$("#booking-form input[name=date]");if(date)date.min=new Date().toLocaleDateString("en-CA");
 }catch(e){$("#services").innerHTML='<p class="empty">No fue posible cargar los servicios. Inténtalo más tarde.</p>';$("#gallery").innerHTML=galleryFallback.map(([caption,url])=>'<figure class="gallery-item">'+img(url,caption)+'<figcaption>'+esc(caption)+'</figcaption></figure>').join("");}
}
$("#booking-form").addEventListener("submit",async e=>{
 e.preventDefault();const message=$("#booking-message"),data=Object.fromEntries(new FormData(e.currentTarget));message.textContent="Enviando solicitud…";
 try{const r=await fetch("/api/bookings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const result=await r.json();if(!r.ok)throw new Error(result.error||"No se pudo enviar la solicitud.");message.textContent="Solicitud recibida. Tu cita queda pendiente de confirmación.";e.currentTarget.reset();}
 catch(err){message.textContent=err.message;}
});
const menuButton=$(".menu-toggle"),nav=$("#main-nav");
menuButton?.addEventListener("click",()=>{const open=nav.classList.toggle("open");menuButton.setAttribute("aria-expanded",String(open));menuButton.setAttribute("aria-label",open?"Cerrar menú":"Abrir menú");});
nav?.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>{nav.classList.remove("open");menuButton?.setAttribute("aria-expanded","false");}));
load();
