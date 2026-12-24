const $ = s => document.querySelector(s);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let state = null;
const fallbackImages = {
 barber:"https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=900&q=85",
 nails:"https://images.unsplash.com/photo-1604654894610-df63bc536371?w=900&q=85",
 beauty:"https://images.unsplash.com/photo-1562322140-8baeececf3df?w=900&q=85"
};
function image(url,alt,cls=""){return url?'<img class="'+cls+'" src="'+esc(url)+'" alt="'+esc(alt)+'" loading="lazy" onerror="this.style.display=\'none\'">':"";}
async function load() {
  try {
    const r = await fetch("/api/public");
    if (!r.ok) throw new Error("No se pudo cargar el contenido.");
    state = await r.json();
    const s = state.settings;
    $("#hero-title").textContent = s.hero_title || "Tu estilo. Tu presencia.";
    $("#hero-text").textContent = s.hero_text || "Barbería, uñas y belleza en un espacio creado para ti.";
    $("#services").innerHTML = state.categories.map((cat,i) => {
      const services = state.services.filter(x => x.category_id === cat.id);
      const first = services.find(x=>x.image_url);
      const fallback = /manic/i.test(cat.name)?fallbackImages.nails:/belle/i.test(cat.name)?fallbackImages.beauty:fallbackImages.barber;
      return `<article class="card service-card"><div class="visual">${image(first?.image_url||fallback,cat.name)}</div><div class="body"><span class="number">0${i+1} / EXPERIENCE</span><h3>${esc(cat.name)}</h3><p>${esc(cat.description)}</p>${cat.active ? "" : '<p class="inactive">CATEGORÍA TEMPORALMENTE NO DISPONIBLE</p>'}${services.map(x=>`<p><strong>${esc(x.name)}</strong><br>${esc(x.description)}${x.active && cat.active ? "" : '<br><span class="inactive">TEMPORALMENTE NO DISPONIBLE</span>'}</p><div class="service-meta"><span>${esc(x.duration_minutes)} MIN</span><strong>$${Number(x.price).toFixed(2)}</strong></div>`).join("") || '<p>Próximamente.</p>'}</div></article>`;
    }).join("") || '<p class="empty">Estamos preparando nuestros servicios.</p>';
    $("#professionals").innerHTML = state.professionals.filter(x=>x.active).map(x=>`<article class="card team-card"><div class="visual">${image(x.photo_url,x.name)}</div><div class="body"><span class="role">${esc(x.specialties||"BLACK BLADE ARTIST")}</span><h3>${esc(x.name)}</h3><p>${esc(x.bio)}</p></div></article>`).join("") || '<p class="empty">Equipo próximamente.</p>';
    $("#products").innerHTML = state.products.filter(x=>x.active).map(x=>`<article class="card product-card"><div class="visual">${image(x.image_url,x.name)}</div><div class="body"><h3>${esc(x.name)}</h3><p>${esc(x.description)}</p><p class="price">$ ${Number(x.price).toFixed(2)}</p></div></article>`).join("") || '<p class="empty">Próximamente.</p>';
    const activeCategoryIds = new Set(state.categories.filter(x=>x.active).map(x=>x.id));
    const activeServices = state.services.filter(x=>x.active && activeCategoryIds.has(x.category_id));
    $("#booking-service").innerHTML = '<option value="">Selecciona un servicio</option>' + activeServices.map(x=>`<option value="${x.id}">${esc(x.name)} — $${Number(x.price).toFixed(2)} · ${esc(x.duration_minutes)} min</option>`).join("");
    $("#booking-professional").innerHTML = '<option value="">Selecciona un profesional</option>' + state.professionals.filter(x=>x.active).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join("");
    $("#gallery").innerHTML = state.gallery.filter(x=>x.active).map(x=>`<figure class="gallery-item">${image(x.image_url,x.caption||"BLACK BLADE") }<span>${esc(x.caption)}</span></figure>`).join("") || '<p class="empty">Galería próximamente.</p>';
    $("#reviews").innerHTML = state.reviews.map(x=>`<article class="review-card"><div class="stars">${"★".repeat(Math.max(0,Math.min(5,Number(x.rating)||0)))}</div><blockquote>“${esc(x.body)}”</blockquote><strong>${esc(x.customer_name)}</strong><small>OPINIÓN DE DEMOSTRACIÓN</small></article>`).join("") || '<p class="empty">Próximamente.</p>';
    const details = [s.address,s.phone,s.email,s.opening_hours].filter(Boolean).map(esc);
    $("#contact-details").innerHTML = details.join("<br>");
    const dateInput = document.querySelector('input[name="date"]');
    if(dateInput) dateInput.min = new Date().toLocaleDateString("en-CA");
  } catch (e) { $("#services").innerHTML = '<p class="empty">No fue posible cargar el sitio. Inténtalo más tarde.</p>'; }
}
$("#booking-form").addEventListener("submit", async e => {
  e.preventDefault();
  const message = $("#booking-message"), data = Object.fromEntries(new FormData(e.currentTarget));
  message.textContent = "Enviando solicitud…";
  try {
    const r = await fetch("/api/bookings", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const result = await r.json();
    if (!r.ok) throw new Error(result.error || "No se pudo reservar.");
    message.textContent = "Solicitud recibida. Tu reserva está pendiente de confirmación.";
    e.currentTarget.reset();
  } catch (err) { message.textContent = err.message; }
});
$("#year").textContent = new Date().getFullYear();
const menuButton = document.querySelector(".menu-toggle");
const mainNav = document.querySelector("#main-nav");
menuButton?.addEventListener("click", () => {
  const open = mainNav.classList.toggle("open");
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
});
mainNav?.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
  mainNav.classList.remove("open");
  menuButton?.setAttribute("aria-expanded", "false");
}));
load();
