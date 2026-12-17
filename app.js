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
  is:      { title: "İş takibi", tab: "gunluk", tag: "is" },
  ozel:    { title: "Özel günler", tab: "yakinda", icon: "🎂",
             text: "Doğum günleri, yıldönümleri ve önemli tarihler burada olacak. Yakında!" },
  seyahat: { title: "Seyahat", tab: "listeler", list: "yer",
             note: "✈️ Yakında burada: ucuz uçak bileti ve konaklama araması, gezi planı ve gittiğin yerleri işaretleyeceğin bir dünya küresi." },
  kitap:   { title: "Kitaplar", tab: "listeler", list: "kitap" },
  film:    { title: "Filmler", tab: "listeler", list: "film" },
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

function showView(name) {
  const v = VIEWS[name];
  currentView = name;
  $$(".side-nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === name));
  $$(".tab").forEach((t) => t.classList.toggle("hidden", t.id !== "tab-" + v.tab));
  $("#page-title").textContent = v.title;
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
  if (v.tab === "listeler") {
    listKind = v.list;
    $("#holidays").classList.toggle("hidden", name !== "seyahat");
    if (name === "seyahat") loadHolidays();
    $("#list-note").textContent = v.note || "";
    $("#list-note").classList.toggle("hidden", !v.note);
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
const IMG = "https://image.tmdb.org/t/p/";

segment($("#cinema-kind"), (v) => { cinemaKind = v; loadCinema(); });

async function loadCinema() {
  $("#cinema-msg").textContent = "Yükleniyor…";
  try {
    if (!cinemaCache[cinemaKind]) {
      const all = [];
      for (const page of [1, 2]) {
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
    if (cinemaKind === "upcoming") {
      const t = todayStr();
      movies = movies.filter((m) => (m.release_date || "") >= t).sort((a, b) => a.release_date.localeCompare(b.release_date));
    } else {
      movies.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
    }
    $("#cinema-msg").textContent = movies.length
      ? (cinemaKind === "now_playing" ? "Türkiye'de şu an sinemalarda olan filmler. Bir filme dokun, detayını gör ve listene ekle." : "Önümüzdeki günlerde vizyona girecek filmler.")
      : "Şu an gösterilecek film bulunamadı.";
    $("#cinema-grid").innerHTML = movies.map((m, i) => `
      <button class="poster" data-i="${i}">
        ${m.poster_path ? `<img loading="lazy" src="${IMG}w342${m.poster_path}" alt="">` : `<div class="noimg">🎬</div>`}
        <div class="pt">${esc(m.title)}
          <div class="pm">${m.vote_average ? `<span class="badge">★ ${m.vote_average.toFixed(1)}</span> · ` : ""}${niceDate(m.release_date)}</div>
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
  $("#mv-msg").textContent = "";
  $("#movie-dialog").showModal();
});

$("#mv-add").addEventListener("click", async (e) => {
  e.preventDefault();
  if (!currentMovie) return;
  const title = currentMovie.title;
  const { data: existing } = await db.from("list_items").select("id").eq("list", "film").eq("title", title).limit(1);
  if (existing && existing.length) { $("#mv-msg").textContent = "Bu film zaten listende ✓"; return; }
  const { error } = await db.from("list_items").insert({ list: "film", title, status: "istiyorum", note: "Sinemada" });
  if (error) return showError(error);
  $("#mv-msg").textContent = "Film listene eklendi ✓";
  setTimeout(() => $("#movie-dialog").close(), 900);
});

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
