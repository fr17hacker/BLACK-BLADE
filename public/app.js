const $ = s => document.querySelector(s);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let state = null;
async function load() {
  try {
    const r = await fetch("/api/public");
    if (!r.ok) throw new Error("No se pudo cargar el contenido.");
    state = await r.json();
    const s = state.settings;
    $("#hero-title").textContent = s.hero_title || "Tu estilo. Tu presencia.";
    $("#hero-text").textContent = s.hero_text || "";
    $("#services").innerHTML = state.categories.map((cat,i) => {
      const services = state.services.filter(x => x.category_id === cat.id);
      return `<article class="card"><span class="number">0${i+1} / CATEGORY</span><h3>${esc(cat.name)}</h3><p>${esc(cat.description)}</p>${cat.active ? "" : '<p class="inactive">CATEGORÍA TEMPORALMENTE NO DISPONIBLE</p>'}${services.map(x=>`<p><strong>${esc(x.name)}</strong> · ${esc(x.duration_minutes)} min · <span class="price">$${Number(x.price).toFixed(2)}</span>${x.active && cat.active ? "" : '<br><span class="inactive">TEMPORALMENTE NO DISPONIBLE</span>'}</p>`).join("") || '<p>Próximamente.</p>'}</article>`;
    }).join("") || '<p class="empty">Estamos preparando nuestros servicios.</p>';
    $("#professionals").innerHTML = state.professionals.filter(x=>x.active).map(x=>`<article class="card team-card"><div class="visual">${x.photo_url ? `<img src="${esc(x.photo_url)}" alt="${esc(x.name)}" style="width:100%;height:100%;object-fit:cover">` : "BB"}</div><div class="body"><h3>${esc(x.name)}</h3><p>${esc(x.specialties || x.bio)}</p></div></article>`).join("") || '<p class="empty">Equipo próximamente.</p>';
    $("#products").innerHTML = state.products.filter(x=>x.active).map(x=>`<article class="card product-card"><div class="visual">${x.image_url ? `<img src="${esc(x.image_url)}" alt="${esc(x.name)}" style="width:100%;height:100%;object-fit:cover">` : "BB"}</div><div class="body"><h3>${esc(x.name)}</h3><p>${esc(x.description)}</p><p class="price">$${Number(x.price).toFixed(2)}</p></div></article>`).join("") || '<p class="empty">Próximamente.</p>';
    const activeCategoryIds = new Set(state.categories.filter(x=>x.active).map(x=>x.id));
    const activeServices = state.services.filter(x=>x.active && activeCategoryIds.has(x.category_id));
    $("#booking-service").innerHTML = '<option value="">Selecciona un servicio</option>' + activeServices.map(x=>`<option value="${x.id}">${esc(x.name)} — $${Number(x.price).toFixed(2)}</option>`).join("");
    $("#booking-professional").innerHTML = '<option value="">Selecciona un profesional</option>' + state.professionals.filter(x=>x.active).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join("");
    $("#gallery").innerHTML = state.gallery.filter(x=>x.active).map(x=>`<article class="card product-card"><div class="visual">${x.image_url ? `<img src="${esc(x.image_url)}" alt="${esc(x.caption || "Trabajo BLACK BLADE")}" style="width:100%;height:100%;object-fit:cover">` : "BB"}</div><div class="body"><p>${esc(x.caption)}</p></div></article>`).join("") || '<p class="empty">Galería próximamente.</p>';
    $("#reviews").innerHTML = state.reviews.map(x=>`<article class="card"><span class="number">${"★".repeat(Math.max(0,Math.min(5,Number(x.rating)||0)))}</span><p>“${esc(x.body)}”</p><strong>${esc(x.customer_name)}</strong></article>`).join("") || '<p class="empty">Todavía no hay testimonios publicados.</p>';
    $("#contact-details").innerHTML = [s.address,s.phone,s.email,s.opening_hours].filter(Boolean).map(esc).join("<br>");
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
load();