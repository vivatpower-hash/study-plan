/* Laws PWA — shelf of official statute books, offline after first open. */
(function () {
  "use strict";

  const TH = "๐๑๒๓๔๕๖๗๘๙";
  const AR = "0123456789";
  const TH2AR = {};
  const AR2TH = {};
  for (let i = 0; i < 10; i++) {
    TH2AR[TH[i]] = AR[i];
    AR2TH[AR[i]] = TH[i];
  }
  function toArab(s) {
    return String(s).replace(/[๐-๙]/g, (c) => TH2AR[c] || c);
  }
  function toThai(s) {
    return String(s).replace(/[0-9]/g, (c) => AR2TH[c] || c);
  }

  const SUFFIX = "ทวิ|ตรี|จัตวา|เบญจ|สัตต|อัฏฐ|นว|ทศ|ฉ";
  const BM_KEY = "laws-bookmarks-v1";
  const THEME_KEY = "laws-theme";
  const TOC_KEY = "laws-toc-open";
  const SUM_OPEN_KEY = "laws-sum-open";
  const ZOOM_KEY = "laws-reader-zoom";
  const WIDE_KEY = "laws-reader-wide";
  const ZOOM_MIN = 0.85;
  const ZOOM_MAX = 2;
  const ZOOM_STEPS = [0.85, 1, 1.15, 1.3, 1.5, 1.75, 2];

  const $ = (id) => document.getElementById(id);
  const app = $("app");
  const viewShelf = $("view-shelf");
  const viewReader = $("view-reader");
  const shelfMain = $("shelfMain");
  const shelfStatus = $("shelfStatus");

  let catalog = null;
  let planArts = null;
  const books = new Map();
  let current = null; // { book, id, code? }
  let activeArt = null;
  let sideMode = "toc"; // toc | bm
  const summaries = new Map();
  let sumOpen = localStorage.getItem(SUM_OPEN_KEY) !== "0";
  const overviews = new Map();
  let ovQuiz = "all";
  let gotoCode = null; // for evidence book
  let searchOpen = false;

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  function loadBookmarks() {
    try {
      return JSON.parse(localStorage.getItem(BM_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }
  function saveBookmarks(data) {
    localStorage.setItem(BM_KEY, JSON.stringify(data));
  }
  function bmId(bookId, artId) {
    return bookId + ":" + artId;
  }
  function isBookmarked(bookId, artId) {
    const all = loadBookmarks();
    return (all[bookId] || []).some((x) => x.id === artId);
  }
  function toggleBookmark(book, art) {
    const all = loadBookmarks();
    const list = all[book.id] || [];
    const i = list.findIndex((x) => x.id === art.id);
    if (i >= 0) list.splice(i, 1);
    else {
      list.unshift({
        id: art.id,
        key: art.key,
        label: art.label,
        code: art.code || null,
        codeShort: art.codeShort || null,
        path: pathLabel(art),
      });
    }
    all[book.id] = list;
    saveBookmarks(all);
    return i < 0;
  }

  function pathLabel(block) {
    const p = block.path || [];
    const parts = p.map((x) => [x.label, x.title].filter(Boolean).join(" ")).filter(Boolean);
    if (block.codeShort) parts.unshift(block.codeShort);
    return parts.join(" · ");
  }

  /* ---------- data ---------- */
  async function loadCatalog() {
    const res = await fetch("data/catalog.json");
    if (!res.ok) throw new Error("โหลดชั้นหนังสือไม่สำเร็จ");
    catalog = await res.json();
    try {
      const pr = await fetch("data/plan_arts.json");
      if (pr.ok) planArts = await pr.json();
    } catch (e) {
      planArts = null;
    }
    return catalog;
  }

  const GROUP_CLASS = {
    "อาญา": "g-crime",
    "แพ่ง": "g-civil",
    "แพ่งแยกเรื่อง": "g-civil",
    "พยานหลักฐาน": "g-evidence",
    "กฎหมายมหาชน": "g-public",
    "ศาลชำนัญพิเศษ": "g-special",
    "แรงงาน": "g-labor",
    "ทรัพย์สินทางปัญญาและการค้าระหว่างประเทศ": "g-ip",
    "ล้มละลายและภาษีอากร": "g-bank",
  };

  const VOCAB_COUNT = 314;
  let vocabData = null;
  const PUB_IDS = ["const", "thammanun", "ago", "admin1", "admin2", "tort"];
  const SPECIAL_COURT_IDS = ["youth", "consumer"];
  const LABOR_IDS = ["labor", "labor_rel", "labor_court"];
  const IP_IDS = ["ip_court", "carriage", "multimodal", "copyright", "trademark", "patent", "conflict"];
  const BANK_IDS = ["bankruptcy", "bankruptcy_court", "revenue"];
  const SPECIAL_IDS = ["evidence", "khwaeng"].concat(PUB_IDS, SPECIAL_COURT_IDS, LABOR_IDS, IP_IDS, BANK_IDS);
  const SHORT_LABEL = {
    youth: "ศาลเยาวชนและครอบครัว",
    consumer: "วิธีพิจารณาคดีผู้บริโภค",
    labor: "คุ้มครองแรงงาน",
    labor_rel: "แรงงานสัมพันธ์",
    labor_court: "ศาลแรงงาน",
    ip_court: "ศาลทรัพย์สินทางปัญญา",
    carriage: "รับขนของทางทะเล",
    multimodal: "ขนส่งต่อเนื่องหลายรูปแบบ",
    copyright: "ลิขสิทธิ์",
    trademark: "เครื่องหมายการค้า",
    patent: "สิทธิบัตร",
    conflict: "ขัดกันแห่งกฎหมาย",
    bankruptcy: "ล้มละลาย",
    bankruptcy_court: "ศาลล้มละลาย",
    revenue: "ประมวลรัษฎากร",
    evidence: "พยานหลักฐาน",
    khwaeng: "วิ.แขวง",
    const: "รัฐธรรมนูญ ๒๕๖๐",
    thammanun: "พระธรรมนูญศาลยุติธรรม",
    ago: "องค์กรอัยการ",
    admin1: "จัดตั้งศาลปกครอง",
    admin2: "วิธีปฏิบัติราชการทางปกครอง",
    tort: "ละเมิดของเจ้าหน้าที่",
  };
  const TILE_ICONS = {
    civil: '<svg viewBox="0 0 24 24"><path d="M12 5v14"/><path d="M12 5c-2.2-1.3-5.5-1.3-8.5 0v14c3-1.3 6.3-1.3 8.5 0"/><path d="M12 5c2.2-1.3 5.5-1.3 8.5 0v14c-3-1.3-6.3-1.3-8.5 0"/></svg>',
    "proc-c": '<svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/></svg>',
    crime: '<svg viewBox="0 0 24 24"><path d="M12 3.8v13"/><path d="M6.5 17.8h11"/><path d="M8 4.6h8"/><path d="M6 8.2l-3 6.4h6L6 8.2z"/><path d="M18 8.2l-3 6.4h6L18 8.2z"/><path d="M6 8.2h12"/></svg>',
    "proc-cr": '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.5v5l3.2 1.8"/></svg>',
    special: '<svg viewBox="0 0 24 24"><path d="M12 3l2.2 6.5H21l-5.4 4 2.1 6.5L12 16.8 6.3 20l2.1-6.5L3 9.5h6.8z"/></svg>',
    vocab: '<svg viewBox="0 0 24 24"><path d="M4 6.5c2.4-1.2 5.2-1.2 7.6 0v12c-2.4-1.2-5.2-1.2-7.6 0V6.5z"/><path d="M20 6.5c-2.4-1.2-5.2-1.2-7.6 0v12c2.4-1.2 5.2-1.2 7.6 0V6.5z"/><path d="M12 6.5v12"/></svg>',
  };
  const TOPIC_SECTIONS = [
    { title: "บรรพ ๑ · ทั่วไป", grid: "c1", pairs: [["ppp_person","b1"],["ppp_juract","b1b"],["ppp_prescript","b1c"]] },
    { title: "บรรพ ๒ · หนี้", grid: "c1", pairs: [["ppp_oblig","b2"],["ppp_contract","b2b"],["ppp_gestio","b2c"],["ppp_tort","b2d"]] },
    { title: "บรรพ ๔–๖ · ทรัพย์ ครอบครัว มรดก", grid: "c1", pairs: [["ppp_property","b4"],["ppp_family","b4b"],["ppp_succession","b4c"]] },
    { title: "บรรพ ๓ · เอกเทศสัญญา", grid: "c5 topics-b3", span: "span3", pairs: [
      ["ppp_sale","b3"],["ppp_hire","b3b"],["ppp_hirework","b3c"],["ppp_carriage","b3d"],["ppp_loan","b3"],
      ["ppp_surety","b3b"],["ppp_warehouse","b3c"],["ppp_agency","b3d"],["ppp_compromise","b3e"],
      ["ppp_gambling","b3"],["ppp_account","b3b"],["ppp_insurance","b3c"],["ppp_bills","b3d"],
      ["ppp_partnership","b3e"],["ppp_assoc","b3"],
    ]},
  ];
  const SPECIAL_SECTIONS = [
    { title: "พยาน", grid: "c1", pairs: [["evidence","sp-ev"]] },
    { title: "วิ.แขวง", grid: "c1", pairs: [["khwaeng","sp-kh"]] },
    { title: "มหาชน / องค์กร", grid: "c2", pairs: [
      ["const","sp-pub"],["thammanun","sp-pub2"],["ago","sp-pub"],
      ["admin1","sp-pub2"],["admin2","sp-pub"],["tort","sp-pub2"],
    ]},
    { title: "ศาลชำนัญพิเศษ", grid: "c2", pairs: [["youth","sp-youth"],["consumer","sp-cons"]] },
    { title: "แรงงาน", grid: "c3", span: "span2", pairs: [["labor","sp-lab"],["labor_rel","sp-lab2"],["labor_court","sp-lab3"]] },
    { title: "ทรัพย์สินทางปัญญาและการค้าระหว่างประเทศ", grid: "ip-grid", span: "span2", pairs: [
      ["ip_court","sp-ip"],["carriage","sp-ip2"],["multimodal","sp-ip3"],
      ["copyright","sp-ip4"],["trademark","sp-ip5"],["patent","sp-ip6"],["conflict","sp-ip7"],
    ]},
    { title: "ล้มละลายและภาษีอากร", grid: "bank-grid", span: "span2", pairs: [
      ["bankruptcy","sp-bank"],["bankruptcy_court","sp-bank2"],["revenue","sp-rev"],
    ]},
  ];

  function planEntry(bookId) {
    return (planArts && planArts.books && planArts.books[bookId]) || null;
  }
  function planCount(bookId) {
    const e = planEntry(bookId);
    return e && e.count ? e.count : 0;
  }
  function planKeySet(book) {
    const e = planEntry(book.id);
    if (!e || !e.keys) return new Set();
    if (book.id === "evidence") {
      return new Set(e.keys.map((x) => (x.code || "") + ":" + x.key));
    }
    return new Set(e.keys);
  }
  function artInPlan(book, art) {
    if (!art || art.type !== "article" || art.pending) return false;
    const set = planKeySet(book);
    if (book.id === "evidence") return set.has((art.code || "") + ":" + art.key);
    return set.has(art.key);
  }

  const ITEM_MARK = /^(\([0-9๐-๙]+(?:\/[0-9๐-๙]+)?\))\s*/;
  const SUFFIX_KEEP = "ทวิ|ตรี|จัตวา|เบญจ|สัตต|อัฏฐ|นว|ทศ";
  let thaiSegmenter = null;
  try {
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      thaiSegmenter = new Intl.Segmenter("th", { granularity: "word" });
    }
  } catch (e) {
    thaiSegmenter = null;
  }
  function formatThaiText(text) {
    if (!text) return "";
    let s = String(text).replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\t ]+/g, " ").trim();
    if (thaiSegmenter) {
      let out = "";
      for (const part of thaiSegmenter.segment(s)) {
        out += part.segment;
        if (part.isWordLike) out += "\u200B";
      }
      s = out;
    }
    const num = "([0-9๐-๙]+(?:\/[0-9๐-๙]+)?(?:\\s*(?:" + SUFFIX_KEEP + "))?)";
    s = s.replace(new RegExp("มาตรา\\u200B?\\s+\\u200B?" + num, "g"), "มาตรา\u00A0$1");
    s = s.replace(new RegExp("ม\\.\\u200B?\\s*\\u200B?" + num, "g"), "ม.\u00A0$1");
    s = s.replace(/([0-9๐-๙]+)\u200B?\/\u200B?([0-9๐-๙]+)/g, "$1/$2");
    s = s.replace(new RegExp("([0-9๐-๙]+)\u200B?(" + SUFFIX_KEEP + ")", "g"), "$1$2");
    return s;
  }
  function renderPara(text, isItem, leadHtml) {
    const raw = String(text || "");
    if (isItem) {
      const m = raw.match(ITEM_MARK);
      if (m) {
        const rest = formatThaiText(raw.slice(m[0].length));
        return `<p class="ind"><span class="mk">${escapeHtml(m[1])}</span><span class="it">${leadHtml || ""}${escapeHtml(rest)}</span></p>`;
      }
    }
    const body = escapeHtml(formatThaiText(raw));
    if (leadHtml) return `<p><span class="h">${leadHtml}</span> ${body}</p>`;
    return `<p>${body}</p>`;
  }
  async function loadBook(id) {
    if (books.has(id)) return books.get(id);
    const entry = catalog.books.find((b) => b.id === id);
    if (!entry) throw new Error("ไม่พบเล่มนี้");
    const res = await fetch("data/" + entry.file);
    if (!res.ok) throw new Error("โหลดเล่มไม่สำเร็จ");
    const book = await res.json();
    books.set(id, book);
    return book;
  }

  /* ---------- shelf ---------- */
  function bookById(id) {
    return catalog.books.find((b) => b.id === id) || null;
  }
  function badgeStars(n) {
    if (!n) return "";
    return `<span class="badge star">★ ${escapeHtml(toThai(n))}</span>`;
  }
  function badgeText(label) {
    return `<span class="badge">${escapeHtml(label)}</span>`;
  }
  function setShelfChrome(opts) {
    const back = $("shelfBack");
    const counts = $("shelfCounts");
    const status = $("shelfStatus");
    $("shelfTitle").textContent = opts.title;
    $("shelfSub").textContent = opts.sub;
    if (opts.back) {
      back.hidden = false;
    } else {
      back.hidden = true;
    }
    if (opts.counts) {
      counts.hidden = false;
      counts.textContent = opts.counts;
      status.hidden = true;
    } else {
      counts.hidden = true;
      status.hidden = false;
    }
    document.title = opts.docTitle || opts.title;
    viewShelf.classList.toggle("home-fit", opts.home);
    document.body.classList.toggle("g-civil", opts.kind === "civil");
    document.body.classList.toggle("g-special", opts.kind === "special");
    document.body.classList.toggle("g-vocab", opts.kind === "vocab");
  }
  function renderHome() {
    setShelfChrome({
      title: "ตัวบทกฎหมาย",
      sub: "สี่มุมเมือง · กม.พิเศษ · ศัพท์อังกฤษ",
      home: true,
      kind: "home",
    });
    const sPpp = planCount("ppp");
    const sPvp = planCount("pvp");
    const sPao = planCount("pao");
    const sPva = planCount("pva");
    const sSp = SPECIAL_IDS.reduce((n, id) => n + planCount(id), 0);
    const tiles = [
      { kind: "civil", icon: "civil", name: "แพ่ง", code: "ป.พ.พ.", blurb: "ทั้งฉบับ + ๒๕ เรื่องย่อย", meta: badgeText(toThai(25) + " เรื่อง") + badgeStars(sPpp), go: "/m/civil" },
      { kind: "proc-c", icon: "proc-c", name: "วิแพ่ง", code: "ป.วิ.พ.", blurb: "วิธีพิจารณาความแพ่ง", meta: badgeStars(sPvp), go: "/pvp" },
      { kind: "crime", icon: "crime", name: "อาญา", code: "ป.อ.", blurb: "ประมวลกฎหมายอาญา", meta: badgeStars(sPao), go: "/pao" },
      { kind: "proc-cr", icon: "proc-cr", name: "วิอาญา", code: "ป.วิ.อ.", blurb: "วิธีพิจารณาความอาญา", meta: badgeStars(sPva), go: "/pva" },
      { kind: "special", icon: "special", name: "กม.พิเศษ", code: "", blurb: "พยาน · มหาชน · วิ.แขวง · ชำนัญพิเศษ", meta: badgeText(toThai(SPECIAL_IDS.length) + " เล่ม") + badgeStars(sSp), go: "/m/special" },
      { kind: "vocab", icon: "vocab", name: "ศัพท์อังกฤษ", code: "EN", blurb: "คำศัพท์กฎหมายจากแผนสอบ", meta: badgeText(toThai(VOCAB_COUNT) + " คำ"), go: "/m/vocab" },
    ];
    shelfMain.innerHTML =
      '<div class="tiles">' +
      tiles
        .map((t) => {
          const code = t.code ? `<div class="code">${escapeHtml(t.code)}</div>` : "";
          const inner = `<div class="icon">${TILE_ICONS[t.icon]}</div>
            <div class="name">${escapeHtml(t.name)}</div>
            ${code}
            <div class="blurb">${escapeHtml(t.blurb)}</div>
            <div class="meta">${t.meta}</div>`;
          if (t.href) {
            return `<a class="tile ${t.kind}" href="${escapeAttr(t.href)}" aria-label="${escapeAttr(t.name)}">${inner}</a>`;
          }
          return `<button type="button" class="tile ${t.kind}" data-go="${escapeAttr(t.go)}" aria-label="${escapeAttr(t.name)}">${inner}</button>`;
        })
        .join("") +
      "</div>";
    shelfMain.querySelectorAll("[data-go]").forEach((el) => {
      el.addEventListener("click", () => navigate(el.dataset.go));
    });
  }
  function menuChip(id, cls) {
    const b = bookById(id);
    if (!b) return "";
    const pc = planCount(id);
    const name = SHORT_LABEL[id] || b.short;
    const line = b.topicOf === "ppp" ? b.rangeLabel || "" : "";
    const star = pc ? `<div class="star">★ ${escapeHtml(toThai(pc))} ในแผน</div>` : "";
    const sub = line ? `<div class="s">${escapeHtml(line)}</div>` : "";
    return `<button type="button" class="chip ${cls}" data-book="${escapeAttr(id)}" aria-label="${escapeAttr(name)}">
      <div class="n">${escapeHtml(name)}</div>${sub}${star}
    </button>`;
  }
  function bindMenuBooks() {
    shelfMain.querySelectorAll("[data-book]").forEach((el) => {
      el.addEventListener("click", () => navigate("/" + el.dataset.book));
    });
  }
  function renderCivilMenu() {
    const ppp = bookById("ppp") || { short: "ป.พ.พ." };
    const stars = planCount("ppp");
    setShelfChrome({
      title: "แพ่ง",
      sub: "ป.พ.พ. ทั้งฉบับ และเรื่องย่อยตามบรรพ",
      counts: "ทั้งฉบับ + ๒๕ เรื่อง · ★ " + toThai(stars) + " ในแผน",
      back: true,
      home: false,
      kind: "civil",
      docTitle: "แพ่ง — ตัวบทกฎหมาย",
    });
    const secs = TOPIC_SECTIONS.map((sec) => {
      const chips = sec.pairs.map(([id, cls]) => menuChip(id, cls)).join("");
      const wrap = "sec" + (sec.span ? " " + sec.span : "");
      return `<div class="${wrap}"><h2>${escapeHtml(sec.title)}</h2><div class="grid ${sec.grid}">${chips}</div></div>`;
    }).join("");
    shelfMain.innerHTML = `<div class="sub-scroll">
      <button type="button" class="hero ppp" data-book="ppp" aria-label="ป.พ.พ. ทั้งฉบับ">
        <div class="k">ประมวลกฎหมายแพ่งและพาณิชย์</div>
        <div class="n">ป.พ.พ. ทั้งฉบับ</div>
        <div class="m">ตัวบทเต็ม · ★ ${escapeHtml(toThai(stars))} ในแผน</div>
      </button>
      <div class="civil-wrap">${secs}</div>
    </div>`;
    bindMenuBooks();
  }
  function renderSpecialMenu() {
    const stars = SPECIAL_IDS.reduce((n, id) => n + planCount(id), 0);
    setShelfChrome({
      title: "กม.พิเศษ",
      sub: "พยาน · มหาชน/องค์กร · วิ.แขวง · ชำนัญพิเศษ · แรงงาน · ทรัพย์สินทางปัญญา · ล้มละลายและภาษี",
      counts: toThai(SPECIAL_IDS.length) + " เล่ม · ★ " + toThai(stars) + " ในแผน",
      back: true,
      home: false,
      kind: "special",
      docTitle: "กม.พิเศษ — ตัวบทกฎหมาย",
    });
    const areas = SPECIAL_SECTIONS.map((sec) => {
      const chips = sec.pairs.map(([id, cls]) => menuChip(id, cls)).join("");
      const wrap = "sec" + (sec.span ? " " + sec.span : "");
      return `<div class="${wrap}"><h2>${escapeHtml(sec.title)}</h2><div class="grid ${sec.grid}">${chips}</div></div>`;
    }).join("");
    shelfMain.innerHTML = `<div class="sub-scroll"><div class="areas">${areas}</div></div>`;
    bindMenuBooks();
  }
  function renderShelf(menu, vocab) {
    if (menu === "civil") renderCivilMenu();
    else if (menu === "special") renderSpecialMenu();
    else if (menu === "vocab") renderVocab(vocab || {});
    else renderHome();
  }
  function shelfBackPath() {
    const r = parseHash();
    if (r.view === "vocab" && r.cards && r.group) return "/m/vocab/" + r.group;
    if (r.view === "vocab" && r.group) return "/m/vocab";
    return "/";
  }
  function setThemeColor(hex) {
    const el = $("themeColor") || document.querySelector('meta[name="theme-color"]');
    if (el) el.setAttribute("content", hex);
  }

  async function loadVocab() {
    if (vocabData) return vocabData;
    const res = await fetch("data/vocab.json");
    if (!res.ok) throw new Error("โหลดศัพท์อังกฤษไม่สำเร็จ");
    vocabData = await res.json();
    return vocabData;
  }
  function vocabGroup(id) {
    const list = (vocabData && vocabData.groups) || [];
    return list.find((g) => g.id === id) || null;
  }
  function renderVocab(opts) {
    const groupId = opts.group || "";
    const cards = !!opts.cards;
    if (!vocabData) {
      shelfMain.innerHTML = '<p class="muted" style="padding:24px;text-align:center">กำลังโหลดศัพท์…</p>';
      return;
    }
    if (groupId) {
      const g = vocabGroup(groupId);
      if (!g) {
        renderVocabHome();
        return;
      }
      if (cards) renderVocabCards(g);
      else renderVocabList(g);
      return;
    }
    renderVocabHome();
  }
  function renderVocabHome() {
    const groups = (vocabData && vocabData.groups) || [];
    const total = (vocabData && vocabData.total) || VOCAB_COUNT;
    setShelfChrome({
      title: "ศัพท์อังกฤษ",
      sub: "แยกเป็นกลุ่มให้ง่ายต่อการท่อง",
      counts: toThai(total) + " คำ",
      back: true,
      home: true,
      kind: "vocab",
      docTitle: "ศัพท์อังกฤษ — ตัวบทกฎหมาย",
    });
    viewShelf.classList.add("home-fit");
    shelfMain.innerHTML =
      '<div class="vocab-tiles">' +
      groups
        .map((g) => {
          return `<button type="button" class="vocab-tile ${escapeAttr(g.tone || "sky")}" data-go="/m/vocab/${escapeAttr(g.id)}" aria-label="${escapeAttr(g.title)}">
            <div>
              <div class="name">${escapeHtml(g.title)}</div>
              <div class="blurb">${escapeHtml(g.blurb || "")}</div>
            </div>
            <div class="meta">${badgeText(toThai(g.count) + " คำ")}</div>
          </button>`;
        })
        .join("") +
      "</div>";
    shelfMain.querySelectorAll("[data-go]").forEach((el) => {
      el.addEventListener("click", () => navigate(el.dataset.go));
    });
  }
  function groupedTerms(terms) {
    const out = [];
    let last = null;
    for (const t of terms) {
      const topic = t.topic || "";
      if (topic !== last) {
        out.push({ type: "h", topic });
        last = topic;
      }
      out.push({ type: "t", term: t });
    }
    return out;
  }
  function renderVocabList(g) {
    setShelfChrome({
      title: g.title,
      sub: g.blurb || "คำศัพท์ในกลุ่มนี้",
      counts: toThai(g.terms.length) + " คำ",
      back: true,
      home: false,
      kind: "vocab",
      docTitle: g.title + " — ศัพท์อังกฤษ",
    });
    const rows = groupedTerms(g.terms)
      .map((item) => {
        if (item.type === "h") {
          return `<div class="term-sec">${escapeHtml(item.topic)}</div>`;
        }
        const t = item.term;
        return `<div class="term-row"><div class="en">${escapeHtml(t.en)}</div><div class="th">${escapeHtml(t.th)}</div></div>`;
      })
      .join("");
    shelfMain.innerHTML = `<div class="sub-scroll">
      <div class="vocab-tools"><button type="button" class="go-cards" data-go="/m/vocab/${escapeAttr(g.id)}/cards">ท่องบัตร</button></div>
      <div class="term-list">${rows}</div>
    </div>`;
    shelfMain.querySelectorAll("[data-go]").forEach((el) => {
      el.addEventListener("click", () => navigate(el.dataset.go));
    });
  }
  function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }
  function renderVocabCards(g) {
    setShelfChrome({
      title: g.title,
      sub: "แตะบัตรเพื่อกลับด้าน",
      counts: toThai(g.terms.length) + " คำ",
      back: true,
      home: false,
      kind: "vocab",
      docTitle: "ท่องบัตร · " + g.title,
    });
    const deck = g.terms.map((x) => x);
    let i = 0;
    let flipped = false;
    const paint = () => {
      const t = deck[i];
      if (!t) return;
      const side = flipped ? "back" : "";
      const label = flipped ? "ความหมาย" : "English";
      const word = flipped ? t.th : t.en;
      const hint = flipped ? "แตะเพื่อดูคำอังกฤษ" : "แตะเพื่อดูความหมาย";
      $("flashCard").className = "flash-card " + side;
      $("flashCard").innerHTML = `<div class="k">${label}</div><div class="w">${escapeHtml(word)}</div><div class="hint">${hint}</div>`;
      $("flashProg").textContent = toThai(i + 1) + " / " + toThai(deck.length);
    };
    shelfMain.innerHTML = `<div class="flash">
      <div class="flash-prog" id="flashProg"></div>
      <button type="button" class="flash-card" id="flashCard" aria-label="กลับด้านบัตร"></button>
      <div class="flash-nav">
        <button type="button" id="flashPrev">ก่อนหน้า</button>
        <button type="button" class="pri" id="flashNext">ถัดไป</button>
        <button type="button" id="flashShuffle">สุ่ม</button>
      </div>
    </div>`;
    $("flashCard").addEventListener("click", () => {
      flipped = !flipped;
      paint();
    });
    $("flashNext").addEventListener("click", () => {
      i = (i + 1) % deck.length;
      flipped = false;
      paint();
    });
    $("flashPrev").addEventListener("click", () => {
      i = (i - 1 + deck.length) % deck.length;
      flipped = false;
      paint();
    });
    $("flashShuffle").addEventListener("click", () => {
      shuffleInPlace(deck);
      i = 0;
      flipped = false;
      paint();
    });
    paint();
  }
  function readerBackPath(book) {
    if (!book) return "/";
    if (book.id === "ppp" || book.topicOf === "ppp") return "/m/civil";
    if (SPECIAL_IDS.indexOf(book.id) !== -1) return "/m/special";
    return "/";
  }

  /* ---------- routing ---------- */
  function parseHash() {
    const raw = (location.hash || "#/").replace(/^#/, "");
    const parts = raw.split("/").filter(Boolean);
    // / , /m/civil , /m/special , /pao , /pao/264 , /evidence/pva/226
    if (!parts.length) return { view: "shelf" };
    if (parts[0] === "m") {
      if (parts[1] === "vocab") {
        return { view: "vocab", group: parts[2] || "", cards: parts[3] === "cards" };
      }
      const menu = parts[1] === "civil" || parts[1] === "special" ? parts[1] : "";
      return { view: "menu", menu: menu || "home" };
    }
    const id = parts[0];
    if (id === "evidence" && parts[1] && parts[2]) {
      return { view: "reader", id, code: parts[1], art: parts[2] };
    }
    if (id === "evidence" && parts[1]) {
      // /evidence/226 or /evidence/pva
      if (parts[1] === "pva" || parts[1] === "pvp") {
        return { view: "reader", id, code: parts[1] };
      }
      return { view: "reader", id, art: parts[1] };
    }
    return { view: "reader", id, art: parts[1] };
  }
  function navigate(path, replace) {
    const hash = "#" + (path.startsWith("/") ? path : "/" + path);
    if (replace) location.replace(hash);
    else location.hash = hash;
  }
  function bookPath(book, art, code) {
    if (book.id === "evidence") {
      const c = code || (art && art.code) || gotoCode || "";
      const k = art ? art.key : "";
      if (c && k) return `/evidence/${c}/${k}`;
      if (c) return `/evidence/${c}`;
      return "/evidence";
    }
    return art ? `/${book.id}/${art.key}` : `/${book.id}`;
  }

  async function applyRoute() {
    const r = parseHash();
    if (r.view === "shelf") {
      showShelf("home");
      return;
    }
    if (r.view === "menu") {
      showShelf(r.menu || "home");
      return;
    }
    if (r.view === "vocab") {
      try {
        await loadVocab();
        showShelf("vocab", r);
      } catch (e) {
        toast(e.message || "โหลดศัพท์ไม่สำเร็จ");
        showShelf("home");
      }
      return;
    }
    try {
      const book = await loadBook(r.id);
      showReader(book, r);
    } catch (e) {
      toast(e.message || "เปิดเล่มไม่สำเร็จ");
      showShelf("home");
    }
  }

  function showShelf(menu, vocab) {
    current = null;
    hideArtOffer();
    viewReader.hidden = true;
    viewShelf.hidden = false;
    document.body.classList.remove("ls");
    setThemeColor("#FFFCF9");
    renderShelf(menu || "home", vocab);
  }

  /* ---------- reader ---------- */
  function showReader(book, route) {
    current = { book, id: book.id };
    viewShelf.hidden = true;
    viewReader.hidden = false;
    document.body.classList.add("ls");
    const theme = document.body.classList.contains("dark")
      ? "#15171c"
      : document.body.classList.contains("sepia")
        ? "#3d3426"
        : "#1f3a5f";
    setThemeColor(theme);
    $("rdShort").textContent = book.short;
    $("rdSub").textContent =
      book.topicOf === "ppp"
        ? "ป.พ.พ. " + (book.rangeLabel || "") + (book.edition ? " · " + book.edition : "")
        : book.title + (book.edition ? " · " + book.edition : "");
    document.title = book.short + " — ตัวบทกฎหมาย";

    const compiled = !!book.compiled;
    $("gotoCodes").hidden = !compiled;
    if (compiled) renderGotoCodes(book, route.code || null);
    else gotoCode = null;

    renderPage(book);
    renderSide();
    loadSummary(book.id).then(() => renderSumBox());
    loadOverview(book.id).then(() => {
      if (!current || current.book !== book) return;
      refreshMarks();
      renderOverview();
      if (sideMode === "toc" || sideMode === "plan") renderSide();
    });

    let art = null;
    if (route.art) {
      art = findArticle(book, route.art, route.code || gotoCode);
      if (!art && compiled && !route.code) {
        const hits = findArticlesAnyCode(book, route.art);
        if (hits.length === 1) art = hits[0];
        else if (hits.length > 1) {
          gotoCode = null;
          highlightGotoCodes(hits.map((h) => h.code));
          toast("มาตรานี้มีในทั้ง ป.วิ.พ. และ ป.วิ.อ. — เลือกประมวลก่อน");
        }
      }
    }
    if (art) {
      if (art.code) {
        gotoCode = art.code;
        highlightGotoCodes([art.code]);
      }
      $("gotoInput").value = toArab(art.key);
      scrollToArt(art.id, true);
    } else {
      pageScroller().scrollTop = 0;
      pageScroller().scrollLeft = 0;
      setActiveArt(null);
    }

    // close search if switching books
    if (searchOpen) closeSearch();
    $("searchInput").value = "";
    applyTocVisibility();
    updatePageBaseWidth();
    requestAnimationFrame(() => updatePageBaseWidth());
    paintHighlights();
  }

  function renderGotoCodes(book, selected) {
    const codes = book.codes || [];
    gotoCode = selected || gotoCode || null;
    $("gotoCodes").innerHTML = codes
      .map(
        (c) =>
          `<button type="button" class="cp${gotoCode === c.id ? " on" : ""}" data-code="${escapeAttr(c.id)}" title="${escapeAttr(c.range || c.title)}">${escapeHtml(c.short)}</button>`
      )
      .join("");
    $("gotoCodes").querySelectorAll(".cp").forEach((btn) => {
      btn.addEventListener("click", () => {
        gotoCode = btn.dataset.code;
        highlightGotoCodes([gotoCode]);
        const q = $("gotoInput").value.trim();
        if (q) doGoto();
      });
    });
  }
  function highlightGotoCodes(ids) {
    $("gotoCodes").querySelectorAll(".cp").forEach((btn) => {
      btn.classList.toggle("on", ids.length === 1 && btn.dataset.code === ids[0]);
      btn.classList.toggle("match", ids.includes(btn.dataset.code));
    });
  }

  function findArticle(book, key, code) {
    const k = normalizeKey(key);
    if (!k) return null;
    if (book.compiled) {
      const c = code || gotoCode;
      if (c) {
        const id = book.articles[c + ":" + k];
        return id ? blockById(book, id) : null;
      }
      return null;
    }
    const id = book.articles[k];
    return id ? blockById(book, id) : null;
  }
  function findArticlesAnyCode(book, key) {
    const k = normalizeKey(key);
    if (!k) return [];
    return (book.codes || [])
      .map((c) => findArticle(book, k, c.id))
      .filter(Boolean);
  }
  function blockById(book, id) {
    return book.blocks.find((b) => b.id === id) || null;
  }
  function normalizeKey(raw) {
    let s = toArab(String(raw || "")).trim();
    s = s.replace(/^ม(?:าตรา)?\.?\s*/i, "");
    s = s.replace(/\s+/g, "");
    const m = s.match(new RegExp("^([0-9]+(?:/[0-9]+)?)(" + SUFFIX + ")?$"));
    if (!m) return "";
    return m[1] + (m[2] || "");
  }

  function renderPage(book) {
    const page = $("page");
    const parts = [];
    parts.push(`<button type="button" class="bm" id="pageBm" title="คั่นหน้า" hidden></button>`);
    parts.push(`<div class="agency">สำนักงานคณะกรรมการกฤษฎีกา</div>`);
    parts.push(`<div class="ltitle">${escapeHtml(book.title)}</div>`);
    if (book.edition) parts.push(`<div class="led">${escapeHtml(book.edition)}</div>`);
    if (book.topicOf === "ppp") {
      parts.push(
        `<div class="topic-banner">แยกจาก ป.พ.พ. · ${escapeHtml(book.rangeLabel || "")}` +
          `<button type="button" class="topic-open-full" data-open-full="ppp">เปิดฉบับเต็ม</button></div>`
      );
    }
    if (book.pendingNotice) {
      parts.push(
        `<div class="pending-banner">${escapeHtml(book.pendingNotice)} <button type="button" class="pending-jump" data-jump="pending-amd11">ดูข้อความพระราชบัญญัติแก้ไข</button></div>`
      );
    }
    if (book.compiled && book.codes) {
      parts.push(
        `<div class="led">รวมเฉพาะตอนพยานหลักฐานจากทั้งสองประมวล · ตัวบทชุดเดียวกันยังอยู่ในเล่มเต็ม</div>`
      );
    }
    let lastCode = null;
    let inPending = false;
    for (const b of book.blocks) {
      if (b.type === "title") continue;
      if (b.pending && !inPending) {
        parts.push(`<div class="pending-region">`);
        inPending = true;
      } else if (!b.pending && inPending) {
        parts.push(`</div>`);
        inPending = false;
      }
      if (book.compiled && b.code && b.code !== lastCode && (b.type === "heading" || b.type === "article")) {
        const codeMeta = (book.codes || []).find((c) => c.id === b.code);
        parts.push(
          `<div class="code-banner" id="code-${escapeAttr(b.code)}">${escapeHtml((codeMeta && codeMeta.short) || b.codeShort || "")}<div class="sub">${escapeHtml((codeMeta && codeMeta.range) || b.codeTitle || "")}</div></div>`
        );
        lastCode = b.code;
      }
      if (b.type === "heading") {
        const cls = b.level === "pak" || b.level === "lak" || b.level === "trans" || b.level === "code" ? "chap" : "chap sub";
        const label = [b.label, b.title].filter(Boolean).join(" ");
        const flag = b.pendingFlag
          ? `<div class="pending-flag">${escapeHtml(b.pendingFlag)} <button type="button" class="pending-jump" data-jump="pending-amd11">ดูพระราชบัญญัติแก้ไข</button></div>`
          : "";
        parts.push(`<div class="${cls}" id="${escapeAttr(b.id)}">${escapeHtml(label)}${flag}</div>`);
      } else if (b.type === "article") {
        const inPlan = artInPlan(book, b);
        const marks = artMarks(book, b);
        // extra marks are drawn by CSS on an empty span so saved highlight offsets never move
        const star = (inPlan ? `<span class="plan-star" title="มาตราในแผนการท่อง">★</span>` : "") + `<span class="xst"></span>`;
        const paras = (b.paras || [])
          .map((p, i) => {
            const t = typeof p === "string" ? p : p.t;
            const ind = typeof p === "object" && p.ind;
            if (i === 0) {
              if (ind) return renderPara(t, true, star + escapeHtml(b.label) + " ");
              return `<p><span class="h">${star}${escapeHtml(b.label)}</span> ${escapeHtml(formatThaiText(t))}</p>`;
            }
            return renderPara(t, ind, "");
          })
          .join("");
        const flag = b.pendingFlag
          ? `<div class="pending-flag">${escapeHtml(b.pendingFlag)} <button type="button" class="pending-jump" data-jump="pending-amd11">ดูพระราชบัญญัติแก้ไข</button></div>`
          : "";
        const cls =
          (marks.any ? " in-plan" : "") + (marks.plan ? " is-plan" : "") + (marks.exam && !marks.plan ? " is-exam" : "") + (marks.mine ? " is-mine" : "");
        const myBtn = b.pending
          ? ""
          : `<button type="button" class="mystar-btn${marks.mine ? " on" : ""}" data-mystar="${escapeAttr(b.id)}" aria-pressed="${marks.mine ? "true" : "false"}" aria-label="ดาวของฉัน ${escapeAttr(b.label || "")}" title="ดาวของฉัน"></button>`;
        parts.push(`<div class="artblock${cls}" id="${escapeAttr(b.id)}" data-art="${escapeAttr(b.id)}">${myBtn}${flag}${paras}</div>`);
      } else if (b.type === "preamble" || b.type === "note") {
        const paras = (b.paras || []).map((p) => `<p>${escapeHtml(formatThaiText(typeof p === "string" ? p : p.t))}</p>`).join("");
        parts.push(`<div class="artblock" id="${escapeAttr(b.id)}"><p><span class="h">${escapeHtml(b.label || "")}</span></p>${paras}</div>`);
      }
    }
    if (inPending) parts.push(`</div>`);
    page.innerHTML = parts.join("");
    page.querySelectorAll(".topic-open-full").forEach((btn) => {
      btn.addEventListener("click", () => {
        const art = activeArt && activeArt.key ? activeArt : null;
        navigate(art ? "/ppp/" + art.key : "/ppp");
      });
    });
    page.querySelectorAll(".pending-jump").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = page.querySelector("#" + CSS.escape(btn.dataset.jump || "pending-amd11"));
        if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    page.querySelectorAll(".mystar-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.dataset.mystar;
        const on = toggleMine(book, id);
        onMineToggled(book, id, on);
      });
    });
    page.querySelectorAll(".artblock[data-art]").forEach((el) => {
      el.addEventListener("click", () => {
        const art = blockById(book, el.dataset.art);
        if (art) selectArt(art, false);
      });
    });
    $("pageBm").addEventListener("click", (e) => {
      e.stopPropagation();
      if (!activeArt) return;
      const on = toggleBookmark(book, activeArt);
      $("pageBm").classList.toggle("on", on);
      if (sideMode === "bm") renderSide();
    });
    paintHighlights();
  }

  function selectArt(art, scroll) {
    setActiveArt(art);
    if (scroll) scrollToArt(art.id, true);
    const book = current.book;
    const path = bookPath(book, art, art.code);
    if (location.hash.replace(/^#/, "") !== path) {
      history.replaceState(null, "", "#" + path);
    }
    $("gotoInput").value = toArab(art.key);
    if (art.code) {
      gotoCode = art.code;
      highlightGotoCodes([art.code]);
    }
  }
  function setActiveArt(art) {
    activeArt = art;
    $("page").querySelectorAll(".artblock.on").forEach((el) => el.classList.remove("on"));
    if (art) {
      const el = document.getElementById(art.id);
      if (el) el.classList.add("on");
      $("pageBm").hidden = false;
      $("pageBm").classList.toggle("on", isBookmarked(current.book.id, art.id));
    } else {
      $("pageBm").hidden = true;
    }
    highlightToc();
  }
  function scrollToArt(id, highlight) {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: "auto" });
    if (highlight) {
      const art = blockById(current.book, id);
      if (art && art.type === "article") setActiveArt(art);
    }
  }

  /* ---------- side pane (TOC / bookmarks) ---------- */
  function renderSide() {
    const nPlan = current ? planCount(current.book.id) : 0;
    const nMine = current ? myStarSet(current.book).size : 0;
    if ($("tabPlan")) {
      $("tabPlan").hidden = nPlan === 0 && nMine === 0;
      $("tabPlan").textContent = nPlan ? "ในแผน" : "ในแผน";
    }
    $("sideTitle").textContent =
      sideMode === "hl" ? "ไฮไลท์ของฉัน" : sideMode === "bm" ? "คั่นหน้า" : sideMode === "plan" ? "มาตราในแผน (" + toThai(nPlan) + ")" : "สารบัญ";
    $("tabToc").classList.toggle("on", sideMode === "toc");
    $("tabBm").classList.toggle("on", sideMode === "bm");
    if ($("tabPlan")) $("tabPlan").classList.toggle("on", sideMode === "plan");
    if ($("tabHl")) $("tabHl").classList.toggle("on", sideMode === "hl");
    if (sideMode === "bm") renderBookmarks();
    else if (sideMode === "plan") renderPlanList();
    else if (sideMode === "hl") renderHlList();
    else renderToc();
    renderSumBox();
  }

  async function loadSummary(bookId) {
    if (summaries.has(bookId)) return summaries.get(bookId);
    try {
      const res = await fetch("data/summaries/" + bookId + ".json");
      if (!res.ok) {
        summaries.set(bookId, null);
        return null;
      }
      const data = await res.json();
      summaries.set(bookId, data);
      return data;
    } catch (e) {
      summaries.set(bookId, null);
      return null;
    }
  }
  function sumArtByKey(book, key) {
    if (!book || !key) return null;
    const id = book.articles && book.articles[key];
    return id ? blockById(book, id) : null;
  }
  function renderSumBox() {
    const box = $("sumBox");
    if (!box) return;
    const book = current && current.book;
    const data = book ? summaries.get(book.id) : null;
    const show = !!(book && sideMode === "toc" && data && data.groups && data.groups.length);
    box.hidden = !show;
    if (!show) return;
    box.classList.toggle("open", sumOpen);
    const tog = $("sumToggle");
    if (tog) tog.setAttribute("aria-expanded", sumOpen ? "true" : "false");
    const n = data.groups.reduce((s, g) => s + ((g.rows && g.rows.length) || 0), 0);
    if ($("sumCount")) $("sumCount").textContent = toThai(n) + " มาตรา";
    const body = $("sumBody");
    if (!body) return;
    const bits = [];
    for (const g of data.groups) {
      const star = g.examStar ? `<span class="star">${escapeHtml(g.examStar)}</span>` : "";
      bits.push(`<div class="sum-g"><div class="sum-gh">${star}${escapeHtml(g.title)}</div>`);
      for (const row of g.rows || []) {
        const art = sumArtByKey(book, row.key);
        if (!art) continue;
        const planned = artInPlan(book, art);
        bits.push(
          `<button type="button" class="sum-row${planned ? " in-plan" : ""}" data-jump="${escapeAttr(art.id)}">` +
            `<span class="sum-num">${planned ? '<span class="mark">★</span>' : ""}ม.${escapeHtml(art.display)}</span>` +
            `<span class="sum-topic">${escapeHtml(row.topic)}</span>` +
            `</button>`
        );
      }
      bits.push("</div>");
    }
    body.innerHTML = bits.join("");
    body.querySelectorAll("[data-jump]").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.getAttribute("data-jump");
        const b = blockById(current.book, id);
        if (b && b.type === "article") selectArt(b, true);
        else scrollToArt(id, false);
        closeTocIfNarrow();
      });
    });
  }

  async function loadOverview(bookId) {
    if (overviews.has(bookId)) return overviews.get(bookId);
    try {
      const res = await fetch("data/overviews/" + bookId + ".json");
      if (!res.ok) {
        overviews.set(bookId, null);
        return null;
      }
      const data = await res.json();
      overviews.set(bookId, data && data.v === 2 ? data : null);
      return overviews.get(bookId);
    } catch (e) {
      overviews.set(bookId, null);
      return null;
    }
  }

  /* ---------- marks: plan ★ / exam ★ / my ★ ---------- */
  const MYSTAR_KEY = "laws-mystars-v1";
  let myStars = null;
  function starFamily(book) {
    return (book && (book.topicOf || book.id)) || "";
  }
  function loadMyStars() {
    if (!myStars) {
      try {
        myStars = JSON.parse(localStorage.getItem(MYSTAR_KEY) || "{}") || {};
      } catch (e) {
        myStars = {};
      }
    }
    return myStars;
  }
  function myStarSet(book) {
    return new Set(loadMyStars()[starFamily(book)] || []);
  }
  function isMine(book, id) {
    return (loadMyStars()[starFamily(book)] || []).indexOf(id) >= 0;
  }
  function toggleMine(book, id) {
    const s = loadMyStars();
    const f = starFamily(book);
    const arr = s[f] || [];
    const i = arr.indexOf(id);
    if (i >= 0) arr.splice(i, 1);
    else arr.push(id);
    s[f] = arr;
    try {
      localStorage.setItem(MYSTAR_KEY, JSON.stringify(s));
    } catch (e) {}
    return i < 0;
  }
  const examCache = new Map();
  function examSet(book) {
    const d = book && overviews.get(book.id);
    if (!d) return new Set();
    if (examCache.has(d)) return examCache.get(d);
    const s = new Set();
    for (const r of d.arts || []) if (r[3] & 2) s.add(r[0]);
    examCache.set(d, s);
    return s;
  }
  function artMarks(book, art) {
    const plan = artInPlan(book, art);
    const exam = !!art && examSet(book).has(art.id);
    const mine = !!art && isMine(book, art.id);
    return { plan, exam, mine, any: plan || exam || mine };
  }
  function applyArtMarks(el, m) {
    el.classList.toggle("in-plan", m.any);
    el.classList.toggle("is-plan", m.plan);
    el.classList.toggle("is-exam", m.exam && !m.plan);
    el.classList.toggle("is-mine", m.mine);
    const btn = el.querySelector(".mystar-btn");
    if (btn) {
      btn.classList.toggle("on", m.mine);
      btn.setAttribute("aria-pressed", m.mine ? "true" : "false");
    }
  }
  function refreshMarks(onlyId) {
    if (!current) return;
    const book = current.book;
    const sel = onlyId ? `.artblock[data-art="${cssEscape(onlyId)}"]` : ".artblock[data-art]";
    $("page").querySelectorAll(sel).forEach((el) => {
      const art = artIndex(book).get(el.dataset.art);
      if (art) applyArtMarks(el, artMarks(book, art));
    });
  }
  const artIndexCache = new WeakMap();
  function artIndex(book) {
    let m = artIndexCache.get(book);
    if (!m) {
      m = new Map();
      for (const b of book.blocks) if (b.type === "article") m.set(b.id, b);
      artIndexCache.set(book, m);
    }
    return m;
  }
  function onMineToggled(book, id, on) {
    refreshMarks(id);
    toast(on ? "ติดดาวของฉันแล้ว" : "เอาดาวของฉันออกแล้ว");
    renderOverview();
    if (sideMode === "toc" || sideMode === "plan") renderSide();
  }

  /* ---------- end-of-book ภาพรวม ---------- */
  function tocTintClass(item) {
    const d = current && overviews.get(current.book.id);
    if (!d || !item) return "";
    if (!d._tint) {
      d._tint = new Map();
      for (const h of d.headings || []) for (const id of h.tocIds || []) d._tint.set(id, h.family);
    }
    return d._tint.get(item.id) || "";
  }
  function ovStars(m) {
    return (
      (m.plan ? `<span class="ov-star p" title="ในแผน">★</span>` : "") +
      (m.exam && !m.plan ? `<span class="ov-star x" title="ออกสอบบ่อย">★</span>` : "") +
      (m.mine ? `<span class="ov-star m" title="ดาวของฉัน">★</span>` : "")
    );
  }
  function renderOverview() {
    const el = $("overviewMap");
    const btnWrap = $("ovGroup");
    const book = current && current.book;
    const data = book ? overviews.get(book.id) : null;
    if (!el) return;
    if (!data || !data.headings || !data.headings.length) {
      el.hidden = true;
      el.innerHTML = "";
      if (btnWrap) btnWrap.hidden = true;
      return;
    }
    el.hidden = false;
    if (btnWrap) btnWrap.hidden = false;
    el.dataset.layout = data.layout || "fit";
    el.classList.toggle("hide-topic", ovQuiz === "topic");
    el.classList.toggle("hide-num", ovQuiz === "num");
    const idx = artIndex(book);
    const mine = myStarSet(book);
    const groups = data.headings.map(() => []);
    const order = new Map();
    (data.arts || []).forEach((r, i) => {
      order.set(r[0], i);
      if (r[3] || mine.has(r[0])) {
        const g = groups[Math.min(r[2], groups.length - 1)];
        if (g) g.push(r);
      }
    });
    const total = groups.reduce((n, g) => n + g.length, 0);
    const first = idx.get((data.arts[0] || [])[0]);
    const last = idx.get((data.arts[data.arts.length - 1] || [])[0]);
    const range = data.rg || (first && last ? "ม." + first.display + "–" + last.display : "");
    const bits = [];
    bits.push(
      `<div class="ov-top">` +
        `<h2 class="ov-title"><span class="ov-kicker">ท้ายเล่ม</span> ${escapeHtml(data.title || "ภาพรวม")} ${escapeHtml(book.short || "")}</h2>` +
        `<div class="ov-range">${escapeHtml(range)} · ${toThai(total)} มาตราสำคัญ</div>` +
        `<div class="ov-legend"><span><span class="ov-star p">★</span>แผน</span><span><span class="ov-star x">★</span>ออกสอบ</span><span><span class="ov-star m">★</span>ของฉัน</span></div>` +
        `<div class="ov-quiz" role="group" aria-label="ซ่อนเพื่อท่อง">` +
        `<button type="button" data-ov-quiz="all"${ovQuiz === "all" ? ' class="on"' : ""}>แสดงทั้งหมด</button>` +
        `<button type="button" data-ov-quiz="topic"${ovQuiz === "topic" ? ' class="on"' : ""}>ซ่อนเรื่อง</button>` +
        `<button type="button" data-ov-quiz="num"${ovQuiz === "num" ? ' class="on"' : ""}>ซ่อนเลข</button>` +
        `</div></div>`
    );
    if (!total) {
      bits.push(`<div class="ov-note">เล่มนี้ยังไม่มีมาตราในแผนหรือสถิติข้อสอบ — แตะ ☆ ข้างมาตราในตัวบทเพื่อเพิ่มดาวของฉัน แล้วจะขึ้นที่หน้านี้</div>`);
    }
    bits.push(`<div class="ov-headings">`);
    data.headings.forEach((h, gi) => {
      const rows = groups[gi];
      const n = rows.length;
      const count = n ? "มาตราสำคัญ " + toThai(n) + " มาตรา" : "ไม่มีมาตราสำคัญ";
      bits.push(`<article class="ov-h ${escapeAttr(h.family || "f0")}${n ? "" : " zero"}" data-id="${escapeAttr(h.id)}">`);
      bits.push(`<div class="ov-hd"><span class="t">${escapeHtml(h.title)}</span><span class="n">${h.rg ? `<span class="rgx">${escapeHtml(h.rg)} · </span>` : ""}${escapeHtml(count)}</span></div>`);
      if (h.flow && h.flow.length) {
        bits.push(
          `<div class="ov-flow">` +
            h.flow.map((s) => `<span class="ov-step"><span class="rg">${escapeHtml(s.rg || "")}</span> ${escapeHtml(s.label)}</span>`).join("") +
            `</div>`
        );
      }
      if (n) {
        bits.push(`<div class="ov-list">`);
        let run = [];
        const flush = () => {
          if (!run.length) return;
          const wrap = run.length >= 2;
          if (wrap) bits.push(`<div class="ov-run">`);
          for (const r of run) {
            const art = idx.get(r[0]);
            const m = { plan: !!(r[3] & 1), exam: !!(r[3] & 2), mine: mine.has(r[0]) };
            bits.push(
              `<button type="button" class="ov-row${m.plan ? " plan" : ""}" data-jump="${escapeAttr(r[0])}">` +
                `<span class="ov-num">${ovStars(m)}ม.${escapeHtml(art ? art.display : "")}</span>` +
                `<span class="ov-topic">${escapeHtml(r[1] || "")}</span>` +
                `</button>`
            );
          }
          if (wrap) bits.push(`</div>`);
          run = [];
        };
        for (const r of rows) {
          if (run.length && order.get(r[0]) !== order.get(run[run.length - 1][0]) + 1) flush();
          run.push(r);
        }
        flush();
        bits.push(`</div>`);
      }
      bits.push(`</article>`);
    });
    bits.push(`</div>`);
    el.innerHTML = bits.join("");
    fitOverviewHeight();
    el.querySelectorAll("[data-ov-quiz]").forEach((b) => {
      b.addEventListener("click", () => {
        ovQuiz = b.getAttribute("data-ov-quiz") || "all";
        renderOverview();
      });
    });
    el.querySelectorAll("[data-jump]").forEach((b) => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-jump");
        if (!id || !current) return;
        const art = blockById(current.book, id);
        if (art && art.type === "article") selectArt(art, true);
        else scrollToArt(id, false);
      });
    });
  }
  // The overview is a normal scrolling page: it fills the visible stage width, scales with A−/A+
  // like the reader (CSS zoom), and picks its column count from the width left after zoom.
  function fitOverviewHeight() {
    const el = $("overviewMap");
    const sc = pageScroller();
    if (!el || !sc || el.hidden) return;
    const z = readerZoom || 1;
    const w = Math.max(240, (sc.clientWidth - 2) / z);
    el.style.width = w + "px";
    el.style.minHeight = (sc.clientHeight / z) + "px";
    const layout = el.dataset.layout || "fit";
    const colW = layout === "scroll" ? 400 : 360;
    const cols = Math.max(1, Math.min(3, Math.floor(w / colW)));
    el.dataset.cols = String(cols);
    scheduleOverviewRelayout();
  }
  // WebKit can keep stale card heights inside a CSS-zoomed subtree after a font swap or a
  // zoom/column change (wrapped topics then poke below the card). Re-run layout once it settles.
  let ovRelayoutTimer = 0;
  function scheduleOverviewRelayout() {
    clearTimeout(ovRelayoutTimer);
    ovRelayoutTimer = setTimeout(relayoutOverview, 180);
  }
  function relayoutOverview() {
    const el = $("overviewMap");
    if (!el || el.hidden) return;
    if (pinchActive) { scheduleOverviewRelayout(); return; }   // never detach touch targets mid-gesture
    const stale = [...el.querySelectorAll(".ov-h")].some((h) => h.scrollHeight > h.clientHeight + 1 || h.scrollWidth > h.clientWidth + 1);
    if (!stale) return;
    const anchor = readingAnchor();
    el.style.display = "none";
    void el.offsetHeight;
    el.style.display = "";
    holdAnchor(anchor);
  }
  if (document.fonts && document.fonts.addEventListener) {
    document.fonts.addEventListener("loadingdone", () => scheduleOverviewRelayout());
  }
  window.addEventListener("resize", () => requestAnimationFrame(fitOverviewHeight));
  if (window.ResizeObserver) {
    let roSc = null;
    const ro = new ResizeObserver(() => requestAnimationFrame(fitOverviewHeight));
    setInterval(() => {
      const sc = pageScroller();
      if (sc && sc !== roSc) { if (roSc) ro.unobserve(roSc); roSc = sc; ro.observe(sc); }
    }, 1000);
  }
  function jumpToOverview() {
    const el = $("overviewMap");
    if (!el || el.hidden) {
      toast("เล่มนี้ยังไม่มีภาพรวม");
      return;
    }
    closeTocIfNarrow();
    const sc = pageScroller();
    const go = () => {
      if (!sc) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      sc.scrollLeft = 0;
      const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      sc.scrollTo({ top: Math.max(0, top), left: 0, behavior: "smooth" });
    };
    requestAnimationFrame(go);
  }

  function renderPlanList() {
    $("sideBody").scrollTop = 0;
    const book = current.book;
    const entry = planEntry(book.id);
    const items = [];
    if (book.id === "evidence" && entry && entry.keys) {
      for (const x of entry.keys) {
        const art = book.blocks.find((b) => b.type === "article" && b.code === x.code && b.key === x.key);
        if (art) items.push(art);
      }
    } else if (entry && entry.keys) {
      for (const k of entry.keys) {
        const id = book.articles && book.articles[k];
        const art = id ? blockById(book, id) : null;
        if (art) items.push(art);
      }
    }
    const idx = artIndex(book);
    const mineItems = book.blocks.filter((b) => b.type === "article" && isMine(book, b.id));
    if (!items.length && !mineItems.length) {
      $("sideBody").innerHTML = `<div class="side-empty">ไม่มีมาตราในแผนการท่องสำหรับเล่มนี้ · แตะ ☆ ข้างมาตราเพื่อเพิ่มดาวของฉัน</div>`;
      return;
    }
    const row = (art, kind) => {
      const short = art.codeShort || (art.code ? art.code : "");
      return `<button type="button" class="bm-item ${kind}" data-jump="${escapeAttr(art.id)}"><div class="mn"><span class="st ${kind === "mine" ? "m" : "p"}">★</span> ${escapeHtml(short ? short + " " : "")}${escapeHtml(art.label)}</div><div class="wh">${escapeHtml(pathLabel(art) || (kind === "mine" ? "ดาวของฉัน" : "มาตราในแผนการท่อง"))}</div></button>`;
    };
    const html = [];
    if (mineItems.length) {
      html.push(`<div class="side-sub mine">ดาวของฉัน (${toThai(mineItems.length)})</div>`);
      html.push(mineItems.map((a) => row(a, "mine")).join(""));
    }
    if (items.length) {
      if (mineItems.length) html.push(`<div class="side-sub">ในแผน (${toThai(items.length)})</div>`);
      html.push(items.map((a) => row(a, "plan")).join(""));
    }
    void idx;
    $("sideBody").innerHTML = html.join("");
    $("sideBody").querySelectorAll("[data-jump]").forEach((el) => {
      el.addEventListener("click", () => {
        const b = blockById(current.book, el.getAttribute("data-jump"));
        if (b && b.type === "article") selectArt(b, true);
        else scrollToArt(el.getAttribute("data-jump"), false);
        closeTocIfNarrow();
      });
    });
  }
  function tocArtInPlan(book, a) {
    const fake = { type: "article", key: a.key, code: a.code || null, pending: false };
    return artInPlan(book, fake);
  }
  function renderToc() {
    $("sideBody").scrollTop = 0;
    const book = current.book;
    const bits = [];
    for (const item of book.toc || []) {
      const label = [item.label, item.title].filter(Boolean).join(" ");
      const tint = tocTintClass(item);
      const tintCls = tint ? " ov-tint " + tint : "";
      if (item.level === "code" || item.level === "pak" || item.level === "trans") {
        bits.push(`<div class="g${item.level === "code" ? " code" : ""}${tintCls}" role="button" data-jump="${escapeAttr(item.id)}">${escapeHtml(label)}</div>`);
      } else if (item.level === "lak" || item.level === "title") {
        bits.push(`<div class="i${tintCls}" role="button" data-jump="${escapeAttr(item.id)}">${escapeHtml(label)}</div>`);
      } else {
        bits.push(`<div class="i2${tintCls}" role="button" data-jump="${escapeAttr(item.id)}">${escapeHtml(label)}</div>`);
      }
      if (item.arts && item.arts.length && item.arts.length <= 40) {
        bits.push(
          `<div class="arts">${item.arts
            .map(
              (a) =>
                (() => {
                  const p = tocArtInPlan(book, a);
                  const x = !p && examSet(book).has(a.id);
                  const m = isMine(book, a.id);
                  const st =
                    (p ? `<span class="st p">★</span>` : "") + (x ? `<span class="st x">★</span>` : "") + (m ? `<span class="st m">★</span>` : "");
                  return `<span class="art${p || x || m ? " in-plan" : ""}${x ? " is-exam" : ""}${m ? " is-mine" : ""}" data-jump="${escapeAttr(a.id)}" data-art-chip="1" title="${escapeAttr((a.code ? a.code + " " : "") + "มาตรา " + a.display + " · กดค้างเพื่อติดดาวของฉัน")}">${st}${st ? " " : ""}ม.${escapeHtml(a.display)}</span>`;
                })()
            )
            .join("")}</div>`
        );
      }
    }
    $("sideBody").innerHTML = bits.join("") || `<div class="side-empty">ไม่มีสารบัญสำหรับเล่มนี้</div>`;
    $("sideBody").querySelectorAll("[data-art-chip]").forEach((el) => bindChipLongPress(el, book));
    $("sideBody").querySelectorAll("[data-jump]").forEach((el) => {
      el.addEventListener("click", (ev) => {
        if (el._lpFired || Date.now() < lpSuppressUntil) {
          el._lpFired = false;
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        const id = el.getAttribute("data-jump");
        const b = blockById(current.book, id);
        if (b && b.type === "article") selectArt(b, true);
        else scrollToArt(id, false);
        closeTocIfNarrow();
      });
    });
    highlightToc();
  }
  let lpSuppressUntil = 0;
  function bindChipLongPress(el, book) {
    let timer = null;
    let sx = 0;
    let sy = 0;
    const clear = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    el.addEventListener("pointerdown", (e) => {
      sx = e.clientX;
      sy = e.clientY;
      el._lpFired = false;
      clear();
      timer = setTimeout(() => {
        timer = null;
        el._lpFired = true;
        lpSuppressUntil = Date.now() + 700;
        const id = el.getAttribute("data-jump");
        const on = toggleMine(book, id);
        if (navigator.vibrate) {
          try { navigator.vibrate(15); } catch (err) {}
        }
        onMineToggled(book, id, on);
      }, 520);
    });
    el.addEventListener("pointermove", (e) => {
      if (timer && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) clear();
    });
    el.addEventListener("pointerup", clear);
    el.addEventListener("pointercancel", clear);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  function highlightToc() {
    $("sideBody").querySelectorAll(".on").forEach((el) => el.classList.remove("on"));
    if (!activeArt) return;
    const el = $("sideBody").querySelector(`[data-jump="${cssEscape(activeArt.id)}"]`);
    if (el) {
      el.classList.add("on");
      const wrap = el.closest(".i,.i2,.g");
      if (wrap) wrap.classList.add("on");
      el.scrollIntoView({ block: "nearest" });
    }
  }
  function renderBookmarks() {
    $("sideBody").scrollTop = 0;
    const list = (loadBookmarks()[current.book.id] || []);
    if (!list.length) {
      $("sideBody").innerHTML = `<div class="side-empty">ยังไม่มีคั่นหน้าในเล่มนี้<br>แตะริบบิ้นมุมหน้าเมื่ออยู่ที่มาตราที่ต้องการ</div>`;
      return;
    }
    $("sideBody").innerHTML = list
      .map(
        (x) =>
          `<button type="button" class="bm-item" data-jump="${escapeAttr(x.id)}"><div class="mn">${escapeHtml(x.codeShort ? x.codeShort + " " : "")}${escapeHtml(x.label)}</div><div class="wh">${escapeHtml(x.path || "")}</div></button>`
      )
      .join("");
    $("sideBody").querySelectorAll("[data-jump]").forEach((el) => {
      el.addEventListener("click", () => {
        const b = blockById(current.book, el.getAttribute("data-jump"));
        if (b && b.type === "article") selectArt(b, true);
        else scrollToArt(el.getAttribute("data-jump"), false);
        closeTocIfNarrow();
      });
    });
  }

  /* ---------- highlighter (Pencil = mark text ranges, finger = pan) ---------- */
  const HL_KEY = "laws-highlights-v1";
  const HL_PRESET = { g: "#9BE08A", r: "#FF7A7A", o: "#FFB347" };
  const HL_LEGACY = { y: "#FFD54A", p: "#FFC2D4", m: "#B6EED9", l: "#DDD0F5" };
  const HL_NEAREST = { y: "o", p: "r", m: "g", l: "c" };
  const HL_SEL = { g: "#9BE08A99", r: "#FF7A7A99", o: "#FFB34799" };
  const HL_CUSTOM_KEY = "laws-hl-custom-color";
  const HL_PALETTE = ["#9BE08A","#FF7A7A","#FFB347","#7C9CFF","#E85D9A","#2EC4B6","#9B59B6","#F4D35E","#FFD54A","#FFC2D4","#B6EED9","#DDD0F5","#3A3040"];
  let hlOn = false;
  let hlColor = "g";
  let hlCustomHex = "";
  try { hlCustomHex = localStorage.getItem(HL_CUSTOM_KEY) || ""; } catch (e) {}
  let hlErase = false;
  let hlDrag = null;
  let hlStore = null;

  function loadHlStore() {
    if (hlStore) return hlStore;
    try {
      hlStore = JSON.parse(localStorage.getItem(HL_KEY) || "{}") || {};
    } catch (e) {
      hlStore = {};
    }
    return hlStore;
  }
  function saveHlStore() {
    try { localStorage.setItem(HL_KEY, JSON.stringify(loadHlStore())); } catch (e) {}
  }
  function bookHlList() {
    if (!current) return [];
    return loadHlStore()[current.book.id] || [];
  }
  function setBookHlList(list) {
    if (!current) return;
    loadHlStore()[current.book.id] = list;
    saveHlStore();
  }
  function artTextNodes(el) {
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  function artNodeMap(el) {
    const nodes = artTextNodes(el);
    let pos = 0;
    return nodes.map((n) => {
      const start = pos;
      pos += n.nodeValue.length;
      return { node: n, start, end: pos };
    });
  }
  function unwrapHlMarks(root) {
    (root || $("page") || document).querySelectorAll("mark.hl").forEach((m) => {
      const p = m.parentNode;
      if (!p) return;
      while (m.firstChild) p.insertBefore(m.firstChild, m);
      p.removeChild(m);
      p.normalize();
    });
  }
  function wrapOffsets(artEl, start, end, color, id, hex) {
    if (!artEl || end <= start) return;
    const maps = artNodeMap(artEl);
    for (let i = maps.length - 1; i >= 0; i--) {
      const { node, start: ns, end: ne } = maps[i];
      if (ne <= start || ns >= end) continue;
      const a = Math.max(0, start - ns);
      const b = Math.min(node.nodeValue.length, end - ns);
      if (a >= b) continue;
      const mid = node.splitText(a);
      mid.splitText(b - a);
      const mark = document.createElement("mark");
      const known = (color && (HL_PRESET[color] || HL_LEGACY[color])) ? color : "c";
      mark.className = "hl hl-" + known;
      mark.dataset.hlId = id;
      const paintHex = hex || hexForColor(color, hex);
      if (paintHex) mark.dataset.hlHex = paintHex;
      if (known === "c" && paintHex) mark.style.background = hexWithAlpha(paintHex, 0.55);
      else if (paintHex && HL_LEGACY[color] && !HL_PRESET[color]) mark.style.background = paintHex;
      mid.parentNode.insertBefore(mark, mid);
      mark.appendChild(mid);
    }
  }
  function paintHighlights() {
    const page = $("page");
    if (!page) return;
    unwrapHlMarks(page);
    if (!current) return;
    for (const h of bookHlList()) {
      const art = page.querySelector(".artblock[data-art=\"" + cssEscape(h.artId) + "\"]") || document.getElementById(h.artId);
      if (!art) continue;
      wrapOffsets(art, h.start, h.end, h.color, h.id, h.hex || hexForColor(h.color, h.hex));
    }
    if (sideMode === "hl") renderHlList();
  }
  function rangeOffsets(artEl, range) {
    const maps = artNodeMap(artEl);
    const point = (container, offset) => {
      let n = container;
      let o = offset;
      if (n.nodeType !== 3) {
        if (n.childNodes[o]) { n = n.childNodes[o]; o = 0; }
        else if (n.childNodes[o - 1]) {
          n = n.childNodes[o - 1];
          o = n.nodeType === 3 ? n.nodeValue.length : 0;
        }
      }
      for (const m of maps) {
        if (m.node === n) return m.start + Math.max(0, Math.min(o, m.node.nodeValue.length));
        if (n && n.nodeType !== 3 && m.node.parentNode === n) {
          /* fall through */
        }
      }
      // if container is an element, find first/last text under it
      if (container.nodeType !== 3) {
        const nodes = artTextNodes(artEl);
        if (!nodes.length) return 0;
        if (offset <= 0) {
          const first = artNodeMap(artEl).find((m) => container.contains(m.node) || container === m.node.parentNode);
          return first ? first.start : 0;
        }
      }
      return null;
    };
    let a = point(range.startContainer, range.startOffset);
    let b = point(range.endContainer, range.endOffset);
    if (a == null || b == null) return null;
    if (a > b) { const t = a; a = b; b = t; }
    return { start: a, end: b };
  }
  function quoteFromOffsets(artEl, start, end) {
    const maps = artNodeMap(artEl);
    let s = "";
    for (const m of maps) {
      if (m.end <= start || m.start >= end) continue;
      const a = Math.max(0, start - m.start);
      const b = Math.min(m.node.nodeValue.length, end - m.start);
      s += m.node.nodeValue.slice(a, b);
    }
    return s.replace(/\u200B/g, "").replace(/\s+/g, " ").trim();
  }
  function addHlRecord(artId, start, end, color, quote, hex) {
    if (end - start < 1) return null;
    const list = bookHlList().slice();
    const id = "h" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    let col = color || hlColor;
    let recHex = hex || "";
    if (col && col.charAt(0) === "#") { recHex = col; col = "c"; }
    recHex = recHex || hexForColor(col);
    const rec = { id, artId, start, end, color: col, hex: recHex, quote: quote || "" };
    // merge same-color overlaps in the same article
    const merged = [];
    let used = rec;
    for (const h of list) {
      if (h.artId === used.artId && h.color === used.color && h.end >= used.start && h.start <= used.end) {
        used = {
          id: used.id,
          artId: used.artId,
          start: Math.min(h.start, used.start),
          end: Math.max(h.end, used.end),
          color: used.color,
          hex: used.hex || h.hex || recHex,
          quote: "",
        };
      } else merged.push(h);
    }
    const art = document.getElementById(artId) || ($("page") && $("page").querySelector(".artblock[data-art=\"" + cssEscape(artId) + "\"]"));
    if (art && !used.quote) used.quote = quoteFromOffsets(art, used.start, used.end);
    merged.push(used);
    setBookHlList(merged);
    paintHighlights();
    return used;
  }
  function removeHighlight(id) {
    setBookHlList(bookHlList().filter((h) => h.id !== id));
    paintHighlights();
  }
  function caretRangeAt(x, y) {
    if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      if (!p || !p.offsetNode) return null;
      const r = document.createRange();
      r.setStart(p.offsetNode, p.offset);
      r.collapse(true);
      return r;
    }
    return null;
  }
  function normalizeHex(hex) {
    if (!hex) return "";
    let h = String(hex).trim();
    if (h.charAt(0) !== "#") h = "#" + h;
    if (/^#[0-9a-fA-F]{3}$/.test(h)) {
      h = "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(h)) return "";
    return h.toUpperCase();
  }
  function hexWithAlpha(hex, a) {
    const h = normalizeHex(hex);
    if (!h) return hex || "";
    const r = parseInt(h.slice(1, 3), 16);
    const g = parseInt(h.slice(3, 5), 16);
    const b = parseInt(h.slice(5, 7), 16);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }
  function hexForColor(color, hex) {
    const fromHex = normalizeHex(hex);
    if (fromHex) return fromHex;
    if (color && color.charAt(0) === "#") return normalizeHex(color) || HL_PRESET.g;
    if (color === "c") return hlCustomHex || HL_LEGACY[color] || "#FF7A7A";
    if (HL_PRESET[color]) return HL_PRESET[color];
    if (HL_LEGACY[color]) return HL_LEGACY[color];
    return HL_PRESET.g;
  }
  function hlDebugOn() {
    try { return /(?:^|[?&])debug=1(?:&|$)/.test(location.search); } catch (e) { return false; }
  }
  function hlDebug(msg) {
    if (!hlDebugOn()) return;
    let el = $("hlDebugToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "hlDebugToast";
      el.className = "hl-debug-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
  }
  function describeHlEvt(e) {
    if (!e) return "none";
    const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || null;
    const parts = [e.type];
    if (e.pointerType) parts.push("pointerType=" + e.pointerType);
    if (t && t.touchType) parts.push("touchType=" + t.touchType);
    else if (e.type && e.type.indexOf("touch") === 0) parts.push("touchType=" + (t && t.touchType || "unset"));
    parts.push(hlOn ? "hlOn" : "hlOff");
    if (hlErase) parts.push("erase");
    return parts.join(" · ");
  }
  function stylusTouchFrom(e) {
    const list = [];
    if (e.touches) for (let i = 0; i < e.touches.length; i++) list.push(e.touches[i]);
    if (e.changedTouches) for (let i = 0; i < e.changedTouches.length; i++) list.push(e.changedTouches[i]);
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].touchType === "stylus") return list[i];
    }
    return null;
  }
  function isPenLike(e) {
    if (!e) return false;
    if (e.pointerType === "pen") return true;
    if (e.pointerType === "mouse" && hlOn) return true;
    if (stylusTouchFrom(e)) return true;
    return false;
  }
  function pointFromEvent(e) {
    const t = stylusTouchFrom(e) || (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (t) return { x: t.clientX, y: t.clientY };
    if (typeof e.clientX === "number") return { x: e.clientX, y: e.clientY };
    return null;
  }
  function clearHlSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) sel.removeAllRanges();
  }
  function artFromPoint(x, y, range) {
    let art = null;
    if (range && range.startContainer) {
      const n = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
      if (n && n.closest) art = n.closest(".artblock[data-art]");
    }
    if (!art) {
      const el = document.elementFromPoint(x, y);
      if (el && el.closest) art = el.closest(".artblock[data-art]");
    }
    return art;
  }
  function updateCustomSwatch() {
    const btn = $("btnHlCustom");
    if (!btn) return;
    const hex = normalizeHex(hlCustomHex);
    btn.classList.toggle("has-color", !!hex);
    if (hex) btn.style.setProperty("--custom-hex", hex);
    else btn.style.removeProperty("--custom-hex");
    const input = $("hlColorInput");
    if (input && hex) input.value = hex;
  }
  function chooseCustomHex(hex) {
    const n = normalizeHex(hex);
    if (!n) return;
    hlCustomHex = n;
    try { localStorage.setItem(HL_CUSTOM_KEY, n); } catch (e) {}
    updateCustomSwatch();
    setHlColor("c");
    const pal = $("hlPalette");
    if (pal) pal.hidden = true;
  }
  function openHlPicker() {
    const pal = $("hlPalette");
    if (pal) pal.hidden = !pal.hidden;
    if (pal && !pal.hidden) {
      const box = $("hlChips");
      if (box && !box.childElementCount) {
        HL_PALETTE.forEach((hex) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "hl-chip";
          b.style.background = hex;
          b.setAttribute("aria-label", hex);
          b.addEventListener("click", () => chooseCustomHex(hex));
          box.appendChild(b);
        });
      }
    }
  }
  function openNativeColor() {
    const input = $("hlColorInput");
    if (!input) return;
    if (hlCustomHex) input.value = hlCustomHex;
    try { input.click(); } catch (e) {}
  }
  function setHlMode(on) {
    hlOn = !!on;
    { const st = $("pageScroll"); if (st && st._hlTouch) st._hlTouch(hlOn); }
    if (!hlOn) hlErase = false;
    const root = $("view-reader");
    if (root) {
      root.classList.toggle("hl-on", hlOn);
      root.classList.toggle("hl-erase", hlOn && hlErase);
      root.style.setProperty("--hl-sel", HL_SEL[hlColor] || "transparent");
    }
    const btn = $("btnHl");
    if (btn) {
      btn.classList.toggle("on", hlOn);
      btn.setAttribute("aria-pressed", hlOn ? "true" : "false");
    }
    const tray = $("hlTray");
    if (tray) tray.hidden = !hlOn;
    if (!hlOn) {
      const pal = $("hlPalette");
      if (pal) pal.hidden = true;
    }
    const er = $("btnHlErase");
    if (er) {
      er.classList.toggle("on", hlErase);
      er.setAttribute("aria-pressed", hlErase ? "true" : "false");
    }
    $("hlTray") && $("hlTray").querySelectorAll(".hl-swatch").forEach((b) => {
      b.classList.toggle("on", !hlErase && b.dataset.hlColor === hlColor);
    });
    updateCustomSwatch();
    if (hlOn) clearHlSelection();
  }
  function setHlColor(c) {
    if (c === "c" && !hlCustomHex) {
      setHlMode(true);
      openHlPicker();
      return;
    }
    hlColor = c;
    hlErase = false;
    setHlMode(true);
  }
  function setHlErase(on) {
    hlErase = !!on;
    setHlMode(true);
  }
  function openHlList() {
    sideMode = "hl";
    openSidePanel();
    renderSide();
  }
  function renderHlList() {
    $("sideBody").scrollTop = 0;
    const list = bookHlList();
    if (!list.length) {
      $("sideBody").innerHTML = `<div class="side-empty">ยังไม่มีไฮไลท์ในเล่มนี้<br>เปิดโหมดปากกา แล้วใช้ Apple Pencil ขีดทับตัวบท</div>`;
      return;
    }
    const artLabel = (id) => {
      const b = current && blockById(current.book, id);
      return b && b.label ? b.label : "มาตรา";
    };
    $("sideBody").innerHTML = list
      .map((h) => {
        const hex = h.hex || hexForColor(h.color);
        const known = !!(HL_PRESET[h.color] || HL_LEGACY[h.color]);
        const custom = h.color === "c" || (!known && !!hex);
        const dotStyle = custom && hex ? " style=\"background:" + escapeAttr(hex) + "\"" : "";
        const dotClass = custom ? "c" : escapeAttr(h.color || "c");
        return `<button type="button" class="hl-item" data-hl-id="${escapeAttr(h.id)}" data-jump="${escapeAttr(h.artId)}"><span class="dot ${dotClass}"${dotStyle}></span><div><div class="mn">${escapeHtml(artLabel(h.artId))}</div><div class="qt">${escapeHtml(h.quote || "")}</div></div></button>`;
      })
      .join("");
    $("sideBody").querySelectorAll(".hl-item").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.getAttribute("data-jump");
        const b = blockById(current.book, id);
        if (b && b.type === "article") selectArt(b, true);
        else scrollToArt(id, false);
        const mark = $("page") && $("page").querySelector('mark.hl[data-hl-id="' + cssEscape(el.getAttribute("data-hl-id")) + '"]');
        if (mark) mark.scrollIntoView({ block: "center" });
        closeTocIfNarrow();
      });
    });
  }
  function bindHighlighter() {
    const stage = $("pageScroll") || $("page");
    if (!stage || stage._hlBound) return;
    stage._hlBound = true;

    const startStroke = (e) => {
      if (!hlOn) return;
      hlDebug(describeHlEvt(e));
      const mark = e.target && e.target.closest && e.target.closest("mark.hl");
      if (hlErase) {
        if (isPenLike(e) || (e.pointerType === "touch" && mark) || (e.type.indexOf("touch") === 0 && mark)) {
          /* eraser: pen always; also allow a tap on a mark */
        }
        if (mark) {
          e.preventDefault();
          e.stopPropagation();
          removeHighlight(mark.dataset.hlId);
          clearHlSelection();
          hlDebug(describeHlEvt(e) + " · erased");
        }
        return;
      }
      const pen = isPenLike(e);
      if (!pen) return;
      // Stop Scribble / native selection immediately, even if the caret miss-hits.
      e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      clearHlSelection();
      if (hlDrag) return;
      const pt = pointFromEvent(e);
      if (!pt) return;
      const r = caretRangeAt(pt.x, pt.y);
      const art = artFromPoint(pt.x, pt.y, r);
      if (!art || !r) {
        hlDebug(describeHlEvt(e) + " · no-caret");
        return;
      }
      try { if (e.pointerId != null && stage.setPointerCapture) stage.setPointerCapture(e.pointerId); } catch (err) {}
      hlDrag = {
        artId: art.dataset.art || art.id,
        anchor: r,
        last: r,
        src: e.type.indexOf("touch") === 0 ? "touch" : "pointer",
      };
      hlDebug(describeHlEvt(e) + " · stroke-start " + hlDrag.artId);
    };
    const moveStroke = (e) => {
      if (!hlDrag || !hlOn || hlErase) return;
      if (!isPenLike(e) && e.pointerType !== "mouse") return;
      e.preventDefault();
      const pt = pointFromEvent(e);
      if (!pt) return;
      const r = caretRangeAt(pt.x, pt.y);
      if (r) hlDrag.last = r;
    };
    const endStroke = (e) => {
      if (!hlDrag) return;
      if (e) {
        const pt = pointFromEvent(e);
        if (pt) {
          const r = caretRangeAt(pt.x, pt.y);
          if (r) hlDrag.last = r;
        }
      }
      const drag = hlDrag;
      hlDrag = null;
      clearHlSelection();
      const art = ($("page") && $("page").querySelector(".artblock[data-art=\"" + cssEscape(drag.artId) + "\"]")) || document.getElementById(drag.artId);
      if (!art) return;
      const a = rangeOffsets(art, drag.anchor);
      const b = rangeOffsets(art, drag.last);
      if (!a || !b) {
        hlDebug("stroke-end · no-offsets");
        return;
      }
      const start = Math.min(a.start, b.start);
      const end = Math.max(a.end, b.end, a.start, b.start);
      if (end - start < 1) {
        hlDebug("stroke-end · empty");
        return;
      }
      const rec = addHlRecord(drag.artId, start, end, hlColor, quoteFromOffsets(art, start, end), hexForColor(hlColor));
      hlDebug((e ? describeHlEvt(e) + " · " : "") + "stroke-end · mark=" + (rec ? rec.color : "fail") + " · " + (end - start) + "ch");
    };
    const cancelStroke = () => {
      hlDrag = null;
      clearHlSelection();
    };

    const onPointerDown = (e) => startStroke(e);
    const onPointerMove = (e) => moveStroke(e);
    const onPointerUp = (e) => endStroke(e);
    const onTouchStart = (e) => {
      if (!hlOn) return;
      if (e.touches && e.touches.length > 1) return; // let pinch through
      if (hlErase || isPenLike(e)) startStroke(e);
    };
    const onTouchMove = (e) => {
      if (!hlOn) return;
      if (hlDrag || isPenLike(e)) moveStroke(e);
    };
    const onTouchEnd = (e) => {
      if (!hlDrag) return;
      if (hlDrag.src === "pointer" && !stylusTouchFrom(e)) return;
      endStroke(e);
    };

    stage.addEventListener("pointerdown", onPointerDown, { passive: false });
    stage.addEventListener("pointermove", onPointerMove, { passive: false });
    stage.addEventListener("pointerup", onPointerUp, { passive: false });
    stage.addEventListener("pointercancel", cancelStroke);
    stage.addEventListener("touchcancel", cancelStroke);
    // Non-passive touch listeners make iOS wait for JS on every finger move, i.e. sticky scrolling.
    // They are only needed to swallow Apple-Pencil strokes / erase taps, so they exist ONLY while the pen is on.
    let touchBound = false;
    stage._hlTouch = (on) => {
      on = !!on;
      if (on === touchBound) return;
      touchBound = on;
      const f = on ? "addEventListener" : "removeEventListener";
      stage[f]("touchstart", onTouchStart, { passive: false });
      stage[f]("touchmove", onTouchMove, { passive: false });
      stage[f]("touchend", onTouchEnd, { passive: false });
    };
    stage._hlTouch(hlOn);

    document.addEventListener("selectstart", (e) => {
      if (!hlOn) return;
      const page = $("page");
      if (page && (page === e.target || page.contains(e.target))) {
        e.preventDefault();
        clearHlSelection();
      }
    });
    document.addEventListener("selectionchange", () => {
      if (hlOn && (hlDrag || hlErase)) clearHlSelection();
    });
  }
  function pageScroller() {
    return $("pageScroll") || $("page");
  }
  function updatePageBaseWidth() {
    const root = $("view-reader");
    const scroller = $("pageScroll");
    if (!root || !scroller || root.hidden) return;
    const avail = scroller.clientWidth;
    if (!avail) return;
    // Fill the stage beside สารบัญ (or the full stage in กว้าง).
    // Width is locked across zoom; only recomputed on stage size / orientation / กว้าง.
    const w = Math.max(280, avail - 4);
    root.style.setProperty("--page-base-width", w + "px");    fitOverviewHeight();
  }

  function clampZoom(z) {
    z = Number(z);
    if (!Number.isFinite(z)) return 1;
    return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) * 100) / 100;
  }
  function loadZoom() {
    try { return clampZoom(localStorage.getItem(ZOOM_KEY) || 1); } catch (e) { return 1; }
  }
  function loadWide() {
    try { return localStorage.getItem(WIDE_KEY) === "1"; } catch (e) { return false; }
  }
  let readerZoom = 1;
  let readerWide = false;

  // Reading anchor = the line-level element at the top edge of the viewport (a paragraph of the
  // first visible มาตรา, or a row of ภาพรวม) plus how far through it the top edge sits.
  // It never uses activeArt: the tapped/jumped article may not be the one on screen.
  function anchorCandidates(root, sel) {
    return root ? [...root.querySelectorAll(sel)] : [];
  }
  function firstVisible(nodes, top) {
    // nodes are in vertical order: binary search the first whose bottom passes the top edge
    let lo = 0, hi = nodes.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const r = nodes[mid].getBoundingClientRect();
      if (r.bottom > top + 1) { ans = mid; hi = mid - 1; } else lo = mid + 1;
    }
    return ans;
  }
  // Anchor on the exact point under the fingers (pinch focal point): the line of text/row there,
  // how far through it (frac, fracX) and where it sits on screen (x, y from the scroller corner).
  function pointAnchor(fx, fy) {
    const scroller = pageScroller();
    if (!scroller) return null;
    const box = scroller.getBoundingClientRect();
    const ov = $("overviewMap");
    let nodes;
    if (ov && !ov.hidden && ov.getBoundingClientRect().top < fy) {
      nodes = anchorCandidates(ov, ".ov-top, .ov-hd, .ov-flow, .ov-row");
    } else {
      nodes = [];
      for (const b of anchorCandidates($("page"), ".artblock")) {
        const r = b.getBoundingClientRect();
        if (r.bottom < box.top - 50) continue;
        if (r.top > box.bottom + 50) break;
        for (const c of b.children) if ((c.tagName === "P" || c.tagName === "DIV") && c.getBoundingClientRect().height > 0) nodes.push(c);
      }
    }
    let el = null, best = Infinity;
    for (const n of nodes) {
      const r = n.getBoundingClientRect();
      if (!r.height || r.bottom < box.top - 400 || r.top > box.bottom + 400) continue;
      const d = fy >= r.top && fy <= r.bottom ? 0 : Math.min(Math.abs(fy - r.top), Math.abs(fy - r.bottom));
      if (d < best) { best = d; el = n; if (d === 0) break; }
    }
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cl = (v) => Math.max(0, Math.min(1, v));
    return { el, hasPoint: true, frac: cl((fy - r.top) / r.height), fracX: cl((fx - r.left) / Math.max(1, r.width)),
             y: fy - box.top, x: fx - box.left, artId: null, relY: 0, relX: 0 };
  }
  function readingAnchor() {
    const scroller = pageScroller();
    if (!scroller) return null;
    const box = scroller.getBoundingClientRect();
    const top = box.top;
    let el = null;
    const ov = $("overviewMap");
    const blocks = anchorCandidates($("page"), ".artblock");
    let bi = firstVisible(blocks, top);
    if (bi >= 0 && blocks[bi].getBoundingClientRect().top < box.bottom) {
      const kids = [...blocks[bi].children].filter((c) => c.tagName === "P" || c.tagName === "DIV");
      el = kids.find((c) => { const r = c.getBoundingClientRect(); return r.height > 0 && r.bottom > top + 1; }) || blocks[bi];
    } else if (ov && !ov.hidden) {
      // cards sit in CSS columns, so rows are not vertically sorted: take the leftmost row crossing the top edge
      let bestL = Infinity;
      for (const n of anchorCandidates(ov, ".ov-top, .ov-hd, .ov-flow, .ov-row")) {
        const r = n.getBoundingClientRect();
        if (r.height > 0 && r.top <= top + 1 && r.bottom > top + 1 && r.left < bestL) { bestL = r.left; el = n; }
      }
      if (!el) {
        let bestT = Infinity;   // nothing crosses the edge exactly: the first row below it
        for (const n of anchorCandidates(ov, ".ov-top, .ov-hd, .ov-flow, .ov-row")) {
          const r = n.getBoundingClientRect();
          if (r.height > 0 && r.top > top && r.top < bestT) { bestT = r.top; el = n; }
        }
      }
    }
    if (!el) return { el: null, scrollTop: scroller.scrollTop, scrollLeft: scroller.scrollLeft };
    const r = el.getBoundingClientRect();
    const frac = r.height > 0 ? (top - r.top) / r.height : 0;
    const art = el.closest(".artblock");
    return { el, artId: art ? art.id : null, frac, relY: r.top - top, relX: r.left - box.left };
  }
  function restoreAnchor(anchor) {
    if (!anchor) return;
    const scroller = pageScroller();
    if (!scroller) return;
    const el = anchor.el;
    if (!el || !el.isConnected) {
      if (!el) { scroller.scrollTop = anchor.scrollTop || 0; scroller.scrollLeft = anchor.scrollLeft || 0; }
      return;
    }
    const box = scroller.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (anchor.hasPoint) {
      scroller.scrollTop += (r.top + anchor.frac * r.height) - (box.top + anchor.y);
      scroller.scrollLeft += (r.left + anchor.fracX * r.width) - (box.left + anchor.x);
      return;
    }
    if (anchor.frac >= 0 && anchor.frac <= 1) {
      // the same line of the same paragraph goes back to the top edge
      scroller.scrollTop += (r.top + anchor.frac * r.height) - box.top;
    } else {
      scroller.scrollTop += (r.top - box.top) - anchor.relY;
    }
    if (anchor.relX != null) scroller.scrollLeft += (r.left - box.left) - anchor.relX;
  }
  // Restore now (forces layout) and again while layout/fonts settle.
  let anchorSeq = 0;
  function holdAnchor(anchor, live) {
    if (!anchor) return;
    const seq = ++anchorSeq;
    const run = () => { if (seq === anchorSeq) restoreAnchor(anchor); };
    run();
    if (live) return;                  // mid-pinch: the next frame re-pins it, no timers piling up
    requestAnimationFrame(() => { run(); requestAnimationFrame(run); });
    setTimeout(run, 120);
    setTimeout(run, 320);
    setTimeout(run, 700);
  }

  function updateZoomChrome() {
    const label = $("zoomLabel");
    if (label) label.textContent = Math.round(readerZoom * 100) + "%";
    const out = $("btnZoomOut");
    const inn = $("btnZoomIn");
    if (out) out.disabled = readerZoom <= ZOOM_MIN + 0.001;
    if (inn) inn.disabled = readerZoom >= ZOOM_MAX - 0.001;
  }
  function applyZoom(z, opts) {
    opts = opts || {};
    const anchor = opts.anchor || (opts.keep !== false ? readingAnchor() : null);
    readerZoom = clampZoom(z);
    const root = $("view-reader");
    if (root) root.style.setProperty("--reader-zoom", String(readerZoom));
    updateZoomChrome();
    fitOverviewHeight();
    holdAnchor(anchor, !!opts.live);
    if (!opts.live) {
      try { localStorage.setItem(ZOOM_KEY, String(readerZoom)); } catch (e) {}
    }
  }
  function stepZoom(dir) {
    const eps = 0.001;
    let next = readerZoom;
    if (dir > 0) {
      next = ZOOM_STEPS.find((s) => s > readerZoom + eps);
      if (next == null) next = ZOOM_MAX;
    } else {
      const lower = ZOOM_STEPS.filter((s) => s < readerZoom - eps);
      next = lower.length ? lower[lower.length - 1] : ZOOM_MIN;
    }
    applyZoom(next);
  }
  function applyWide(on, opts) {
    opts = opts || {};
    const anchor = opts.anchor || (opts.keep !== false ? readingAnchor() : null);
    readerWide = !!on;
    const root = $("view-reader");
    if (root) root.classList.toggle("wide", readerWide);
    const btn = $("btnWide");
    if (btn) {
      btn.classList.toggle("on", readerWide);
      btn.setAttribute("aria-pressed", readerWide ? "true" : "false");
    }
    try { localStorage.setItem(WIDE_KEY, readerWide ? "1" : "0"); } catch (e) {}
    applyTocVisibility();
    updatePageBaseWidth();
    holdAnchor(anchor);
  }
  function openSidePanel() {
    if (readerWide) applyWide(false, { keep: true });
    if (window.matchMedia("(max-width: 900px)").matches) {
      $("sidePane").classList.add("open");
      localStorage.setItem(TOC_KEY, "1");
    }
  }

  function applyTocVisibility() {
    const toc = $("sidePane");
    if (!toc) return;
    if (readerWide) {
      toc.classList.remove("open");
      return;
    }
    const narrow = window.matchMedia("(max-width: 900px)").matches;
    if (narrow) toc.classList.toggle("open", localStorage.getItem(TOC_KEY) === "1" || sideMode === "bm");
    else toc.classList.add("open");
  }
  function closeTocIfNarrow() {
    if (window.matchMedia("(max-width: 900px)").matches) {
      $("sidePane").classList.remove("open");
      localStorage.setItem(TOC_KEY, "0");
    }
  }

  // Two-finger pinch (reader and ภาพรวม). One controller, driven by real touch events with Safari's
  // gesture events as a fallback. The anchor is the exact text line/row under the fingers, captured
  // once at the start and re-applied synchronously on every step (and while the reflow settles after
  // the fingers lift). Native scrolling and native page zoom are frozen for the duration, so only
  // our own scroll position moves the content.
  let pinchActive = false;
  let anchorHoldUntil = 0;
  function bindReaderPinch() {
    if (bindReaderPinch._bound) return;
    bindReaderPinch._bound = true;
    let pinch = null;
    let watchdog = 0;
    let raf = 0, pending = null;
    const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const mid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
    const readerOn = () => { const v = $("view-reader"); return v && !v.hidden; };
    const inStage = (x, y) => {
      const sc = $("pageScroll");
      if (!sc) return false;
      const r = sc.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    // The scroll lock is only ever held while a pinch is alive, and always has a way out.
    function release() {
      pinch = null;
      pending = null;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      clearInterval(watchdog); watchdog = 0;
      const sc = $("pageScroll");
      if (sc) sc.classList.remove("pinching");
      pinchActive = false;
    }
    function begin(fx, fy, mode, d) {
      const anchor = pointAnchor(fx, fy);
      if (!anchor) return false;
      pinch = { mode, startDist: d || 1, startZoom: readerZoom, anchor, lastTouch: Date.now(), fx, fy };
      pinchActive = true;
      const sc = $("pageScroll");
      if (sc) sc.classList.add("pinching");        // overflow:hidden only: our code owns the scroll position during the pinch
      clearInterval(watchdog);
      watchdog = setInterval(() => { if (!pinch || Date.now() - pinch.lastTouch > 1200) release(); }, 400);   // lost touchend/cancel
      return true;
    }
    function apply() {
      raf = 0;
      if (!pinch || !pending) return;
      const { scale, fx, fy } = pending; pending = null;
      const box = pageScroller().getBoundingClientRect();
      pinch.anchor.y = fy - box.top;      // fingers moving also pan the content with them
      pinch.anchor.x = fx - box.left;
      applyZoom(pinch.startZoom * scale, { live: true, anchor: pinch.anchor });
    }
    function update(scale, fx, fy) {          // one layout pass per frame, however fast touchmove fires
      if (!pinch) return;
      pinch.lastTouch = Date.now();
      pending = { scale, fx, fy };
      if (!raf) raf = requestAnimationFrame(apply);
    }
    function finish() {
      if (!pinch) return;
      const anchor = pinch.anchor;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (pending) {
        const box = pageScroller().getBoundingClientRect();
        anchor.y = pending.fy - box.top; anchor.x = pending.fx - box.left;
        applyZoom(pinch.startZoom * pending.scale, { live: true, anchor });
        pending = null;
      }
      release();                               // unlock first: a finger that is still down scrolls natively
      applyZoom(readerZoom, { anchor });       // saves the zoom and holds the anchor while layout settles
      anchorHoldUntil = Date.now() + 750;
    }
    function onStart(e) {
      if (!readerOn()) return;
      const n = e.touches ? e.touches.length : 0;
      if (n < 2) { anchorSeq++; anchorHoldUntil = 0; if (pinch || pinchActive) release(); return; }  // a fresh single touch can never inherit a lock
      if (n !== 2) return;
      if (pinch) release();                     // stale pinch from a lost end event
      const a = e.touches[0], b = e.touches[1];
      const d = dist(a, b);
      const m = mid(a, b);
      if (d < 16 || !inStage(m.x, m.y)) return;
      begin(m.x, m.y, "touch", d);
    }
    // passive: never blocks scrolling. Single-finger moves cost one compare.
    function onMove(e) {
      if (!pinch) {
        if (anchorHoldUntil) { anchorSeq++; anchorHoldUntil = 0; }   // user scrolls: stop re-pinning the old anchor
        return;
      }
      if (pinch.mode !== "touch") return;
      const n = e.touches ? e.touches.length : 0;
      if (n !== 2) return;
      const m = mid(e.touches[0], e.touches[1]);
      update(dist(e.touches[0], e.touches[1]) / pinch.startDist, m.x, m.y);
    }
    function onEnd(e) {
      const n = e.touches ? e.touches.length : 0;
      if (pinch && pinch.mode === "touch" && (n < 2 || e.type === "touchcancel")) finish();
      else if (n === 0 && pinchActive) release();
    }
    const P = { passive: true, capture: true };
    document.addEventListener("touchstart", onStart, P);
    document.addEventListener("touchmove", onMove, P);
    document.addEventListener("touchend", onEnd, P);
    document.addEventListener("touchcancel", onEnd, P);
    document.addEventListener("visibilitychange", () => { if (document.hidden) release(); });
    window.addEventListener("pagehide", release);
    window.addEventListener("blur", release);
    // Safari gesture events: block native page zoom; drive the zoom from them only if touch events are not arriving
    document.addEventListener("gesturestart", (e) => {
      if (!readerOn()) return;
      e.preventDefault();
      if (!pinch) {
        const fx = e.clientX != null && e.clientX > 0 ? e.clientX : innerWidth / 2;
        const fy = e.clientY != null && e.clientY > 0 ? e.clientY : innerHeight / 2;
        if (inStage(fx, fy)) begin(fx, fy, "gesture", 1);
      }
    }, { passive: false, capture: true });
    document.addEventListener("gesturechange", (e) => {
      if (!readerOn()) return;
      e.preventDefault();
      if (!pinch) return;
      if (pinch.mode === "touch") {
        if (Date.now() - pinch.lastTouch < 150) return;
        pinch.mode = "gesture";
        pinch.startZoom = readerZoom / (e.scale || 1);
      }
      const fx = e.clientX > 0 ? e.clientX : pinch.fx, fy = e.clientY > 0 ? e.clientY : pinch.fy;
      update(e.scale || 1, fx, fy);
    }, { passive: false, capture: true });
    document.addEventListener("gestureend", (e) => {
      if (readerOn()) e.preventDefault();
      if (pinch && pinch.mode === "gesture") finish();
    }, { passive: false, capture: true });
  }

  /* ---------- goto / search ---------- */
  const SUFFIX_ORDER = ["ทวิ", "ตรี", "จัตวา", "เบญจ", "สัตต", "อัฏฐ", "นว", "ทศ"];
  function keyTuple(k) {
    const n = normalizeKey(k);
    const m = n.match(new RegExp("^([0-9]+)(?:/([0-9]+))?(" + SUFFIX_ORDER.join("|") + ")?$"));
    if (!m) return [1e9, 0, 99];
    const suf = m[3] || "";
    return [Number(m[1]), Number(m[2] || 0), suf ? SUFFIX_ORDER.indexOf(suf) + 1 : 0];
  }
  function keyCmp(a, b) {
    const A = keyTuple(a), B = keyTuple(b);
    for (let i = 0; i < 3; i++) if (A[i] !== B[i]) return A[i] - B[i];
    return 0;
  }
  function keyInRanges(k, ranges) {
    return (ranges || []).some((r) => keyCmp(r[0], k) <= 0 && keyCmp(k, r[1]) <= 0);
  }
  function pppTopicHits(key, exceptId) {
    const list = (catalog && catalog.pppTopics && catalog.pppTopics.books) || [];
    return list.filter((t) => t.id !== exceptId && keyInRanges(key, t.ranges));
  }
  function hideArtOffer() {
    const el = $("artOffer");
    if (el) el.hidden = true;
  }
  function showArtOffer(raw, key, hits) {
    const el = $("artOffer");
    if (!el) {
      toast("มาตรานี้อยู่ในเล่มอื่นของ ป.พ.พ.");
      return;
    }
    $("artOfferTitle").textContent = "ไม่พบมาตรา " + (toThai(key) || raw) + " ในเล่มนี้";
    $("artOfferBody").textContent = "มาตรานี้อยู่ใน ป.พ.พ. — เปิดในเล่มที่ตรงเรื่อง หรือในฉบับเต็ม";
    const actions = $("artOfferActions");
    actions.innerHTML = "";
    const add = (label, path, primary) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = primary ? "btn pri" : "btn";
      b.textContent = label;
      b.addEventListener("click", () => {
        hideArtOffer();
        navigate(path);
      });
      actions.appendChild(b);
    };
    hits.forEach((t) => {
      add("เปิดใน " + t.short + (t.rangeLabel ? " (" + t.rangeLabel + ")" : ""), "/" + t.id + "/" + key, true);
    });
    add("เปิดใน ป.พ.พ. ทั้งฉบับ", "/ppp/" + key, hits.length === 0);
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn";
    cancel.textContent = "ยกเลิก";
    cancel.addEventListener("click", hideArtOffer);
    actions.appendChild(cancel);
    el.hidden = false;
  }

  function doGoto() {
    if (!current) return;
    const raw = $("gotoInput").value;
    const book = current.book;
    if (book.compiled) {
      const hits = findArticlesAnyCode(book, raw);
      if (!hits.length) {
        toast("ไม่พบมาตรานี้ในเล่มพยาน (ป.วิ.พ. ม.๘๔–๑๓๐ หรือ ป.วิ.อ. ม.๒๒๖–๒๔๔/๑)");
        return;
      }
      if (gotoCode) {
        const hit = hits.find((h) => h.code === gotoCode) || null;
        if (hit) {
          selectArt(hit, true);
          return;
        }
        toast("มาตรานี้ไม่ได้อยู่ใน " + ((book.codes || []).find((c) => c.id === gotoCode) || {}).short + " — อยู่ที่ " + hits.map((h) => h.codeShort).join(" และ "));
        highlightGotoCodes(hits.map((h) => h.code));
        if (hits.length === 1) {
          gotoCode = hits[0].code;
          selectArt(hits[0], true);
        }
        return;
      }
      if (hits.length === 1) {
        gotoCode = hits[0].code;
        highlightGotoCodes([gotoCode]);
        selectArt(hits[0], true);
        return;
      }
      highlightGotoCodes(hits.map((h) => h.code));
      toast("มาตรานี้มีในทั้ง ป.วิ.พ. และ ป.วิ.อ. — เลือกประมวลทางซ้ายแล้วกดไปอีกครั้ง");
      return;
    }
    const art = findArticle(book, raw);
    if (!art) {
      if (book.topicOf === "ppp") {
        const key = normalizeKey(raw);
        const hits = key ? pppTopicHits(key, book.id) : [];
        if (key && (hits.length || keyInRanges(key, book.ranges))) {
          /* keyInRanges on current would mean data mismatch; still offer full */
        }
        if (key && hits.length) {
          showArtOffer(raw.trim(), key, hits);
          return;
        }
        toast("ไม่พบมาตรา " + raw.trim() + " ใน ป.พ.พ.");
        return;
      }
      toast("ไม่พบมาตรา " + raw.trim() + " ในเล่มนี้ (ถ้ามีทวิ/ตรี พิมพ์ต่อท้าย เช่น 127ทวิ)");
      return;
    }
    selectArt(art, true);
  }

  function doSearch(q) {
    q = (q || "").trim();
    if (!q || !current) return;
    const book = current.book;
    const qn = q.toLowerCase();
    const qArab = toArab(q);
    const hits = [];
    for (const b of book.blocks) {
      if (b.type !== "article") continue;
      const text = (b.paras || []).map((p) => (typeof p === "string" ? p : p.t)).join(" ");
      const hay = b.label + " " + text;
      const idx = hay.indexOf(q);
      const idx2 = toArab(hay).indexOf(qArab);
      const at = idx >= 0 ? idx : idx2;
      if (at < 0) continue;
      const src = idx >= 0 ? hay : toArab(hay);
      const needle = idx >= 0 ? q : qArab;
      const start = Math.max(0, at - 40);
      let snip = src.slice(start, at + needle.length + 80);
      if (start > 0) snip = "…" + snip;
      if (at + needle.length + 80 < src.length) snip += "…";
      hits.push({ art: b, snip, q: idx >= 0 ? q : needle });
      if (hits.length >= 80) break;
    }
    openSearch(q, hits);
  }
  function openSearch(q, hits) {
    searchOpen = true;
    $("readSplit").hidden = true;
    $("searchPane").hidden = false;
    $("searchQ").textContent = q;
    $("searchN").textContent = hits.length ? "พบ " + toThai(hits.length) + " แห่ง" : "ไม่พบในเล่มนี้";
    $("searchHits").innerHTML = hits
      .map((h, i) => {
        const marked = escapeHtml(h.snip).replaceAll(escapeHtml(h.q), "<mark>" + escapeHtml(h.q) + "</mark>");
        return `<button type="button" class="hit" data-i="${i}">
          <div class="k"><span class="mn">${escapeHtml(h.art.codeShort ? h.art.codeShort + " " : "")}${escapeHtml(h.art.label)}</span>
          <span class="wh">${escapeHtml(pathLabel(h.art))}</span></div>
          <div class="sn">${marked}</div>
        </button>`;
      })
      .join("");
    $("searchHits").querySelectorAll(".hit").forEach((el, i) => {
      el.addEventListener("click", () => {
        closeSearch();
        selectArt(hits[i].art, true);
      });
    });
  }
  function closeSearch() {
    searchOpen = false;
    $("searchPane").hidden = true;
    $("readSplit").hidden = false;
  }

  /* ---------- theme ---------- */
  function applyTheme(name) {
    document.body.classList.remove("sepia", "dark");
    if (name === "sepia") document.body.classList.add("sepia");
    if (name === "dark") document.body.classList.add("dark");
    localStorage.setItem(THEME_KEY, name);
    $("themeGroup").querySelectorAll("[data-theme]").forEach((b) => {
      b.classList.toggle("on", b.dataset.theme === name);
    });
    if (document.body.classList.contains("ls")) {
      setThemeColor(name === "dark" ? "#15171c" : name === "sepia" ? "#3d3426" : "#1f3a5f");
    } else {
      setThemeColor("#FFFCF9");
    }
  }

  /* ---------- offline / SW ---------- */
  function setStatus(kind, text) {
    shelfStatus.textContent = text;
    shelfStatus.className = "pill" + (kind === "ok" ? " ok" : "");
  }
  async function registerSW() {
    if (!("serviceWorker" in navigator)) {
      setStatus("", "โหมดออนไลน์");
      return;
    }
    try {
      const reg = await navigator.serviceWorker.register("sw.js", { scope: "./" });
      await navigator.serviceWorker.ready;
      // prefetch remaining books so the first open leaves the app fully offline
      prefetchAll();
      if (reg.update) reg.update().catch(() => {});
    } catch (e) {
      setStatus("", "ยังไม่พร้อมออฟไลน์");
    }
  }
  async function prefetchAll() {
    if (!catalog) return;
    const files = ["data/catalog.json", "data/plan_arts.json", "data/vocab.json"].concat(catalog.books.map((b) => "data/" + b.file));
    let done = 0;
    setStatus("", "กำลังเก็บในเครื่อง… ๐/" + toThai(files.length));
    // fetch through SW so they land in the cache
    const queue = files.slice();
    const workers = new Array(3).fill(null).map(async () => {
      while (queue.length) {
        const f = queue.shift();
        try {
          await fetch(f, { cache: "reload" });
        } catch (e) {}
        done++;
        if (!navigator.onLine || done < files.length) {
          setStatus("", "กำลังเก็บในเครื่อง… " + toThai(done) + "/" + toThai(files.length));
        }
      }
    });
    await Promise.all(workers);
    setStatus("ok", navigator.onLine ? "พร้อมออฟไลน์" : "ออฟไลน์");
  }
  function syncOnline() {
    if (shelfStatus.textContent.startsWith("กำลังเก็บ")) return;
    if (!navigator.onLine) setStatus("ok", "ออฟไลน์");
    else if (navigator.serviceWorker && navigator.serviceWorker.controller) setStatus("ok", "พร้อมออฟไลน์");
  }

  /* ---------- helpers ---------- */
  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, "&#39;");
  }
  function cssEscape(s) {
    if (window.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/"/g, '\\"');
  }

  /* ---------- events ---------- */
  $("btnBack").addEventListener("click", () => navigate(readerBackPath(current && current.book)));
  $("shelfBack").addEventListener("click", () => navigate(shelfBackPath()));
  $("btnGoto").addEventListener("click", doGoto);
  $("gotoInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      doGoto();
    }
  });
  $("gotoInput").addEventListener("input", () => {
    if (!current || !current.book.compiled) return;
    const hits = findArticlesAnyCode(current.book, $("gotoInput").value);
    if (hits.length) highlightGotoCodes(hits.map((h) => h.code));
  });
  $("searchInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      doSearch($("searchInput").value);
    }
  });
  $("btnCloseSearch").addEventListener("click", closeSearch);
  if ($("btnOverview")) {
    $("btnOverview").addEventListener("click", jumpToOverview);
  }
  $("tabToc").addEventListener("click", () => {
    sideMode = "toc";
    openSidePanel();
    renderSide();
  });
  if ($("sumToggle")) {
    $("sumToggle").addEventListener("click", () => {
      sumOpen = !sumOpen;
      localStorage.setItem(SUM_OPEN_KEY, sumOpen ? "1" : "0");
      renderSumBox();
    });
  }
  $("tabPlan").addEventListener("click", () => {
    sideMode = "plan";
    openSidePanel();
    renderSide();
  });
  $("tabBm").addEventListener("click", () => {
    sideMode = "bm";
    openSidePanel();
    renderSide();
  });
  if ($("tabHl")) {
    $("tabHl").addEventListener("click", () => {
      sideMode = "hl";
      openSidePanel();
      renderSide();
    });
  }
  if ($("btnHl")) $("btnHl").addEventListener("click", () => setHlMode(!hlOn));
  if ($("hlTray")) {
    $("hlTray").querySelectorAll("[data-hl-color]").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.dataset.hlColor === "c") {
          if (hlCustomHex && hlColor !== "c") setHlColor("c");
          else openHlPicker();
          return;
        }
        setHlColor(b.dataset.hlColor);
      });
    });
  }
  if ($("btnHlNativePick")) $("btnHlNativePick").addEventListener("click", openNativeColor);
  if ($("hlColorInput")) {
    $("hlColorInput").addEventListener("input", (e) => chooseCustomHex(e.target.value));
    $("hlColorInput").addEventListener("change", (e) => chooseCustomHex(e.target.value));
  }
  if ($("btnHlErase")) $("btnHlErase").addEventListener("click", () => setHlErase(!hlErase));
  if ($("btnHlList")) $("btnHlList").addEventListener("click", openHlList);
  bindHighlighter();
  updateCustomSwatch();
  // debug hook (harmless if unused): add/inspect highlights from tests
  window.__lawsHl = {
    addByQuote(artId, quote, color) {
      const art = document.getElementById(artId) || ($("page") && $("page").querySelector("[data-art=\"" + artId + "\"]"));
      if (!art) return null;
      const maps = artNodeMap(art);
      let full = "";
      for (const m of maps) full += m.node.nodeValue;
      const q = String(quote).replace(/​/g, "");
      const norm = full.replace(/​/g, "");
      // map quote onto raw offsets including ZWSP
      const idx = norm.indexOf(q);
      if (idx < 0) return null;
      let seen = 0, start = -1, end = -1;
      for (let i = 0; i < full.length; i++) {
        if (full[i] === "​") continue;
        if (seen === idx && start < 0) start = i;
        seen++;
        if (seen === idx + q.length) { end = i + 1; break; }
      }
      if (start < 0 || end < 0) return null;
      return addHlRecord(artId, start, end, color || hlColor, q);
    },
    setMode: setHlMode,
    setColor: setHlColor,
    setErase: setHlErase,
    setCustomHex: chooseCustomHex,
    customHex: () => hlCustomHex,
    openList: openHlList,
    paint: paintHighlights,
  };
  $("btnZoomOut").addEventListener("click", () => stepZoom(-1));
  $("btnZoomIn").addEventListener("click", () => stepZoom(1));
  $("btnWide").addEventListener("click", () => applyWide(!readerWide));
  const artOffer = $("artOffer");
  if (artOffer) {
    artOffer.addEventListener("click", (e) => {
      if (e.target === artOffer) hideArtOffer();
    });
  }
  bindReaderPinch();
  $("themeGroup").querySelectorAll("[data-theme]").forEach((b) => {
    b.addEventListener("click", () => applyTheme(b.dataset.theme));
  });
  window.addEventListener("hashchange", applyRoute);
  window.addEventListener("resize", () => {
    applyTocVisibility();
    const root = $("view-reader");
    if (root && !root.hidden) {
      const anchor = readingAnchor();
      updatePageBaseWidth();
      holdAnchor(anchor);
    }
  });
  window.addEventListener("online", syncOnline);
  window.addEventListener("offline", syncOnline);

  applyTheme(localStorage.getItem(THEME_KEY) || "light");
  applyZoom(loadZoom(), { keep: false });
  applyWide(loadWide(), { keep: false });

  (async function boot() {
    try {
      await loadCatalog();
      renderShelf();
      await applyRoute();
      setStatus("", "กำลังเตรียมออฟไลน์");
      registerSW();
    } catch (e) {
      shelfMain.innerHTML = `<p class="muted" style="padding:24px;text-align:center">โหลดชั้นหนังสือไม่สำเร็จ — เปิดตอนมีเน็ตครั้งแรก แล้วครั้งต่อไปจะใช้ได้แม้ไม่มีเน็ต</p>`;
      setStatus("", "โหลดไม่สำเร็จ");
    }
  })();
})();
