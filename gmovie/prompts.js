/* G-movie — prompt engine (pure functions). Seedream 5.5 still, Grok Imagine motion, MiniMax-H3 structured storyboard. */
(function () {
  "use strict";
  const D = (typeof window !== "undefined" ? window : globalThis).GMData;
  const L = (map, key, lang) => (map[key] ? map[key][lang === "en" ? 1 : 0] : (key || ""));
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const MAX_CLIP = 15, MAX_REFS = 9, MIN_CLIP = 4, H3_LIMIT = 7000;

  function names(ids, ctx) { return ids.map((id) => ctx.charById[id]).filter(Boolean).map((c) => c.name); }
  function joinNames(arr, lang) {
    if (arr.length <= 1) return arr.join("");
    if (lang === "en") return arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1];
    return arr.slice(0, -1).join(" ") + " และ" + arr[arr.length - 1];
  }
  function raw(s) { return String(s == null ? "" : s).trim(); }
  function sceneOpts(ctx) { return (ctx && ctx.scene && ctx.scene.opts) || {}; }
  function customPlace(ctx) { const o = sceneOpts(ctx); return o.place === "custom" ? raw(o.placeCustom) : ""; }
  function customHeat(ctx) { const o = sceneOpts(ctx); return o.heat === "custom" ? raw(o.heatCustom) : ""; }
  /* Template location toggle (love-scene presets or typed custom). Empty if the scene has no place option. */
  function templatePlace(ctx, en) {
    const o = sceneOpts(ctx);
    if (!o.place) return "";
    if (o.place === "custom") return raw(o.placeCustom);
    const pack = D.LOVE_PLACE && D.LOVE_PLACE[o.place];
    if (pack) return en ? pack.en : pack.th;
    return "";
  }
  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function tidy(s) {
    return clean(String(s || "")
      .replace(/\s+([,;])/g, "$1")
      .replace(/([,;]){2,}/g, "$1")
      .replace(/^[;,\s]+/, "")
      .replace(/[;,\s]+$/, (m) => /[.;]$/.test(m) ? "." : ""));
  }
  /* A character may be mentioned as "the other face in frame" only if they are in this shot and their ref is attached. */
  function hasAttachedRef(shot, ctx, id) {
    if (!id || !ctx || !ctx.charById || !ctx.charById[id]) return false;
    if (!(shot.chars || []).includes(id)) return false;
    return !(shot.refOff || []).includes("c:" + id);
  }
  function sanitizeAction(text, shot, ctx, en) {
    if (!text || !ctx || !ctx.charById) return text;
    const all = Object.values(ctx.charById).filter((c) => c && c.name);
    const present = all.filter((c) => hasAttachedRef(shot, ctx, c.id));
    const absent = all.filter((c) => !hasAttachedRef(shot, ctx, c.id));
    let a = text;
    absent.sort((x, y) => y.name.length - x.name.length).forEach((c) => {
      const n = escRe(c.name);
      if (en) {
        a = a.replace(new RegExp("(?:;|,)?\\s*" + n + "'s face is visible to camera at the edge of the frame", "gi"), "");
        a = a.replace(new RegExp("(?:;|,)?\\s*" + n + "'s face(?: is| also)? visible(?: to camera)?(?: from the side)?", "gi"), "");
        a = a.replace(new RegExp(",\\s*" + n + "'s face visible", "gi"), "");
      } else {
        a = a.replace(new RegExp("\\s*เห็นใบหน้า" + n + "(?:\\s+หันมาทางกล้องที่ขอบเฟรม)?", "g"), "");
      }
    });
    if (present.length < 2) {
      if (en) {
        a = a.replace(/(?:, |\. |; )?both faces visible(?: to camera)?(?: from the side)?/gi, "");
        a = a.replace(/(?:, |\. |; )?both profiles visible/gi, "");
      } else {
        a = a.replace(/\s*เห็นใบหน้าทั้งคู่(?:จากด้านข้าง)?/g, "");
        a = a.replace(/\s*เห็นโปรไฟล์ใบหน้าทั้งคู่/g, "");
      }
    }
    const one = present.length === 1 ? present[0] : null;
    const back = one && (en
      ? /faces away from camera|bare back|back (?:is |toward )camera|over .+['’]s shoulder/i.test(a)
      : /หันหลังให้กล้อง|แผ่นหลังเปลือย|ข้ามไหล่/.test(a));
    const hasProfile = one && (en
      ? /partial profile over (?:the |her |his |their )?shoulder/i.test(a)
      : /โปรไฟล์บางส่วนจากทับไหล่/.test(a));
    if (back && !hasProfile) {
      a = a.replace(/[.;\s]+$/, "");
      a += en
        ? `; ${one.name}'s face is seen in partial profile over the shoulder`
        : ` เห็นใบหน้า${one.name} เป็นโปรไฟล์บางส่วนจากทับไหล่`;
    }
    return tidy(a);
  }
  function stripWardrobeEcho(text, shot, lang) {
    if (!text) return text;
    const en = lang === "en";
    const state = wardOf(shot);
    let a = text;
    const pats = {
      covered: en
        ? [/(?:, |\. |; )?not wearing a shirt/gi, /(?:, |\. |; )?a white sheet covers the front to the waist or chest/gi]
        : [/\s*ไม่สวมเสื้อ/g, /\s*มีผ้าปูขาวคลุมด้านหน้าถึงเอวหรืออก/g, /\s*มีผ้าปูขาวหรือผ้าห่มคลุมถึงเอวหรืออก/g],
      slipping: en
        ? [/(?:, |\. |; )?the shirt has slipped off the shoulders and hangs at the elbows/gi, /(?:, |\. |; )?shirts slipped off the shoulders hanging at the elbows/gi]
        : [/\s*เสื้อเลื่อนหลุดจากไหล่(?:ทั้งสองข้าง)?ค้างที่ข้อศอก/g],
      loosened: en
        ? [/(?:, |\. |; )?shirts unbuttoned, collars or ties loosened/gi]
        : [/\s*เสื้อปลดกระดุม(?: คอหรือเนคไทหลวม)?/g],
      full: en
        ? [/(?:, |\. |; )?still in full outfit/gi]
        : [/\s*ชุดยังครบ/g]
    };
    (pats[state] || []).forEach((re) => { a = a.replace(re, ""); });
    return tidy(a);
  }
  function actionOf(shot, lang, ctx) {
    let a = clean(lang === "en" ? (shot.actionEn || shot.action) : (shot.action || shot.actionEn));
    if (ctx) {
      a = sanitizeAction(a, shot, ctx, lang === "en");
      a = stripWardrobeEcho(a, shot, lang);
    }
    const mood = customHeat(ctx);
    if (mood) a = a ? (a + (lang === "en" ? " Mood: " : " โทน: ") + mood) : mood;
    return a;
  }
  function settingText(ctx, en, nameOnly) {
    const bits = [];
    const tmpl = templatePlace(ctx, en);
    if (tmpl) bits.push(tmpl);
    const loc = ctx.locById && ctx.scene && ctx.locById[ctx.scene.locationId];
    if (loc) {
      bits.push(nameOnly ? loc.name : [loc.name, clean(loc.text)].filter(Boolean).join(en ? ": " : " "));
    }
    const det = clean(ctx.scene && ctx.scene.detail);
    if (det) bits.push(det);
    return bits.join(en ? ", " : " ");
  }
  function posOf(ctx, id) {
    const p = (ctx.scene.positions || {})[id];
    if (p) return p;
    const r = ctx.scene.roles || {};
    if (r.A === id) return "left";
    if (r.B === id) return "right";
    return "center";
  }
  function lightOf(shot, lang, ctx) { const t = L(D.LIGHTS, shot.light || "key", lang); const mood = customHeat(ctx); return mood ? t + (lang === "en" ? "; " : " ") + mood : t; }
  function wardOf(shot) { return (shot && shot.ward) || "full"; }
  function clipHasWard(shots) { return (shots || []).some((s) => wardOf(s) !== "full"); }

  /* Split user wardrobe into hair (left as-is) and garments. Do not strip or relocate ผม... / hair text. */
  function splitWardrobe(w) {
    const src = clean(w);
    if (!src) return { hair: "", garments: "" };
    const hairRe = /ผม\S+|(?:long|short|black|brown|dark)\s+hair\b|\bhairstyle\b/gi;
    const hair = [];
    const garments = src.replace(hairRe, (m) => { const t = m.trim(); if (t) hair.push(t); return " "; }).replace(/\s+/g, " ").trim();
    return { hair: hair.join(" "), garments };
  }
  function garmentItems(g) {
    if (!g) return [];
    const parts = g.split(/[,;\/]+/).map((x) => x.trim()).filter(Boolean);
    const thRe = /เสื้อ(?:เชิ้ต|คลุม|ไหมพรม|ยืด|โค้ต|โค้ท)?[^\s,;]*|แจ็กเก็ต[^\s,;]*|กระโปรง[^\s,;]*|กางเกง[^\s,;]*|เนคไท[^\s,;]*|ผ้าพันคอ[^\s,;]*|หมวก[^\s,;]*|เดรส[^\s,;]*/g;
    const out = [];
    parts.forEach((part) => {
      if (/เสื้อ|แจ็กเก็ต|กระโปรง|กางเกง|เนคไท|ผ้าพันคอ|หมวก|เดรส/.test(part)) {
        const tok = part.match(thRe);
        if (tok && tok.length) out.push(...tok);
        else out.push(part);
      } else out.push(part);
    });
    return out.length ? out : [g];
  }
  function isTopItem(item) {
    return /เสื้อ|แจ็กเก็ต|shirt|blouse|jacket|coat|sweater|cardigan|hoodie/i.test(item) && !/กระโปรง|กางเกง|skirt|pants|trousers/i.test(item);
  }
  function wardrobeOf(c, shot, lang) {
    const en = lang === "en";
    const state = wardOf(shot);
    const w = clean(c && c.wardrobe);
    const name = (c && c.name) || "";
    if (state === "full") {
      if (!w) return "";
      const { hair, garments } = splitWardrobe(w);
      if (!hair) return en ? "wearing " + w : "สวม" + w;
      if (!garments) return hair;
      return en ? hair + ", wearing " + garments : hair + " สวม" + garments;
    }
    const { hair, garments } = splitWardrobe(w);
    const items = garmentItems(garments);
    const tops = items.filter(isTopItem);
    const restItems = items.filter((x) => !isTopItem(x));
    const top = tops.join(en ? " and " : " ") || (en ? "shirt" : "เสื้อ");
    const rest = restItems.join(en ? " and " : " ");
    let body = "";
    if (state === "loosened") {
      body = en
        ? `${name ? name + "'s " : ""}${top} is unbuttoned, the collar or tie loosened${rest ? ", still wearing " + rest : ""}`
        : `${top}${name ? "ของ" + name : ""}ปลดกระดุม คอหรือเนคไทหลวม${rest ? " ยังสวม" + rest : ""}`;
    } else if (state === "slipping") {
      body = en
        ? `${name ? name + "'s " : ""}${top} has slipped off both shoulders and hangs at the elbows${rest ? ", still wearing " + rest : ""}`
        : `${top}${name ? "ของ" + name : ""}เลื่อนหลุดลงจากไหล่ทั้งสองข้างค้างที่ข้อศอก${rest ? " ยังสวม" + rest : ""}`;
    } else if (state === "covered") {
      body = en
        ? `${name ? name + " is " : "Character is "}not wearing the ${top}; a white sheet or blanket covers to the waist or chest; no chest or lower body is visible${rest ? "; " + rest + " stays under the covering" : ""}`
        : `ไม่สวม${top}${name ? "ของ" + name : ""} มีผ้าปูขาวหรือผ้าห่มคลุมถึงเอวหรืออก ไม่เห็นหน้าอกหรือส่วนล่าง${rest ? " " + rest + "ถูกผ้าคลุมไว้" : ""}`;
    } else {
      body = w ? (en ? "wearing " + w : "สวม" + w) : "";
    }
    if (hair) body = (en ? hair + ", " + body : hair + " " + body);
    return body;
  }
  function wardrobeShort(c, shot, lang) {
    const en = lang === "en";
    const state = wardOf(shot);
    const w = clean(c && c.wardrobe);
    if (state === "full") return w ? (en ? "wearing " + w : "สวม" + w) : "";
    const { hair, garments } = splitWardrobe(w);
    let body = "";
    if (state === "loosened") body = en ? "shirt unbuttoned, collar or tie loosened" : "เสื้อปลดกระดุม คอหรือเนคไทหลวม";
    else if (state === "slipping") body = en ? "shirt slipped off the shoulders, hanging at the elbows" : "เสื้อเลื่อนหลุดค้างที่ข้อศอก";
    else if (state === "covered") body = en ? "no shirt, sheet covers to the waist or chest, no chest or lower body visible" : "ไม่สวมเสื้อ มีผ้าคลุมถึงเอวหรืออก ไม่เห็นหน้าอกหรือส่วนล่าง";
    else body = w ? (en ? "wearing " + w : "สวม" + w) : "";
    if (hair) body = en ? hair + ", " + body : hair + " " + body;
    return body;
  }
  function isSheet(c) { return !!(c && c.sheet); }
  function charRefLine(c, n, en) {
    if (isSheet(c)) {
      return en
        ? `Image ${n} is a multi-angle character sheet of ${c.name} alone; use it to lock face, hair and body; generate a single person in the frame; do not duplicate them`
        : `Image ${n} เป็นชีตตัวละครของ${c.name}คนเดียว หลายมุม ใช้ล็อกใบหน้า ผม และรูปร่าง สร้างเป็นคนเดียวในภาพ ห้ามทำซ้ำหลายตัว`;
    }
    return en ? `Image ${n} locks ${c.name}'s face, hair and body` : `Image ${n} ล็อกใบหน้า ผม และรูปร่างของ${c.name}`;
  }
  function sheetNote(c, en) {
    if (!isSheet(c)) return "";
    return en
      ? `The reference image of ${c.name} is a multi-angle character sheet of ${c.name} alone; use it to lock face, hair and body; generate a single person in the frame; do not duplicate them.`
      : `รูปอ้างอิงของ${c.name}เป็นชีตตัวละครของ${c.name}คนเดียว หลายมุม ใช้ล็อกใบหน้า ผม และรูปร่าง สร้างเป็นคนเดียวในภาพ ห้ามทำซ้ำหลายตัว`;
  }
  function keepLine(shot, en) {


    if (wardOf(shot) === "full") {
      return en ? "Keep faces, wardrobe and location consistent with the references. No extra people, no subtitles, no watermark."
                : "คงใบหน้า ชุด และสถานที่ให้ตรงกับภาพอ้างอิง ไม่มีคนเพิ่ม ไม่มีซับไตเติล ไม่มีลายน้ำ";
    }
    return en ? "Keep faces and location consistent with the references. Clothing should match the state described in this shot. No extra people, no subtitles, no watermark."
              : "คงใบหน้าและสถานที่ ชุดตามสภาพที่ระบุในช็อตนี้ ไม่มีคนเพิ่ม ไม่มีซับไตเติล ไม่มีลายน้ำ";
  }


  /* reference list for one Seedream request: characters in shot, then location; refOff removes items */
  function seedreamRefs(shot, ctx) {
    const off = new Set(shot.refOff || []);
    const refs = [];
    (shot.chars || []).forEach((id) => {
      const c = ctx.charById[id];
      if (c && !off.has("c:" + id)) refs.push({ key: "c:" + id, type: "char", item: c });
    });
    const loc = ctx.locById[ctx.scene.locationId];
    if (loc && !off.has("l:" + loc.id)) refs.push({ key: "l:" + loc.id, type: "loc", item: loc });
    return refs;
  }
  function refCandidates(shot, ctx) {
    const out = [];
    (shot.chars || []).forEach((id) => { const c = ctx.charById[id]; if (c) out.push({ key: "c:" + id, label: c.name }); });
    const loc = ctx.locById[ctx.scene.locationId];
    if (loc) out.push({ key: "l:" + loc.id, label: loc.name });
    return out;
  }

  function seedream(shot, ctx, lang) {
    const en = lang === "en";
    const refs = seedreamRefs(shot, ctx);
    const refChar = new Set(refs.filter((r) => r.type === "char").map((r) => r.item.id));
    const loc = ctx.locById[ctx.scene.locationId];
    const locRef = refs.some((r) => r.type === "loc");
    const size = L(D.SIZES, shot.size, lang), angle = L(D.ANGLES, shot.angle, lang);
    const parts = [];
    parts.push(en
      ? `A single ${ctx.aspect} cinematic still for a short film, ${size}, ${angle}.`
      : `ภาพนิ่งภาพยนตร์สั้น 1 ภาพ อัตราส่วน ${ctx.aspect} ${size} ${angle}`);
    if (refs.length) {
      const lines = refs.map((r, i) => {
        const n = i + 1;
        if (r.type === "char") return charRefLine(r.item, n, en);
        return en ? `Image ${n} locks the location and its lighting direction` : `Image ${n} ล็อกสถานที่และทิศทางแสง`;
      });
      parts.push(en ? lines.join("; ") + ". Use each image only for its assigned role." : lines.join(" ") + " ใช้แต่ละภาพตามหน้าที่ที่กำหนดเท่านั้น");
    }
    const who = (shot.chars || []).map((id) => {
      const c = ctx.charById[id]; if (!c) return "";
      const bits = [c.name];
      if (!refChar.has(id) && clean(c.identity)) bits.push(clean(c.identity));
      const wr = wardrobeOf(c, shot, lang);
      if (wr) bits.push(wr);
      const pos = (shot.chars.length > 1) ? (en ? D.POSITIONS[posOf(ctx, id)][1] : "อยู่" + D.POSITIONS[posOf(ctx, id)][0]) : "";
      if (pos) bits.push(pos);
      return bits.join(en ? ", " : " ");
    }).filter(Boolean);
    const act = actionOf(shot, lang, ctx);
    if (who.length) parts.push(en ? `${who.join("; ")}. ${act}.` : `${who.join(" / ")} — ${act}`);
    else if (act) parts.push(en ? act + "." : act);
    const set = settingText(ctx, en, locRef);
    if (set) parts.push(en ? `Setting: ${set}.` : `สถานที่: ${set}`);
    parts.push(en ? `${L(D.LENSES, shot.lens, lang)}. Lighting: ${lightOf(shot, lang, ctx)}.` : `${L(D.LENSES, shot.lens, lang)} แสง: ${lightOf(shot, lang, ctx)}`);
    if (clean(ctx.style)) parts.push(en ? `Style: ${clean(ctx.style)}.` : `สไตล์: ${clean(ctx.style)}`);
    if (clean(shot.text)) parts.push(en ? `The visible text reads "${clean(shot.text)}".` : `ข้อความในภาพเขียนว่า "${clean(shot.text)}"`);
    parts.push(keepLine(shot, en));
    return { text: parts.join(en ? " " : "\n"), refs };
  }

  function grok(shot, ctx, lang) {
    const en = lang === "en";
    const nm = names(shot.chars || [], ctx);
    const act = actionOf(shot, lang, ctx);
    const posTxt = (shot.chars || []).length > 1
      ? shot.chars.map((id) => { const c = ctx.charById[id]; if (!c) return ""; const p = posOf(ctx, id);
          return en ? `${c.name} ${p === "left" ? "on the left" : p === "right" ? "on the right" : "in the center"}` : `${c.name}${p === "left" ? "ซ้าย" : p === "right" ? "ขวา" : "กลาง"}`; }).filter(Boolean).join(en ? ", " : " ")
      : "";
    const move = L(D.MOVES, shot.move, lang), size = L(D.SIZES, shot.size, lang);
    const dur = +shot.dur || 3;
    const clothes = (shot.chars || []).map((id) => { const c = ctx.charById[id]; if (!c) return ""; const wr = wardrobeOf(c, shot, lang); return wr ? (en ? c.name + ": " + wr : c.name + " " + wr) : ""; }).filter(Boolean).join(en ? "; " : " / ");
    if (en) return [
      `Use this still as the first frame. ${dur} seconds, one continuous shot.`,
      `Locked: ${nm.length ? joinNames(nm, "en") + "'s faces and hair, " : ""}${posTxt ? posTxt + ", " : ""}${settingText(ctx, true, true) || "the location"} and the lighting.${wardOf(shot) === "full" ? " Keep wardrobe as locked." : " Clothing should match the state described in this shot."}`,
      ...((shot.chars || []).map((id) => ctx.charById[id]).filter(Boolean).map((c) => sheetNote(c, true)).filter(Boolean)),
      `Moves: ${act}.`,
      ...(clothes ? [`Clothing: ${clothes}.`] : []),
      `Camera: ${move}, ${size}.`,
      `First second holds the frame, the middle performs the action, the last second holds the final pose. No cut, no new people.`
    ].join("\n");
    return [
      `ใช้ภาพนิ่งนี้เป็นเฟรมแรก ยาว ${dur} วินาที ช็อตเดียวต่อเนื่อง`,
      `ล็อก: ${nm.length ? "ใบหน้า ผม ของ" + joinNames(nm, "th") + " " : ""}${posTxt ? "ตำแหน่ง " + posTxt + " " : ""}${settingText(ctx, false, true) || "สถานที่"} และแสง${wardOf(shot) === "full" ? " ชุดตามที่ล็อก" : " ชุดตามสภาพที่ระบุในช็อตนี้"}`,
      ...((shot.chars || []).map((id) => ctx.charById[id]).filter(Boolean).map((c) => sheetNote(c, false)).filter(Boolean)),
      `ขยับ: ${act}`,
      ...(clothes ? [`ชุด: ${clothes}`] : []),
      `กล้อง: ${move} ${size}`,
      `วินาทีแรกคงเฟรม กลางคลิปทำแอ็กชัน วินาทีสุดท้ายคงท่านิ่ง ห้ามตัดฉาก ห้ามมีคนใหม่`
    ].join("\n");
  }

  /* group shots of one scene into H3 clips (≤15 s, ≤9 refs, split at beat starts) */
  function groupClips(shots) {
    const clips = [];
    let cur = [], t = 0;
    shots.forEach((s, i) => {
      const d = Math.min(MAX_CLIP, Math.max(0.5, +s.dur || 3));
      if (cur.length && (t + d > MAX_CLIP || cur.length >= MAX_REFS || (s.beat && t >= MIN_CLIP))) {
        clips.push(cur); cur = []; t = 0;
      }
      cur.push(i); t += d;
    });
    if (cur.length) clips.push(cur);
    const sum = (c) => c.reduce((a, i) => a + Math.min(MAX_CLIP, Math.max(0.5, +shots[i].dur || 3)), 0);
    const insertHeavy = (c) => c.some((i) => shots[i] && shots[i].insert);
    // merge a too-short tail into the previous clip when it fits, but keep insert-heavy clips small enough for the H3 character cap
    for (let k = clips.length - 1; k > 0; k--) {
      const merged = clips[k - 1].concat(clips[k]);
      if (sum(clips[k]) < MIN_CLIP && sum(merged) <= MAX_CLIP && merged.length <= MAX_REFS && !(insertHeavy(merged) && merged.length > 3)) {
        clips[k - 1] = merged; clips.splice(k, 1);
      }
    }
    const out = [];
    clips.forEach((c) => {
      if (!(insertHeavy(c) && c.length > 3)) { out.push(c); return; }
      for (let i = 0; i < c.length; i += 3) out.push(c.slice(i, i + 3));
    });
    return out;
  }

  /* timeline in half-second units: master ranges sum exactly to D, each shot ≥1.5 s, micro-beats 3-5 */
  function allocate(durs, total) {
    const n = durs.length;
    const minU = 3;
    let D = total != null ? total : Math.round(durs.reduce((a, b) => a + b, 0));
    D = Math.max(MIN_CLIP, Math.min(MAX_CLIP, D, Infinity));
    if (D * 2 < n * minU) D = Math.ceil((n * minU) / 2);
    const U = D * 2, sumW = durs.reduce((a, b) => a + b, 0) || n;
    let units = durs.map((w) => Math.max(minU, Math.floor((w / sumW) * U)));
    let diff = U - units.reduce((a, b) => a + b, 0);
    const order = durs.map((w, i) => [((w / sumW) * U) % 1, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    let guard = 0;
    while (diff !== 0 && guard++ < 1000) {
      for (const i of order) {
        if (diff > 0) { units[i]++; diff--; }
        else if (diff < 0 && units[i] > minU) { units[i]--; diff++; }
        if (diff === 0) break;
      }
    }
    let start = 0;
    const shots = units.map((u) => {
      const k = u >= 10 ? 5 : u >= 6 ? 4 : 3;
      const kinds = k === 5 ? ["hold", "prep", "core", "settle", "final"] : k === 4 ? ["hold", "prep", "core", "settle"] : ["hold", "core", "settle"];
      const beatU = kinds.map(() => 1);
      let rest = u - k;
      const pri = kinds.map((x, j) => [x === "core" ? 0 : x === "prep" ? 1 : x === "settle" ? 2 : 3, j]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const coreIdx = kinds.indexOf("core");
      const coreShare = Math.ceil(rest / 2);
      beatU[coreIdx] += coreShare; rest -= coreShare;
      let p = 1;
      while (rest > 0) { beatU[pri[p % pri.length]]++; rest--; p++; }
      let b = start;
      const micro = kinds.map((kind, j) => { const r = { kind, from: b, to: b + beatU[j] }; b += beatU[j]; return r; });
      const r = { from: start, to: start + u, units: u, micro };
      start += u;
      return r;
    });
    return { duration: D, units: U, shots };
  }

  function fmt(u) {
    const s = u / 2, m = Math.floor(s / 60), sec = s - m * 60;
    const whole = Math.floor(sec);
    return `${m}:${String(whole).padStart(2, "0")}${sec % 1 ? ".5" : ""}`;
  }

  function stateText(shot, ctx, lang, present) {
    const en = lang === "en";
    if (clean(shot.endState)) return clean(shot.endState);
    const pos = present.map((id) => { const c = ctx.charById[id]; if (!c) return "";
      return en ? `${c.name} ${D.POSITIONS[posOf(ctx, id)][1]}` : `${c.name}อยู่${D.POSITIONS[posOf(ctx, id)][0]}`; }).filter(Boolean);
    return en ? `${pos.length ? pos.join("; ") + ". " : ""}The shot's action is complete and held still; props stay where they are.`
              : `${pos.length ? pos.join(" ") + " " : ""}แอ็กชันของช็อตนี้ทำเสร็จแล้วและคงท่านิ่ง พร็อพอยู่ตำแหน่งเดิม`;
  }

  function h3(clipShots, ctx, lang, opts) {
    const en = lang === "en";
    const o = opts || {};
    const durs = clipShots.map((s) => Math.max(0.5, +s.dur || 3));
    const plan = allocate(durs, o.duration);
    const N = clipShots.length;
    const allChars = [];
    clipShots.forEach((s) => (s.chars || []).forEach((id) => { if (!allChars.includes(id) && ctx.charById[id]) allChars.push(id); }));
    const sceneChars = Object.values(ctx.scene.roles || {}).filter((id) => id && ctx.charById[id]);
    const absent = sceneChars.filter((id) => !allChars.includes(id));
    const loc = ctx.locById[ctx.scene.locationId];
    const props = (ctx.scene.propIds || []).map((id) => ctx.propById[id]).filter(Boolean);
    const out = [];
    // OUTPUT SPEC
    out.push(en ? "[OUTPUT SPECIFICATION]" : "[ข้อกำหนดผลลัพธ์]");
    const wardClip = clipHasWard(clipShots);
    out.push(en
      ? `Create a ${plan.duration}-second, ${ctx.aspect} short-film video using ${N} storyboard reference images in their exact input order as consecutive shot references. Follow the timeline without skipping shots or changing locked characters, positions, or key props.${wardClip ? " Clothing follows each shot's listed wardrobe state; do not invent a different garment or an open-back shirt." : " Do not change locked wardrobe."}`
      : `สร้างวิดีโอหนังสั้นยาว ${plan.duration} วินาที อัตราส่วน ${ctx.aspect} ใช้ภาพอ้างอิงสตอรี่บอร์ด ${N} ภาพ ตามลำดับที่ใส่มาเป็นช็อตต่อเนื่อง ห้ามข้ามช็อต ห้ามเปลี่ยนตัวละคร ตำแหน่งที่ล็อก และพร็อพสำคัญ${wardClip ? " ชุดให้ตามสภาพที่ระบุในแต่ละช็อต ห้ามคิดชุดใหม่หรือเสื้อเปิดหลัง" : " ห้ามเปลี่ยนชุดที่ล็อก"}`);
    out.push("");
    // OVERALL LOOK
    out.push(en ? "[OVERALL LOOK]" : "[ภาพรวมโทนภาพ]");
    const scn = settingText(ctx, en, false);
    const sound = clean(ctx.scene.sound) || (en ? "natural ambience of the scene, no dialogue, no music" : "เสียงบรรยากาศจริงของฉาก ไม่มีบทพูด ไม่มีเพลง");
    out.push(en
      ? `${/live[- ]action/i.test(ctx.style || "") ? "" : "Live-action short film; "}${clean(ctx.style) || "cinematic, natural color, shallow depth of field"}. Scene: ${scn || "as in the reference images"}. Sound: ${sound}.${customHeat(ctx) ? " Mood and lighting: " + customHeat(ctx) + "." : ""}`
      : `${/คนแสดงจริง/.test(ctx.style || "") ? "" : "ภาพคนแสดงจริง หนังสั้น "}${clean(ctx.style) || "โทนภาพยนตร์ สีธรรมชาติ ชัดตื้น"} ฉาก: ${scn || "ตามภาพอ้างอิง"} เสียง: ${sound}${customHeat(ctx) ? (en ? " Mood and lighting: " : " โทนและแสง: ") + customHeat(ctx) : ""}`);
    out.push("");
    // CHARACTER & SPATIAL CONTINUITY
    out.push(en ? "[CHARACTER AND SPATIAL CONTINUITY]" : "[ความต่อเนื่องตัวละครและพื้นที่]");
    allChars.forEach((id, i) => {
      const c = ctx.charById[id];
      const pos = D.POSITIONS[posOf(ctx, id)][en ? 1 : 0];
      const wrLock = clean(c.wardrobe);
      const desc = wardClip
        ? [clean(c.identity), wrLock ? (en ? "locked garments: " : "ชุดที่ล็อก: ") + wrLock : ""].filter(Boolean).join(en ? "; " : " ")
        : [clean(c.identity), wrLock ? (en ? "wearing " : "ชุด ") + wrLock : ""].filter(Boolean).join(en ? "; " : " ");
      const sheet = sheetNote(c, en);
      out.push(en ? `Character ${i + 1} ${c.name}: ${desc || "as in the reference images"}; always ${pos}.${wardClip ? " Clothing state is listed per shot; do not invent a new outfit." : ""}${sheet ? " " + sheet : ""}`
                  : `ตัวละคร ${i + 1} ${c.name}: ${desc || "ตามภาพอ้างอิง"} อยู่${pos}เสมอ${wardClip ? " สภาพชุดตามที่ระบุในแต่ละช็อต ห้ามคิดชุดใหม่" : ""}${sheet ? " " + sheet : ""}`);
    });
    if (!allChars.length) out.push(en ? "No characters appear in this clip." : "ไม่มีตัวละครในคลิปนี้");
    out.push(en ? (wardClip
      ? "Preserve faces, hair, positions, screen direction, proportions and scene layout throughout. Clothing follows each shot's wardrobe state. Keep the camera on the same side of the action line."
      : "Preserve faces, hair, wardrobe, positions, screen direction, proportions and scene layout throughout. Keep the camera on the same side of the action line.")
                : (wardClip
      ? "รักษาใบหน้า ผม ตำแหน่ง ทิศทางหน้าจอ สัดส่วน และผังฉากตลอดทั้งคลิป ชุดให้ตามสภาพที่ระบุในแต่ละช็อต กล้องอยู่ฝั่งเดียวของเส้น 180 องศาเสมอ"
      : "รักษาใบหน้า ผม ชุด ตำแหน่ง ทิศทางหน้าจอ สัดส่วน และผังฉากตลอดทั้งคลิป กล้องอยู่ฝั่งเดียวของเส้น 180 องศาเสมอ"));
    out.push("");
    // PROP STATE
    out.push(en ? "[PROP STATE CONTINUITY]" : "[ความต่อเนื่องสถานะพร็อพ]");
    if (props.length) {
      out.push(en ? `The entire video contains exactly ${props.length} key prop(s): ${props.map((p) => p.name).join(", ")}. Initial state: ${props.map((p) => clean(p.text) || p.name).join("; ")}.`
                  : `ทั้งคลิปมีพร็อพหลัก ${props.length} อย่าง: ${props.map((p) => p.name).join(", ")} สถานะเริ่มต้น: ${props.map((p) => clean(p.text) || p.name).join(" / ")}`);
      out.push(en ? "Preserve shape, count, visibility and physical behavior; never duplicate, remove, teleport or silently change ownership."
                  : "รักษารูปทรง จำนวน การมองเห็น และพฤติกรรมทางกายภาพ ห้ามเพิ่ม หาย วาร์ป หรือเปลี่ยนเจ้าของโดยไม่บอก");
    } else out.push(en ? "No key props. Do not add new props." : "ไม่มีพร็อพสำคัญ ห้ามเพิ่มพร็อพใหม่");
    out.push("");
    // TIMELINE
    out.push(en ? "[TWO-LEVEL TIMELINE AND REFERENCE MAPPING]" : "[ไทม์ไลน์สองระดับและการจับคู่ภาพอ้างอิง]");
    const microTh = { hold: "ตั้งเฟรม คงสถานะที่รับมาให้อ่านภาพได้", prep: "เตรียม: สายตา น้ำหนักตัว หรือมือเริ่มขยับ", settle: "คงท่าที่ทำเสร็จ ห้ามเริ่มแอ็กชันของช็อตถัดไปก่อน", final: "คงภาพนิ่งสุดท้ายให้ตัดต่อได้" };
    const microEn = { hold: "Hold the inherited state long enough to stay readable", prep: "Preparation: gaze, weight or hands begin to shift", settle: "Settle and hold the completed action; do not begin the next shot's action early", final: "Final hold for a clean edit point" };
    let prevEnd = null;
    clipShots.forEach((s, i) => {
      const p = plan.shots[i];
      const present = (s.chars || []).filter((id) => ctx.charById[id]);
      const camera = [L(D.SIZES, s.size, lang), L(D.ANGLES, s.angle, lang), L(D.LENSES, s.lens, lang), L(D.MOVES, s.move, lang)].join(en ? ", " : " ");
      const focusName = present.length ? ctx.charById[present[0]].name : "";
      out.push(en ? `Shot ${i + 1} | ${fmt(p.from)}-${fmt(p.to)} | Duration ${(p.units / 2).toFixed(1)}s | Reference image ${i + 1}`
                  : `ช็อต ${i + 1} | ${fmt(p.from)}-${fmt(p.to)} | ยาว ${(p.units / 2).toFixed(1)} วินาที | ภาพอ้างอิง ${i + 1}`);
      out.push(en ? `Shot and camera: ${camera}${focusName ? ", focus on " + focusName : ""}. Lighting: ${lightOf(s, lang, ctx)}.` : `มุมกล้อง: ${camera}${focusName ? " โฟกัสที่" + focusName : ""} แสง: ${lightOf(s, lang, ctx)}`);
      if (wardClip || wardOf(s) !== "full") {
        const wline = present.map((id) => { const c = ctx.charById[id]; const wr = wardrobeShort(c, s, lang); return wr ? (en ? c.name + ": " + wr : c.name + " " + wr) : ""; }).filter(Boolean).join(en ? "; " : " / ");
        if (wline) out.push(en ? `Clothing: ${wline}.` : `ชุด: ${wline}`);
      }
      const init = i === 0
        ? (en ? `${present.length ? present.map((id) => ctx.charById[id].name + " " + D.POSITIONS[posOf(ctx, id)][1]).join("; ") + "; " : ""}the shot's action has not started yet.`
              : `${present.length ? present.map((id) => ctx.charById[id].name + "อยู่" + D.POSITIONS[posOf(ctx, id)][0]).join(" ") + " " : ""}ยังไม่เริ่มแอ็กชันของช็อตนี้`)
        : (en ? `Exactly match shot ${i}'s locked end state: ${prevEnd}` : `ตรงกับสถานะล็อกท้ายช็อต ${i} พอดี: ${prevEnd}`);
      out.push(en ? `Initial state: ${init}` : `สถานะเริ่มต้น: ${init}`);
      out.push(en ? "In-shot micro-timeline:" : "ไมโครไทม์ไลน์ในช็อต:");
      const act = actionOf(s, lang, ctx);
      p.micro.forEach((m) => {
        const txt = m.kind === "core" ? (en ? `Core action: ${act}` : `แอ็กชันหลัก: ${act}`)
          : (m.kind === "hold" && i === 0 ? (en ? "Establish the frame with the visible starting state and subtle environment motion" : "ตั้งเฟรม เห็นสถานะเริ่มต้นชัด บรรยากาศขยับเล็กน้อย")
          : (en ? microEn : microTh)[m.kind]);
        out.push(`- ${fmt(m.from)}-${fmt(m.to)}: ${txt}`);
      });
      const end = stateText(s, ctx, lang, present);
      out.push(en ? `Locked end state: ${end}` : `สถานะล็อกท้ายช็อต: ${end}`);
      out.push("");
      prevEnd = end;
    });
    // ACTION ORDER
    out.push(en ? "[STRICT ACTION ORDER]" : "[ลำดับแอ็กชันที่ห้ามสลับ]");
    const orderLine = clipShots.map((s) => actionOf(s, lang, ctx)).join(" -> ");
    const orderNote = en ? "Do not merge, reorder, or omit steps. Each shot completes one clear action." : "ห้ามรวม เรียงใหม่ หรือข้ามขั้นตอน แต่ละช็อตทำแอ็กชันหลักแค่หนึ่งอย่าง";
    const negBudget = 360;
    if (out.join("\n").length + orderLine.length + orderNote.length + negBudget > H3_LIMIT) {
      out.push(en ? "Follow each shot's core action in the timeline, in shot order. Do not merge, reorder, or omit shots."
                  : "ทำแอ็กชันหลักของแต่ละช็อตตามลำดับในไทม์ไลน์ ห้ามรวม เรียงใหม่ หรือข้ามช็อต");
    } else {
      out.push(orderLine);
      out.push(orderNote);
    }
    out.push("");
    // NEGATIVE
    out.push(en ? "[NEGATIVE CONSTRAINTS]" : "[ข้อห้าม]");
    const abs = absent.map((id) => ctx.charById[id].name);
    out.push(en ? `No subtitles, watermarks, on-screen text, extra people, or extra props.${abs.length ? " " + joinNames(abs, "en") + " does not appear in this clip." : ""}`
                : `ไม่มีซับไตเติล ลายน้ำ ตัวอักษรบนภาพ คนนอก หรือพร็อพเกินจากที่ล็อกไว้${abs.length ? " ไม่มี" + joinNames(abs, "th") + "ในคลิปนี้" : ""}`);
    out.push(en ? (wardClip
      ? "Avoid identity drift, inventing new garments or an open-back shirt, position swaps, flicker, malformed fingers, extra limbs, prop teleportation, and abrupt cuts."
      : "Avoid identity drift, wardrobe changes, position swaps, flicker, malformed fingers, extra limbs, prop teleportation, and abrupt cuts.")
                : (wardClip
      ? "หลีกเลี่ยงใบหน้าเพี้ยน การคิดชุดใหม่หรือเสื้อเปิดหลัง ตำแหน่งสลับข้าง ภาพกระพริบ นิ้วผิดรูป แขนขาเกิน พร็อพวาร์ป และการตัดภาพกะทันหัน"
      : "หลีกเลี่ยงใบหน้าเพี้ยน ชุดเปลี่ยน ตำแหน่งสลับข้าง ภาพกระพริบ นิ้วผิดรูป แขนขาเกิน พร็อพวาร์ป และการตัดภาพกะทันหัน"));
    const text = out.join("\n");
    return { text, plan, length: text.length, over: text.length > H3_LIMIT };
  }

  /* coverage warnings for a shot list */
  function warnings(shots) {
    const W = shots.map(() => []);
    const big = new Set(["est", "wide"]);
    shots.forEach((s, i) => {
      if (i === 0 && !big.has(s.size)) W[i].push("ช็อตแรกควรเป็นไวด์เปิดฉาก ให้คนดูรู้ว่าอยู่ที่ไหน");
      const d = +s.dur;
      if (!s.insert && (d < 2 || d > 5)) W[i].push("ความยาวควรอยู่ 2–5 วินาที");
      if (i > 0 && !s.insert) {
        const p = shots[i - 1];
        const k = (x) => [x.size, x.angle, (x.chars || [])[0] || ""].join("|");
        if (k(s) === k(p)) W[i].push(`มุมซ้ำกับช็อต ${i} — เปลี่ยนขนาดภาพหรือมุมกล้อง`);
      }
      if (i > 1 && !s.insert && !shots[i - 1].insert && !shots[i - 2].insert) {
        const a = shots[i - 2], b = shots[i - 1];
        if (a.size === b.size && b.size === s.size) W[i].push("ขนาดภาพเดิม 3 ช็อตติด ภาพจะยืด");
        if (+a.dur === +b.dur && +b.dur === d) W[i].push("ความยาวเท่ากัน 3 ช็อตติด จังหวะจะแข็ง");
      }
    });
    return W;
  }

  const API = { seedream, seedreamRefs, refCandidates, grok, groupClips, allocate, fmt, h3, warnings, wardrobeOf, wardOf, H3_LIMIT, MAX_CLIP, MAX_REFS };
  (typeof window !== "undefined" ? window : globalThis).GMPrompts = API;
})();
