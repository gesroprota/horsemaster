import { SUPABASE_URL, SUPABASE_ANON_KEY, TMDB_API_KEY } from "./config.js";
const { createClient } = window.supabase;

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const configured = SUPABASE_URL.startsWith("https://");
if (!configured) $("#setup-warning").classList.remove("hidden");
const db = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

// ---------- Yardımcılar ----------
const TAGS = { is: "💼 İş", sanat: "🎨 Sanat", spor: "🏃 Spor", diger: "✨ Diğer" };
const LISTS = {
  film: { want: "İzlemek istiyorum", done: "İzledim", ph: "Film adı" },
  kitap: { want: "Okumak istiyorum", done: "Okudum", ph: "Kitap adı" },
  yer: { want: "Gitmek istiyorum", done: "Gittim", ph: "Yer adı (şehir, mekan…)" },
  rutin: { want: "Düzenli yapıyorum", done: "Artık yapmıyorum", ph: "Düzenli iş (ör. Cuma: haftalık rapor)" },
};

function todayStr() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
function shiftDay(s, n) {
  const d = new Date(s + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function niceDate(s) {
  if (!s) return "";
  return new Date(s + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// Bir grup düğmeden birini seçili yapar; seçilen değeri döndürür
function segment(el, onChange, { toggle = false } = {}) {
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const wasOn = b.classList.contains("on");
    el.querySelectorAll("button").forEach((x) => x.classList.remove("on"));
    if (!(toggle && wasOn)) b.classList.add("on");
    onChange?.(value(el));
  });
}
function value(el) {
  return el.querySelector("button.on")?.dataset.v ?? null;
}
function setValue(el, v) {
  el.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.v === v));
}
function showError(err) {
  console.error(err);
  alert("Bir sorun oldu: " + (err?.message || err));
}

// ---------- Giriş ----------
let signUpMode = false;
let user = null;
let started = false;

$("#auth-toggle").onclick = () => {
  signUpMode = !signUpMode;
  $("#auth-name").classList.toggle("hidden", !signUpMode);
  $("#auth-submit").textContent = signUpMode ? "Kayıt ol" : "Giriş yap";
  $("#auth-toggle").textContent = signUpMode ? "Zaten hesabın var mı? Giriş yap" : "Hesabın yok mu? Kayıt ol";
  $("#auth-msg").textContent = "";
};

$("#auth-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!db) return;
  const email = $("#auth-email").value.trim();
  const password = $("#auth-pass").value;
  $("#auth-msg").textContent = "Bekle…";
  if (signUpMode) {
    const display_name = $("#auth-name").value.trim();
    const { data, error } = await db.auth.signUp({
      email, password,
      options: { data: { display_name }, emailRedirectTo: location.href.split("#")[0] },
    });
    if (error) return ($("#auth-msg").textContent = trError(error));
    if (!data.session) $("#auth-msg").textContent = "E-postana bir onay linki gönderdik. Linke tıkla, sonra buradan giriş yap.";
  } else {
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) return ($("#auth-msg").textContent = trError(error));
    $("#auth-msg").textContent = "";
  }
};

function trError(error) {
  const m = error.message || "";
  if (m.includes("Invalid login")) return "E-posta ya da şifre yanlış.";
  if (m.includes("Email not confirmed")) return "Önce e-postana gelen onay linkine tıklamalısın.";
  if (m.includes("already registered")) return "Bu e-postayla zaten bir hesap var, giriş yapmayı dene.";
  if (m.includes("Password")) return "Şifre en az 6 karakter olmalı.";
  return m;
}

$("#logout").onclick = () => db.auth.signOut();

if (db) {
  db.auth.onAuthStateChange((_event, session) => {
    const next = session?.user ?? null;
    if (started && next?.id === user?.id) return;
    started = true;
    user = next;
    render();
  });
} else {
  $("#auth").classList.remove("hidden");
}

function render() {
  $("#auth").classList.toggle("hidden", !!user);
  $("#app").classList.toggle("hidden", !user);
  if (user) {
    loadDay();
    loadTodos();
    loadItems();
    loadProfile();
  }
}

// ---------- Menü ve sayfalar ----------
const VIEWS = {
  gunluk:  { title: "Günlük", tab: "gunluk", tag: "" },
  is:      { title: "İş takibi", tab: "dash", dash: "is" },
  "is-acil":   { title: "Bugünün acil işleri", tab: "detail", back: "is", nav: "is", render: () => renderWorkDetail("acil") },
  "is-hafta":  { title: "Bu hafta bitirmen gerekenler", tab: "detail", back: "is", nav: "is", render: () => renderWorkDetail("hafta") },
  "is-guncel": { title: "Güncellemesi olanlar", tab: "detail", back: "is", nav: "is", render: () => renderWorkDetail("guncel") },
  "is-yeni":   { title: "Yeni gelen işler", tab: "detail", back: "is", nav: "is", render: () => renderWorkDetail("yeni") },
  "is-tum":    { title: "Tüm açık işlerim", tab: "detail", back: "is", nav: "is", render: () => renderWorkDetail("tum") },
  "is-proje":  { title: "Projelerim", tab: "detail", back: "is", nav: "is", render: () => renderProjectsDetail() },
  "is-rutin":  { title: "Düzenli yapılan işler", tab: "listeler", list: "rutin", back: "is", nav: "is", sections: ["places-block"] },
  "is-notlar": { title: "İş notlarım", tab: "gunluk", tag: "is", back: "is", nav: "is" },
  ozel:    { title: "Özel günler", tab: "yakinda", icon: "🎂",
             text: "Doğum günleri, yıldönümleri ve önemli tarihler burada olacak. Yakında!" },
  seyahat: { title: "Seyahat", tab: "dash", dash: "seyahat" },
  "sy-oneri":   { title: "Seyahat önerileri", tab: "detail", back: "seyahat", nav: "seyahat", render: () => renderTravelSuggestions() },
  "sy-gezi":    { title: "Gezi planla", tab: "listeler", list: "yer", back: "seyahat", nav: "seyahat", sections: ["trip-plan-block"] },
  "sy-planlar": { title: "Planlarım", tab: "listeler", list: "yer", back: "seyahat", nav: "seyahat", sections: ["trip-list-block"] },
  "sy-tatil":   { title: "Tatil takvimi", tab: "listeler", list: "yer", back: "seyahat", nav: "seyahat", sections: ["holidays"] },
  "sy-yerler":  { title: "Yerlerim", tab: "listeler", list: "yer", back: "seyahat", nav: "seyahat", sections: ["places-block"] },
  "sy-bilet":   { title: "Uygun biletler", tab: "yakinda", back: "seyahat", nav: "seyahat", icon: "🎫",
                  text: "Uçak bileti ve otel/Airbnb fiyat araması burada olacak: kişi sayısı ve bütçeye göre en uygun seçenekler, fiyatın kaç paket sigaraya denk geldiği ve sık baktığın yerlerde fırsat çıkınca bildirim. Bunun için bir bilet arama servisine üyelik gerekecek, sırası gelince birlikte yapacağız." },
  kitap:   { title: "Kitaplar", tab: "listeler", list: "kitap", sections: ["places-block"] },
  film:    { title: "Filmler", tab: "listeler", list: "film", sections: ["places-block"] },
  sinema:  { title: "Sinema", tab: "sinema" },
  hesap:   { title: "Hesap", tab: "hesap" },
};
let currentView = "gunluk";

function openMenu(open) {
  $("#side").classList.toggle("open", open);
  $("#scrim").classList.toggle("hidden", !open);
}
$("#menu-btn").onclick = () => openMenu(true);
$("#scrim").onclick = () => openMenu(false);
$("#back-btn").onclick = () => { const v = VIEWS[currentView]; if (v?.back) showView(v.back); };

function showView(name) {
  const v = VIEWS[name];
  currentView = name;
  const navName = v.nav || name;
  $$(".side-nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === navName));
  $$(".tab").forEach((t) => t.classList.toggle("hidden", t.id !== "tab-" + v.tab));
  $("#page-title").textContent = v.title;
  $("#back-btn").classList.toggle("hidden", !v.back);
  $("#menu-btn").classList.toggle("hidden-mobile", !!v.back);
  if (v.tab === "yakinda") {
    $("#soon-icon").textContent = v.icon;
    $("#soon-text").textContent = v.text;
  }
  if (v.tab === "gunluk") {
    tagFilter = v.tag;
    setValue($("#tag-filter"), v.tag);
    $("#tag-filter").classList.toggle("hidden", !!v.tag);
    setValue($("#entry-tag"), v.tag || null);
    if (user) { loadDay(); loadTodos(); }
  }
  if (v.tab === "sinema") loadCinema();
  if (v.tab === "dash") renderDash(v.dash);
  if (v.tab === "detail") { $("#detail-body").innerHTML = `<p class="muted">Yükleniyor…</p>`; v.render(); }
  if (v.tab === "listeler") {
    listKind = v.list;
    const secs = v.sections || ["places-block"];
    $$(".lsec").forEach((el) => el.classList.toggle("hidden", !secs.includes(el.id)));
    if (secs.includes("trip-list-block") || secs.includes("trip-plan-block")) loadTrips();
    if (secs.includes("holidays")) loadHolidays();
    $("#list-note").classList.add("hidden");
    $("#imdb-box").classList.toggle("hidden", name !== "film");
    updateListLabels();
    if (user) loadItems();
  }
  openMenu(false);
  window.scrollTo(0, 0);
}
$$(".side-nav button").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));

// ---------- Günlük ----------
let day = todayStr();
let tagFilter = "";
$("#day-input").value = day;
$("#day-input").onchange = (e) => { day = e.target.value || todayStr(); loadDay(); };
$("#day-prev").onclick = () => { day = shiftDay(day, -1); $("#day-input").value = day; loadDay(); };
$("#day-next").onclick = () => { day = shiftDay(day, 1); $("#day-input").value = day; loadDay(); };

segment($("#entry-kind"), (v) => {
  $("#entry-text").placeholder = v === "yaptim" ? "Bugün ne yaptın?" : "Ne yapmak istiyorsun?";
});
segment($("#entry-tag"), null, { toggle: true });
segment($("#tag-filter"), (v) => { tagFilter = v || ""; loadDay(); loadTodos(); });

$("#entry-form").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("#entry-text").value.trim();
  if (!text) return;
  const kind = value($("#entry-kind"));
  const { error } = await db.from("entries").insert({ kind, text, tag: value($("#entry-tag")), day });
  if (error) return showError(error);
  $("#entry-text").value = "";
  setValue($("#entry-tag"), VIEWS[currentView].tag || null);
  kind === "yaptim" ? loadDay() : loadTodos();
};

function entryRow(r, { checkable }) {
  const meta = [r.tag ? TAGS[r.tag] : null, checkable ? niceDate(r.day) : null].filter(Boolean).join(" · ");
  return `<li class="${r.done ? "done" : ""}" data-id="${r.id}">
    ${checkable ? `<button class="check" data-act="toggle" aria-label="Tamamlandı"></button>` : ""}
    <div class="body"><div class="text">${esc(r.text)}</div>${meta ? `<div class="meta">${meta}</div>` : ""}</div>
    <button class="del" data-act="del" aria-label="Sil">✕</button>
  </li>`;
}

async function loadDay() {
  let q = db.from("entries").select("*").eq("kind", "yaptim").eq("day", day).order("created_at");
  if (tagFilter) q = q.eq("tag", tagFilter);
  const { data, error } = await q;
  if (error) return showError(error);
  $("#done-list").innerHTML = data.length
    ? data.map((r) => entryRow(r, { checkable: false })).join("")
    : `<li class="empty">${day === todayStr() ? "Bugün için henüz bir şey yazmadın." : "Bu gün için kayıt yok."}</li>`;
}

async function loadTodos() {
  let q = db.from("entries").select("*").eq("kind", "yapacagim").order("done").order("created_at", { ascending: false }).limit(100);
  if (tagFilter) q = q.eq("tag", tagFilter);
  const { data, error } = await q;
  if (error) return showError(error);
  $("#todo-list").innerHTML = data.length
    ? data.map((r) => entryRow(r, { checkable: true })).join("")
    : `<li class="empty">Yapmak istediğin bir şey ekle.</li>`;
}

for (const sel of ["#done-list", "#todo-list"]) {
  $(sel).addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const li = btn.closest("li");
    const id = li.dataset.id;
    if (btn.dataset.act === "del") {
      if (!confirm("Silinsin mi?")) return;
      const { error } = await db.from("entries").delete().eq("id", id);
      if (error) return showError(error);
    } else {
      const { error } = await db.from("entries").update({ done: !li.classList.contains("done") }).eq("id", id);
      if (error) return showError(error);
    }
    sel === "#done-list" ? loadDay() : loadTodos();
  });
}

// ---------- Listeler ----------
let listKind = "film";
let statusFilter = "istiyorum";
let itemsCache = [];

function updateListLabels() {
  const L = LISTS[listKind];
  $("#item-title").placeholder = L.ph;
  $("#item-status").querySelector('[data-v="istiyorum"]').textContent = L.want;
  $("#item-status").querySelector('[data-v="tamam"]').textContent = L.done;
  $("#dlg-status").querySelector('[data-v="istiyorum"]').textContent = L.want;
  $("#dlg-status").querySelector('[data-v="tamam"]').textContent = L.done;
}
segment($("#list-kind"), (v) => { listKind = v; updateListLabels(); loadItems(); });
segment($("#item-status"));
segment($("#status-filter"), (v) => { statusFilter = v; loadItems(); });
segment($("#dlg-status"));

$("#item-form").onsubmit = async (e) => {
  e.preventDefault();
  const title = $("#item-title").value.trim();
  if (!title) return;
  const status = value($("#item-status"));
  const { error } = await db.from("list_items").insert({
    list: listKind, title, status, done_on: status === "tamam" ? todayStr() : null,
  });
  if (error) return showError(error);
  $("#item-title").value = "";
  if (status !== statusFilter) { statusFilter = status; setValue($("#status-filter"), status); }
  loadItems();
};

async function loadItems() {
  const { data, error } = await db.from("list_items").select("*")
    .eq("list", listKind).eq("status", statusFilter)
    .order(statusFilter === "tamam" ? "done_on" : "created_at", { ascending: false, nullsFirst: false });
  if (error) return showError(error);
  itemsCache = data;
  $("#item-list").innerHTML = data.length
    ? data.map((r) => {
        const meta = [r.rating ? "★".repeat(r.rating) : null, r.done_on && r.status === "tamam" ? niceDate(r.done_on) : null, r.note ? esc(r.note) : null]
          .filter(Boolean).join(" · ");
        return `<li class="clickable" data-id="${r.id}"><div class="body"><div class="text">${esc(r.title)}</div>${meta ? `<div class="meta">${meta}</div>` : ""}</div></li>`;
      }).join("")
    : `<li class="empty">Bu liste şimdilik boş.</li>`;
}

// Düzenleme penceresi
let editing = null;
let stars = 0;
function drawStars() {
  $("#dlg-stars").innerHTML = [1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}">${n <= stars ? "★" : "☆"}</button>`).join("");
}
$("#dlg-stars").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const n = Number(b.dataset.n);
  stars = stars === n ? 0 : n;
  drawStars();
});
$("#item-list").addEventListener("click", (e) => {
  const li = e.target.closest("li[data-id]");
  if (!li) return;
  editing = itemsCache.find((r) => r.id === li.dataset.id);
  $("#dlg-title").textContent = editing.title;
  setValue($("#dlg-status"), editing.status);
  stars = editing.rating || 0;
  drawStars();
  $("#dlg-date").value = editing.done_on || "";
  $("#dlg-note").value = editing.note || "";
  $("#item-dialog").showModal();
});
$("#item-dialog").addEventListener("close", async () => {
  const action = $("#item-dialog").returnValue;
  if (!editing) return;
  const id = editing.id;
  editing = null;
  if (action === "delete") {
    if (!confirm("Listeden silinsin mi?")) return;
    const { error } = await db.from("list_items").delete().eq("id", id);
    if (error) return showError(error);
  } else if (action === "save") {
    const status = value($("#dlg-status"));
    const { error } = await db.from("list_items").update({
      status,
      rating: stars || null,
      note: $("#dlg-note").value.trim() || null,
      done_on: $("#dlg-date").value || (status === "tamam" ? todayStr() : null),
    }).eq("id", id);
    if (error) return showError(error);
  } else return;
  loadItems();
});

// ---------- Hesap ----------
async function loadProfile() {
  $("#me-email").textContent = user.email;
  const { data } = await db.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  const name = data?.display_name || user.email.split("@")[0];
  $("#me-name").textContent = name;
  $("#me-display").value = name;
}
$("#me-save").onclick = async () => {
  const display_name = $("#me-display").value.trim();
  const { error } = await db.from("profiles").upsert({ id: user.id, display_name });
  if (error) return showError(error);
  $("#me-name").textContent = display_name;
  $("#me-msg").textContent = "Kaydedildi ✓";
  setTimeout(() => ($("#me-msg").textContent = ""), 2000);
};

updateListLabels();

// ---------- Sinema ----------
let cinemaKind = "now_playing";
let cinemaCache = {};
let movies = [];
let currentMovie = null;
let filmStatus = new Map();
const IMG = "https://image.tmdb.org/t/p/";

segment($("#cinema-kind"), (v) => { cinemaKind = v; loadCinema(); });

async function loadCinema() {
  $("#cinema-msg").textContent = "Yükleniyor…";
  try {
    if (!cinemaCache[cinemaKind]) {
      const all = [];
      for (const page of (cinemaKind === "top_rated" ? [1, 2, 3, 4, 5] : [1, 2])) {
        const url = `https://api.themoviedb.org/3/movie/${cinemaKind}?language=tr-TR&region=TR&page=${page}&api_key=${TMDB_API_KEY}`;
        const r = await fetch(url);
        if (!r.ok) throw new Error("Film bilgileri alınamadı (" + r.status + ")");
        const j = await r.json();
        all.push(...j.results);
        if (page >= j.total_pages) break;
      }
      const seen = new Set();
      cinemaCache[cinemaKind] = all.filter((m) => !seen.has(m.id) && seen.add(m.id));
    }
    movies = cinemaCache[cinemaKind].slice();
    if (cinemaKind === "top_rated") {
      movies.sort((x, y) => (y.vote_average || 0) - (x.vote_average || 0));
    } else if (cinemaKind === "upcoming") {
      const t = todayStr();
      movies = movies.filter((m) => (m.release_date || "") >= t).sort((a, b) => a.release_date.localeCompare(b.release_date));
    } else {
      movies.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
    }
    $("#cinema-msg").textContent = movies.length
      ? ({ now_playing: "Türkiye'de şu an sinemalarda olan filmler. Bir filme dokun, detayını gör ve listene ekle.", upcoming: "Önümüzdeki günlerde vizyona girecek filmler.", top_rated: "Tüm zamanların en yüksek puanlı filmleri. İzlediklerini işaretle, izlemek istediklerini listene ekle." })[cinemaKind]
      : "Şu an gösterilecek film bulunamadı.";
    const { data: mine } = await db.from("list_items").select("title,status").eq("list", "film");
    filmStatus = new Map((mine || []).map((x) => [x.title.toLowerCase(), x.status]));
    $("#cinema-grid").innerHTML = movies.map((m, i) => `
      <button class="poster" data-i="${i}">
        ${m.poster_path ? `<img loading="lazy" src="${IMG}w342${m.poster_path}" alt="">` : `<div class="noimg">🎬</div>`}
        <div class="pt">${esc(m.title)}
          <div class="pm">${m.vote_average ? `<span class="badge">★ ${m.vote_average.toFixed(1)}</span> · ` : ""}${cinemaKind === "top_rated" ? (m.release_date || "").slice(0, 4) : niceDate(m.release_date)}</div>
          ${filmStatus.get(m.title.toLowerCase()) ? `<div class="status-in">${filmStatus.get(m.title.toLowerCase()) === "tamam" ? "✓ İzledin" : "♡ Listende"}</div>` : ""}
        </div>
      </button>`).join("");
  } catch (err) {
    console.error(err);
    $("#cinema-msg").textContent = "Filmler yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.";
  }
}

$("#cinema-grid").addEventListener("click", (e) => {
  const b = e.target.closest(".poster");
  if (!b) return;
  currentMovie = movies[Number(b.dataset.i)];
  const m = currentMovie;
  $("#mv-poster").src = m.poster_path ? IMG + "w185" + m.poster_path : "";
  $("#mv-poster").classList.toggle("hidden", !m.poster_path);
  $("#mv-title").textContent = m.title;
  $("#mv-meta").textContent = [m.original_title !== m.title ? m.original_title : null, niceDate(m.release_date), m.vote_average ? "★ " + m.vote_average.toFixed(1) : null].filter(Boolean).join(" · ");
  $("#mv-overview").textContent = m.overview || "Açıklama yok.";
  const st = filmStatus.get(m.title.toLowerCase());
  $("#mv-msg").textContent = st === "tamam" ? "Bu filmi izledin ✓" : st ? "Bu film izlemek istediklerin listesinde" : "";
  $("#movie-dialog").showModal();
});

async function saveMovie(status) {
  if (!currentMovie) return;
  const title = currentMovie.title;
  const { data: existing } = await db.from("list_items").select("id,status").eq("list", "film").eq("title", title).limit(1);
  let error;
  if (existing && existing.length) {
    if (existing[0].status === status) { $("#mv-msg").textContent = status === "tamam" ? "Zaten izlediklerinde ✓" : "Zaten listende ✓"; return; }
    ({ error } = await db.from("list_items").update({ status, done_on: status === "tamam" ? todayStr() : null }).eq("id", existing[0].id));
  } else {
    ({ error } = await db.from("list_items").insert({ list: "film", title, status, note: cinemaKind === "top_rated" ? "En iyiler" : "Sinemada", done_on: status === "tamam" ? todayStr() : null }));
  }
  if (error) return showError(error);
  filmStatus.set(title.toLowerCase(), status);
  $("#mv-msg").textContent = status === "tamam" ? "İzlediklerine eklendi ✓" : "İzlemek istediklerine eklendi ✓";
  setTimeout(() => { $("#movie-dialog").close(); loadCinema(); }, 800);
}
$("#mv-add").addEventListener("click", (e) => { e.preventDefault(); saveMovie("istiyorum"); });
$("#mv-seen").addEventListener("click", (e) => { e.preventDefault(); saveMovie("tamam"); });

// ---------- Tatil takvimi ----------
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const tms = (s) => Date.parse(s + "T00:00:00Z");
const weekday = (t) => new Date(t).getUTCDay(); // 0 pazar, 6 cumartesi
const fmtD = (t) => new Date(t).toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "short", timeZone: "UTC" });
const fmtRange = (a, b) => a === b ? fmtD(a) : `${fmtD(a)} – ${fmtD(b)}`;
let holidayData = null;
let holidayShowAll = false;

async function fetchHolidays() {
  if (holidayData) return holidayData;
  const y = new Date().getFullYear();
  const lists = await Promise.all([y, y + 1].map(async (yr) => {
    const r = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${yr}/TR`);
    if (!r.ok) throw new Error("Tatil bilgisi alınamadı");
    return r.json();
  }));
  const map = new Map();
  for (const h of lists.flat()) {
    const name = h.localName.replace(/\s*\(Tentative Date\)/i, "");
    const prev = map.get(h.date);
    map.set(h.date, { date: h.date, names: prev ? [...prev.names, name] : [name], tentative: /Tentative/i.test(h.localName) || (prev && prev.tentative) });
  }
  holidayData = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  return holidayData;
}

function buildBlocks(hols) {
  const off = new Set(hols.map((h) => h.date));
  const isOff = (t) => off.has(iso(t)) || weekday(t) === 0 || weekday(t) === 6;
  // Ardışık resmi tatil günlerini (arada sadece hafta sonu olanlar dahil) grupla
  const groups = [];
  for (const h of hols) {
    const t = tms(h.date);
    const g = groups[groups.length - 1];
    if (g) {
      let gap = true;
      for (let x = g.end + DAY; x < t; x += DAY) if (!isOff(x)) { gap = false; break; }
      if (gap) { g.end = t; g.items.push(h); continue; }
    }
    groups.push({ start: t, end: t, items: [h] });
  }
  return groups.map((g) => {
    let s = g.start, e = g.end;
    while (isOff(s - DAY)) s -= DAY;
    while (isOff(e + DAY)) e += DAY;
    const base = { s, e, len: (e - s) / DAY + 1 };
    // İzinle uzatma önerileri: en fazla 5 iş günü izin
    const tips = [];
    let bestLen = base.len;
    for (let k = 1; k <= 5; k++) {
      let best = null;
      for (let a = s - 9 * DAY; a <= s; a += DAY) {
        for (let b = e; b <= e + 9 * DAY; b += DAY) {
          let work = 0;
          for (let x = a; x <= b; x += DAY) if (!isOff(x)) work++;
          if (work > k) break;
          // pencerenin uçları tatil/hafta sonuna dayanmalı ki boşa izin harcanmasın
          let aa = a, bb = b;
          while (isOff(aa - DAY)) aa -= DAY;
          while (isOff(bb + DAY)) bb += DAY;
          const len = (bb - aa) / DAY + 1;
          if (work === k && (!best || len > best.len)) best = { s: aa, e: bb, len, k };
        }
      }
      if (best && best.len > bestLen + k) { tips.push(best); bestLen = best.len; }
      if (tips.length >= 2) break;
    }
    const names = [...new Set(g.items.flatMap((h) => h.names.map((n) => n.replace(/\s*\d+\.\s*Gün/i, ""))))];
    const arifeT = g.start - DAY;
    const arife = /Ramazan|Kurban/.test(names.join(" ")) && !isOff(arifeT) ? fmtD(arifeT) : null;
    return { name: names.join(" + "), s, e, len: base.len, hs: g.start, he: g.end, tips, tentative: g.items.some((h) => h.tentative), arife };
  });
}

async function loadHolidays() {
  const box = $("#holiday-list");
  if (!holidayData) box.innerHTML = `<p class="muted">Yükleniyor…</p>`;
  try {
    const hols = await fetchHolidays();
    const today = tms(todayStr());
    const blocks = buildBlocks(hols).filter((b) => b.e >= today);
    const shown = holidayShowAll ? blocks : blocks.slice(0, 4);
    box.innerHTML = shown.map((b) => `
      <div class="hol">
        ${b.tentative ? `<span class="soon-tag">tarih tahmini</span>` : ""}
        <div class="hn">${esc(b.name)}</div>
        <div class="hd">${fmtRange(b.hs, b.he)}</div>
        <div class="hd">Hafta sonuyla birlikte <span class="days">${b.len} gün</span> tatil${b.len > 1 ? `: ${fmtRange(b.s, b.e)}` : ""}</div>
        ${b.arife ? `<div class="hd">Arife (${b.arife}) yarım gün tatil.</div>` : ""}
        ${b.tips.map((t) => `<div class="tip">💡 <b>${t.k} gün izin</b> alırsan <b>${t.len} gün</b> tatil yapabilirsin: ${fmtRange(t.s, t.e)}</div>`).join("")}
      </div>`).join("") +
      (blocks.length > 4 ? `<button class="more-btn" id="hol-more">${holidayShowAll ? "Daha az göster" : "Tüm yılı göster"}</button>` : "");
    const more = $("#hol-more");
    if (more) more.onclick = () => { holidayShowAll = !holidayShowAll; loadHolidays(); };
  } catch (err) {
    console.error(err);
    box.innerHTML = `<p class="muted">Tatil takvimi yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.</p>`;
  }
}

// ---------- Gezi planı ----------
const GEO = "https://geocoding-api.open-meteo.com/v1";
const WV = "https://en.wikivoyage.org/w/api.php?origin=*&format=json&formatversion=2&redirects=1";
const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const MONTHS_LONG = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const flag = (cc) => cc ? cc.toUpperCase().replace(/./g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0))) : "📍";

let trip = null;          // açık olan plan
let suggestions = [];
let suggTimer = null;
let suggIndex = -1;

$("#trip-search").addEventListener("input", (e) => {
  clearTimeout(suggTimer);
  const q = e.target.value.trim();
  if (q.length < 2) { $("#trip-sugg").classList.add("hidden"); return; }
  suggTimer = setTimeout(() => searchPlaces(q), 250);
});
$("#trip-search").addEventListener("keydown", (e) => {
  const items = $$("#trip-sugg li[data-i]");
  if (!items.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    suggIndex = (suggIndex + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items.forEach((li, i) => li.classList.toggle("on", i === suggIndex));
  } else if (e.key === "Enter") {
    e.preventDefault();
    pickPlace(suggestions[suggIndex >= 0 ? suggIndex : 0]);
  }
});

async function searchPlaces(q) {
  try {
    const r = await fetch(`${GEO}/search?name=${encodeURIComponent(q)}&count=10&language=tr&format=json`);
    const data = await r.json();
    suggestions = (data.results || []).sort((a, b) => {
      const rank = (x) => (x.feature_code === "PCLI" ? 0 : x.feature_code === "PPLC" ? 1 : 2);
      return rank(a) - rank(b) || (b.population || 0) - (a.population || 0);
    }).slice(0, 8);
    suggIndex = -1;
    $("#trip-sugg").innerHTML = suggestions.length
      ? suggestions.map((p, i) => `<li data-i="${i}"><span class="s-ic">${flag(p.country_code)}</span><div>${esc(p.name)}<div class="s-sub">${esc(p.feature_code === "PCLI" ? "Ülke" : [p.admin1, p.country].filter(Boolean).join(", "))}</div></div></li>`).join("")
      : `<li class="s-sub">Sonuç bulunamadı</li>`;
    $("#trip-sugg").classList.remove("hidden");
  } catch (err) { console.error(err); }
}

$("#trip-sugg").addEventListener("click", (e) => {
  const li = e.target.closest("li[data-i]");
  if (li) pickPlace(suggestions[Number(li.dataset.i)]);
});

function pickPlace(p) {
  if (!p) return;
  $("#trip-sugg").classList.add("hidden");
  $("#trip-search").value = "";
  openTrip({
    id: null, place: p.name, country: p.feature_code === "PCLI" ? null : p.country,
    country_code: p.country_code, geo_id: p.id, is_country: p.feature_code === "PCLI",
    lat: p.latitude, lon: p.longitude, start_date: null, end_date: null, people: 1, budget: null,
    activities: [], notes: "",
  });
}

function openTrip(t) {
  trip = { ...t, activities: [...(t.activities || [])] };
  $("#trip-panel").classList.remove("hidden");
  $("#tp-flag").textContent = flag(t.country_code);
  $("#tp-name").textContent = t.place;
  $("#tp-sub").textContent = t.is_country ? "Ülke" : (t.country || "");
  $("#tp-start").value = t.start_date || "";
  $("#tp-end").value = t.end_date || "";
  $("#tp-people").value = t.people || 1;
  $("#tp-budget").value = t.budget ?? "";
  $("#tp-notes").value = t.notes || "";
  $("#tp-msg").textContent = "";
  $("#tp-delete").classList.toggle("hidden", !t.id);
  drawChosen();
  loadClimate(t);
  loadActivities(t);
  $("#trip-panel").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("#tp-close").onclick = () => { trip = null; $("#trip-panel").classList.add("hidden"); };

// --- En iyi aylar: son 3 yılın hava verisinden ---
async function loadClimate(t) {
  const box = $("#tp-months");
  box.innerHTML = `<p class="muted">Yükleniyor…</p>`;
  $("#tp-best").textContent = "";
  try {
    const y = new Date().getFullYear();
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${t.lat}&longitude=${t.lon}&start_date=${y - 3}-01-01&end_date=${y - 1}-12-31&daily=temperature_2m_mean,precipitation_sum&timezone=auto`;
    const r = await fetch(url);
    const dta = await r.json();
    const m = Array.from({ length: 12 }, () => ({ t: 0, n: 0, rainDays: 0 }));
    dta.daily.time.forEach((day, i) => {
      const mo = Number(day.slice(5, 7)) - 1;
      const temp = dta.daily.temperature_2m_mean[i];
      const rain = dta.daily.precipitation_sum[i];
      if (temp == null) return;
      m[mo].t += temp; m[mo].n++;
      if (rain >= 1) m[mo].rainDays++;
    });
    const stats = m.map((x) => ({ temp: x.t / x.n, rain: Math.round((x.rainDays / x.n) * 30) }));
    // Puan: 18-26 derece en rahat, yağmurlu gün az olsun
    const score = stats.map((s) => {
      const tempPenalty = s.temp < 18 ? 18 - s.temp : s.temp > 26 ? (s.temp - 26) * 1.3 : 0;
      return 10 - tempPenalty - s.rain * 0.25;
    });
    const sorted = [...score].sort((a, b) => b - a);
    const cut = sorted[3];
    const best = score.map((sc, i) => sc >= cut && sc > 0 ? i : -1).filter((i) => i >= 0);
    trip.bestMonths = best;
    box.innerHTML = stats.map((s, i) => `
      <div class="month ${best.includes(i) ? "best" : ""}">
        <b>${MONTHS[i]}</b>
        <div class="t">${Math.round(s.temp)}°</div>
        <div>☔ ${s.rain} gün</div>
      </div>`).join("");
    let note = best.length
      ? `Hava açısından en rahat aylar: <b>${best.map((i) => MONTHS_LONG[i]).join(", ")}</b>.`
      : "Hava her ay biraz zorlu görünüyor, gideceğin aktiviteye göre seç.";
    // Tatil takvimiyle eşleştir
    try {
      const hols = await fetchHolidays();
      const today = tms(todayStr());
      const blocks = buildBlocks(hols).filter((b) => b.s >= today);
      const match = blocks.filter((b) => best.includes(new Date(b.s).getUTCMonth()) || best.includes(new Date(b.e).getUTCMonth()));
      if (match.length) {
        note += "<br>🗓 Bu aylara denk gelen tatiller: " + match.map((b) => {
          const tip = b.tips[0];
          return tip
            ? `<b>${esc(b.name)}</b> (${tip.k} gün izinle ${tip.len} gün: ${fmtRange(tip.s, tip.e)})`
            : `<b>${esc(b.name)}</b> (${b.len} gün: ${fmtRange(b.s, b.e)})`;
        }).join(", ") + ".";
      }
    } catch (_) {}
    $("#tp-best").innerHTML = note;
  } catch (err) {
    console.error(err);
    box.innerHTML = `<p class="muted">Hava bilgisi alınamadı.</p>`;
  }
}

// --- Wikivoyage'den yapılabilecekler ---
function cleanWiki(s) {
  return s
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/\[https?:\S+\s([^\]]+)\]/g, "$1")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/'{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function param(tpl, key) {
  const m = tpl.match(new RegExp("\\|\\s*" + key + "\\s*=\\s*([^|}]*)"));
  return m ? cleanWiki(m[1]) : "";
}
function extractItems(wikitext) {
  const items = [];
  const seen = new Set();
  const add = (name, desc) => {
    name = name.replace(/[:.,;–—-]+$/, "").trim();
    if (!name || name.length > 70 || seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    items.push({ name, desc: desc.length > 160 ? desc.slice(0, 157) + "…" : desc });
  };
  // {{see|name=..}} {{do|...}} {{listing|...}} {{marker|...}}
  const tplRe = /\{\{\s*(see|do|listing|marker|city|vicinity|destination)\s*\|([\s\S]*?)\}\}/gi;
  let m;
  while ((m = tplRe.exec(wikitext))) {
    const body = "|" + m[2].replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1");
    let name = param(body, "name");
    if (!name) continue;
    let desc = param(body, "content");
    if (!desc) {
      const after = wikitext.slice(tplRe.lastIndex, wikitext.indexOf("\n", tplRe.lastIndex) + 1 || undefined);
      desc = cleanWiki(after);
    }
    add(name, desc.replace(/^[\s.—–:,-]+/, ""));
  }
  // * kalın Ad — açıklama   /   * [[Ad]] — açıklama
  for (const line of wikitext.split("\n")) {
    if (!/^\*/.test(line) || /\{\{\s*(see|do|listing|marker|city|vicinity)/i.test(line)) continue;
    const b = line.match(/'{3}(.+?)'{3}/) || line.match(/^\*+\s*\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/);
    if (!b) continue;
    const name = cleanWiki(b[1]);
    const rest = cleanWiki(line.slice(line.indexOf(b[0]) + b[0].length)).replace(/^[\s.—–:,-]+/, "");
    add(name, rest);
  }
  return items;
}

async function englishTitle(t) {
  if (t.geo_id) {
    try {
      const r = await fetch(`${GEO}/get?id=${t.geo_id}&language=en`);
      const p = await r.json();
      if (p.name) return p.name;
    } catch (_) {}
  }
  return t.place;
}

async function loadActivities(t) {
  const box = $("#tp-acts");
  box.innerHTML = `<p class="muted">Yükleniyor…</p>`;
  try {
    let title = await englishTitle(t);
    let s = await (await fetch(`${WV}&action=parse&page=${encodeURIComponent(title)}&prop=sections`)).json();
    if (s.error) {
      const sr = await (await fetch(`${WV}&action=query&list=search&srlimit=1&srsearch=${encodeURIComponent(title)}`)).json();
      const hit = sr.query?.search?.[0]?.title;
      if (!hit) throw new Error("bulunamadı");
      title = hit;
      s = await (await fetch(`${WV}&action=parse&page=${encodeURIComponent(title)}&prop=sections`)).json();
    }
    const want = t.is_country
      ? [["Cities", "🏙 Gezilecek şehirler"], ["Other destinations", "🏞 Diğer güzel yerler"], ["See", "👀 Görülecek yerler"], ["Do", "🎟 Yapılacaklar"]]
      : [["See", "👀 Görülecek yerler"], ["Do", "🎟 Yapılacaklar"], ["Eat", "🍜 Yemek"]];
    const groups = [];
    for (const [line, label] of want) {
      const sec = s.parse.sections.find((x) => x.line === line && x.toclevel === 1);
      if (!sec) continue;
      const w = await (await fetch(`${WV}&action=parse&page=${encodeURIComponent(title)}&prop=wikitext&section=${sec.index}`)).json();
      const items = extractItems(w.parse?.wikitext || "");
      if (items.length) groups.push({ label, items });
    }
    if (!groups.length) throw new Error("boş");
    box.innerHTML = groups.map((g, gi) => `
      <div class="act-group">
        <div class="ag-title">${g.label}</div>
        <div class="acts">${g.items.map((it, i) => actHtml(it, i >= 8 ? "extra-" + gi : "")).join("")}</div>
        ${g.items.length > 8 ? `<button class="more-acts" data-g="${gi}">Daha fazla göster (${g.items.length - 8})</button>` : ""}
      </div>`).join("");
  } catch (err) {
    console.error(err);
    box.innerHTML = `<p class="muted">Bu yer için öneri bulamadım. Aşağıdan kendin ekleyebilirsin.</p>`;
  }
}
function actHtml(it, extraCls) {
  const on = trip.activities.includes(it.name);
  return `<button class="act ${on ? "on" : ""} ${extraCls ? "hidden " + extraCls : ""}" data-name="${esc(it.name)}">
    <span class="ck"></span><div><div class="an">${esc(it.name)}</div>${it.desc ? `<div class="ad">${esc(it.desc)}</div>` : ""}</div></button>`;
}
$("#tp-acts").addEventListener("click", (e) => {
  const more = e.target.closest(".more-acts");
  if (more) { $$(".extra-" + more.dataset.g).forEach((x) => x.classList.remove("hidden")); more.remove(); return; }
  const b = e.target.closest(".act");
  if (!b || !trip) return;
  toggleActivity(b.dataset.name);
  b.classList.toggle("on", trip.activities.includes(b.dataset.name));
});
function toggleActivity(name) {
  const i = trip.activities.indexOf(name);
  if (i >= 0) trip.activities.splice(i, 1); else trip.activities.push(name);
  drawChosen();
}
function drawChosen() {
  $("#tp-chosen").innerHTML = trip.activities.length
    ? trip.activities.map((a) => `<span data-name="${esc(a)}">${esc(a)} ✕</span>`).join("")
    : `<span class="empty">Henüz bir şey seçmedin. Yukarıdan seçebilir ya da kendin ekleyebilirsin.</span>`;
}
$("#tp-chosen").addEventListener("click", (e) => {
  const s = e.target.closest("span[data-name]");
  if (!s) return;
  toggleActivity(s.dataset.name);
  $$("#tp-acts .act").forEach((b) => b.classList.toggle("on", trip.activities.includes(b.dataset.name)));
});
$("#tp-own-add").onclick = () => {
  const v = $("#tp-own").value.trim();
  if (!v || !trip) return;
  if (!trip.activities.includes(v)) trip.activities.push(v);
  $("#tp-own").value = "";
  drawChosen();
};
$("#tp-own").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#tp-own-add").click(); } });

$("#tp-save").onclick = async () => {
  if (!trip) return;
  const row = {
    place: trip.place, country: trip.country, country_code: trip.country_code, geo_id: trip.geo_id,
    is_country: !!trip.is_country, lat: trip.lat, lon: trip.lon,
    start_date: $("#tp-start").value || null, end_date: $("#tp-end").value || null,
    people: Number($("#tp-people").value) || 1,
    budget: $("#tp-budget").value === "" ? null : Number($("#tp-budget").value),
    activities: trip.activities, notes: $("#tp-notes").value.trim() || null,
  };
  if (row.start_date && row.end_date && row.end_date < row.start_date) { $("#tp-msg").textContent = "Dönüş tarihi gidişten önce olamaz."; return; }
  const q = trip.id ? db.from("trips").update(row).eq("id", trip.id).select().single() : db.from("trips").insert(row).select().single();
  const { data, error } = await q;
  if (error) return showError(error);
  trip.id = data.id;
  $("#tp-delete").classList.remove("hidden");
  $("#tp-msg").textContent = "Plan kaydedildi ✓";
  loadTrips();
};
$("#tp-delete").onclick = async () => {
  if (!trip?.id || !confirm("Bu plan silinsin mi?")) return;
  const { error } = await db.from("trips").delete().eq("id", trip.id);
  if (error) return showError(error);
  trip = null;
  $("#trip-panel").classList.add("hidden");
  loadTrips();
};

let tripsCache = [];
async function loadTrips() {
  const { data, error } = await db.from("trips").select("*").order("start_date", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
  if (error) { $("#trip-list").innerHTML = `<li class="empty">Planlar yüklenemedi.</li>`; console.error(error); return; }
  tripsCache = data;
  $("#trip-list").innerHTML = data.length
    ? data.map((t) => {
        const meta = [
          t.start_date ? (t.end_date ? `${niceDate(t.start_date)} – ${niceDate(t.end_date)}` : niceDate(t.start_date)) : "Tarih yok",
          `${t.people} kişi`,
          t.budget != null ? `${Number(t.budget).toLocaleString("tr-TR")} ₺` : null,
          t.activities?.length ? `${t.activities.length} etkinlik` : null,
        ].filter(Boolean).join(" · ");
        return `<li class="clickable" data-id="${t.id}"><span class="s-ic" style="font-size:22px">${flag(t.country_code)}</span><div class="body"><div class="text">${esc(t.place)}</div><div class="meta">${meta}</div></div></li>`;
      }).join("")
    : `<li class="empty">Henüz bir gezi planın yok. Yukarıdan bir yer ara.</li>`;
}
$("#trip-list").addEventListener("click", (e) => {
  const li = e.target.closest("li[data-id]");
  if (!li) return;
  const t = tripsCache.find((x) => x.id === li.dataset.id);
  if (t) openTrip(t);
});

// ---------- Özet kutuları ----------
const TR_MON = { oca: 0, şub: 1, sub: 1, mar: 2, nis: 3, may: 4, haz: 5, tem: 6, ağu: 7, agu: 7, eyl: 8, eki: 9, kas: 10, ara: 11 };
// "17 Ara Per 13:00" → Date (bugüne en yakın yıl)
function parseTrDate(s) {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]{3})/);
  if (!m) return null;
  const mon = TR_MON[m[2].toLocaleLowerCase("tr-TR")];
  if (mon == null) return null;
  const now = new Date();
  let y = now.getFullYear();
  if (mon - now.getMonth() > 6) y--;
  if (now.getMonth() - mon > 6) y++;
  return new Date(y, mon, Number(m[1]));
}
const dayStart = (dt) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
const DAYMS = 86400000;

function bucketWork(tasks) {
  const today = dayStart(new Date());
  const dow = (today.getDay() + 6) % 7; // pazartesi 0
  const weekEnd = new Date(today.getTime() + (6 - dow) * DAYMS);
  const weekAgo = Date.now() - 7 * DAYMS;
  const b = { acil: [], hafta: [], guncel: [], yeni: [], tum: tasks };
  for (const t of tasks) {
    const due = parseTrDate(t.due);
    const plan = parseTrDate(t.planned_end);
    const active = t.status !== "Beklemede";
    t._due = due; t._plan = plan;
    const overdue = (due && due <= today) || (active && plan && plan <= today);
    const soonHigh = t.priority === "Yüksek" && due && due - today <= 2 * DAYMS;
    if (overdue || soonHigh) b.acil.push(t);
    const inWeek = (d) => d && d >= today && d <= weekEnd;
    if (inWeek(due) || (active && (inWeek(plan) || (plan && plan < today)))) b.hafta.push(t);
    if ((t.changed_at && Date.parse(t.changed_at) >= weekAgo) || (!t.changed_at && t.note)) b.guncel.push(t);
    if (t.first_seen_at && Date.parse(t.first_seen_at) >= weekAgo) b.yeni.push(t);
  }
  return b;
}

let workCache = null;
async function fetchWork() {
  const [{ data: tasks, error }, { data: sum }] = await Promise.all([
    db.from("work_tasks").select("*").order("sort"),
    db.from("work_summary").select("*").maybeSingle(),
  ]);
  if (error) throw error;
  workCache = { tasks, sum };
  return workCache;
}

function tile({ view, icon, title, num, numCls = "", prev = "", soon = false }) {
  return `<button class="tile ${soon ? "soon" : ""}" data-go="${view}">
    <div class="t-head"><span class="t-ic">${icon}</span>${esc(title)}</div>
    <div class="t-num ${numCls}">${num}</div>
    <div class="t-prev">${prev}</div>
  </button>`;
}
const titles = (arr, n = 2) => arr.slice(0, n).map((t) => "• " + esc(t.title || t.name)).join("<br>");

async function renderDash(kind) {
  const grid = $("#dash-grid");
  grid.innerHTML = `<p class="muted">Yükleniyor…</p>`;
  $("#dash-extra").innerHTML = "";
  $("#dash-sub").textContent = "";
  try {
    if (kind === "is") await renderWorkDash(grid);
    else await renderTravelDash(grid);
  } catch (err) {
    console.error(err);
    grid.innerHTML = `<p class="muted">Bilgiler yüklenemedi. Sayfayı yenileyip tekrar dene.</p>`;
  }
}
$("#dash-grid").addEventListener("click", (e) => { const t = e.target.closest("[data-go]"); if (t) showView(t.dataset.go); });
$("#dash-extra").addEventListener("click", (e) => { const t = e.target.closest("[data-go]"); if (t) showView(t.dataset.go); });

async function renderWorkDash(grid) {
  const [{ tasks, sum }, { data: projects }, { data: routines }] = await Promise.all([
    fetchWork(),
    db.from("projects").select("name,status,summary,sort").order("sort"),
    db.from("list_items").select("title").eq("list", "rutin").eq("status", "istiyorum").order("created_at"),
  ]);
  const b = bucketWork(tasks);
  $("#dash-sub").textContent = sum?.line ? `${sum.line}` : "";
  grid.innerHTML = [
    tile({ view: "is-acil", icon: "🔥", title: "Bugünün acil işleri", num: b.acil.length, numCls: b.acil.length ? "warn" : "", prev: b.acil.length ? titles(b.acil) : "Bugün acil iş yok 🎉" }),
    tile({ view: "is-hafta", icon: "📅", title: "Bu hafta bitirmen gerekenler", num: b.hafta.length, prev: titles(b.hafta) || "Bu hafta bitmesi gereken iş yok" }),
    tile({ view: "is-guncel", icon: "🔔", title: "Güncellemesi olanlar", num: b.guncel.length, numCls: "calm", prev: b.guncel.length ? b.guncel.slice(0, 2).map((t) => "• " + esc(t.title) + (t.note ? `: <i>${esc(t.note.slice(0, 50))}</i>` : "")).join("<br>") : "Yeni bir güncelleme yok" }),
    tile({ view: "is-yeni", icon: "✉️", title: "Yeni gelen işler", num: b.yeni.length, numCls: "calm", prev: titles(b.yeni) || "Bu hafta yeni iş gelmedi" }),
    tile({ view: "is-rutin", icon: "🔁", title: "Düzenli yapılan işler", num: routines?.length || 0, numCls: "calm", prev: routines?.length ? titles(routines) : "Haftalık rapor gibi düzenli işlerini ekle" }),
    tile({ view: "is-proje", icon: "📁", title: "Projelerim", num: projects?.length || 0, prev: (projects || []).slice(0, 3).map((p) => `• ${esc(p.name)} <span style="color:${p.status === "bekliyor" ? "#ffd36e" : "var(--accent)"}">(${ST[p.status] || p.status})</span>`).join("<br>") }),
  ].join("");
  $("#dash-extra").innerHTML = `
    <button class="dash-link" data-go="is-tum">📋 Tüm açık işlerimi gör (${tasks.length})</button>
    <button class="dash-link" data-go="is-notlar">📝 İş notlarım (günlük)</button>`;
}

function workCard(t) {
  const stCls = t.status === "Beklemede" ? "st-bekliyor" : "st-aktif";
  return `<a class="wt ${t.priority === "Yüksek" ? "high" : ""}" href="${esc(t.url)}" target="_blank" rel="noopener">
      <div class="wt-top"><span class="no">#${t.ext_no}</span><span class="tt">${esc(t.title)}</span></div>
      <div class="meta">
        <span class="badge-st ${stCls}" style="margin-left:0">${esc(t.status || "")}</span>
        ${t.priority === "Yüksek" ? `<span class="pri">YÜKSEK</span> · ` : ""}${esc(t.type || "")} · ${esc(t.hours || "")}
        · Planlanan bitiş ${esc(t.planned_end || "—")}${t.due ? ` · <b style="color:var(--danger)">Termin ${esc(t.due)}</b>` : ""}
      </div>
      ${t.note ? `<div class="note">💬 ${esc(t.note)}</div>` : ""}
    </a>`;
}
async function renderWorkDetail(kind) {
  const { tasks, sum } = workCache || (await fetchWork());
  const b = bucketWork(tasks);
  const list = b[kind];
  const intro = {
    acil: "Termini bugün ya da geçmiş, planlanan bitişi gelmiş ya da yüksek öncelikli ve termini yaklaşan işler.",
    hafta: "Bu hafta (pazar akşamına kadar) bitmesi planlanan ya da termini olan işler.",
    guncel: "Son haftada durumu ya da notu değişen işler.",
    yeni: "Son bir haftada sana atanan yeni işler.",
    tum: sum?.line ? `${sum.line} Son kontrol: ${new Date(sum.synced_at).toLocaleDateString("tr-TR")}.` : "",
  }[kind];
  $("#detail-body").innerHTML = `<p class="muted detail-intro">${esc(intro)} Bir işe dokununca Çalışmalar sitesinde açılır.</p>` +
    (list.length ? list.map(workCard).join("") : `<p class="muted">Burada şu an iş yok 🎉</p>`);
}

const ST = { aktif: "Devam ediyor", bekliyor: "Beklemede", tamam: "Tamamlandı" };
async function renderProjectsDetail() {
  const box = $("#detail-body");
  const { data, error } = await db.from("projects").select("*").order("sort").order("name");
  if (error) { console.error(error); box.innerHTML = `<p class="muted">Projeler yüklenemedi.</p>`; return; }
  const list = (arr) => arr && arr.length ? `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">—</p>`;
  box.innerHTML = `<p class="muted detail-intro">Her pazartesi 09:00'da bilgisayarındaki klasörlerden güncellenir. Detay için karta dokun.</p>` + (data.length ? data.map((p) => `
    <div class="proj">
      <button class="proj-head">
        <div style="flex:1;min-width:0">
          <div class="pn">${esc(p.name)}<span class="badge-st st-${esc(p.status)}">${ST[p.status] || esc(p.status)}</span></div>
          <div class="ps">${esc(p.summary || "")}</div>
          <div class="pu">Son güncelleme: ${p.updated_on ? niceDate(p.updated_on) : "—"}${p.synced_at ? ` · Kontrol: ${new Date(p.synced_at).toLocaleDateString("tr-TR")}` : ""}</div>
        </div>
        <span class="arrow">›</span>
      </button>
      <div class="proj-body">
        <h4>Şu anki durum</h4><p style="margin:0;color:#c9dcef">${esc(p.current || "—")}</p>
        <h4>Yapılanlar</h4>${list(p.done)}
        <h4>Sıradaki adımlar</h4>${list(p.next_steps)}
        ${p.folder ? `<div class="src">📂 ${esc(p.folder)}</div>` : ""}
      </div>
    </div>`).join("") : `<p class="muted">Henüz proje yok.</p>`);
}
$("#detail-body").addEventListener("click", (e) => {
  const h = e.target.closest(".proj-head");
  if (h) h.parentElement.classList.toggle("open");
  const go = e.target.closest("[data-go]");
  if (go) showView(go.dataset.go);
  const plan = e.target.closest("[data-plan]");
  if (plan) { showView("sy-gezi"); setTimeout(() => { $("#trip-search").value = plan.dataset.plan; $("#trip-search").dispatchEvent(new Event("input")); $("#trip-search").focus(); }, 50); }
});

// --- Seyahat özeti ---
async function upcomingBlocks() {
  const hols = await fetchHolidays();
  const today = tms(todayStr());
  return buildBlocks(hols).filter((b) => b.s >= today);
}
async function renderTravelDash(grid) {
  const [blocks, { data: trips }, { data: places }] = await Promise.all([
    upcomingBlocks().catch(() => []),
    db.from("trips").select("place,start_date,end_date,country_code").order("start_date", { ascending: true, nullsFirst: false }),
    db.from("list_items").select("title,status").eq("list", "yer"),
  ]);
  const want = (places || []).filter((p) => p.status === "istiyorum");
  const been = (places || []).filter((p) => p.status === "tamam");
  const next = blocks[0];
  const daysLeft = next ? Math.ceil((next.s - tms(todayStr())) / DAYMS) : null;
  const bestTip = blocks.map((b) => ({ b, t: b.tips[0] })).find((x) => x.t);
  const futureTrips = (trips || []).filter((t) => !t.start_date || t.start_date >= todayStr());
  grid.innerHTML = [
    tile({ view: "sy-oneri", icon: "💡", title: "Öneriler", num: bestTip ? `${bestTip.t.len} gün` : "—",
      prev: bestTip ? `${esc(bestTip.b.name)}: ${bestTip.t.k} gün izinle ${bestTip.t.len} gün tatil${want[0] ? `. ${esc(want[0].title)}'ya ne dersin?` : ""}` : "Öneri hazırlanıyor" }),
    tile({ view: "sy-gezi", icon: "🧭", title: "Gezi planla", num: "＋", prev: "Bir yer ara, en iyi ayları ve orada yapılabilecekleri gör" }),
    tile({ view: "sy-planlar", icon: "🗂", title: "Seyahat planlarım", num: futureTrips.length, numCls: "calm",
      prev: futureTrips.length ? futureTrips.slice(0, 2).map((t) => `${flag(t.country_code)} ${esc(t.place)}${t.start_date ? " · " + niceDate(t.start_date) : ""}`).join("<br>") : "Henüz plan yok" }),
    tile({ view: "sy-bilet", icon: "🎫", title: "Uygun biletler", num: "Yakında", soon: true, prev: "Uçak ve konaklama fiyatları, fırsat bildirimi" }),
    tile({ view: "sy-tatil", icon: "🗓", title: "Tatil takvimi", num: daysLeft != null ? `${daysLeft} gün` : "—",
      prev: next ? `Sıradaki: ${esc(next.name)} (${fmtRange(next.hs, next.he)})` : "" }),
    tile({ view: "sy-yerler", icon: "📍", title: "Yerlerim", num: `${want.length} / ${been.length}`, numCls: "calm",
      prev: `${want.length} gitmek istediğin, ${been.length} gittiğin yer` }),
  ].join("");
}

async function renderTravelSuggestions() {
  const [blocks, { data: places }] = await Promise.all([
    upcomingBlocks().catch(() => []),
    db.from("list_items").select("title").eq("list", "yer").eq("status", "istiyorum").order("created_at"),
  ]);
  const want = places || [];
  const cards = blocks.filter((b) => b.tips.length || b.len >= 4).slice(0, 8).map((b, i) => {
    const t = b.tips[0];
    const place = want.length ? want[i % want.length].title : null;
    const range = t ? fmtRange(t.s, t.e) : fmtRange(b.s, b.e);
    const len = t ? t.len : b.len;
    return `<div class="sugg-card">
      <div class="sc-t">🗓 ${esc(b.name)}</div>
      <div class="sc-d">${t ? `<b>${t.k} gün izin</b> alırsan <b>${len} gün</b> tatil: ${range}.` : `${len} gün tatil: ${range}.`}
      ${place ? `<br>✈️ Gitmek istediğin yerlerden <b>${esc(place)}</b> için güzel bir fırsat olabilir. Gitmek ister misin?` : `<br>✈️ Gitmek istediğin yerleri "Yerlerim"e eklersen buraya öneri olarak gelir.`}</div>
      <div class="sc-b">${place ? `<button data-plan="${esc(place)}">${esc(place)} için gezi planla ›</button>` : `<button data-go="sy-yerler">Yerlerime git ›</button>`}</div>
    </div>`;
  });
  $("#detail-body").innerHTML = `<p class="muted detail-intro">Resmi tatillere ve gitmek istediğin yerlere göre öneriler. Bilet fiyatları da yakında burada olacak.</p>` +
    (cards.join("") || `<p class="muted">Şu an öneri yok.</p>`);
}

// ---------- IMDb CSV içe aktarma ----------
function parseCSV(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
$("#imdb-file").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const msg = $("#imdb-msg");
  msg.textContent = "Okunuyor…";
  try {
    const rows = parseCSV(await f.text());
    const head = rows.shift().map((h) => h.trim().toLowerCase());
    const ti = head.indexOf("title"), ri = head.indexOf("your rating"), di = head.indexOf("date rated"), yi = head.indexOf("year"), ty = head.indexOf("title type");
    if (ti < 0) throw new Error("Bu dosyada film adı sütunu bulamadım. IMDb'den 'Export' ile indirdiğin dosyayı seçtiğinden emin ol.");
    const { data: existing } = await db.from("list_items").select("title").eq("list", "film");
    const have = new Set((existing || []).map((x) => x.title.toLowerCase()));
    const toAdd = [];
    for (const r of rows) {
      const title = (r[ti] || "").trim();
      if (!title || have.has(title.toLowerCase())) continue;
      if (ty >= 0 && /episode/i.test(r[ty] || "")) continue;
      have.add(title.toLowerCase());
      const rating10 = ri >= 0 ? Number(r[ri]) : 0;
      const seen = rating10 > 0;
      toAdd.push({
        list: "film", title, status: seen ? "tamam" : "istiyorum",
        rating: seen ? Math.max(1, Math.min(5, Math.round(rating10 / 2))) : null,
        done_on: seen && di >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(r[di] || "") ? r[di] : (seen ? todayStr() : null),
        note: yi >= 0 && r[yi] ? `IMDb · ${r[yi]}` : "IMDb",
      });
    }
    for (let i = 0; i < toAdd.length; i += 200) {
      const { error } = await db.from("list_items").insert(toAdd.slice(i, i + 200));
      if (error) throw error;
    }
    msg.textContent = toAdd.length ? `${toAdd.length} film listene eklendi ✓` : "Yeni film yok, hepsi zaten listende.";
    e.target.value = "";
    loadItems();
  } catch (err) {
    console.error(err);
    msg.textContent = err.message || "Dosya okunamadı.";
  }
});

// ---------- Gece gökyüzü ----------
(function sky() {
  const c = $("#sky");
  const ctx = c.getContext("2d");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stars = [], W = 0, H = 0, dpr = 1, bg = null;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    c.width = W * dpr; c.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Arka plan: tepede neredeyse siyah, ufka doğru derin gece mavisi
    bg = document.createElement("canvas");
    bg.width = c.width; bg.height = c.height;
    const b = bg.getContext("2d");
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = b.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#01030b");
    g.addColorStop(0.55, "#030a22");
    g.addColorStop(1, "#071637");
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    // Hafif samanyolu bulutu
    const mw = b.createRadialGradient(W * 0.7, H * 0.25, 0, W * 0.7, H * 0.25, Math.max(W, H) * 0.6);
    mw.addColorStop(0, "rgba(90,120,190,0.10)");
    mw.addColorStop(0.5, "rgba(40,70,140,0.05)");
    mw.addColorStop(1, "rgba(0,0,0,0)");
    b.fillStyle = mw; b.fillRect(0, 0, W, H);
    const n = Math.round((W * H) / 2600);
    stars = Array.from({ length: n }, () => {
      const big = Math.random() < 0.06;
      const tint = Math.random();
      return {
        x: Math.random() * W, y: Math.random() * H,
        r: big ? 1.1 + Math.random() * 0.9 : 0.25 + Math.random() * 0.75,
        base: big ? 0.75 : 0.25 + Math.random() * 0.55,
        amp: 0.25 + Math.random() * 0.6,
        speed: 0.4 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
        color: tint < 0.12 ? "200,225,255" : tint < 0.2 ? "255,236,210" : tint < 0.28 ? "180,255,245" : "255,255,255",
        big,
      };
    });
  }
  let shoot = null;
  function frame(t) {
    const s = t / 1000;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(bg, 0, 0, W, H);
    for (const st of stars) {
      // Her yıldız kendi hızında parlayıp söner, bazen neredeyse kaybolur
      const tw = Math.sin(s * st.speed + st.phase) * Math.sin(s * st.speed * 0.37 + st.phase * 2);
      const a = Math.max(0, Math.min(1, st.base + st.amp * tw));
      ctx.globalAlpha = a;
      ctx.fillStyle = `rgb(${st.color})`;
      ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
      if (st.big && a > 0.6) {
        ctx.globalAlpha = (a - 0.6) * 0.9;
        const g = ctx.createRadialGradient(st.x, st.y, 0, st.x, st.y, st.r * 5);
        g.addColorStop(0, `rgba(${st.color},0.5)`); g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(st.x, st.y, st.r * 5, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Ara sıra kayan yıldız
    if (!shoot && Math.random() < 0.0015) shoot = { x: Math.random() * W * 0.8, y: Math.random() * H * 0.4, life: 0 };
    if (shoot) {
      shoot.life += 1;
      const len = 90, p = shoot.life / 45;
      const x = shoot.x + p * 260, y = shoot.y + p * 120;
      const g = ctx.createLinearGradient(x, y, x - len, y - len * 0.46);
      g.addColorStop(0, "rgba(255,255,255,0.9)"); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = 1 - p; ctx.strokeStyle = g; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len, y - len * 0.46); ctx.stroke();
      if (p >= 1) shoot = null;
    }
    ctx.globalAlpha = 1;
    if (!reduce) requestAnimationFrame(frame);
  }
  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(frame);
})();
