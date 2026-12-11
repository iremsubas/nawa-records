import { initOcean } from "./ocean.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------------- seeded random ---------------- */
function rng(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------------- generative covers (used when no cover image is set) ---------------- */
function grain(x, w, h, amt = 18) {
  const img = x.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(img, 0, 0);
}

function makeCover(rel, S = 800, idx = 0) {
  const c = document.createElement("canvas"); c.width = c.height = S;
  const x = c.getContext("2d");
  const r = rng(rel.cat + rel.title);
  const style = [3, 1, 0, 2][idx % 4];
  const hue = 185 + r() * 30;
  const bg = x.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, `hsl(${hue} 35% ${8 + r() * 10}%)`);
  bg.addColorStop(1, "#020406");
  x.fillStyle = bg; x.fillRect(0, 0, S, S);
  x.strokeStyle = "rgba(244,241,234,.8)"; x.fillStyle = "rgba(244,241,234,.9)";

  if (style === 0) { // ripples
    const cx = S * (0.3 + r() * 0.4), cy = S * (0.3 + r() * 0.4);
    for (let i = 1; i < 34; i++) { x.globalAlpha = 1 - i / 36; x.lineWidth = 1 + (i % 5 === 0 ? 1.5 : 0); x.beginPath(); x.arc(cx, cy, i * i * 0.9 + i * 6, 0, Math.PI * 2); x.stroke(); }
  } else if (style === 1) { // water lines
    const f = 0.004 + r() * 0.01, amp = 20 + r() * 50;
    for (let y = -40; y < S + 40; y += 9) {
      x.globalAlpha = 0.25 + 0.6 * (y / S); x.lineWidth = 1.2; x.beginPath();
      for (let X = 0; X <= S; X += 6) { const Y = y + Math.sin(X * f + y * 0.02) * amp * Math.sin(y * 0.01 + r()); X ? x.lineTo(X, Y) : x.moveTo(X, Y); }
      x.stroke();
    }
  } else if (style === 2) { // moon over the horizon
    const R = S * (0.22 + r() * 0.12), cy = S * 0.48;
    x.globalAlpha = 1; const g = x.createRadialGradient(S / 2, cy, 0, S / 2, cy, R * 2.4);
    g.addColorStop(0, "rgba(244,241,234,.95)"); g.addColorStop(0.4, "rgba(244,241,234,.9)"); g.addColorStop(0.42, "rgba(159,220,255,.12)"); g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    x.fillStyle = "#020406"; x.fillRect(0, S * 0.58, S, S);
    for (let y = S * 0.6; y < S; y += 7) { const w = (R * 1.4) * (1 - (y - S * 0.6) / (S * 0.5)) * (0.6 + r() * 0.5); x.globalAlpha = 0.7; x.fillStyle = "rgba(244,241,234,.7)"; x.fillRect(S / 2 - w / 2 + (r() - 0.5) * 20, y, w, 1.5); }
  } else { // bioluminescent field
    for (let i = 0; i < 900; i++) {
      const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * S * 0.55, px = S / 2 + Math.cos(a) * d, py = S / 2 + Math.sin(a) * d * 0.8;
      const s = r() * 2.6 + 0.3; x.globalAlpha = 0.3 + r() * 0.7;
      x.fillStyle = r() < 0.2 ? "rgba(159,220,255,1)" : "rgba(244,241,234,1)";
      x.beginPath(); x.arc(px, py, s, 0, Math.PI * 2); x.fill();
    }
  }
  x.globalAlpha = 1;
  grain(x, S, S, 22);
  x.fillStyle = "rgba(244,241,234,.9)";
  x.font = `400 ${S * 0.022}px Jost, sans-serif`;
  x.letterSpacing = `${S * 0.006}px`;
  x.fillText(rel.cat, S * 0.06, S * 0.08);
  x.textAlign = "right"; x.fillText("NAWA", S * 0.94, S * 0.08); x.textAlign = "left";
  x.fillText(rel.artist.toUpperCase(), S * 0.06, S * 0.94);
  return c.toDataURL("image/jpeg", 0.88);
}

function makePortrait(a, W = 600, H = 800) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  const r = rng(a.name);
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, `hsl(${190 + r() * 40} 30% 14%)`); g.addColorStop(1, "#010203");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // halftone silhouette (head + shoulders)
  const cx = W * (0.4 + r() * 0.2), hy = H * 0.42, hr = W * 0.2;
  const inside = (px, py) => {
    const head = ((px - cx) ** 2) / (hr * hr * 0.75) + ((py - hy) ** 2) / (hr * hr * 1.1) < 1;
    const body = py > H * 0.62 && Math.abs(px - cx) < W * 0.42 * Math.min(1, (py - H * 0.58) / (H * 0.18));
    return head || body;
  };
  const step = 11;
  for (let py = 0; py < H; py += step) for (let px = 0; px < W; px += step) {
    const lit = 1 - Math.hypot(px - W * 0.8, py - H * 0.1) / (W * 1.3);
    const s = inside(px, py) ? Math.max(0.5, lit * 4.6) : Math.max(0, (lit - 0.55) * 3);
    if (s <= 0.2) continue;
    x.fillStyle = `rgba(244,241,234,${0.25 + lit * 0.6})`;
    x.beginPath(); x.arc(px, py, s, 0, Math.PI * 2); x.fill();
  }
  x.font = `400 ${W * 0.7}px Marcellus, serif`;
  x.strokeStyle = "rgba(159,220,255,.18)"; x.lineWidth = 1.5;
  x.strokeText(a.name[0], W * 0.08, H * 0.62);
  grain(x, W, H, 26);
  return c.toDataURL("image/jpeg", 0.85);
}

/* ---------------- render content ---------------- */
const L = window.NAWA_LANG;
const blurbText = (b) => (b && typeof b === "object" ? b[L.lang] || b.tr || b.en : b) || "";
const typeText = (ty) => L.t("types")[ty] || ty;
const fmtDate = (d) => new Date(d + "T00:00:00").toLocaleDateString(L.t("locale"), { day: "2-digit", month: "short", year: "numeric" });
const LINK_LABELS = { spotify: "Spotify", apple: "Apple Music", youtube: "YouTube", bandcamp: "Bandcamp", soundcloud: "SoundCloud", instagram: "Instagram" };
const esc = (s) => String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

function renderContent() {
  const rels = [...(window.NAWA_RELEASES || [])].sort((a, b) => b.date.localeCompare(a.date));
  const [feat, ...rest] = rels;
  if (feat) {
    const el = $("#featured");
    el.classList.add("glass");
    el.innerHTML = `
      <div class="cover"><img alt="${esc(feat.title)}" src="${feat.cover || makeCover(feat)}" /></div>
      <div class="f-meta">
        <span class="badge" data-i18n="rel.out">${L.t("rel.out")}</span>
        <h3 class="f-title">${esc(feat.title)}</h3>
        <p class="f-artist">${esc(feat.artist)}</p>
        <div class="f-row"><span data-type="${esc(feat.type)}">${esc(typeText(feat.type))}</span><span>${esc(feat.cat)}</span><span data-date="${esc(feat.date)}">${fmtDate(feat.date)}</span></div>
        ${feat.blurb ? `<p class="f-blurb">${esc(blurbText(feat.blurb))}</p>` : ""}
        <div class="platforms">${Object.entries(feat.links || {}).map(([k, v]) => `<a href="${esc(v)}" target="_blank" rel="noopener">${LINK_LABELS[k] || k}</a>`).join("")}</div>
      </div>`;
  }
  $("#release-grid").innerHTML = rest.map((r, i) => `
    <a class="release reveal" style="transition-delay:${(i % 3) * 0.12}s" href="${esc(r.links?.spotify || "#")}" target="_blank" rel="noopener">
      <div class="cover"><img loading="lazy" alt="${esc(r.title)}" src="${r.cover || makeCover(r, 600, i + 1)}" /></div>
      <div class="r-info">
        <div><h3 class="r-title">${esc(r.title)}</h3><p class="r-artist">${esc(r.artist)}</p></div>
        <span class="r-cat"><span data-type="${esc(r.type)}">${esc(typeText(r.type))}</span> · ${esc(r.cat)}</span>
      </div>
    </a>`).join("");

  $("#artist-grid").innerHTML = (window.NAWA_ARTISTS || []).map((a, i) => `
    <article class="artist reveal" style="transition-delay:${(i % 3) * 0.12}s">
      <img loading="lazy" alt="${esc(a.name)}" src="${a.photo || makePortrait(a)}" />
      <div class="a-info">
        <h3 class="a-name">${esc(a.name)}</h3>
        <p class="a-genre">${esc(a.genre)} — ${esc(a.city)}</p>
        <div class="a-links">${Object.entries(a.links || {}).map(([k, v]) => `<a href="${esc(v)}" target="_blank" rel="noopener">${LINK_LABELS[k] || k}</a>`).join("")}</div>
      </div>
    </article>`).join("");

  $$(".artist").forEach((card) => card.addEventListener("pointermove", (e) => {
    const b = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - b.left}px`);
    card.style.setProperty("--my", `${e.clientY - b.top}px`);
  }));
}

/* ---------------- ambient underwater sound (Web Audio, no files) ---------------- */
class Ambient {
  constructor() { this.on = false; this.ctx = null; }
  build() {
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);

    // brown noise → lowpass = water
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; } }
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    this.lp = ctx.createBiquadFilter(); this.lp.type = "lowpass"; this.lp.frequency.value = 520; this.lp.Q.value = 0.7;
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = 220;
    lfo.connect(lfoG).connect(this.lp.frequency);
    const nG = ctx.createGain(); nG.gain.value = 0.5;
    noise.connect(this.lp).connect(nG).connect(this.master);

    // drones
    this.droneG = ctx.createGain(); this.droneG.gain.value = 0.08;
    const dLp = ctx.createBiquadFilter(); dLp.type = "lowpass"; dLp.frequency.value = 700;
    [55, 82.41, 110.3, 164.8].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = i > 1 ? "triangle" : "sine"; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = i > 1 ? 0.18 : 0.5;
      const v = ctx.createOscillator(), vg = ctx.createGain(); v.frequency.value = 0.05 + i * 0.03; vg.gain.value = 0.25;
      v.connect(vg).connect(g.gain); o.connect(g).connect(dLp); o.start(); v.start();
    });
    dLp.connect(this.droneG).connect(this.master);

    // sonar pings through a feedback delay
    this.delay = ctx.createDelay(2); this.delay.delayTime.value = 0.48;
    const fb = ctx.createGain(); fb.gain.value = 0.42;
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    this.delay.connect(fb).connect(this.delay); this.delay.connect(wet).connect(this.master);
    this.pingBus = ctx.createGain(); this.pingBus.gain.value = 0.07;
    this.pingBus.connect(this.master); this.pingBus.connect(this.delay);

    noise.start(); lfo.start();
    this.depth = 0;
    const loop = () => { if (this.on) this.ping(); this.pingTimer = setTimeout(loop, 6000 + Math.random() * 6000); };
    this.pingTimer = setTimeout(loop, 2500);
  }
  ping() {
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(lerp(1450, 620, this.depth), t); o.frequency.exponentialRampToValueAtTime(lerp(1300, 540, this.depth), t + 1.2);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(g).connect(this.pingBus); o.start(t); o.stop(t + 1.7);
  }
  setDepth(p) {
    if (!this.ctx) return;
    this.depth = p;
    const t = this.ctx.currentTime;
    this.lp.frequency.setTargetAtTime(lerp(620, 160, p), t, 0.3);
    this.droneG.gain.setTargetAtTime(lerp(0.06, 0.16, p), t, 0.3);
  }
  async toggle(force) {
    const want = force ?? !this.on;
    if (want && !this.ctx) this.build();
    if (!this.ctx) return false;
    this.on = want;
    const t = this.ctx.currentTime;
    if (want) { await this.ctx.resume(); this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(0.55, t, 0.8); }
    else this.master.gain.setTargetAtTime(0, t, 0.25);
    return this.on;
  }
}
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------------- logos: black background → transparent (luminance → alpha) ---------------- */
function alphaLogos() {
  $$("img[data-alpha]").forEach((img) => {
    const run = () => {
      const [sx, sy, sw, sh] = (img.dataset.crop || `0,0,${img.naturalWidth},${img.naturalHeight}`).split(",").map(Number);
      const c = document.createElement("canvas"); c.width = sw; c.height = sh;
      const x = c.getContext("2d"); x.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const d = x.getImageData(0, 0, sw, sh), p = d.data;
      for (let i = 0; i < p.length; i += 4) { const l = Math.max(p[i], p[i + 1], p[i + 2]); p[i] = p[i + 1] = p[i + 2] = 244; p[i + 3] = l; }
      x.putImageData(d, 0, 0);
      delete img.dataset.alpha;
      img.src = c.toDataURL("image/png");
    };
    img.complete && img.naturalWidth ? run() : img.addEventListener("load", run, { once: true });
  });
}
alphaLogos();

/* ---------------- boot ---------------- */
const ambient = new Ambient();
const soundBtn = $("#sound-toggle");
const setSoundUI = (on) => soundBtn.setAttribute("aria-pressed", String(on));
soundBtn.addEventListener("click", async () => setSoundUI(await ambient.toggle()));

let ocean = null;
const progressEl = $("#intro-progress");
let fakeP = 0;
const fakeTimer = setInterval(() => { fakeP = Math.min(0.9, fakeP + Math.random() * 0.12); progressEl.style.width = `${fakeP * 100}%`; }, 160);

async function boot() {
  try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]); } catch {}
  renderContent();
  try {
    ocean = initOcean($("#ocean"));
  } catch (err) {
    console.error("WebGL failed", err);
    document.body.classList.add("no-webgl");
  }
  clearInterval(fakeTimer);
  progressEl.style.width = "100%";
  setTimeout(() => $("#intro").classList.add("ready"), 900);
  setupScroll();
  setupReveal();
}

function enter(withSound) {
  const intro = $("#intro");
  intro.classList.add("out");
  document.body.classList.remove("is-loading");
  if (withSound) ambient.toggle(true).then(setSoundUI);
  setTimeout(() => intro.remove(), 1700);
  setTimeout(() => $$(".hero .reveal").forEach((el) => el.classList.add("in")), 500);
}
$("#enter-sound").addEventListener("click", () => enter(true));
$("#enter-silent").addEventListener("click", () => enter(false));

/* ---------------- scroll → depth ---------------- */
const ZONES = [0.3, 2.5, 6, 10.5, Infinity];
function setupScroll() {
  const gaugeFill = $("#gauge-fill"), gaugeDot = $("#gauge-dot"), gaugeM = $("#gauge-m"), gaugeZone = $("#gauge-zone");
  let lastZone = "";
  let shown = 0;
  const update = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? scrollY / max : 0;
    ocean && ocean.setProgress(p);
    ambient.setDepth(p);
    document.body.classList.toggle("scrolled", scrollY > 80);
  };
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  update();

  // gauge follows the smoothed camera depth
  const tick = () => {
    const p = ocean ? ocean.progress : scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const m = 12 * Math.pow(p, 1.25);
    shown = lerp(shown, m, 0.2);
    gaugeM.textContent = shown.toFixed(1);
    gaugeFill.style.height = `${p * 100}%`;
    gaugeDot.style.top = `calc(${p * 100}% - 3px)`;
    const zone = L.t("zones")[ZONES.findIndex((d) => m < d)];
    if (zone !== lastZone) { gaugeZone.textContent = zone; lastZone = zone; }
    requestAnimationFrame(tick);
  };
  tick();

  // active nav link
  const links = $$(".nav-links a");
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${e.target.id}`)); });
  }, { rootMargin: "-45% 0px -50% 0px" });
  $$("section[id]").forEach((s) => io.observe(s));
}

function setupReveal() {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting || e.target.closest(".hero")) return;
      e.target.classList.add("in");
      e.target.querySelectorAll?.("[data-count]").forEach(countUp);
      io.unobserve(e.target);
    });
  }, { threshold: 0.15 });
  $$(".reveal").forEach((el) => io.observe(el));
}
function countUp(el) {
  const to = +el.dataset.count, t0 = performance.now();
  const step = (now) => { const k = Math.min(1, (now - t0) / 1600); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------------- menu + forms ---------------- */
$("#menu-toggle").addEventListener("click", () => {
  const open = document.body.classList.toggle("menu-open");
  $("#menu-toggle").setAttribute("aria-expanded", String(open));
});
$$(".nav-links a").forEach((a) => a.addEventListener("click", () => document.body.classList.remove("menu-open")));

$("#demo-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = `Artist: ${f.get("artist")}\nEmail: ${f.get("email")}\nLink: ${f.get("link")}\n\n${f.get("note") || ""}`;
  location.href = `mailto:demos@nawarecords.com?subject=${encodeURIComponent("Demo — " + f.get("artist"))}&body=${encodeURIComponent(body)}`;
  $("#form-note").textContent = L.t("form.sent");
});
$("#newsletter").addEventListener("submit", (e) => {
  e.preventDefault();
  e.target.innerHTML = `<span style="color:var(--bio);font-size:14px">${L.t("news.thanks")}</span>`;
});
$("#year").textContent = new Date().getFullYear();

// language switch: refresh the parts rendered from data
L.onChange(() => {
  const feat = [...(window.NAWA_RELEASES || [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  const fb = $("#featured .f-blurb"); if (fb && feat) fb.textContent = blurbText(feat.blurb);
  $$("[data-type]").forEach((el) => { el.textContent = typeText(el.dataset.type); });
  $$("[data-date]").forEach((el) => { el.textContent = fmtDate(el.dataset.date); });
  const note = $("#form-note"); if (note.textContent) note.textContent = L.t("form.sent");
});

boot();
