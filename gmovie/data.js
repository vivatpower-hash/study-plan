/* G-movie — built-in knowledge: vocab, scene coverage templates, story structures, demo project. */
(function () {
  "use strict";

  const SIZES = {
    est:   ["ไวด์เปิดฉาก", "wide establishing shot"],
    wide:  ["ไวด์", "wide shot"],
    full:  ["ฟูลช็อต", "full shot"],
    ms:    ["มีเดียม", "medium shot"],
    mcu:   ["มีเดียมโคลสอัพ", "medium close-up"],
    cu:    ["โคลสอัพ", "close-up"],
    ecu:   ["เอ็กซ์ตรีมโคลสอัพ", "extreme close-up"],
    two:   ["ทูช็อต", "two-shot"],
    three: ["ทรีช็อต", "three-shot"],
    ots:   ["โอทีเอส ข้ามไหล่", "over-the-shoulder shot"],
    ins:   ["อินเสิร์ต", "insert shot"],
    pov:   ["มุมมองตัวละคร POV", "POV shot"]
  };
  const ANGLES = {
    eye:   ["ระดับสายตา", "eye level"],
    low:   ["มุมต่ำ", "low angle"],
    high:  ["มุมสูง", "high angle"],
    over:  ["มุมสูงเล็กน้อย", "slightly high angle"],
    top:   ["มุมกดจากด้านบน", "top-down angle"],
    dutch: ["มุมเอียง", "dutch angle"]
  };
  const LENSES = {
    "24":  ["เลนส์ 24 มม. มุมกว้าง", "24mm wide lens look"],
    "35":  ["เลนส์ 35 มม.", "35mm lens look"],
    "50":  ["เลนส์ 50 มม.", "50mm lens look"],
    "85":  ["เลนส์ 85 มม. ชัดตื้น", "85mm lens look, shallow depth of field"],
    "100": ["เลนส์มาโคร 100 มม.", "100mm macro lens look"]
  };
  const MOVES = {
    static:  ["กล้องนิ่ง", "static locked-off camera"],
    pushin:  ["ดันกล้องเข้าช้า", "slow push-in"],
    pullout: ["ถอยกล้องออกช้า", "slow pull-out"],
    pan:     ["แพนตาม", "pan following the subject"],
    tilt:    ["ทิลต์ช้า", "slow tilt"],
    track:   ["แทร็กด้านข้าง", "lateral tracking shot"],
    follow:  ["ตามหลัง", "follow shot from behind"],
    lead:    ["ถอยนำหน้า", "leading dolly moving backward ahead of the subjects"],
    hand:    ["ถือกล้องสั่นเล็กน้อย", "handheld with slight shake"],
    orbit:   ["ออร์บิตช้า", "slow orbit"],
    crane:   ["เครนขึ้นช้า", "slow crane up"],
    rack:    ["ดึงโฟกัส", "rack focus"]
  };
  const LIGHTS = {
    key:     ["แสงหลักตามสไตล์ไบเบิล", "main light as in the style bible"],
    window:  ["แสงหน้าต่างนุ่มด้านข้าง", "soft window light from the side"],
    soft:    ["แสงนุ่มกระจายทั่ว", "soft even light"],
    golden:  ["แสงเย็นสีทอง", "warm golden hour light"],
    night:   ["กลางคืน ไฟถนนสีอุ่น", "night, warm practical street lights"],
    low:     ["แสงน้อย คอนทราสต์สูง เงาเข้ม", "low-key light, high contrast, deep shadows"],
    back:    ["แสงย้อนเป็นขอบ", "backlight with a soft rim"],
    morning: ["แสงเช้าเย็นสบาย", "cool soft morning light"]
  };
  const POSITIONS = {
    left:   ["ฝั่งซ้ายของเฟรม (มุมกล้องหลัก)", "on the left of frame (master angle)"],
    right:  ["ฝั่งขวาของเฟรม", "on the right of frame"],
    center: ["กลางเฟรม ด้านหลัง", "center of frame, in the background"]
  };
  const WARDS = {
    full:      ["ชุดครบ", "full locked outfit"],
    loosened:  ["ปลดกระดุม", "shirt unbuttoned, collar or tie loosened"],
    slipping:  ["เลื่อนจากไหล่", "shirt slipped off the shoulders, hanging at the elbows"],
    covered:   ["ผ้าคลุม ไม่สวมเสื้อ", "no shirt, a sheet or blanket covers to the waist or chest"]
  };

  // S(size, angle, lens, move, dur, roles, th, en, purpose, extra)
  function S(s, a, l, m, d, c, th, en, p, x) {
    return Object.assign({ s, a, l, m, d, c, th, en, p }, x || {});
  }


  function selectedLoveInserts(opts) {
    const o = opts || {};
    if (Array.isArray(o.inserts)) return LOVE_INSERTS.filter((x) => o.inserts.includes(x.id));
    return LOVE_INSERTS.filter((x) => (o.heat === "r" ? x.defR : x.defSoft));
  }
  function loveInsertShot(ins) {
    return S(ins.s, ins.a, ins.l, ins.m, ins.d, ins.c, ins.th, ins.en, ins.p, { light: ins.light, ward: ins.ward || "full", insert: true });
  }
  function interleaveLoveInserts(body, opts) {
    const picks = selectedLoveInserts(opts);
    const slots = {};
    picks.forEach((ins) => { (slots[ins.after] || (slots[ins.after] = [])).push(ins); });
    const out = [];
    body.forEach((shot, i) => {
      out.push(shot);
      (slots[i] || []).forEach((ins) => out.push(loveInsertShot(ins)));
    });
    Object.keys(slots).map(Number).filter((i) => i >= body.length).sort((a, b) => a - b)
      .forEach((i) => { (slots[i] || []).forEach((ins) => out.push(loveInsertShot(ins))); });
    return out;
  }
  /* Quick-cut inserts for the love template. after = 0-based index in the main (pre-morning) body. */
  const LOVE_INSERTS = [
    { id: "almost", label: "ริมฝีปากเฉียดกันแต่ยังไม่แตะ", defR: true, defSoft: false, after: 1,
      s: "cu", a: "eye", l: "85", m: "static", d: 1.5, c: "AB", light: "golden", ward: "loosened",
      th: "ภาพใกล้ชัดตื้น ริมฝีปาก{A}กับ{B}เฉียดกันแต่ยังไม่แตะ เห็นใบหน้าทั้งคู่ ตัดเร็ว",
      en: "close-up, shallow focus: {A} and {B}'s lips almost touch but do not meet; both faces visible; a quick cut",
      p: "แทรกตัดเร็ว · ริมฝีปากเฉียดกัน" },
    { id: "ankle", label: "จูบจากข้อเท้าถึงเข่า", defR: true, defSoft: false, after: 2,
      s: "cu", a: "low", l: "100", m: "tilt", d: 2, c: "AB", light: "golden", ward: "slipping",
      th: "ภาพใกล้ {B}จูบไล่จากข้อเท้าขึ้นถึงเข่าของ{A} เห็นขา{A}และใบหน้า{B} กล้องไม่สูงกว่าเข่า ตัดเร็ว",
      en: "close-up: {B} kisses along {A}'s leg from the ankle up to the knee; {A}'s leg and {B}'s face in frame; the camera stays at or below the knee; a quick cut",
      p: "แทรกตัดเร็ว · จูบจากข้อเท้าถึงเข่า" },
    { id: "shoulder", label: "จูบไหล่จากด้านหลัง", defR: false, defSoft: false, after: 2,
      s: "mcu", a: "over", l: "85", m: "static", d: 1.5, c: "AB", light: "back", ward: "slipping",
      th: "ภาพใกล้ {B}จูบไหล่{A}จากด้านหลัง เห็นไหล่กับข้างแก้ม{A} และใบหน้า{B}ด้านข้าง ตัดเร็ว",
      en: "close-up: {B} kisses {A}'s shoulder from behind; {A}'s shoulder and cheek and {B}'s face in profile; a quick cut",
      p: "แทรกตัดเร็ว · จูบไหล่จากด้านหลัง" },
    { id: "sweat", label: "เหงื่อไหลตามต้นคอ", defR: true, defSoft: false, after: 3,
      s: "ecu", a: "eye", l: "100", m: "tilt", d: 1.5, c: "A", light: "back", ward: "slipping",
      th: "ภาพใกล้ชัดตื้น เหงื่อไหลตามต้นคอ{A} เห็นข้างคอและใบหน้า{A}ด้านข้าง ตัดเร็ว",
      en: "extreme close-up, shallow focus: a bead of sweat runs down {A}'s nape; {A}'s neck and face in partial profile; a quick cut",
      p: "แทรกตัดเร็ว · เหงื่อตามต้นคอ" },
    { id: "stomach", label: "จูบหน้าท้อง ผ้าคลุมอก", defR: true, defSoft: false, after: 4,
      s: "cu", a: "eye", l: "85", m: "static", d: 2, c: "AB", light: "golden", ward: "covered",
      th: "ภาพใกล้ชัดตื้น {B}จูบหน้าท้อง{A} ผ้าปูขาวคลุมช่วงอก{A} ไม่เห็นหน้าอก เห็นลำตัวช่วงท้องและใบหน้า{B} ตัดเร็ว",
      en: "close-up, shallow focus: {B} kisses {A}'s stomach; a white sheet covers {A}'s chest; no breasts visible; {A}'s midriff and {B}'s face in frame; a quick cut",
      p: "แทรกตัดเร็ว · จูบหน้าท้อง" },
    { id: "ceiling", label: "มุมต่ำ แหงนมองเพดาน", defR: true, defSoft: false, after: 4,
      s: "mcu", a: "low", l: "35", m: "static", d: 2, c: "A", light: "back", ward: "covered",
      th: "มุมต่ำ เห็นเฉพาะใบหน้าและไหล่ของ{A} {A}แหงนมองเพดาน ตาปรือ หายใจแรง ผ้าคลุมถึงไหล่ ไม่เห็นช่วงอก ตัดเร็ว",
      en: "low angle, only {A}'s face and shoulders in frame; {A} looks up at the ceiling, eyes half-closed, breathing hard; a cloth covers to the shoulders; no chest visible; a quick cut",
      p: "แทรกตัดเร็ว · มุมต่ำแหงนเพดาน" },
    { id: "topkiss", label: "มุมสูง แผ่นหลังก้มจูบ", defR: true, defSoft: false, after: 4,
      s: "ms", a: "top", l: "35", m: "static", d: 2, c: "AB", light: "back", ward: "covered",
      th: "มุมสูงจากเพดาน เห็นแผ่นหลังเปลือยของ{B}ที่ก้มลงจูบ{A} ใบหน้า{A}เห็นบางส่วนใต้ไหล่{B} ผ้าปูขาวคลุมถึงเอว ไม่เห็นหน้าอกหรือส่วนล่าง ตัดเร็ว",
      en: "high angle from the ceiling: {B}'s bare back as {B} leans down to kiss {A}; {A}'s face is partly visible under {B}'s shoulder; a white sheet covers to the waist; no chest or lower body visible; a quick cut",
      p: "แทรกตัดเร็ว · มุมสูงจากเพดาน" },
    { id: "hair", label: "เงยหน้า ผมยุ่งปรกหน้า", defR: false, defSoft: false, after: 4,
      s: "cu", a: "high", l: "85", m: "static", d: 1.5, c: "A", light: "golden", ward: "covered",
      th: "ภาพใกล้ {A}เงยหน้า ผมยุ่งปรกหน้า เห็นใบหน้า{A} ตัดเร็ว",
      en: "close-up: {A} tilts their head back, messy hair across the face, {A}'s face visible; a quick cut",
      p: "แทรกตัดเร็ว · เงยหน้าผมยุ่ง" },
    { id: "pillow", label: "นิ้วประสานกดลงบนหมอน", defR: true, defSoft: false, after: 6,
      s: "ins", a: "over", l: "100", m: "static", d: 1.5, c: "AB", light: "golden", ward: "covered",
      th: "อินเสิร์ต นิ้วมือ{A}กับ{B}ประสานกันกดลงบนหมอน เห็นแต่มือ ไม่เห็นใบหน้า ตัดเร็ว",
      en: "insert: {A} and {B}'s fingers interlace and press into the pillow; hands only, no faces in frame; a quick cut",
      p: "แทรกตัดเร็ว · นิ้วประสานกดหมอน" },
    { id: "grip", label: "มือกำผ้าปูแน่น", defR: true, defSoft: false, after: 6,
      s: "ins", a: "eye", l: "100", m: "static", d: 1.5, c: "A", light: "golden", ward: "covered",
      th: "อินเสิร์ต มือ{A}กำผ้าปูแน่น เส้นเอ็นหลังมือตึง เห็นแต่มือ ไม่เห็นใบหน้า ตัดเร็ว",
      en: "insert: {A}'s hand grips the sheet tight, tendons tight across the back of the hand; hand only, no face in frame; a quick cut",
      p: "แทรกตัดเร็ว · มือกำผ้าปู" },
    { id: "blanket", label: "ผ้าห่มหลุดจากขอบเตียง", defR: false, defSoft: false, after: 7,
      s: "ins", a: "eye", l: "50", m: "static", d: 1.5, c: "", light: "soft", ward: "full",
      th: "อินเสิร์ต ผ้าห่มถูกดึงหลุดจากขอบเตียง ไม่มีคนในเฟรม ตัดเร็ว",
      en: "insert: a blanket is pulled off the edge of the bed; no one in frame; a quick cut",
      p: "แทรกตัดเร็ว · ผ้าห่มหลุดขอบเตียง" },
    { id: "lamp", label: "โคมไฟหัวเตียงไหว", defR: false, defSoft: false, after: 7,
      s: "ins", a: "eye", l: "50", m: "static", d: 1.5, c: "", light: "golden", ward: "full",
      th: "อินเสิร์ต โคมไฟหัวเตียงไหว แสงกะพริบ ไม่มีคนในเฟรม ตัดเร็ว",
      en: "insert: the bedside lamp sways, the light flickering; no one in frame; a quick cut",
      p: "แทรกตัดเร็ว · โคมไฟหัวเตียงไหว" },
    { id: "shadow", label: "เงาสองร่างบนผนัง", defR: false, defSoft: false, after: 7,
      s: "ms", a: "eye", l: "35", m: "static", d: 2, c: "", light: "back", ward: "covered",
      th: "ภาพเงาสองร่างบนผนังขยับเข้าหากัน เห็นแต่เงา ไม่เห็นใบหน้าหรือรายละเอียดร่างกาย ตัดเร็ว",
      en: "two shadows on the wall move closer together; shadows only, no faces or body detail; a quick cut",
      p: "แทรกตัดเร็ว · เงาสองร่างบนผนัง" }
  ];

  const SCENE_TEMPLATES = [
    {
      id: "dialogue", name: "คุยกัน 2 คน", roles: "AB",
      desc: "เปิดไวด์ ทูช็อต โอทีเอสสลับคู่ อินเสิร์ต ปฏิกิริยา",
      options: [{ key: "insert", label: "เพิ่มอินเสิร์ตมือ/พร็อพ", def: true }],
      build(o) {
        const out = [
          S("est","eye","35","static",4,"AB","{A}กับ{B}อยู่ใน{L} {A}ซ้าย {B}ขวา หันหน้าเข้าหากัน เห็นใบหน้าทั้งคู่","{A} and {B} face each other in {L}, {A} left, {B} right, faces visible","เปิดโลกและบอกตำแหน่ง"),
          S("two","eye","50","static",3,"AB","ทั้งคู่เริ่มคุยกัน","the two begin talking","ติดตัวละคร เริ่มบทสนทนา"),
          S("ots","eye","50","static",3,"BA","ข้ามไหล่{A} {A}หันหลังให้กล้องเล็กน้อย เห็นใบหน้า{B} พูด","over {A}'s shoulder, back to camera, {B}'s face visible, speaking","ฟังฝั่ง{B}"),
          S("ots","eye","50","static",3,"AB","ข้ามไหล่{B} {B}หันหลังให้กล้องเล็กน้อย เห็นใบหน้า{A} ฟังแล้วตอบ","over {B}'s shoulder, back to camera, {A}'s face visible, answering","{A}ตอบ")
        ];
        if (o.insert) out.push(S("ins","over","85","static",2,"A","มือ{A}ขยับบนโต๊ะช้าๆ","{A}'s hand moves slowly on the table","รายละเอียดอารมณ์"));
        if (o.third) {
          out.push(
            S("wide","eye","35","pan",4,"C","ประตูเปิด {C}เดินเข้ามา","the door opens and {C} walks in","คนที่สามเข้า เรื่องขยับ",{beat:"คนที่สามเข้ามา"}),
            S("cu","eye","85","static",3,"A","{A}เงยหน้ามองไปทางประตู","{A} looks up toward the door","ปฏิกิริยา{A}"),
            S("three","eye","35","static",4,"ABC","{C}หยุดยืนใกล้โต๊ะ ทั้งสามมองกัน","{C} stops near the table; the three look at each other","จัดตำแหน่งใหม่ทั้งสามคน"),
            S("cu","eye","85","static",3,"B","{B}หันไปทาง{C} สีหน้าเปลี่ยน","{B} turns toward {C}, expression shifting","จบจังหวะด้วยปฏิกิริยา{B}")
          );
        } else {
          out.push(
            S("cu","eye","85","pushin",3,"B","{B}นิ่งไปครู่หนึ่ง สายตาเปลี่ยน","{B} goes still for a moment, eyes changing","จุดเปลี่ยนอารมณ์"),
            S("cu","eye","85","static",2.5,"A","{A}เห็นแล้วยิ้มบาง","{A} notices and smiles faintly","ปฏิกิริยา"),
            S("two","eye","50","pullout",4,"AB","ทั้งคู่เงียบไปด้วยกัน","the two fall quiet together","ปิดจังหวะ")
          );
        }
        return out;
      }
    },
    { id: "dialogue3", alias: "dialogue", name: "คุยกัน + คนที่สามเดินเข้ามา", roles: "ABC", forced: { third: true },
      desc: "คุยกัน 2 คน แล้วคนที่สามเข้ามา แยกคลิป H3 ตอนคนที่สามเข้า" },
    {
      id: "romance", name: "จังหวะโรแมนติก", roles: "AB",
      desc: "เจอกัน สบตา ขยับเข้าใกล้ เกือบจูบโดนขัด จูบ (ไม่โจ่งแจ้ง) เช้าวันต่อมา",
      options: [
        { key: "meet", label: "เจอกัน", def: true }, { key: "eyes", label: "สบตา", def: true },
        { key: "close", label: "ขยับเข้าใกล้", def: true }, { key: "near", label: "เกือบจูบโดนขัด", def: true },
        { key: "kiss", label: "จูบ (ตัดหลบ)", def: true }, { key: "morning", label: "เช้าวันต่อมา", def: true }
      ],
      build(o) {
        const out = [];
        if (o.meet) out.push(
          S("est","eye","35","static",4,"AB","{A}กับ{B}อยู่คนละมุมของ{L} {A}ซ้าย {B}ขวา หันหน้าเข้าหากันจากระยะไกล เห็นใบหน้าทั้งคู่","{A} and {B} at opposite sides of {L}, {A} on the left, {B} on the right, facing each other from a distance, both faces visible to camera","เปิดโลก",{beat:"เจอกัน"}),
          S("ms","eye","50","track",3,"A","{A}เดินเข้ามาแล้วเห็น{B}","{A} walks in and notices {B}","พบกัน"));
        if (o.eyes) out.push(
          S("cu","eye","85","static",2.5,"B","{B}เงยหน้าสบตา{A}","{B} looks up and meets {A}'s eyes","สบตา",{beat:"สบตา"}),
          S("cu","eye","85","static",2.5,"A","{A}สบตากลับ ยิ้มเล็กน้อย","{A} holds the gaze and smiles slightly","ตอบรับ"));
        if (o.close) out.push(
          S("two","eye","50","pushin",4,"AB","{A}ขยับเข้าใกล้{B}ทีละนิด","{A} edges closer to {B}","ระยะห่างลดลง",{beat:"ขยับเข้าใกล้"}),
          S("ins","over","85","static",2,"AB","มือทั้งคู่วางใกล้กันบนโต๊ะ","their hands rest close together on the table","รายละเอียดความใกล้ชิด"));
        if (o.near) out.push(
          S("mcu","eye","85","static",3,"AB","{A}กับ{B}โน้มเข้าหากันช้าๆ","{A} and {B} slowly lean toward each other","ลุ้น",{beat:"เกือบจูบโดนขัด"}),
          S("ins","eye","50","static",2,"","โทรศัพท์บนโต๊ะสว่างขึ้นและสั่น","a phone on the table lights up and buzzes","ตัวขัดจังหวะ"),
          S("two","eye","50","static",3,"AB","ทั้งคู่ถอยออก หัวเราะเขิน","they pull back and laugh shyly","คลายความตึง"));
        if (o.kiss) out.push(
          S("ms","eye","85","orbit",4,"AB","ทั้งคู่โน้มเข้าหากัน กล้องค่อยๆ หลบไปที่เงาบนผนัง","they lean in; the camera drifts away to their shadows on the wall","จูบแบบตัดหลบ",{beat:"จูบ",light:"back"}),
          S("wide","eye","35","pullout",4,"AB","ภาพไกล เงาสองคนหันหน้าเข้าหากันข้างหน้าต่าง เห็นโปรไฟล์ใบหน้าทั้งคู่","wide view, two silhouettes by the window facing each other in profile, both profiles visible","ปิดจังหวะแบบนัย",{light:"back"}));
        if (o.morning) out.push(
          S("est","eye","35","static",3,"","แสงเช้าส่องเข้ามา ถ้วยกาแฟสองใบบนโต๊ะ","morning light falls in; two coffee cups on the table","เวลาผ่านไป",{beat:"เช้าวันต่อมา",light:"morning"}),
          S("ms","eye","50","static",3,"B","{B}ยืนข้างหน้าต่าง ยิ้มกับตัวเอง","{B} stands by the window, smiling to herself","ผลของคืนนั้น",{light:"morning"}),
          S("cu","eye","85","static",2.5,"A","{A}มองเธอจากประตู","{A} watches her from the doorway","ปิดเรื่องด้วยสายตา",{light:"morning"}));
        return out;
      }
    },
    {
      id: "love", name: "เลิฟซีน", roles: "AB",
      desc: "ฉากรักแบบหนังกระแสหลัก แสงอุ่นชัดตื้น ไม่โจ่งแจ้ง",
      options: [
        { key: "heat", label: "โทน", def: "soft", customKey: "heatCustom", customLabel: "โทนที่พิมพ์เอง", customPlaceholder: "เช่น เหงา แสงนีออนเย็น", choices: [
          { v: "soft", label: "ละมุน" }, { v: "r", label: "เร่าร้อน (เรต R)" }, { v: "custom", label: "อื่น ๆ (พิมพ์เอง)" }
        ]},
        { key: "place", label: "สถานที่", def: "bedroom", customKey: "placeCustom", customLabel: "สถานที่ที่พิมพ์เอง", customPlaceholder: "เช่น ดาดฟ้าคอนโด", choices: [
          { v: "bedroom", label: "ห้องนอน" }, { v: "hotel", label: "ห้องพักโรงแรม" }, { v: "rain", label: "ริมหน้าต่างฝนตก" },
          { v: "bath", label: "ห้องน้ำ/อ่างอาบน้ำ" }, { v: "sofa", label: "โซฟาห้องนั่งเล่น" }, { v: "car", label: "ในรถ" }, { v: "cabin", label: "กระท่อมริมทะเล" },
          { v: "custom", label: "อื่น ๆ (พิมพ์เอง)" }
        ]},
        { key: "morning", label: "มีฉากเช้าวันรุ่งขึ้น", def: true }
      ],
      build(o) {
        const packs = {
          bedroom: { in:"ในห้องนอน", inEn:"in the bedroom", room:"ห้องนอนแสงอุ่นต่ำ", roomEn:"a bedroom in warm low light", cut:"ผ้าม่านพลิ้วตามลมเบาๆ", cutEn:"the curtain stirs in a soft breeze", sil:"หน้าต่างห้องนอน", silEn:"the bedroom window", morn:"แสงเช้าลอดม่านเข้ามาในห้องนอน", mornEn:"soft morning light filters through the bedroom curtains" },
          hotel: { in:"ในห้องพักโรงแรม", inEn:"in the hotel room", room:"ห้องพักโรงแรมแสงโคมอุ่น", roomEn:"a hotel room lit by warm lamps", cut:"เปลวเทียนหรือโคมข้างเตียงสั่นเล็กน้อย", cutEn:"a bedside lamp or candle flame flickers gently", sil:"หน้าต่างห้องพักกับไฟเมืองด้านนอก", silEn:"the hotel window and the city lights beyond", morn:"แสงเช้าลอดม่านเข้ามาในห้องพักโรงแรม", mornEn:"soft morning light filters through the hotel curtains" },
          rain: { in:"ริมหน้าต่างฝนตก", inEn:"by the rainy window", room:"ห้องแสงอุ่น ริมหน้าต่างที่ฝนตกกระทบกระจก", roomEn:"a warmly lit room by a window with rain on the glass", cut:"ฝนเม็ดละเอียดไหลลงกระจกหน้าต่าง", cutEn:"fine rain streaks down the window glass", sil:"หน้าต่างที่มีฝนไหล", silEn:"a rain-streaked window", morn:"แสงเช้าหลังฝน หยดน้ำยังค้างบนกระจก", mornEn:"morning light after the rain, droplets still on the glass" },
          bath: { in:"ในห้องน้ำ", inEn:"in the bathroom", room:"ห้องน้ำแสงอุ่น มีอ่างอาบน้ำ", roomEn:"a warmly lit bathroom with a bathtub", cut:"ไอน้ำเกาะกระจก ผิวน้ำในอ่างสั่นเบาๆ", cutEn:"steam on the glass, the bathwater rippling softly", sil:"กระจกหรือหน้าต่างฝ้าห้องน้ำ", silEn:"the bathroom's frosted window or mirror", morn:"แสงเช้าส่องเข้ามาในห้องน้ำ ไอน้ำจางแล้ว", mornEn:"morning light in the bathroom after the steam has thinned" },
          sofa: { in:"บนโซฟาในห้องนั่งเล่น", inEn:"on the sofa in the living room", room:"ห้องนั่งเล่นแสงโคมอุ่น มีโซฟา", roomEn:"a living room with a sofa, lit by warm lamps", cut:"ผ้าห่มบนโซฟาหรือแสงโคมตั้งพื้น", cutEn:"a throw on the sofa, or a floor lamp glowing", sil:"หน้าต่างห้องนั่งเล่น", silEn:"the living-room window", morn:"แสงเช้าลอดม่านเข้ามาในห้องนั่งเล่น", mornEn:"morning light filters through the curtains into the living room" },
          car: { in:"ในรถ", inEn:"inside the car", room:"ภายในรถ แสงโคมไฟถนนตัดเข้ามา", roomEn:"inside a car, streetlights cutting in", cut:"แสงไฟรถหรือฝนผ่านกระจกหน้า", cutEn:"passing lights or rain on the windshield", sil:"กระจกรถกับแสงข้างนอก", silEn:"the car windows against the lights outside", morn:"แสงเช้าลอดเข้ามาในรถ", mornEn:"morning light spilling into the car" },
          cabin: { in:"ในกระท่อมริมทะเล", inEn:"in the cabin by the sea", room:"กระท่อมไม้ริมทะเล แสงอุ่น", roomEn:"a wooden cabin by the sea, in warm light", cut:"ม่านโปร่งพลิ้วข้างหน้าต่างกระท่อม", cutEn:"a sheer curtain stirring at the cabin window", sil:"หน้าต่างกระท่อมกับทะเลด้านนอก", silEn:"the cabin window with the sea beyond", morn:"แสงเช้าทะเลลอดเข้ามาในกระท่อม", mornEn:"morning sea light filters into the cabin" }
        };
        let pl = packs[o.place] || packs.bedroom;
        if (o.place === "custom") {
          const t = String(o.placeCustom == null ? "" : o.placeCustom).trim() || "สถานที่ที่พิมพ์เอง";
          pl = { in: t, inEn: t, room: t, roomEn: t, cut: t, cutEn: t, sil: t, silEn: t, morn: t, mornEn: t };
        }
        const r = o.heat === "r";
        const body = r ? [
          S("est","eye","35","pushin",4,"AB",
            "ไวด์"+pl.room+" แสงอุ่นต่ำ {A}กับ{B}ยืนหันหน้าเข้าหากันกลางห้อง {A}ซ้าย {B}ขวา ห่างกันครึ่งก้าว สบตากัน เห็นใบหน้าทั้งคู่ แสงขอบที่ไหล่ กล้องดันเข้าช้า",
            "wide of "+pl.roomEn+"; {A} and {B} stand facing each other in the middle of the room, {A} on the left, {B} on the right, half a step apart, holding eye contact, both faces visible to camera, rim light on their shoulders; slow push-in",
            "เปิดโลก บรรยากาศแสงอุ่น",{light:"golden",ward:"full"}),
          S("two","eye","50","pushin",3,"AB",
            "ทูช็อต {A}ซ้าย {B}ขวา หันหน้าเข้าหากันชิดกัน เห็นใบหน้าทั้งคู่ แสงอุ่นชัดตื้น",
            "a tight two-shot, {A} on the left and {B} on the right, facing each other close, both faces visible to camera, warm light, shallow focus",
            "ทูช็อตระยะชิด",{light:"golden",ward:"loosened"}),
          S("ecu","eye","100","static",3,"A",
            "อีซียูผิวข้างคอหรือหัวไหล่ด้านข้างของ{A} {A}หันหน้าไปด้านข้าง เห็นข้างแก้มหรือโปรไฟล์{A} เหงื่อวาวในแสงชัดตื้น",
            "extreme close-up of skin on the side of {A}'s neck or shoulder; {A} is turned to the side, {A}'s cheek or profile visible to camera, a sweat sheen in shallow light",
            "เนื้อผิวใกล้ๆ",{light:"soft",ward:"slipping"}),
          S("mcu","eye","85","pushin",4,"AB",
            "โคลส {A}เป็นโปรไฟล์หรือหันหน้าเข้ากล้อง เห็นใบหน้า{A} {B}อยู่ใกล้จูบที่คอ{A} เห็นใบหน้า{B} ลมหายใจหนัก แสงอุ่นตกบนผิวที่วาว ชัดตื้น",
            "medium close-up: {A} in profile or facing camera, {A}'s face visible; {B} close, kissing {A}'s neck, {B}'s face also visible; heavier breath, warm light on a sweat-sheen, shallow focus",
            "ลมหายใจและจูบที่คอ",{light:"golden",ward:"slipping"}),
          S("ms","over","85","tilt",4,"A",
            "ทิลต์ช้าตามแผ่นหลังเปลือยทั้งแผ่นของ{A} ซึ่งหันหลังให้กล้อง จากต้นคอลงถึงกลางหลัง แสงย้อนเป็นขอบบาง เหงื่อวาว กล้องไม่ต่ำกว่าราวเอว เห็นใบหน้า{A} เป็นโปรไฟล์บางส่วนจากทับไหล่",
            "a slow tilt down {A}'s fully bare back; {A} faces away from camera, from the nape to mid-back, a thin rim of backlight on a sweat sheen; the frame stays above the waist; {A}'s face is seen in partial profile over the shoulder",
            "ทิลต์ช้าตามแผ่นหลัง",{light:"back",ward:"covered"}),
          S("cu","eye","85","pushin",3,"AB",
            "ทั้งคู่หันหน้าเข้าหากัน จูบช้า มุมโปรไฟล์ เห็นใบหน้าทั้งคู่จากด้านข้าง ชัดตื้นมาก แสงย้อนวาวบนเหงื่อที่ผิว",
            "they face each other and kiss slowly, seen in profile, both faces visible from the side, very shallow depth of field, backlight catching sweat on the skin",
            "จูบช้าชัดตื้น",{light:"back",ward:"covered"}),
          S("mcu","eye","50","orbit",5,"AB",
            "ทั้งคู่หันหน้าเข้าหากัน นอนชิดติดกันใต้ผ้าขาวที่คลุมลำตัวทั้งผืน เห็นใบหน้าทั้งคู่ แสงวาบตามรูปใต้ผ้า กล้องออร์บิตช้า ผ้าไม่เลื่อนออก",
            "they lie facing each other, pressed close under a white sheet that covers them completely, both faces visible to camera; light models the forms beneath the cloth as the camera slowly orbits; the sheet never slips",
            "ชิดกันใต้ผ้า กล้องวนช้า",{light:"back",ward:"covered"}),
          S("ins","over","100","static",3,"AB",
            "อินเสิร์ต นิ้วกำผ้าปูแน่น เส้นเอ็นหลังมือตึงในแสงข้างเตียง",
            "insert: fingers gripping the sheets tight, tendons tight across the hand in the bedside light",
            "มือกำผ้าปู",{light:"golden",ward:"covered"}),
          S("wide","eye","35","pullout",4,"AB",
            "ภาพเงาทาบแสงย้อนที่"+pl.sil+" ทั้งคู่หันหน้าเข้าหากัน เห็นโปรไฟล์ใบหน้าทั้งคู่ ชิดกันใต้ผ้า กล้องถอยช้าแล้วค้าง ไม่เห็นรายละเอียดร่างกาย",
            "backlit silhouettes against "+pl.silEn+", facing each other in profile, both profiles visible, close together under the sheet; the camera pulls out slowly and holds, with no anatomical detail",
            "เงาทาบแสงย้อน ตัดก่อนจุดสูงสุด",{beat:"ตัดหลบ",light:"back",ward:"covered"}),
          S("two","eye","50","static",5,"AB",
            "อาฟเตอร์โกลว์ แสงอุ่นนิ่ง ทั้งคู่หันหน้าเข้าหากัน ยังชิดกันใต้ผ้า เห็นใบหน้าทั้งคู่ ลมหายใจค่อยช้าลง เหงื่อวาวบนผิว นิ้วมือประสานหลวมๆ กล้องค้างแล้วจางช้า",
            "afterglow: still warm quiet light, they face each other, still close under the sheet, both faces visible, breath slowing, a sweat sheen on the skin, fingers loosely intertwined; the camera holds, then fades slowly",
            "อาฟเตอร์โกลว์",{light:"soft",ward:"covered"})
        ] : [
          S("est","eye","35","pushin",4,"AB",
            "ไวด์"+pl.room+" แสงอุ่นต่ำ {A}กับ{B}ยืนหันหน้าเข้าหากันกลางห้อง {A}ซ้าย {B}ขวา ห่างกันครึ่งก้าว สบตากัน เห็นใบหน้าทั้งคู่ กล้องดันเข้าช้า",
            "wide of "+pl.roomEn+"; {A} and {B} stand facing each other in the middle of the room, {A} on the left, {B} on the right, half a step apart, holding eye contact, both faces visible to camera; slow push-in",
            "เปิดโลก บรรยากาศแสงอุ่น",{light:"golden"}),
          S("two","eye","50","pushin",5,"AB",
            "ทูช็อต {A}ซ้าย {B}ขวา หันหน้าเข้าหากันในระยะใกล้ เห็นใบหน้าทั้งคู่ แสงอุ่นตกที่ข้างหน้า",
            "a medium two-shot, {A} on the left and {B} on the right, facing each other in warm light, both faces visible to camera",
            "ทูช็อตระยะใกล้",{light:"golden"}),
          S("cu","eye","85","static",3,"A",
            "โคลสอัพใบหน้า{A} หันหน้าเข้ากล้อง สบตา{B} ช้าๆ เห็นใบหน้า{A}",
            "close-up of {A}'s face toward camera, slowly meeting {B}'s eyes, {A}'s face visible",
            "สบตา",{light:"soft"}),
          S("ecu","eye","85","pushin",4,"B",
            "โคลสอัพใกล้ใบหน้า{B} หันหน้าเข้ากล้องหรือเป็นโปรไฟล์ เห็นใบหน้า{B} ลมหายใจแผ่ว ชัดตื้น",
            "extreme close-up of {B}'s face toward camera or in profile, {B}'s face visible, soft breath, shallow depth of field",
            "ความใกล้ระดับลมหายใจ",{light:"golden"}),
          S("ins","over","100","tilt",3,"AB",
            "อินเสิร์ต {B}หันหน้าเข้ากล้องหรือเป็นโปรไฟล์ เห็นใบหน้า{B} มือ{A}แตะแก้มหรือข้างคอ{B}ช้าๆ",
            "insert: {B} faces camera or is in profile, {B}'s face visible; {A}'s hand slowly touches {B}'s cheek or the side of the neck",
            "รายละเอียดสัมผัส",{light:"golden"}),
          S("cu","eye","85","pushin",5,"AB",
            "ทั้งคู่หันหน้าเข้าหากัน จูบช้า มุมโปรไฟล์ เห็นใบหน้าทั้งคู่จากด้านข้าง ชัดตื้น แสงย้อนขอบผม",
            "they face each other and kiss slowly, seen in profile, both faces visible from the side, shallow depth of field, backlight rimming the hair",
            "จูบช้าชัดตื้น",{beat:"จูบ",light:"back",ward:"loosened"}),
          S("mcu","eye","50","orbit",4,"AB",
            "ทั้งคู่หันหน้าเข้าหากัน จูบลึกขึ้นเล็กน้อย เห็นใบหน้าทั้งคู่ กล้องออร์บิตช้าล้อม ระยะชัดตื้น",
            "they face each other as the kiss deepens slightly, both faces visible; the camera slowly dollies around them, shallow focus",
            "จูบลึกขึ้น กล้องวนช้า",{light:"back",ward:"loosened"}),
          S("ins","over","100","static",3,"AB",
            "อินเสิร์ต นิ้วมือทั้งคู่ประสานกันช้าๆ",
            "insert: their hands slowly intertwine",
            "มือประสาน",{light:"golden",ward:"loosened"}),
          S("ecu","eye","85","static",4,"",
            pl.cut+" ไม่เห็นตัวคนในเฟรม",
            pl.cutEn+", with no one in frame",
            "ตัดหลบ",{beat:"ตัดหลบ",light:"window"}),
          S("wide","eye","35","pullout",5,"AB",
            "ภาพเงาทาบแสงย้อนที่"+pl.sil+" ทั้งคู่หันหน้าเข้าหากัน เห็นโปรไฟล์ใบหน้าทั้งคู่ กล้องถอยช้าแล้วค้างก่อนจาง ไม่เห็นรายละเอียดร่างกาย",
            "backlit silhouettes against "+pl.silEn+", facing each other in profile, both profiles visible; the camera pulls out slowly and holds before a fade, with no anatomical detail",
            "เงาทาบแสงย้อน ตัดก่อนจุดสูงสุด",{light:"back",ward:"loosened"})
        ];
        const out = interleaveLoveInserts(body, o);
        if (o.morning) out.push(
          S("est","eye","35","tilt",4,"",
            pl.morn+(r ? " ผ้าปูที่นอนยังยุ่ง แสงเช้าอ่อนผ่านม่าน" : " แสงนุ่มผ่านผ้าม่าน"),
            pl.mornEn+(r ? ", the sheets still rumpled, soft morning light through the curtains" : ", soft light through the curtains"),
            "เวลาผ่านไป แสงเช้า",{beat:"เช้าวันรุ่งขึ้น",light:"morning",ward:"full"}),
          S("two","eye","50","pushin",5,"AB",
            r ? "{A}กับ{B}นอนหันหน้าเข้าหากัน ยิ้ม เห็นใบหน้าทั้งคู่ ห่อด้วยผ้าห่ม ไหล่ด้านข้างโผล่เล็กน้อย ผ้าคลุมลำตัวตลอด"
              : "{A}กับ{B}นอนหันหน้าเข้าหากัน ยิ้ม เห็นใบหน้าทั้งคู่ ห่อด้วยผ้าห่ม แสงเช้าอ่อน",
            r ? "{A} and {B} lie facing each other, smiling, both faces visible, wrapped in a blanket, a hint of bare shoulder at the side, the cloth covering them throughout"
              : "{A} and {B} lie facing each other, smiling, both faces visible, wrapped in a blanket, in soft morning light",
            "เช้าวันรุ่งขึ้น ทั้งคู่อยู่ด้วยกัน",{light:"morning",ward:"covered"})
        );
        out.forEach((x) => {
          const th = x.th || "", en = x.en || "";
          const marks = [pl.room, pl.in, pl.cut, pl.sil, pl.morn].filter(Boolean);
          const marksEn = [pl.roomEn, pl.inEn, pl.cutEn, pl.silEn, pl.mornEn].filter(Boolean);
          if (pl.in && !marks.some((m) => th.includes(m))) x.th = th + " " + pl.in;
          if (pl.inEn && !marksEn.some((m) => en.includes(m))) x.en = en + " " + pl.inEn;
        });
        return out;
      }
    },
    {
      id: "fight", name: "ต่อสู้", roles: "AB",
      desc: "เผชิญหน้า ตั้งท่า ปะทะ อินเสิร์ต ผลลัพธ์ ไม่มีเลือดโหด",
      build() { return [
        S("est","eye","24","static",4,"AB","{A}กับ{B}ยืนเผชิญหน้ากันใน{L} {A}ซ้าย {B}ขวา","{A} and {B} face off in {L}, {A} on the left, {B} on the right","เปิดพื้นที่และฝั่ง"),
        S("mcu","low","50","pushin",2.5,"A","{A}กำหมัด ตั้งท่า","{A} clenches a fist and takes a stance","ความพร้อมฝั่ง{A}"),
        S("mcu","low","50","pushin",2.5,"B","{B}ขยับเท้า ตั้งท่า","{B} shifts footing and takes a stance","ความพร้อมฝั่ง{B}"),
        S("ots","eye","35","hand",3,"AB","ข้ามไหล่{B} {B}หันหลังให้กล้องเล็กน้อย เห็นใบหน้า{A} พุ่งเข้ามาเหวี่ยงหมัด","over {B}'s shoulder; {B}'s back is toward camera, {A}'s face is visible to camera as {A} rushes in and swings","ปะทะครั้งแรก",{beat:"ปะทะ"}),
        S("ins","eye","50","static",2,"B","แขน{B}ยกกันหมัดได้ทัน","{B}'s forearm blocks the punch just in time","จังหวะตัดบนแอ็กชัน"),
        S("wide","eye","24","hand",4,"AB","ทั้งสองแลกหมัดกันต่อเนื่อง","the two trade blows","ความดุเดือด"),
        S("cu","eye","85","static",2,"A","{A}เสียหลัก ถอยไปชนโต๊ะ","{A} loses balance and stumbles back into a table","พลิกเกม"),
        S("ms","low","35","static",3,"B","{B}ยืนหอบ มองลงมา","{B} stands breathing hard, looking down","ผู้ได้เปรียบ",{beat:"ผลลัพธ์"}),
        S("wide","high","35","crane",4,"AB","ภาพมุมสูง ทั้งคู่แยกออกจากกัน หยุดหอบ","high wide view, they separate and catch their breath","ปิดฉากต่อสู้")
      ]; }
    },
    {
      id: "chase", name: "ไล่ล่า", roles: "AB",
      desc: "รักษาทิศทางหน้าจอ ซ้ายไปขวา ตลอดฉาก",
      build() { return [
        S("est","eye","24","static",3,"A","{A}วิ่งเข้าเฟรมจากซ้ายไปขวาใน{L}","{A} runs into frame from left to right in {L}","เปิดการหนีและทิศทาง"),
        S("ms","eye","35","track",3,"A","{A}วิ่งต่อ ซ้ายไปขวา หันมองข้างหลัง","{A} keeps running left to right, glancing back","ความกลัว"),
        S("wide","eye","35","static",3,"B","{B}วิ่งตามมาจากซ้ายไปขวา ทิศเดียวกัน","{B} chases from left to right, same direction","ผู้ไล่ตาม"),
        S("ins","low","35","static",2,"A","เท้า{A}กระโดดข้ามแอ่งน้ำ","{A}'s feet leap over a puddle","ตัดบนแอ็กชัน"),
        S("mcu","eye","50","hand",2.5,"A","{A}หอบ มองหาทางหนี","{A} pants, searching for a way out","ความกดดัน",{beat:"จนมุม"}),
        S("pov","eye","24","hand",2.5,"A","มุมมอง{A} เห็นทางแยกข้างหน้า","{A}'s point of view: a fork ahead","ทางเลือก"),
        S("ms","eye","35","follow",3,"B","{B}ไล่ตามใกล้เข้ามา","{B} closes the gap","ความตึงขึ้น"),
        S("wide","high","24","static",4,"AB","ภาพมุมสูง {A}เลี้ยวเข้าซอย {B}หยุดหาไม่เจอ","high wide view: {A} turns into an alley, {B} stops and loses track","ผลการไล่ล่า")
      ]; }
    },
    {
      id: "suspense", name: "ลุ้นระทึก/สยองเผย", roles: "A",
      desc: "เงียบ ได้ยินเสียง POV ดันเข้า หลอกให้โล่ง แล้วเผย",
      build() { return [
        S("est","eye","24","static",4,"A","{A}อยู่คนเดียวใน{L} เงียบสงัด","{A} alone in {L}, dead quiet","สร้างความเงียบ",{light:"low"}),
        S("ms","eye","50","static",3,"A","{A}ได้ยินเสียง หยุดนิ่ง แล้วหันไป","{A} hears a sound, freezes, then turns","ชนวน",{light:"low"}),
        S("pov","eye","24","pushin",4,"A","มุมมอง{A} ทางเดินมืด","{A}'s point of view: a dark corridor","ดึงคนดูเข้าไป",{light:"low"}),
        S("ecu","eye","100","static",2,"A","ดวงตา{A}กลอกไปมา","{A}'s eyes dart around","ความกลัว",{light:"low"}),
        S("ins","eye","50","static",2.5,"","ลูกบิดประตูหมุนเองช้าๆ","a door handle slowly turns by itself","สิ่งผิดปกติ",{light:"low",beat:"สัญญาณ"}),
        S("wide","eye","35","static",3,"A","{A}เปิดประตู ข้างในว่างเปล่า","{A} opens the door; the room is empty","หลอกให้โล่ง",{light:"low"}),
        S("cu","eye","85","static",2.5,"A","{A}ถอนหายใจโล่งอก","{A} exhales in relief","พักลมหายใจ",{light:"low"}),
        S("ots","eye","35","rack",3,"A","ข้ามไหล่{A} {A}หันหลังให้กล้องเล็กน้อย เห็นข้างแก้ม{A} มีเงาร่างหนึ่งยืนนิ่งอยู่ไกลในเฟรม","over {A}'s shoulder; {A}'s back is toward camera, {A}'s cheek visible, a still figure stands far in the frame","เผย",{light:"low",beat:"เผย"})
      ]; }
    },
    {
      id: "walk", name: "เดินคุยกัน", roles: "AB",
      desc: "แทร็กตาม ถอยนำหน้า โปรไฟล์สลับ หยุดเดินที่ประโยคสำคัญ",
      build() { return [
        S("est","eye","24","track",4,"AB","{A}กับ{B}เดินคู่กันมาตาม{L} {A}ซ้าย {B}ขวา หันหน้ามาทางกล้องเล็กน้อย เห็นใบหน้าทั้งคู่","{A} and {B} walk side by side through {L}, {A} on the left, {B} on the right, slightly toward camera, both faces visible","เปิดเส้นทาง"),
        S("two","eye","35","lead",4,"AB","ทั้งคู่เดินคุยกัน","the two walk and talk","บทสนทนาเดินหน้า"),
        S("ms","eye","50","track",3,"A","{A}พูด สายตามองทาง","{A} talks, eyes on the path","ฝั่ง{A}"),
        S("ms","eye","50","track",3,"B","{B}ฟังแล้วหันมาตอบ","{B} listens, then turns to answer","ฝั่ง{B}"),
        S("ins","low","35","track",2,"AB","เท้าทั้งคู่ก้าวพร้อมกัน แล้ว{B}ชะลอ","their feet step in sync, then {B} slows","ตัดบนแอ็กชัน",{beat:"หยุดเดิน"}),
        S("two","eye","35","static",3,"AB","ทั้งคู่หยุดเดิน หันหน้าเข้าหากัน","they stop and turn to face each other","เปลี่ยนจังหวะ"),
        S("cu","eye","85","pushin",3,"A","{A}พูดประโยคสำคัญ","{A} says the key line","จุดสำคัญ")
      ]; }
    },
    {
      id: "montage", name: "มอนทาจ", roles: "A",
      desc: "ช็อตสั้นหลายที่ ขนาดภาพสลับ เวลาผ่านไป",
      build() { return [
        S("ins","top","50","static",2,"A","มือ{A}เปิดสมุด","{A}'s hands open a notebook","เริ่มกิจวัตร"),
        S("ms","eye","35","track",3,"A","{A}เดินผ่านตลาดยามเช้า","{A} walks through a morning market","เวลาเดิน"),
        S("cu","eye","85","static",2,"A","{A}ยิ้มกับตัวเอง","{A} smiles to themself","อารมณ์"),
        S("wide","high","24","static",3,"A","{A}นั่งริมแม่น้ำตอนเย็น","{A} sits by a river in the evening","เปลี่ยนเวลา",{light:"golden"}),
        S("ins","eye","50","static",2,"","แก้วกาแฟถูกวางลงบนโต๊ะ","a coffee cup is set down on a table","ตัดบนแอ็กชัน"),
        S("ms","low","35","pushin",3,"A","{A}ยืนบนดาดฟ้า มองเมือง","{A} stands on a rooftop, looking over the city","ความหวัง",{light:"golden"}),
        S("wide","eye","24","pullout",3,"A","{A}เดินจากไปในแสงเย็น","{A} walks away into the evening light","ปิดมอนทาจ",{light:"golden"})
      ]; }
    }
  ];

  const STRUCTURES = [
    { id: "romance6", name: "โรแมนติก 6 จังหวะ", beats: [
      ["เจอกัน", "ตัวเอกสองคนพบกันครั้งแรก", "จากคนแปลกหน้า เริ่มสนใจกัน", 25, "romance"],
      ["เริ่มสนิท", "ทั้งคู่ได้คุยและใช้เวลาด้วยกัน", "ระยะห่างลดลง", 20, "dialogue"],
      ["คนที่สามเข้ามา", "มีคนหรือเหตุการณ์เข้ามาขวาง", "ความสัมพันธ์ถูกท้าทาย", 30, "dialogue3"],
      ["ถูกขัด", "จังหวะสำคัญถูกตัดบท", "ต่างคนต่างเก็บความรู้สึก", 25, "dialogue"],
      ["เปิดใจ", "หนึ่งในสองคนกล้าพูดความจริง", "ความรู้สึกถูกเปิดเผย", 20, "romance"],
      ["เช้าวันต่อมา", "ผลลัพธ์ของการเลือก", "ทั้งคู่เลือกกันและกัน", 25, "romance"]
    ]},
    { id: "action5", name: "แอ็กชัน 5 จังหวะ", beats: [
      ["ชีวิตปกติ", "แนะนำตัวเอกในโลกของเขา", "เห็นสิ่งที่ตัวเอกจะเสีย", 20, "walk"],
      ["เหตุจุดชนวน", "เกิดเหตุที่บังคับให้ต้องลงมือ", "ตัวเอกต้องเลือกลงมือ", 20, "suspense"],
      ["ไล่ล่า", "ตัวเอกถูกไล่หรือออกไล่", "แรงกดดันเพิ่มขึ้น", 30, "chase"],
      ["พ่ายแพ้", "ตัวเอกแพ้ครั้งใหญ่", "ตัวเอกเสียบางอย่าง", 25, "fight"],
      ["ปะทะสุดท้าย", "ตัวเอกกลับมาสู้ครั้งสุดท้าย", "ตัวเอกชนะหรือเปลี่ยนไป", 30, "fight"]
    ]},
    { id: "threeact", name: "สามองก์", beats: [
      ["องก์ 1 ปูเรื่อง", "แนะนำตัวละครและโลก", "รู้ว่าตัวเอกต้องการอะไร", 20, "walk"],
      ["จุดเปลี่ยนที่ 1", "เหตุการณ์ผลักเข้าเรื่อง", "ไม่มีทางกลับ", 20, "dialogue"],
      ["องก์ 2 เผชิญหน้า", "ตัวเอกพยายามและเจออุปสรรค", "อุปสรรคหนักขึ้น", 25, "dialogue"],
      ["จุดกึ่งกลาง", "ความจริงบางอย่างถูกเปิด", "เป้าหมายเปลี่ยน", 20, "suspense"],
      ["จุดต่ำสุด", "ตัวเอกเสียเกือบทุกอย่าง", "ตัวเอกต้องเลือกใหม่", 20, "dialogue"],
      ["องก์ 3 ไคลแมกซ์", "ตัวเอกเผชิญปัญหาใหญ่ที่สุด", "ผลแพ้ชนะชัดเจน", 25, "fight"],
      ["คลี่คลาย", "ชีวิตหลังเหตุการณ์", "ตัวเอกไม่เหมือนเดิม", 15, "montage"]
    ]},
    { id: "horror", name: "สยองขวัญ", beats: [
      ["ปกติสุข", "ทุกอย่างดูปกติ", "เห็นสิ่งที่จะเสีย", 20, "walk"],
      ["สัญญาณแปลก", "เริ่มมีสิ่งผิดปกติ", "ความไม่สบายใจเริ่ม", 20, "suspense"],
      ["สืบหา", "ตัวเอกตามหาที่มา", "รู้ว่ามีบางอย่างจริง", 25, "suspense"],
      ["เผชิญ", "สิ่งนั้นเผยตัว", "ตัวเอกตกอยู่ในอันตราย", 25, "suspense"],
      ["หนี", "ตัวเอกพยายามหนี", "ทางรอดแคบลง", 25, "chase"],
      ["หักมุม", "จบด้วยความจริงที่น่ากลัวกว่า", "คนดูเห็นภาพใหม่", 15, "suspense"]
    ]},
    { id: "custom", name: "สร้างเอง", beats: [] }
  ];

  const DEMO = {
    name: "ฝนที่ร้านกาแฟ (ตัวอย่าง)",
    synopsis: "วันฝนตก ภูมิแวะเข้าร้านกาแฟแล้วเจอมินที่โต๊ะริมหน้าต่าง ทั้งคู่เพิ่งเริ่มคุยกันได้ไม่นาน เจนคนรู้จักของมินก็เดินเข้ามาจากสายฝน เหลือเวลาแค่หนึ่งแก้วที่จะรู้ว่าใครจะอยู่ต่อ",
    style: "ภาพคนแสดงจริง โทนฟิล์มอุ่น แสงหน้าต่างด้านซ้ายตลอดเรื่อง สีเขียวเทาผสมแสงส้มอ่อน เกรน 35 มม. ชัดตื้น ไม่มีเลนส์แฟลร์",
    characters: [
      ["ภูมิ", "ชายไทยอายุราว 28 ปี ผมสั้นสีดำ ใบหน้าคม ผิวสองสี", "แจ็กเก็ตสีเขียวขี้ม้า เสื้อยืดสีขาว"],
      ["มิน", "หญิงไทยอายุราว 25 ปี ผมยาวสีดำรวบต่ำ ใบหน้ากลม ตาโต", "เสื้อไหมพรมสีครีม กางเกงยีนส์"],
      ["เจน", "หญิงไทยอายุราว 27 ปี ผมบ็อบสั้นสีน้ำตาลเข้ม", "เสื้อโค้ตสีสนิม ผ้าพันคอสีเทา"]
    ],
    locations: [["ร้านกาแฟ", "ร้านกาแฟชั้นหนึ่งยามเย็น หน้าต่างกระจกบานใหญ่ ม้านั่งไม้ โคมไฟสีอุ่น โต๊ะริมกระจก"]],
    props: [["ถ้วยกาแฟสองใบ", "ถ้วยเซรามิกสีขาวสองใบบนโต๊ะริมหน้าต่าง ใบซ้ายของภูมิ ใบขวาของมิน"]],
    scenes: [
      ["เจอกัน", "ภูมิเข้ามาวันฝนตก แล้วเจอมินที่โต๊ะริมหน้าต่าง", "ทั้งคู่พบกันครั้งแรก", 25, "romance"],
      ["เริ่มสนิท", "ทั้งคู่นั่งคุยกัน ภูมิยื่นทิชชู่ให้มินที่ยังเปียกฝน", "จากคนแปลกหน้าเริ่มคุยกัน", 20, "dialogue"],
      ["คนที่สามเข้ามา", "เจนเดินเข้ามาจากสายฝน แล้วบทสนทนาชะงัก", "มีคนที่สามเข้ามา ระยะของทั้งคู่เปลี่ยน", 30, "dialogue3"],
      ["ถูกขัด", "เจนมานั่งด้วย ภูมิกับมินมองกันแล้วพูดต่อไม่สุด", "ความใกล้ชิดถูกตัดบท", 25, "dialogue"],
      ["เปิดใจ", "ทั้งสามคนยังนั่งคุยกันในร้านเหมือนเดิม", "", 20, "dialogue"],
      ["เช้าวันต่อมา", "วันต่อมาฝนหยุด ภูมิกลับมา เจอมินยิ้มที่เดิม", "ทั้งคู่เลือกที่จะพบกันอีกครั้ง โดยไม่มีเจน", 25, "romance"]
    ]
  };

  const LOVE_PLACE = {
    bedroom: { th: "ห้องนอน", en: "a bedroom" },
    hotel: { th: "ห้องพักโรงแรม", en: "a hotel room" },
    rain: { th: "ริมหน้าต่างฝนตก", en: "by a window with rain" },
    bath: { th: "ห้องน้ำ/อ่างอาบน้ำ", en: "a bathroom with a bathtub" },
    sofa: { th: "โซฟาห้องนั่งเล่น", en: "a sofa in the living room" },
    car: { th: "ในรถ", en: "inside a car" },
    cabin: { th: "กระท่อมริมทะเล", en: "a cabin by the sea" }
  };

  window.GMData = { SIZES, ANGLES, LENSES, MOVES, LIGHTS, POSITIONS, WARDS, SCENE_TEMPLATES, STRUCTURES, DEMO, LOVE_PLACE, LOVE_INSERTS, selectedLoveInserts };
})();
