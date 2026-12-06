/* G-movie — offline shot/prompt planner. No AI inside; all data stays on this device. */
(function () {
  "use strict";
  const D = window.GMData, P = window.GMPrompts;
  const KEY = "gmovie.v1";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TABS = [["story", "เรื่อง"], ["library", "คลัง"], ["create", "สร้างฉาก"], ["board", "สตอรี่บอร์ด"], ["h3", "ประกอบ H3"]];
  const main = $("#main");
  const ui = { clip: 0, clipDur: {}, pendingPhoto: null };
  let state;

  /* ---------- storage ---------- */
  let saveTimer = null;
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 250); }
  function saveNow() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast("บันทึกไม่ได้: พื้นที่เครื่องเต็ม"); } }
  window.addEventListener("pagehide", saveNow);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveNow(); });

  const idb = {
    db: null,
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((res, rej) => {
        const r = indexedDB.open("gmovie", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("photos");
        r.onsuccess = () => { this.db = r.result; res(this.db); };
        r.onerror = () => rej(r.error);
      });
    },
    async op(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const tx = db.transaction("photos", mode); const st = tx.objectStore("photos"); const q = fn(st); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); },
    put(k, v) { return this.op("readwrite", (s) => s.put(v, k)); },
    get(k) { return this.op("readonly", (s) => s.get(k)); },
    del(k) { return this.op("readwrite", (s) => s.delete(k)); }
  };
  const urlCache = {};
  async function photoURL(key) {
    if (!key) return null;
    if (urlCache[key]) return urlCache[key];
    try { const b = await idb.get(key); if (b) return (urlCache[key] = URL.createObjectURL(b)); } catch (e) {}
    return null;
  }
  function hydratePhotos() {
    $$("img[data-photo]").forEach(async (img) => { const u = await photoURL(img.dataset.photo); if (u) { img.src = u; img.parentElement.classList.add("has"); } else img.remove(); });
  }

  /* ---------- model ---------- */
  function proj() { return state.projects.find((p) => p.id === state.currentProjectId) || state.projects[0]; }
  function scene() { const p = proj(); return p.scenes.find((s) => s.id === p.currentSceneId) || p.scenes[0] || null; }
  function newScene(o) {
    return Object.assign({ id: uid(), beat: "ฉากใหม่", happen: "", change: "", dur: 20, locationId: "", charIds: [], roles: {}, positions: {}, template: "dialogue", opts: {}, detail: "", sound: "", propIds: [], shots: [] }, o || {});
  }
  function newProject(name) {
    return { id: uid(), name: name || "หนังเรื่องใหม่", synopsis: "", structure: "romance6", customBeats: "", aspect: "16:9", style: "", characters: [], locations: [], props: [], scenes: [], currentSceneId: null };
  }
  function ctxFor(p, s) {
    const by = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
    return { project: p, scene: s, charById: by(p.characters), locById: by(p.locations), propById: by(p.props), style: p.style, aspect: p.aspect || "16:9" };
  }
  function template(id) {
    const t = D.SCENE_TEMPLATES.find((x) => x.id === id);
    if (t) return t;
    const c = (state.customTemplates || []).find((x) => x.id === id);
    return c ? { id: c.id, name: c.name, roles: "ABC", custom: true, build: () => c.shots } : D.SCENE_TEMPLATES[0];
  }
  function buildShots(s) {
    const p = proj();
    const t = template(s.template);
    const base = t.alias ? template(t.alias) : t;
    const opts = Object.assign({}, s.opts || {}, t.forced || {});
    (base.options || []).forEach((o) => { if (opts[o.key] === undefined) opts[o.key] = o.def; });
    const roles = s.roles || {};
    const nm = (r) => { const c = p.characters.find((x) => x.id === roles[r]); return c ? c.name : ({ A: "ตัวละคร A", B: "ตัวละคร B", C: "ตัวละคร C" })[r]; };
    const loc = p.locations.find((l) => l.id === s.locationId);
    const fill = (txt) => String(txt || "").replace(/\{A\}/g, nm("A")).replace(/\{B\}/g, nm("B")).replace(/\{C\}/g, nm("C")).replace(/\{L\}/g, loc ? loc.name : "สถานที่");
    const defLight = base.id === "suspense" ? "low" : "key";
    return base.build(opts).map((x) => ({
      id: uid(), size: x.s, angle: x.a, lens: String(x.l), move: x.m, light: x.light || defLight, dur: x.d,
      chars: String(x.c || "").split("").map((r) => roles[r]).filter((id, i, a) => id && a.indexOf(id) === i),
      action: fill(x.th), actionEn: fill(x.en), purpose: fill(x.p), beat: x.beat || "", text: "", endState: "", refOff: [], ward: x.ward || "full", insert: !!x.insert
    }));
  }
  function sceneChars(s) {
    const ids = [...(s.charIds || []), ...Object.values(s.roles || {})].filter(Boolean);
    return ids.filter((id, i) => ids.indexOf(id) === i);
  }

  function makeDemo() {
    const p = newProject(D.DEMO.name);
    p.synopsis = D.DEMO.synopsis; p.style = D.DEMO.style; p.structure = "romance6";
    p.characters = D.DEMO.characters.map(([name, identity, wardrobe]) => ({ id: uid(), name, identity, wardrobe, photoKey: "" }));
    p.locations = D.DEMO.locations.map(([name, text]) => ({ id: uid(), name, text, photoKey: "" }));
    p.props = D.DEMO.props.map(([name, text]) => ({ id: uid(), name, text }));
    const [phum, min, jane] = p.characters.map((c) => c.id);
    const cafe = p.locations[0].id, cups = p.props[0].id;
    p.scenes = D.DEMO.scenes.map(([beat, happen, change, dur, tpl], i) => newScene({
      beat, happen, change, dur, template: tpl, locationId: cafe,
      charIds: i >= 2 && i <= 4 ? [phum, min, jane] : [phum, min],
      roles: i >= 2 && i <= 4 ? { A: phum, B: min, C: jane } : { A: phum, B: min },
      propIds: i >= 1 && i <= 4 ? [cups] : [], detail: i < 5 ? "ฝนตกข้างนอก" : "แสงเช้าหลังฝนหยุด",
      opts: tpl === "dialogue3" ? { insert: true } : {}
    }));
    p.currentSceneId = p.scenes[2].id;
    state.projects.push(p);
    state.currentProjectId = p.id;
    p.scenes[2].shots = buildShots(p.scenes[2]);
    return p;
  }

  function load() {
    try { state = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { state = null; }
    if (!state || !Array.isArray(state.projects)) {
      state = { version: 1, lang: "th", tab: "story", projects: [], currentProjectId: null, customTemplates: [] };
      makeDemo();
      saveNow();
    }
    state.customTemplates = state.customTemplates || [];
    if (!state.projects.length) { const p = newProject(); state.projects.push(p); state.currentProjectId = p.id; }
    if (!proj()) state.currentProjectId = state.projects[0].id;
  }

  /* ---------- small UI helpers ---------- */
  let toastTimer;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2200); }
  function modal(title, bodyHTML, actions) {
    return new Promise((resolve) => {
      $("#modalTitle").textContent = title;
      $("#modalBody").innerHTML = bodyHTML || "";
      const box = $("#modalActions"); box.innerHTML = "";
      actions.forEach(([label, val, cls]) => {
        const b = document.createElement("button"); b.className = "btn " + (cls || ""); b.textContent = label;
        b.onclick = () => { const inp = $("#modalBody input,#modalBody textarea"); $("#modal").classList.add("hidden"); resolve({ val, text: inp ? inp.value : "" }); };
        box.appendChild(b);
      });
      $("#modal").classList.remove("hidden");
      const f = $("#modalBody input"); if (f) setTimeout(() => f.focus(), 50);
    });
  }
  const confirmBox = async (title, msg, ok) => (await modal(title, `<p>${esc(msg)}</p>`, [["ยกเลิก", false], [ok || "ตกลง", true, "dark"]])).val;
  async function askText(title, def) {
    const r = await modal(title, `<input class="inp" value="${esc(def || "")}">`, [["ยกเลิก", null], ["ตกลง", true, "dark"]]);
    return r.val ? r.text.trim() : null;
  }
  async function copyText(t) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); toast("ก๊อปแล้ว"); return true; } } catch (e) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = t; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
      document.body.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, t.length);
      const ok = document.execCommand("copy"); ta.remove();
      if (ok) { toast("ก๊อปแล้ว"); return true; }
    } catch (e) {}
    await modal("ก๊อปเอง", `<p class="note">เครื่องไม่ยอมให้ก๊อปอัตโนมัติ แตะในกล่อง เลือกทั้งหมด แล้วกดคัดลอก</p><textarea class="inp" rows="10">${esc(t)}</textarea>`, [["ปิด", true, "dark"]]);
    return false;
  }
  /* short labels for the narrow dropdowns only; prompts keep the full wording */
  const SHORT = { "มีเดียมโคลสอัพ": "มีเดียมโคลส", "เอ็กซ์ตรีมโคลสอัพ": "โคลสสุด ECU", "โอทีเอส ข้ามไหล่": "ข้ามไหล่ OTS", "มุมมองตัวละคร POV": "มุมมอง POV",
    "มุมสูงเล็กน้อย": "สูงนิดหน่อย", "มุมกดจากด้านบน": "กดจากบน", "เลนส์ 24 มม. มุมกว้าง": "24 มม. กว้าง", "เลนส์ 85 มม. ชัดตื้น": "85 มม. ชัดตื้น", "เลนส์มาโคร 100 มม.": "มาโคร 100",
    "ดันกล้องเข้าช้า": "ดันเข้าช้า", "ถอยกล้องออกช้า": "ถอยออกช้า", "แทร็กด้านข้าง": "แทร็กข้าง", "ถือกล้องสั่นเล็กน้อย": "ถือกล้อง",
    "ผ้าคลุม ไม่สวมเสื้อ": "ผ้าคลุม", "เลื่อนจากไหล่": "เลื่อนจากไหล่",
    "แสงหลักตามสไตล์ไบเบิล": "แสงหลัก", "แสงหน้าต่างนุ่มด้านข้าง": "แสงหน้าต่าง", "แสงนุ่มกระจายทั่ว": "แสงนุ่ม", "กลางคืน ไฟถนนสีอุ่น": "กลางคืน", "แสงน้อย คอนทราสต์สูง เงาเข้ม": "แสงน้อย เงาเข้ม", "แสงย้อนเป็นขอบ": "แสงย้อน", "แสงเช้าเย็นสบาย": "แสงเช้า" };
  const sel = (map, cur, k, id, f) => `<select class="inp" data-k="${k}" data-id="${id}" data-f="${f}">${Object.entries(map).map(([v, [th]]) => `<option value="${esc(v)}"${String(v) === String(cur) ? " selected" : ""}>${esc(SHORT[th] || th)}</option>`).join("")}</select>`;
  const segLang = () => `<div class="seg" aria-label="ภาษาพรอมต์"><button data-act="lang" data-v="th" class="${state.lang === "th" ? "on" : ""}">พรอมต์ TH</button><button data-act="lang" data-v="en" class="${state.lang === "en" ? "on" : ""}">EN</button></div>`;
  function sceneSelect() {
    const p = proj(), s = scene();
    if (!p.scenes.length) return "";
    return `<select class="inp" style="width:auto;max-width:100%" data-act-change="pickScene">${p.scenes.map((x, i) => `<option value="${x.id}"${s && x.id === s.id ? " selected" : ""}>ฉาก ${i + 1} · ${esc(x.beat)}</option>`).join("")}</select>`;
  }

  /* ---------- render ---------- */
  function render(keepScroll) {
    const y = main.scrollTop;
    $("#tabs").innerHTML = TABS.map(([id, label]) => `<button class="tab${state.tab === id ? " on" : ""}" role="tab" data-act="tab" data-v="${id}">${label}</button>`).join("");
    $("#projLabel").textContent = proj().name;
    const pages = { story: pageStory, library: pageLibrary, create: pageCreate, board: pageBoard, h3: pageH3 };
    main.innerHTML = `<div class="wrap">${(pages[state.tab] || pageStory)()}</div>`;
    hydratePhotos();
    if (state.tab === "h3") updateCounter();
    main.scrollTop = keepScroll ? y : 0;
  }

  /* ----- เรื่อง ----- */
  function stallOf(p, i) {
    const s = p.scenes[i], c = (s.change || "").replace(/\s+/g, "");
    if (!c) return "ฉากนี้ยังไม่บอกว่าอะไรเปลี่ยน เรื่องอาจยืด";
    if (i > 0 && c === (p.scenes[i - 1].change || "").replace(/\s+/g, "")) return "อะไรเปลี่ยนซ้ำกับฉากก่อน เรื่องอาจยืด";
    return "";
  }
  function sceneSecs(s) { return s.shots.length ? s.shots.reduce((a, x) => a + (+x.dur || 0), 0) : (+s.dur || 0); }
  function totalText(p) {
    const t = Math.round(p.scenes.reduce((a, s) => a + sceneSecs(s), 0));
    return `รวมประมาณ ${Math.floor(t / 60)} นาที ${t % 60} วินาที`;
  }
  function pageStory() {
    const p = proj();
    const structs = D.STRUCTURES.map((s) => `<button class="chip${p.structure === s.id ? " on" : ""}" data-act="structure" data-v="${s.id}">${esc(s.name)}</button>`).join("");
    const cards = p.scenes.map((s, i) => {
      const warn = stallOf(p, i);
      const chars = p.characters.map((c) => `<label class="check"><input type="checkbox" data-act-change="sceneChar" data-id="${s.id}" data-v="${c.id}"${s.charIds.includes(c.id) ? " checked" : ""}>${esc(c.name)}</label>`).join("");
      return `<article class="card scene${warn ? " alert" : ""}" data-scene="${s.id}">
        <div class="hd"><span class="pill">ฉาก ${i + 1}</span><input class="inp grow" style="min-width:120px" data-k="scene" data-id="${s.id}" data-f="beat" value="${esc(s.beat)}" aria-label="ชื่อจังหวะ"></div>
        <label class="fld">เกิดอะไรขึ้น</label><textarea class="inp" rows="2" data-k="scene" data-id="${s.id}" data-f="happen">${esc(s.happen)}</textarea>
        <label class="fld">ฉากนี้อะไรเปลี่ยน</label><textarea class="inp" rows="2" data-k="scene" data-id="${s.id}" data-f="change">${esc(s.change)}</textarea>
        <div data-live="stall-${s.id}">${warn ? `<div class="warn">⚠ ${esc(warn)}</div>` : ""}</div>
        <div class="row" style="margin-top:6px"><div class="grow"><label class="fld">สถานที่</label>
          <select class="inp" data-k="scene" data-id="${s.id}" data-f="locationId"><option value="">— เลือก —</option>${p.locations.map((l) => `<option value="${l.id}"${l.id === s.locationId ? " selected" : ""}>${esc(l.name)}</option>`).join("")}</select></div>
          <div style="width:110px"><label class="fld">ยาว (วิ)</label><input class="inp" type="number" min="1" step="1" data-k="scene" data-id="${s.id}" data-f="dur" value="${esc(s.dur)}"></div></div>
        <label class="fld">ตัวละคร</label><div class="chips">${chars || '<span class="note">ยังไม่มีตัวละคร เพิ่มในแท็บคลัง</span>'}</div>
        <div class="row" style="margin-top:10px"><span class="pill${s.shots.length ? "" : " light"}">${s.shots.length ? `แตกช็อตแล้ว ${s.shots.length} ช็อต` : "ยังไม่แตก"}</span><span class="grow"></span>
          <button class="btn small danger" data-act="delScene" data-id="${s.id}">ลบ</button><button class="btn small dark" data-act="openScene" data-id="${s.id}">สร้างฉาก ›</button></div>
      </article>`;
    }).join("");
    return `
      <div class="block"><div class="row">
        <label class="fld" style="margin:0">โปรเจกต์</label>
        <select class="inp" style="width:auto;flex:1;min-width:200px" data-act-change="pickProject">${state.projects.map((x) => `<option value="${x.id}"${x.id === p.id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
        <button class="btn" data-act="newProject">+ ใหม่</button><button class="btn" data-act="renameProject">เปลี่ยนชื่อ</button>
        <button class="btn" data-act="export">ส่งออก</button><button class="btn" data-act="import">นำเข้า</button><button class="btn danger" data-act="delProject">ลบ</button>
      </div></div>
      <div class="block"><h2>เรื่องย่อ</h2><textarea class="inp" rows="3" data-k="proj" data-id="${p.id}" data-f="synopsis" placeholder="เรื่องย่อ 2–3 บรรทัด ใครอยากได้อะไร อะไรขวาง">${esc(p.synopsis)}</textarea></div>
      <div class="block"><h2>โครงเรื่อง</h2><div class="chips">${structs}</div>
        ${p.structure === "custom" ? `<label class="fld">จังหวะของเรา (บรรทัดละจังหวะ)</label><textarea class="inp" rows="4" data-k="proj" data-id="${p.id}" data-f="customBeats" placeholder="เช่น&#10;เปิดเรื่อง&#10;ปัญหา&#10;จบ">${esc(p.customBeats)}</textarea>` : ""}
        <div class="row" style="margin-top:10px"><button class="btn dark" data-act="genScenes">สร้างการ์ดฉากจากโครงนี้</button><span class="grow"></span><span class="total" data-live="total">${totalText(p)}</span></div></div>
      <div class="grid g3">${cards}</div>
      <div class="row" style="margin-top:12px"><button class="btn" data-act="addScene">+ เพิ่มฉาก</button><span class="note">แตะการ์ดฉากเพื่อไปหน้าสร้างฉาก แล้วแตกเป็นช็อต</span></div>`;
  }

  /* ----- คลัง ----- */
  function photoBox(item, kind, wide) {
    return `<div class="photo${wide ? " wide" : ""}" data-act="photo" data-k="${kind}" data-id="${item.id}" title="แตะเพื่อใส่รูป">${item.photoKey ? `<img data-photo="${esc(item.photoKey)}" alt="">` : ""}<span>${item.photoKey ? "" : "+รูป"}</span></div>`;
  }
  function pageLibrary() {
    const p = proj();
    const chars = p.characters.map((c) => `<article class="card libcard">
      <div>${photoBox(c, "char")}${c.photoKey ? `<button class="btn small" style="margin-top:6px;width:100%" data-act="rmPhoto" data-k="char" data-id="${c.id}">เอารูปออก</button>` : ""}</div>
      <div><div class="hd"><input class="inp grow" data-k="char" data-id="${c.id}" data-f="name" value="${esc(c.name)}" aria-label="ชื่อ"><button class="btn small danger" data-act="delItem" data-k="char" data-id="${c.id}">ลบ</button></div>
      <label class="fld">ล็อกหน้าตา (ใช้คำเดิมทุกพรอมต์)</label><textarea class="inp" rows="2" data-k="char" data-id="${c.id}" data-f="identity">${esc(c.identity)}</textarea>
      <label class="fld">ล็อกชุด</label><textarea class="inp" rows="2" data-k="char" data-id="${c.id}" data-f="wardrobe">${esc(c.wardrobe)}</textarea>
      <label class="check" style="margin-top:8px"><input type="checkbox" data-k="char" data-id="${c.id}" data-f="sheet"${c.sheet ? " checked" : ""}>รูปนี้เป็นชีตหลายมุม (คนเดียวกัน)</label></div></article>`).join("");
    const locs = p.locations.map((l) => `<article class="card libcard loc">
      <div>${photoBox(l, "loc", true)}${l.photoKey ? `<button class="btn small" style="margin-top:6px;width:100%" data-act="rmPhoto" data-k="loc" data-id="${l.id}">เอารูปออก</button>` : ""}</div>
      <div><div class="hd"><input class="inp grow" data-k="loc" data-id="${l.id}" data-f="name" value="${esc(l.name)}"><button class="btn small danger" data-act="delItem" data-k="loc" data-id="${l.id}">ลบ</button></div>
      <label class="fld">ล็อกฉาก</label><textarea class="inp" rows="3" data-k="loc" data-id="${l.id}" data-f="text">${esc(l.text)}</textarea></div></article>`).join("");
    const props = p.props.map((x) => `<article class="card"><div class="hd"><input class="inp grow" data-k="prop" data-id="${x.id}" data-f="name" value="${esc(x.name)}"><button class="btn small danger" data-act="delItem" data-k="prop" data-id="${x.id}">ลบ</button></div>
      <label class="fld">สถานะเริ่มต้น (ใครถือ อยู่ตรงไหน)</label><textarea class="inp" rows="2" data-k="prop" data-id="${x.id}" data-f="text">${esc(x.text)}</textarea></article>`).join("");
    return `
      <div class="block"><h2>สไตล์ไบเบิลทั้งเรื่อง (ใส่ทุกพรอมต์)</h2><textarea class="inp" rows="3" data-k="proj" data-id="${p.id}" data-f="style" placeholder="เช่น ภาพคนแสดงจริง โทนฟิล์มอุ่น แสงหน้าต่างซ้าย เกรน 35 มม.">${esc(p.style)}</textarea></div>
      <div class="toolbar"><h1>ตัวละคร</h1><button class="btn" data-act="addItem" data-k="char">+ เพิ่มตัวละคร</button><span class="note">รูปเก็บในเครื่องนี้เท่านั้น</span></div>
      <div class="grid g2">${chars || '<p class="note">ยังไม่มีตัวละคร</p>'}</div>
      <div class="toolbar" style="margin-top:16px"><h1>สถานที่</h1><button class="btn" data-act="addItem" data-k="loc">+ เพิ่มสถานที่</button></div>
      <div class="grid g2">${locs || '<p class="note">ยังไม่มีสถานที่</p>'}</div>
      <div class="toolbar" style="margin-top:16px"><h1>พร็อพ</h1><button class="btn" data-act="addItem" data-k="prop">+ เพิ่มพร็อพ</button></div>
      <div class="grid g3">${props || '<p class="note">ยังไม่มีพร็อพ</p>'}</div>`;
  }

  /* ----- สร้างฉาก ----- */
  function pageCreate() {
    const p = proj(), s = scene();
    if (!s) return `<div class="block"><h2>ยังไม่มีฉาก</h2><p class="note">ไปแท็บเรื่องเพื่อสร้างการ์ดฉาก หรือ</p><button class="btn dark" data-act="addScene">+ เพิ่มฉาก</button></div>`;
    const t = template(s.template), base = t.alias ? template(t.alias) : t;
    const builtins = D.SCENE_TEMPLATES.map((x) => `<button class="chip${s.template === x.id ? " on" : ""}" data-act="tpl" data-v="${x.id}">${esc(x.name)}<small>${esc(x.desc)}</small></button>`).join("");
    const customs = state.customTemplates.map((x) => `<span class="row" style="gap:4px"><button class="chip${s.template === x.id ? " on" : ""}" data-act="tpl" data-v="${x.id}">★ ${esc(x.name)}<small>${x.shots.length} ช็อต</small></button><button class="btn small danger" data-act="delTpl" data-id="${x.id}" aria-label="ลบแม่แบบ">✕</button></span>`).join("");
    const opts = Object.assign({}, s.opts, t.forced || {});
    const optHTML = (base.options || []).map((o) => {
      if (o.choices) {
        const cur = opts[o.key] === undefined ? o.def : opts[o.key];
        return `<span class="note" style="align-self:center">${esc(o.label)}</span>` + o.choices.map((c) => `<button type="button" class="chip${cur === c.v ? " on" : ""}" data-act="optSet" data-k="${esc(o.key)}" data-v="${esc(c.v)}">${esc(c.label)}</button>`).join("");
      }
      return `<label class="check"><input type="checkbox" data-act-change="opt" data-v="${o.key}"${(opts[o.key] === undefined ? o.def : opts[o.key]) ? " checked" : ""}>${esc(o.label)}</label>`;
    }).join("");
    const optCustomFields = (base.options || []).map((o) => {
      if (!o.customKey) return "";
      const cur = opts[o.key] === undefined ? o.def : opts[o.key];
      if (cur !== "custom") return "";
      return `<label class="fld">${esc(o.customLabel || o.label)}</label><input class="inp" data-k="opts" data-id="${s.id}" data-f="${esc(o.customKey)}" value="${esc((s.opts || {})[o.customKey] || "")}" placeholder="${esc(o.customPlaceholder || "")}">`;
    }).join("");
    const showThird = base.id === "dialogue";
    const third = !!opts.third;
    const needC = third || (t.custom);
    const charOpts = (cur) => `<option value="">— ไม่มี —</option>` + p.characters.map((c) => `<option value="${c.id}"${c.id === cur ? " selected" : ""}>${esc(c.name)}</option>`).join("");
    const role = (r, label) => `<div class="card"><label class="fld" style="margin-top:0">${label}</label>
      <select class="inp" data-act-change="role" data-v="${r}">${charOpts((s.roles || {})[r])}</select>
      <label class="fld">ตำแหน่งในเฟรม</label><select class="inp" data-act-change="pos" data-v="${r}">${Object.entries(D.POSITIONS).map(([k, [th]]) => `<option value="${k}"${(((s.positions || {})[(s.roles || {})[r]]) || ({ A: "left", B: "right", C: "center" })[r]) === k ? " selected" : ""}>${esc(th)}</option>`).join("")}</select></div>`;
    const roles = (base.roles || "AB");
    const isCustomNew = s.template === "__custom";
    const pickedIns = (base.id === "love" && D.selectedLoveInserts) ? D.selectedLoveInserts(opts) : [];
    const pickedIds = new Set(pickedIns.map((x) => x.id));
    const insertHTML = (base.id === "love" && D.LOVE_INSERTS) ? `<div style="margin-top:12px"><h2 style="margin-bottom:4px">ช็อตแทรกตัดเร็ว</h2><p class="note">ช็อตสั้น 1–2 วินาที คั่นฉากหลัก ตัดแบบหนังเรต R ไม่โป๊เปลือย</p><div class="inserts">${D.LOVE_INSERTS.map((ins) => `<label class="check"><input type="checkbox" data-act-change="inserts" data-v="${esc(ins.id)}"${pickedIds.has(ins.id) ? " checked" : ""}>${esc(ins.label)}</label>`).join("")}</div></div>` : "";
    return `
      <div class="toolbar"><h1>สร้างฉาก</h1>${sceneSelect()}<span class="note">${esc(s.happen)}</span></div>
      <div class="block"><h2>1. แม่แบบฉาก</h2><div class="chips">${builtins}${customs}<button class="chip${isCustomNew ? " on" : ""}" data-act="tpl" data-v="__custom">สร้างแม่แบบเอง<small>ทำช็อตเองแล้วบันทึกไว้ใช้ซ้ำ</small></button></div>
        ${isCustomNew ? `<p class="note" style="margin-top:8px">เริ่มสตอรี่บอร์ดเปล่า เพิ่ม/แก้ช็อตเอง แล้วกด “บันทึกเป็นแม่แบบ” ในแท็บสตอรี่บอร์ด แม่แบบจะขึ้นเป็น ★ ที่นี่</p><button class="btn dark" data-act="blankBoard" style="margin-top:6px">เริ่มสตอรี่บอร์ดเปล่า</button>` : ""}
        ${optHTML || showThird ? `<div class="chips" style="margin-top:10px">${showThird ? `<label class="check"><input type="checkbox" data-act-change="opt" data-v="third"${third ? " checked" : ""}${t.forced ? " disabled" : ""}>คนที่สามเดินเข้ามา</label>` : ""}${optHTML}</div>` : ""}${optCustomFields ? `<div style="margin-top:8px">${optCustomFields}</div>` : ""}${insertHTML}</div>
      ${isCustomNew ? "" : `<div class="block"><h2>2. ตัวละครและตำแหน่ง (ล็อกเส้น 180 องศา)</h2><div class="grid g3">
        ${roles.includes("A") || true ? role("A", "ตัวละคร A") : ""}${roles.includes("B") || roles.length > 1 ? role("B", "ตัวละคร B") : ""}${needC || roles.includes("C") ? role("C", "ตัวละคร C (เข้ามาทีหลัง)") : ""}</div></div>
      <div class="grid g2">
        <div class="block"><h2>3. สถานที่และพร็อพ</h2><select class="inp" data-k="scene" data-id="${s.id}" data-f="locationId"><option value="">— เลือกสถานที่ —</option>${p.locations.map((l) => `<option value="${l.id}"${l.id === s.locationId ? " selected" : ""}>${esc(l.name)}</option>`).join("")}</select>
          <div class="chips" style="margin-top:8px">${p.props.map((x) => `<label class="check"><input type="checkbox" data-act-change="sceneProp" data-v="${x.id}"${(s.propIds || []).includes(x.id) ? " checked" : ""}>${esc(x.name)}</label>`).join("") || '<span class="note">ไม่มีพร็อพในคลัง</span>'}</div></div>
        <div class="block"><h2>4. รายละเอียดเพิ่ม</h2><label class="fld" style="margin-top:0">รายละเอียดสั้น (ไม่บังคับ)</label><input class="inp" data-k="scene" data-id="${s.id}" data-f="detail" value="${esc(s.detail)}" placeholder="เช่น ฝนตกข้างนอก">
          <label class="fld">เสียง / บทพูด (ไม่บังคับ)</label><input class="inp" data-k="scene" data-id="${s.id}" data-f="sound" value="${esc(s.sound)}" placeholder="ว่าง = เสียงบรรยากาศ ไม่มีบทพูด"></div>
      </div>
      <div class="block"><div class="row"><h2 style="margin:0">อัตราส่วนภาพ</h2>${["16:9", "9:16", "1:1"].map((a) => `<button class="chip${p.aspect === a ? " on" : ""}" data-act="aspect" data-v="${a}">${a}</button>`).join("")}
        <span class="grow"></span><button class="btn big dark" data-act="breakShots">แตกช็อต</button></div>
        <p class="note" style="margin-top:6px">${s.shots.length ? `ฉากนี้มี ${s.shots.length} ช็อตแล้ว กดแตกช็อตใหม่จะแทนที่ของเดิม` : "แอปไม่เจนภาพ แค่แตกช็อตแล้วให้ก๊อปพรอมต์ไปวางใน Seedream, MiniMax หรือ Grok"}</p></div>`}`;
  }

  /* ----- สตอรี่บอร์ด ----- */
  function shotLive(s, sh, i, W, ctx) {
    const sd = P.seedream(sh, ctx, state.lang), gk = P.grok(sh, ctx, state.lang);
    const refs = sd.refs.map((r, k) => `Image ${k + 1} = ${esc(r.item.name)}`).join(" · ");
    const long = state.lang === "en" ? sd.text.split(/\s+/).length > 600 : sd.text.length > 1200;
    return `${W[i].map((w) => `<div class="warn">⚠ ${esc(w)}</div>`).join("")}
      <div class="row" style="margin-top:6px"><h3 style="font-size:18px">ภาพนิ่ง Seedream 5.5</h3><span class="note">${sd.text.length} ตัวอักษร${long ? " · อาจยาวไป" : ""}</span><span class="grow"></span><button class="btn small dark" data-act="copy" data-src="sd-${sh.id}">ก๊อป</button></div>
      <div class="reflist">${refs ? "แนบรูปตามลำดับ: " + refs : "ไม่มีรูปอ้างอิง"}</div>
      <div class="prompt" id="sd-${sh.id}">${esc(sd.text)}</div>
      <div class="row"><h3 style="font-size:18px">ขยับ Grok Imagine</h3><span class="grow"></span><button class="btn small dark" data-act="copy" data-src="gk-${sh.id}">ก๊อป</button></div>
      <div class="prompt" id="gk-${sh.id}">${esc(gk)}</div>`;
  }
  function pageBoard() {
    const p = proj(), s = scene();
    if (!s) return `<div class="block"><h2>ยังไม่มีฉาก</h2><p class="note">ไปแท็บเรื่องหรือสร้างฉากก่อน</p></div>`;
    const ctx = ctxFor(p, s), W = P.warnings(s.shots);
    const af = state.lang === "en" ? "actionEn" : "action";
    const cards = s.shots.map((sh, i) => {
      const cand = P.refCandidates(sh, ctx);
      return `<article class="card shot" data-shot="${sh.id}">
        <div class="hd"><h3>ช็อต ${i + 1} · ${esc(D.SIZES[sh.size] ? D.SIZES[sh.size][0] : sh.size)}</h3><span class="pill">${esc(sh.dur)} วิ</span>${sh.insert ? `<span class="pill light">แทรกตัดเร็ว</span>` : ""}
          <button class="btn small" data-act="mv" data-id="${sh.id}" data-v="-1" aria-label="เลื่อนขึ้น"${i === 0 ? " disabled" : ""}>▲</button><button class="btn small" data-act="mv" data-id="${sh.id}" data-v="1" aria-label="เลื่อนลง"${i === s.shots.length - 1 ? " disabled" : ""}>▼</button><button class="btn small danger" data-act="delShot" data-id="${sh.id}" aria-label="ลบช็อต">✕</button></div>
        ${sh.beat ? `<span class="pill light">เริ่มจังหวะ: ${esc(sh.beat)}</span>` : ""}
        <label class="fld">เกิดอะไรในช็อต (${state.lang === "en" ? "ใช้กับพรอมต์ EN" : "ใช้กับพรอมต์ TH"})</label><textarea class="inp" rows="2" data-k="shot" data-id="${sh.id}" data-f="${af}">${esc(sh[af])}</textarea>
        <label class="fld">ช็อตนี้ทำหน้าที่อะไร</label><input class="inp" data-k="shot" data-id="${sh.id}" data-f="purpose" value="${esc(sh.purpose)}">
        <div class="fields" style="margin-top:6px">
          <div><label class="fld">ขนาดภาพ</label>${sel(D.SIZES, sh.size, "shot", sh.id, "size")}</div>
          <div><label class="fld">มุมกล้อง</label>${sel(D.ANGLES, sh.angle, "shot", sh.id, "angle")}</div>
          <div><label class="fld">ยาว (วิ)</label><input class="inp" type="number" min="0.5" max="15" step="0.5" data-k="shot" data-id="${sh.id}" data-f="dur" value="${esc(sh.dur)}"></div>
          <div><label class="fld">เลนส์</label>${sel(D.LENSES, sh.lens, "shot", sh.id, "lens")}</div>
          <div><label class="fld">กล้องเคลื่อน</label>${sel(D.MOVES, sh.move, "shot", sh.id, "move")}</div>
          <div><label class="fld">แสง</label>${sel(D.LIGHTS, sh.light, "shot", sh.id, "light")}</div>
          <div><label class="fld">สภาพชุด</label>${sel(D.WARDS, sh.ward || "full", "shot", sh.id, "ward")}</div>
        </div>
        <details><summary>ตัวละคร · รูปอ้างอิง · ข้อความในภาพ · สถานะจบ</summary>
          <label class="fld">ตัวละครในช็อต (คนแรก = โฟกัส)</label><div class="chips">${p.characters.map((c) => `<label class="check"><input type="checkbox" data-act-change="shotChar" data-id="${sh.id}" data-v="${c.id}"${sh.chars.includes(c.id) ? " checked" : ""}>${esc(c.name)}</label>`).join("")}</div>
          <label class="fld">รูปที่จะแนบใน Seedream</label><div class="chips">${cand.map((c) => `<label class="check"><input type="checkbox" data-act-change="shotRef" data-id="${sh.id}" data-v="${c.key}"${(sh.refOff || []).includes(c.key) ? "" : " checked"}>${esc(c.label)}</label>`).join("") || '<span class="note">ไม่มี</span>'}</div>
          <div class="fields f2"><div><label class="fld">ข้อความที่เห็นในภาพ</label><input class="inp" data-k="shot" data-id="${sh.id}" data-f="text" value="${esc(sh.text)}" placeholder="เช่น ป้ายร้าน"></div>
          <div><label class="fld">เริ่มจังหวะใหม่ (แยกคลิป H3)</label><input class="inp" data-k="shot" data-id="${sh.id}" data-f="beat" value="${esc(sh.beat)}" placeholder="ว่าง = ต่อจังหวะเดิม"></div></div>
          <label class="fld">สถานะล็อกท้ายช็อต (ไม่บังคับ ใช้ใน H3)</label><input class="inp" data-k="shot" data-id="${sh.id}" data-f="endState" value="${esc(sh.endState)}" placeholder="เช่น มือขวาภูมิแตะหูถ้วย ถ้วยยังอยู่บนโต๊ะ">
        </details>
        <div data-live="shot-${sh.id}">${shotLive(s, sh, i, W, ctx)}</div>
      </article>`;
    }).join("");
    const total = s.shots.reduce((a, x) => a + (+x.dur || 0), 0);
    return `
      <div class="toolbar"><h1>สตอรี่บอร์ด</h1>${sceneSelect()}${segLang()}<span class="pill light">${s.shots.length} ช็อต · ${total} วิ</span>
        <span class="grow"></span><button class="btn" data-act="addShot">+ เพิ่มช็อต</button><button class="btn" data-act="saveTpl"${s.shots.length ? "" : " disabled"}>บันทึกเป็นแม่แบบ</button><button class="btn dark" data-act="tab" data-v="h3">ประกอบ H3 ›</button></div>
      ${s.shots.length ? `<div class="grid g2 shots">${cards}</div>` : `<div class="block"><p class="note">ฉากนี้ยังไม่มีช็อต ไปแท็บสร้างฉากแล้วกดแตกช็อต หรือกดเพิ่มช็อต</p></div>`}`;
  }
  function refreshShots() {
    const p = proj(), s = scene(); if (!s) return;
    const ctx = ctxFor(p, s), W = P.warnings(s.shots);
    s.shots.forEach((sh, i) => { const box = $(`[data-live="shot-${sh.id}"]`); if (box) box.innerHTML = shotLive(s, sh, i, W, ctx); });
  }

  /* ----- ประกอบ H3 ----- */
  function clipsOf(s) { return P.groupClips(s.shots); }
  function pageH3() {
    const p = proj(), s = scene();
    if (!s || !s.shots.length) return `<div class="toolbar"><h1>ประกอบ H3</h1>${sceneSelect()}</div><div class="block"><p class="note">ฉากนี้ยังไม่มีช็อต ไปแตกช็อตก่อน</p></div>`;
    const clips = clipsOf(s);
    if (ui.clip >= clips.length) ui.clip = 0;
    const idx = clips[ui.clip], shots = idx.map((i) => s.shots[i]);
    const raw = shots.reduce((a, x) => a + (+x.dur || 0), 0);
    const dk = s.id + ":" + ui.clip;
    const autoD = Math.max(4, Math.min(15, Math.round(raw)));
    const D0 = ui.clipDur[dk] || autoD;
    const res = P.h3(shots, ctxFor(p, s), state.lang, { duration: D0 });
    const chips = clips.map((c, k) => { const t = c.reduce((a, i) => a + (+s.shots[i].dur || 0), 0);
      return `<button class="chip${k === ui.clip ? " on" : ""}" data-act="clip" data-v="${k}">คลิป ${k + 1}<small>ช็อต ${c[0] + 1}–${c[c.length - 1] + 1} · ${t} วิ</small></button>`; }).join("");
    const rows = res.plan.shots.map((r, k) => `<tr><td>${idx[k] + 1}</td><td>${P.fmt(r.from)}–${P.fmt(r.to)}</td><td>${(r.units / 2).toFixed(1)} วิ</td><td>ภาพ ${k + 1}</td></tr>`).join("");
    return `
      <div class="toolbar"><h1>ประกอบ H3</h1>${sceneSelect()}${segLang()}</div>
      <div class="block"><h2>คลิป (ไม่เกิน 15 วิ และ 9 ภาพ แยกตามจังหวะ)</h2><div class="cliplist">${chips}</div></div>
      <div class="grid" style="grid-template-columns:minmax(0,320px) minmax(0,1fr)" id="h3grid">
        <div>
          <div class="block"><h2>ภาพอ้างอิง ตามลำดับ</h2>${idx.map((i, k) => `<div class="reflist">ภาพ ${k + 1} = ภาพนิ่งช็อต ${i + 1} (${esc(D.SIZES[s.shots[i].size] ? D.SIZES[s.shots[i].size][0] : "")})</div>`).join("")}
            <p class="note">แนบภาพนิ่งที่เจนจาก Seedream ตามลำดับนี้</p></div>
          <div class="block"><h2>ความยาวคลิป</h2><select class="inp" data-act-change="clipDur">${Array.from({ length: 12 }, (_, k) => k + 4).map((v) => `<option value="${v}"${v === res.plan.duration ? " selected" : ""}>${v} วินาที${v === autoD ? " (อัตโนมัติ)" : ""}</option>`).join("")}</select>
            <table style="width:100%;margin-top:8px;font-size:16px;border-collapse:collapse"><thead><tr><th align="left">ช็อต</th><th align="left">ช่วง</th><th align="left">ยาว</th><th align="left">อ้างอิง</th></tr></thead><tbody>${rows}</tbody></table>
            ${res.plan.duration !== raw ? `<p class="note" style="margin-top:6px">ปรับจาก ${raw} วิ เป็น ${res.plan.duration} วิ ให้ลงช่วง 4–15 วิ (ละเอียด 0.5 วิ)</p>` : ""}</div>
        </div>
        <div class="block">
          <div class="row"><h2 style="margin:0">พรอมต์ MiniMax H3</h2><span class="grow"></span><span class="counter" id="h3count"></span><button class="btn dark" data-act="copy" data-src="h3text">ก๊อป</button></div>
          <div id="h3warn"></div>
          <textarea class="h3box" id="h3text" rows="24" spellcheck="false">${esc(res.text)}</textarea>
          <p class="note">แก้ข้อความก่อนก๊อปได้ เปลี่ยนคลิปหรือภาษาแล้วจะสร้างใหม่</p>
        </div>
      </div>`;
  }
  function updateCounter() {
    const ta = $("#h3text"); if (!ta) return;
    const n = ta.value.length, over = n > P.H3_LIMIT;
    const c = $("#h3count"); c.textContent = `${n.toLocaleString()} / 7,000 ตัวอักษร`; c.classList.toggle("over", over);
    $("#h3warn").innerHTML = over ? `<div class="warn">⚠ ยาวเกิน 7,000 ตัวอักษร ลดช็อตในคลิปหรือย่อข้อความ</div>` : "";
  }

  /* ---------- photos ---------- */
  function findItem(kind, id) {
    const p = proj();
    const list = { char: p.characters, loc: p.locations, prop: p.props }[kind];
    return list ? list.find((x) => x.id === id) : null;
  }
  async function downscale(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const m = 1280, k = Math.min(1, m / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((res) => c.toBlob((b) => res(b || file), "image/jpeg", 0.86));
    } catch (e) { return file; } finally { URL.revokeObjectURL(url); }
  }
  $("#fileInput").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    const t = ui.pendingPhoto; ui.pendingPhoto = null;
    if (!f || !t) return;
    const item = findItem(t.kind, t.id); if (!item) return;
    const blob = await downscale(f);
    const key = "ph-" + uid();
    try { await idb.put(key, blob); } catch (err) { toast("เก็บรูปไม่ได้"); return; }
    if (item.photoKey) { idb.del(item.photoKey).catch(() => {}); delete urlCache[item.photoKey]; }
    item.photoKey = key; save(); render(true); toast("ใส่รูปแล้ว");
  });

  /* ---------- export / import ---------- */
  const blobToDataURL = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
  async function dataURLToBlob(u) { const r = await fetch(u); return r.blob(); }
  async function exportData(p) {
    const photos = {};
    for (const it of [...p.characters, ...p.locations]) {
      if (it.photoKey) { try { const b = await idb.get(it.photoKey); if (b) photos[it.photoKey] = await blobToDataURL(b); } catch (e) {} }
    }
    return { app: "G-movie", format: 1, exportedAt: new Date().toISOString(), project: p, customTemplates: state.customTemplates, photos };
  }
  async function importData(data, mode) {
    if (!data || data.app !== "G-movie" || !data.project) throw new Error("ไม่ใช่ไฟล์ G-movie");
    const p = JSON.parse(JSON.stringify(data.project));
    const exists = state.projects.findIndex((x) => x.id === p.id);
    if (mode === "copy" || exists < 0) { if (exists >= 0) { p.id = uid(); p.name += " (สำเนา)"; } }
    const remap = {};
    for (const [k, u] of Object.entries(data.photos || {})) {
      const nk = mode === "copy" ? "ph-" + uid() : k;
      try { await idb.put(nk, await dataURLToBlob(u)); remap[k] = nk; delete urlCache[nk]; } catch (e) {}
    }
    [...(p.characters || []), ...(p.locations || [])].forEach((it) => { if (it.photoKey) it.photoKey = remap[it.photoKey] || it.photoKey; });
    if (mode === "replace" && exists >= 0) state.projects[exists] = p; else state.projects.push(p);
    (data.customTemplates || []).forEach((t) => { if (!state.customTemplates.some((x) => x.id === t.id)) state.customTemplates.push(t); });
    state.currentProjectId = p.id; saveNow();
    return p;
  }
  async function doExport() {
    const p = proj();
    const data = await exportData(p);
    const name = `gmovie-${new Date().toISOString().slice(0, 10)}-${p.id}.json`;
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    try {
      const file = new File([blob], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && "ontouchend" in document) {
        await navigator.share({ files: [file], title: "G-movie" }); return;
      }
    } catch (e) { if (e && e.name === "AbortError") return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast("ส่งออกแล้ว");
  }
  $("#importInput").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      let mode = "new";
      if (data && data.project && state.projects.some((x) => x.id === data.project.id)) {
        const r = await modal("มีโปรเจกต์นี้อยู่แล้ว", `<p>“${esc(data.project.name)}” มีในเครื่องนี้แล้ว จะทำอย่างไร</p>`, [["ยกเลิก", null], ["นำเข้าเป็นสำเนา", "copy"], ["แทนที่ของเดิม", "replace", "dark"]]);
        if (!r.val) return; mode = r.val;
      }
      await importData(data, mode); state.tab = "story"; render(); toast("นำเข้าแล้ว");
    } catch (err) { toast("นำเข้าไม่ได้: " + (err.message || "ไฟล์เสีย")); }
  });

  /* ---------- actions ---------- */
  const acts = {
    tab(v) { state.tab = v; ui.clip = 0; save(); render(); },
    lang(v) { state.lang = v; save(); render(true); },
    structure(v) { proj().structure = v; save(); render(true); },
    async genScenes() {
      const p = proj();
      let beats = (D.STRUCTURES.find((s) => s.id === p.structure) || {}).beats || [];
      if (p.structure === "custom") beats = (p.customBeats || "").split("\n").map((x) => x.trim()).filter(Boolean).map((b) => [b, "", "", 20, "dialogue"]);
      if (!beats.length) { toast("ใส่จังหวะก่อน บรรทัดละจังหวะ"); return; }
      if (p.scenes.length && !(await confirmBox("แทนที่ฉากเดิม?", `มีอยู่ ${p.scenes.length} ฉาก ช็อตที่แตกไว้จะหายด้วย`, "แทนที่"))) return;
      const ch = p.characters.slice(0, 2).map((c) => c.id), loc = p.locations[0] ? p.locations[0].id : "";
      p.scenes = beats.map(([beat, happen, change, dur, tpl]) => newScene({ beat, happen, change, dur, template: tpl, locationId: loc, charIds: ch.slice(), roles: { A: ch[0] || "", B: ch[1] || "" } }));
      p.currentSceneId = p.scenes[0].id; save(); render(true); toast(`สร้าง ${beats.length} ฉากแล้ว`);
    },
    addScene() { const p = proj(); const s = newScene({ locationId: p.locations[0] ? p.locations[0].id : "", charIds: p.characters.slice(0, 2).map((c) => c.id) }); s.roles = { A: s.charIds[0] || "", B: s.charIds[1] || "" }; p.scenes.push(s); p.currentSceneId = s.id; save(); render(true); },
    async delScene(_, id) { const p = proj(); if (!(await confirmBox("ลบฉากนี้?", "ช็อตในฉากนี้จะหายด้วย", "ลบ"))) return; p.scenes = p.scenes.filter((s) => s.id !== id); save(); render(true); },
    openScene(_, id) {
      const p = proj(); p.currentSceneId = id; const s = scene();
      if (s && (!s.roles || !s.roles.A)) { s.roles = Object.assign({}, s.roles, { A: s.charIds[0] || "", B: s.charIds[1] || "", C: s.charIds[2] || "" }); }
      state.tab = "create"; save(); render();
    },
    async newProject() { const n = await askText("ชื่อหนังเรื่องใหม่", "หนังเรื่องใหม่"); if (!n) return; const p = newProject(n); state.projects.push(p); state.currentProjectId = p.id; save(); render(); },
    async renameProject() { const p = proj(); const n = await askText("เปลี่ยนชื่อโปรเจกต์", p.name); if (!n) return; p.name = n; save(); render(true); },
    async delProject() {
      const p = proj();
      if (!(await confirmBox("ลบโปรเจกต์?", `“${p.name}” จะหายจากเครื่องนี้ ส่งออกเก็บไว้ก่อนถ้ายังอยากได้`, "ลบ"))) return;
      state.projects = state.projects.filter((x) => x.id !== p.id);
      if (!state.projects.length) state.projects.push(newProject());
      state.currentProjectId = state.projects[0].id; save(); render();
    },
    export() { doExport(); },
    import() { $("#importInput").click(); },
    addItem(_, __, el) {
      const p = proj(), k = el.dataset.k;
      if (k === "char") p.characters.push({ id: uid(), name: "ตัวละครใหม่", identity: "", wardrobe: "", photoKey: "", sheet: false });
      if (k === "loc") p.locations.push({ id: uid(), name: "สถานที่ใหม่", text: "", photoKey: "" });
      if (k === "prop") p.props.push({ id: uid(), name: "พร็อพใหม่", text: "" });
      save(); render(true);
    },
    async delItem(_, id, el) {
      const p = proj(), k = el.dataset.k;
      if (!(await confirmBox("ลบรายการนี้?", "จะหายจากคลังของโปรเจกต์นี้", "ลบ"))) return;
      const key = { char: "characters", loc: "locations", prop: "props" }[k];
      const it = p[key].find((x) => x.id === id); if (it && it.photoKey) idb.del(it.photoKey).catch(() => {});
      p[key] = p[key].filter((x) => x.id !== id); save(); render(true);
    },
    photo(_, id, el) { ui.pendingPhoto = { kind: el.dataset.k, id }; $("#fileInput").click(); },
    rmPhoto(_, id, el) { const it = findItem(el.dataset.k, id); if (it && it.photoKey) { idb.del(it.photoKey).catch(() => {}); it.photoKey = ""; save(); render(true); } },
    tpl(v) { const s = scene(); s.template = v; s.opts = {}; save(); render(true); },
    optSet(v, _, el) { const s = scene(); s.opts = Object.assign({}, s.opts, { [el.dataset.k]: v }); save(); render(true); },
    async delTpl(_, id) { if (!(await confirmBox("ลบแม่แบบ?", "แม่แบบนี้จะหายจากทุกโปรเจกต์", "ลบ"))) return; state.customTemplates = state.customTemplates.filter((t) => t.id !== id); const s = scene(); if (s && s.template === id) s.template = "dialogue"; save(); render(true); },
    aspect(v) { proj().aspect = v; save(); render(true); },
    async breakShots() {
      const s = scene();
      if (s.shots.length && !(await confirmBox("แตกช็อตใหม่?", `ช็อตเดิม ${s.shots.length} ช็อตจะถูกแทนที่`, "แตกใหม่"))) return;
      s.shots = buildShots(s); ui.clip = 0; state.tab = "board"; save(); render(); toast(`ได้ ${s.shots.length} ช็อต`);
    },
    blankBoard() {
      const s = scene(); const r = s.roles || {};
      s.shots = [{ id: uid(), size: "est", angle: "eye", lens: "35", move: "static", light: "key", dur: 4, chars: [r.A, r.B].filter(Boolean), action: "เปิดฉาก", actionEn: "opening shot", purpose: "เปิดโลก", beat: "", text: "", endState: "", refOff: [], ward: "full" }];
      state.tab = "board"; save(); render();
    },
    addShot() {
      const s = scene(); const last = s.shots[s.shots.length - 1];
      s.shots.push({ id: uid(), size: last && last.size === "cu" ? "ms" : "cu", angle: "eye", lens: "50", move: "static", light: "key", dur: 3, chars: last ? last.chars.slice(0, 1) : [], action: "", actionEn: "", purpose: "", beat: "", text: "", endState: "", refOff: [], ward: last && last.ward ? last.ward : "full" });
      save(); render(true); setTimeout(() => main.scrollTo({ top: main.scrollHeight, behavior: "smooth" }), 50);
    },
    mv(v, id) { const s = scene(); const i = s.shots.findIndex((x) => x.id === id), j = i + (+v); if (j < 0 || j >= s.shots.length) return; [s.shots[i], s.shots[j]] = [s.shots[j], s.shots[i]]; save(); render(true); },
    async delShot(_, id) { const s = scene(); if (!(await confirmBox("ลบช็อตนี้?", "ลบแล้วกู้คืนไม่ได้", "ลบ"))) return; s.shots = s.shots.filter((x) => x.id !== id); save(); render(true); },
    async saveTpl() {
      const s = scene(), p = proj();
      const n = await askText("ชื่อแม่แบบ", s.beat || "แม่แบบของฉัน"); if (!n) return;
      const inv = {}; Object.entries(s.roles || {}).forEach(([r, id]) => { if (id) inv[id] = r; });
      const nameTo = (txt) => { let t = String(txt || ""); Object.entries(inv).forEach(([id, r]) => { const c = p.characters.find((x) => x.id === id); if (c && c.name) t = t.split(c.name).join("{" + r + "}"); }); return t; };
      const shots = s.shots.map((x) => ({ s: x.size, a: x.angle, l: x.lens, m: x.move, light: x.light, d: x.dur, c: x.chars.map((id) => inv[id] || "").join(""), th: nameTo(x.action), en: nameTo(x.actionEn), p: nameTo(x.purpose), beat: x.beat, ward: x.ward || "full", insert: !!x.insert }));
      state.customTemplates.push({ id: "ct-" + uid(), name: n, shots }); save(); toast("บันทึกแม่แบบแล้ว ใช้ได้ในหน้าสร้างฉาก");
    },
    clip(v) { ui.clip = +v; render(true); },
    async copy(_, __, el) {
      const src = $("#" + el.dataset.src); if (!src) return;
      await copyText(src.value != null && src.tagName === "TEXTAREA" ? src.value : src.textContent);
    }
  };
  const changeActs = {
    pickProject(el) { state.currentProjectId = el.value; ui.clip = 0; save(); render(); },
    pickScene(el) { proj().currentSceneId = el.value; ui.clip = 0; save(); render(); },
    sceneChar(el) { const s = proj().scenes.find((x) => x.id === el.dataset.id); const v = el.dataset.v; s.charIds = el.checked ? [...new Set([...s.charIds, v])] : s.charIds.filter((x) => x !== v); save(); },
    sceneProp(el) { const s = scene(); const v = el.dataset.v; s.propIds = el.checked ? [...new Set([...(s.propIds || []), v])] : (s.propIds || []).filter((x) => x !== v); save(); },
    opt(el) { const s = scene(); s.opts = Object.assign({}, s.opts, { [el.dataset.v]: el.checked }); save(); render(true); },
    inserts(el) {
      const s = scene();
      const ids = (D.LOVE_INSERTS || []).map((x) => x.id);
      const cur = new Set((D.selectedLoveInserts(s.opts) || []).map((x) => x.id));
      if (el.checked) cur.add(el.dataset.v); else cur.delete(el.dataset.v);
      s.opts = Object.assign({}, s.opts, { inserts: ids.filter((id) => cur.has(id)) });
      save(); render(true);
    },
    role(el) { const s = scene(); s.roles = Object.assign({}, s.roles, { [el.dataset.v]: el.value }); if (el.value && !s.charIds.includes(el.value)) s.charIds.push(el.value); save(); render(true); },
    pos(el) { const s = scene(); const id = (s.roles || {})[el.dataset.v]; if (!id) { toast("เลือกตัวละครก่อน"); render(true); return; } s.positions = Object.assign({}, s.positions, { [id]: el.value }); save(); },
    shotChar(el) { const sh = scene().shots.find((x) => x.id === el.dataset.id); const v = el.dataset.v; sh.chars = el.checked ? [...sh.chars.filter((x) => x !== v), v] : sh.chars.filter((x) => x !== v); save(); render(true); },
    shotRef(el) { const sh = scene().shots.find((x) => x.id === el.dataset.id); const v = el.dataset.v; const off = new Set(sh.refOff || []); el.checked ? off.delete(v) : off.add(v); sh.refOff = [...off]; save(); refreshShots(); },
    clipDur(el) { const s = scene(); ui.clipDur[s.id + ":" + ui.clip] = +el.value; render(true); }
  };

  function target(kind, id) {
    const p = proj();
    if (kind === "proj") return p;
    if (kind === "opts") { const sc = scene(); sc.opts = sc.opts || {}; return sc.opts; }
    if (kind === "scene") return p.scenes.find((x) => x.id === id);
    if (kind === "shot") { const s = scene(); return s && s.shots.find((x) => x.id === id); }
    return findItem(kind, id);
  }
  function onField(el, isChange) {
    const { k, id, f } = el.dataset; if (!k || !f) return;
    const obj = target(k, id); if (!obj) return;
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (el.type === "number") { v = parseFloat(v); if (!isFinite(v)) return; if (k === "shot") v = Math.max(0.5, Math.min(15, Math.round(v * 2) / 2)); }
    obj[f] = v; save();
    if (k === "shot") { if (isChange && el.tagName === "SELECT") render(true); else refreshShots(); if (f === "dur" && isChange) render(true); }
    else if (k === "scene" && state.tab === "story") {
      const p = proj();
      p.scenes.forEach((s, i) => { const box = $(`[data-live="stall-${s.id}"]`); if (box) { const w = stallOf(p, i); box.innerHTML = w ? `<div class="warn">⚠ ${esc(w)}</div>` : ""; box.closest(".card").classList.toggle("alert", !!w); } });
      const t = $('[data-live="total"]'); if (t) t.textContent = totalText(p);
    } else if (k === "char" && f === "name" || k === "proj" && f === "name") { $("#projLabel").textContent = proj().name; }
  }

  main.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (el && main.contains(el)) { e.preventDefault(); const fn = acts[el.dataset.act]; if (fn) fn(el.dataset.v, el.dataset.id, el); return; }
    const card = e.target.closest(".scene");
    if (card && !e.target.closest("input,select,textarea,button,label")) acts.openScene(null, card.dataset.scene);
  });
  $("#tabs").addEventListener("click", (e) => { const el = e.target.closest("[data-act]"); if (el) acts[el.dataset.act](el.dataset.v, el.dataset.id, el); });
  main.addEventListener("input", (e) => {
    const el = e.target;
    if (el.id === "h3text") { updateCounter(); return; }
    if (el.dataset.f && el.tagName !== "SELECT") onField(el, false);
  });
  main.addEventListener("change", (e) => {
    const el = e.target;
    if (el.dataset.actChange) { changeActs[el.dataset.actChange](el); return; }
    if (el.dataset.f) onField(el, true);
  });

  /* ---------- service worker ---------- */
  function registerSW() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    navigator.serviceWorker.register("sw.js", { scope: "./" }).then(() => {
      if (!localStorage.getItem("gmovie.offlineReady")) { localStorage.setItem("gmovie.offlineReady", "1"); setTimeout(() => toast("พร้อมใช้ออฟไลน์แล้ว"), 1500); }
    }).catch(() => {});
  }

  load();
  render();
  registerSW();
  window.__gm = { get state() { return state; }, exportData: () => exportData(proj()), importData, P, render, copyText };
})();
