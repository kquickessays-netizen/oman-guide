/* =============================================================================
   ar.js  The Arabic site's on-screen translator. Loaded only by /ar/ (after
   data/content-ar.js, before app.js).

   The place text is already Arabic (content-ar.js lays it over the data). What is
   left is the app's own wording: buttons, headings, labels, counts. app.js draws
   those in English; this swaps each one for its Arabic the moment it appears,
   before the screen paints, from window.OMAN_AR.ui (exact matches) and the
   patterns below (counts, months, "Best Oct to Apr"...). A string with no Arabic
   yet simply stays English, so nothing breaks while the translation grows.
   It never touches what the code reads back: only text nodes and the
   placeholder / aria-label / title / alt attributes.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.OMAN_AR || {}, UI = A.ui || {}, D = window.OMAN_DATA || {};

  /* English place names -> Arabic names, so a name in a link, footer or list follows too */
  (D.spots || []).concat(D.itineraries || []).forEach(function (s) { if (s.name_en && s.name && s.name !== s.name_en && UI[s.name_en] == null) UI[s.name_en] = s.name; });

  var MONTH = { Jan: "يناير", Feb: "فبراير", Mar: "مارس", Apr: "أبريل", May: "مايو", Jun: "يونيو", Jul: "يوليو",
    Aug: "أغسطس", Sep: "سبتمبر", Oct: "أكتوبر", Nov: "نوفمبر", Dec: "ديسمبر",
    January: "يناير", February: "فبراير", March: "مارس", April: "أبريل", June: "يونيو", July: "يوليو",
    August: "أغسطس", September: "سبتمبر", October: "أكتوبر", November: "نوفمبر", December: "ديسمبر" };
  var MON = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December)";
  function months(s) {                                   /* "Oct–Apr" -> "من أكتوبر إلى أبريل", "Year-round" -> "طول السنة" */
    if (/^(year-round|all year)$/i.test(s)) return "طول السنة";
    var m = new RegExp("^" + MON + "\\s*[–-]\\s*" + MON + "$").exec(s);
    if (m) return "من " + MONTH[m[1]] + " إلى " + MONTH[m[2]];
    m = new RegExp("^" + MON + " to " + MON + "$").exec(s);
    if (m) return "من " + MONTH[m[1]] + " إلى " + MONTH[m[2]];
    s = s.replace(new RegExp(MON + "\\s*[–-]\\s*" + MON, "g"), function (x, a, b) { return "من " + MONTH[a] + " إلى " + MONTH[b]; });
    return s.replace(new RegExp("\\b" + MON + "\\b", "g"), function (x) { return MONTH[x]; });
  }
  /* Arabic counting: 1 خطوة وحدة, 2 خطوتين, 3 to 10 خطوات, 11+ خطوة */
  function count(n, one, two, few, many) {
    n = +n;
    if (n === 1) return one;
    if (n === 2) return two;
    return n + " " + (n >= 3 && n <= 10 ? few : many);
  }
  /* helpers for the message lines: dates ("Sat 6 Dec 2026"), guest counts ("2 adults, 1 child"),
     lists of the app's own labels, and any "OMR 30" left inside a line */
  var DAY = { Sun: "الأحد", Mon: "الاثنين", Tue: "الثلاثاء", Wed: "الأربعاء", Thu: "الخميس", Fri: "الجمعة", Sat: "السبت" };
  function dateAr(s) {
    return s.replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/g, function (d) { return DAY[d]; })
      .replace(new RegExp("\\b" + MON + "\\b", "g"), function (x) { return MONTH[x]; })
      .replace(/ to /g, " إلى ");
  }
  function each(s, sep, join) { return s.split(sep).map(function (x) { var y = lookup(x); return y != null ? y : x; }).join(join); }
  function guests(s) { return s.split(" · ").map(function (p) { return each(p, ", ", "، "); }).join(" · "); }
  function list(s) { return each(s, ", ", "، "); }
  function omr(s) { return s.replace(/~?OMR [0-9.,]+/g, function (p) { return cur(p); }); }
  /* a price as the app writes it: "OMR 3", "$26", "€24", with a leading "~" for about */
  var PR = "(~?(?:OMR |[$€£])[0-9.,]+)";
  function cur(p) { var about = p.charAt(0) === "~", v = about ? p.slice(1) : p; v = /^OMR /.test(v) ? v.slice(4) + " ريال" : v; return (about ? "حوالي " : "") + v; }
  var PATTERNS = [
    [/^(\d+) steps?$/, function (m) { return count(m[1], "خطوة وحدة", "خطوتين", "خطوات", "خطوة"); }],
    [/^(\d+) things?$/, function (m) { return count(m[1], "شي واحد", "شيئين", "أشياء", "شي"); }],
    [/^(\d+) items?$/, function (m) { return count(m[1], "غرض واحد", "غرضين", "أغراض", "غرض"); }],
    [/^(\d+) tips?$/, function (m) { return count(m[1], "نصيحة وحدة", "نصيحتين", "نصايح", "نصيحة"); }],
    [/^(\d+) places?$/, function (m) { return count(m[1], "مكان واحد", "مكانين", "أماكن", "مكان"); }],
    [/^In season now \(best (.+)\)\.?$/, function (m) { return "هذا وقته الحين (أحسن وقت " + months(m[1]) + ")."; }],
    [/^Best (.+?)\. Go at first light or after 4pm, and carry more water than feels reasonable\.$/, function (m) { return "أحسن وقت " + months(m[1]) + ". روح مع أول ضوء أو بعد الساعة 4 العصر، وخذ ماي أكثر مما تتوقع."; }],
    [/^The khareef runs (.+?)\. Outside it: sunny, quiet, and no waterfalls\.$/, function (m) { return "موسم الخريف " + months(m[1]) + ". برا الموسم: شمس، وهدوء، وما فيه شلالات."; }],
    [/^Best (.+)$/, function (m) { var x = months(m[1]); return x !== m[1] ? "أحسن وقت " + x : null; }],
    [/^Checked (\w+) (\d{4})\.?$/, function (m) { return MONTH[m[1]] ? "آخر مراجعة: " + MONTH[m[1]] + " " + m[2] + "." : null; }],
    [/^I re-check these monthly\. If you face an issue or something is incorrect, please$/, function () { return "أراجع المعلومات كل شهر. إذا شفت شي غلط أو واجهتك مشكلة،"; }],
    [/^(.+?) If you face an issue or something is incorrect, please$/, function (m) { var x = lookup(m[1]); return x != null ? x + " إذا شفت شي غلط أو واجهتك مشكلة،" : null; }],
    [/^contact us$/, function () { return "كلّمنا"; }],
    [/^and we will make the necessary adjustments\.$/, function () { return "ونصلّحها."; }],
    [new RegExp("^Book this trip, from " + PR + "$"), function (m) { return "احجز هالرحلة، من " + cur(m[1]); }],
    [/^Book this trip, from Request a quote$/, function () { return "احجز هالرحلة، اطلب سعرها"; }],
    [/^, (.+) · (\w{3}) (\d{4})$/, function (m) { return MONTH[m[2]] ? "، " + (m[1] === "A traveller" ? "زائر" : m[1]) + " · " + MONTH[m[2]] + " " + m[3] : null; }],
    [/^(.*[^A-Za-z\s,].*), photo (\d+)$/, function (m) { return m[1] + "، صورة " + m[2]; }],
    [new RegExp("^" + PR + "$"), function (m) { return cur(m[1]); }],
    [new RegExp("^" + PR + " [/](car|room|person)$"), function (m) { return cur(m[1]) + " " + { car: "للسيارة", room: "للغرفة", person: "للشخص" }[m[2]]; }],
    [/^Day (\d+)$/, function (m) { return "اليوم " + m[1]; }],
    [/^Just show me the (\d+) places$/, function (m) { return "بس وريني الـ" + m[1] + " مكان"; }],
    /* Home (12 Dec 2026): the search card, the price-for-your-party line, the rows */
    [/^(\d+) (?:person|people)$/, function (m) { return count(m[1], "شخص واحد", "شخصين", "أشخاص", "شخص"); }],
    [/^for (\d+) (?:person|people)(, per day)?$/, function (m) { var n = +m[1]; return (n === 1 ? "لشخص واحد" : n === 2 ? "لشخصين" : "لـ" + n + " " + (n <= 10 ? "أشخاص" : "شخص")) + (m[2] ? "، لكل يوم" : ""); }],
    [/^per person, (\d+) people or more$/, function (m) { return "للشخص، من " + count(m[1], "شخص واحد", "شخصين", "أشخاص", "شخص") + " وفوق"; }],
    [/^(\d+) trips?$/, function (m) { return count(m[1], "رحلة وحدة", "رحلتين", "رحلات", "رحلة"); }],
    [new RegExp("^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (\\d+) " + MON + "$"), function (m) { return DAY[m[1]] + " " + m[2] + " " + MONTH[m[3]]; }],
    [new RegExp("^Good in " + MON + "$"), function (m) { return "وقتها في " + MONTH[m[1]]; }],
    [/^See all (\d+) →$/, function (m) { return "شوف الكل (" + m[1] + ") ←"; }],
    /* Book & plan */
    [new RegExp("^" + MON + "$"), function (m) { return MONTH[m[1]]; }],
    [/^(\d+) adults?$/, function (m) { return count(m[1], "كبير واحد", "كبيرين", "كبار", "كبير"); }],
    [/^(\d+) child(ren)?$/, function (m) { return count(m[1], "طفل واحد", "طفلين", "أطفال", "طفل"); }],
    [/^(\d+) days?$/, function (m) { return count(m[1], "يوم واحد", "يومين", "أيام", "يوم"); }],
    [/^(\d+) photos?$/, function (m) { return count(m[1], "صورة وحدة", "صورتين", "صور", "صورة"); }],
    [/^for up to (\d+)$/, function (m) { return "لين " + m[1] + " أشخاص"; }],
    [new RegExp("^" + PR + " each$"), function (m) { return cur(m[1]) + " للواحد"; }],
    [new RegExp("^per adult · " + PR + " per child$"), function (m) { return "للكبير · " + cur(m[1]) + " للطفل"; }],
    [/^With a (.+)\.$/, function (m) { var x = lookup(m[1]); return "مع " + (x != null ? x : m[1]) + "."; }],
    [/^Languages: (.+)$/, function (m) { return "اللغات: " + m[1].replace(/, /g, "، "); }],
    [/^Ages: (.+)$/, function (m) { return "الأعمار: " + m[1]; }],
    [/^Group: (.+)$/, function (m) { return "المجموعة: " + m[1]; }],
    [/^Activity level: (\w+)$/, function (m) { var l = { Light: "خفيف", Moderate: "متوسط", Demanding: "متعب" }[m[1]]; return l ? "مستوى النشاط: " + l : null; }],
    [/^Licensed operators only\. Hussain confirms your date\. (.+)$/, function (m) { var x = lookup(m[1]); return "شركات مرخّصة بس. حسين يأكد لك التاريخ. " + (x != null ? x : m[1]); }],
    [new RegExp("^" + PR + " per person$"), function (m) { return cur(m[1]) + " للشخص"; }],
    [new RegExp("^" + PR + " per boat$"), function (m) { return cur(m[1]) + " للقارب"; }],
    [new RegExp("^[+] " + PR + " per added day$"), function (m) { return "+ " + cur(m[1]) + " لكل يوم زيادة"; }],
    [new RegExp("^" + PR + " for day 1, then " + PR + " a day$"), function (m) { return cur(m[1]) + " لأول يوم، وبعدها " + cur(m[2]) + " لكل يوم"; }],
    [new RegExp("^" + PR + " a day$"), function (m) { return cur(m[1]) + " لكل يوم"; }],
    [/^(.+ · .+)$/, function (m) {                        /* "1 day · 2 adults · free cancellation": every part on its own */
      var parts = m[1].split(" · "), out = [];
      for (var i = 0; i < parts.length; i++) { var x = /[A-Za-z]/.test(parts[i]) ? lookup(parts[i]) : parts[i]; if (x == null) return null; out.push(x); }
      return out.join(" · ");
    }],
    [new RegExp("^from " + PR + "$"), function (m) { return "من " + cur(m[1]); }],
    [/^Save (.+)$/, function (m) { return "احفظ " + m[1]; }],
    [/^(.+)\. Free with an account, sign in to open\.$/, function (m) { return m[1] + ". ببلاش مع حساب، سجّل دخول عشان تفتحها."; }],
    [/^prices checked (\w+) (\d{4})$/, function (m) { return MONTH[m[1]] ? "الأسعار مراجعة في " + MONTH[m[1]] + " " + m[2] : null; }],
    [/^Photo credits \((\d+)\)$/, function (m) { return "حقوق الصور (" + m[1] + ")"; }],
    [/^Photos from Wikimedia Commons under free licences\. (\d+) credits across (\d+) places, listed in full\.$/, function (m) { return "الصور من ويكيميديا كومنز برخص مفتوحة. " + m[1] + " حق نشر لـ " + m[2] + " مكان، ومذكورة كلها."; }],
    /* ── the lines of the messages people send Hussain (WhatsApp), also shown as the booking recap.
          Labels become Arabic; what the visitor typed (name, notes, hotel) stays as typed. (1 Dec) ── */
    [/^Hi Hussain, I'd like you to plan my Oman trip\.$/, function () { return "هلا حسين، أريدك تخطط لي رحلتي في عُمان."; }],
    [/^Hi Hussain, I'd like a quote for planning my Oman trip\.$/, function () { return "هلا حسين، أريد سعر لتخطيط رحلتي في عُمان."; }],
    [/^Hi Hussain, I'd like:$/, function () { return "هلا حسين، أريد:"; }],
    [/^Hi Hussain, please fix my trip:$/, function () { return "هلا حسين، صلّح لي رحلتي لو سمحت:"; }],
    [/^Hi Hussain, I'd like a custom trip plan:$/, function () { return "هلا حسين، أريد خطة رحلة على حسب طلبي:"; }],
    [/^Hi Hussain, I'd like to ask about something else:$/, function () { return "هلا حسين، أريد أسأل عن شي ثاني:"; }],
    [/^Hi Hussain, I'd like a quote for:$/, function () { return "هلا حسين، أريد سعر لـ:"; }],
    [/^Hi Hussain, I'd like to book:$/, function () { return "هلا حسين، أريد أحجز:"; }],
    [/^\(from exploresoman\.com\)$/, function () { return "(من exploresoman.com بالعربي)"; }],
    [/^Hi, something needs fixing on (.+):$/, function (m) { return "هلا، فيه شي يحتاج تصليح في " + (m[1] === "the guide" ? "الدليل" : m[1]) + ":"; }],
    [/^Hi Explores Oman, I'd like to do the (.+) itinerary with a licensed guide\. Can you connect me with an operator\?$/, function (m) { return "هلا Explores Oman، أريد أسوي برنامج «" + m[1] + "» مع مرشد مرخّص. تقدرون توصلوني بشركة؟"; }],
    [/^Hi Explores Oman, I'd like to visit (.+) with a licensed guide\. Can you connect me with an operator\?$/, function (m) { return "هلا Explores Oman، أريد أزور " + m[1] + " مع مرشد مرخّص. تقدرون توصلوني بشركة؟"; }],
    [/^Hi Explores Oman, I'd like a licensed guide with a car for my Oman trip\. Can you connect me with an operator\?$/, function () { return "هلا Explores Oman، أريد مرشد مرخّص معه سيارة لرحلتي في عُمان. تقدرون توصلوني بشركة؟"; }],
    [/^Dates: (.+)$/, function (m) { return "التواريخ: " + dateAr(m[1]); }],
    [/^When: (.+)$/, function (m) { return "متى: " + (m[1] === "not sure yet" ? "للحين مو متأكد" : dateAr(m[1])); }],
    [/^Date: (.+)$/, function (m) { return "التاريخ: " + (m[1] === "not picked yet" ? "للحين ما اخترت" : dateAr(m[1])); }],
    [/^What we want: (.+)$/, function (m) { return "اللي نريده: " + list(m[1]); }],
    [/^Anything else: ([\s\S]*)$/, function (m) { return "شي ثاني: " + m[1]; }],
    [/^Name: ([\s\S]*)$/, function (m) { return "الاسم: " + m[1]; }],
    [/^Email: ([\s\S]*)$/, function (m) { return "الإيميل: " + m[1]; }],
    [/^Places: (.+)$/, function (m) { return "الأماكن: " + list(m[1]); }],
    [/^How many: (\d+) people$/, function (m) { return "كم شخص: " + m[1]; }],
    [/^(\d+) days?(?:, arriving (.+))?$/, function (m) { return count(m[1], "يوم واحد", "يومين", "أيام", "يوم") + (m[2] ? "، الوصول " + dateAr(m[2]) : ""); }],
    [/^Guests: (.+)$/, function (m) { return "عدد الأشخاص: " + guests(m[1]); }],
    [/^Days and guests: (.+)$/, function (m) { return "الأيام وعدد الأشخاص: " + guests(m[1]); }],
    [/^Loves: (.+)$/, function (m) { return "يحب: " + list(m[1]); }],
    [/^(Pace|Budget|Getting around): (.+)$/, function (m) { var y = lookup(m[2]); return { Pace: "السرعة", Budget: "الميزانية", "Getting around": "التنقل" }[m[1]] + ": " + (y != null ? y : m[2]); }],
    [/^Add-ons: (.+)$/, function (m) { return "إضافات: " + list(m[1]); }],
    [/^Notes: ([\s\S]*)$/, function (m) { return "ملاحظات: " + m[1]; }],
    [/^My trip:$/, function () { return "خطتي:"; }],
    [/^Start time: (.+)$/, function (m) { return "وقت البداية: " + m[1]; }],
    [/^Extras: (.+)$/, function (m) { return "الإضافات: " + omr(m[1].replace(/ x(\d+)/g, " ×$1").replace(/ for (\d+):/g, " لـ $1:")); }],
    [/^Cancellation: free up to (\d+) hours before$/, function (m) { return "الإلغاء: ببلاش قبل " + m[1] + " ساعة"; }],
    [/^Total: (.+)$/, function (m) { return "المجموع: " + omr(m[1].replace(/, saved /, "، ووفرت ")); }],
    [/^Pickup: ([\s\S]*)$/, function (m) { return "الاستلام: " + m[1]; }],
    [/^(\d+) (car|boat)s? \(up to (\d+) per (?:car|boat)\), (.+?)( a day each| each)$/, function (m) {
      var u = m[2] === "boat" ? count(m[1], "قارب واحد", "قاربين", "قوارب", "قارب") : count(m[1], "سيارة وحدة", "سيارتين", "سيارات", "سيارة");
      return u + " (لين " + m[3] + " في " + (m[2] === "boat" ? "القارب" : "السيارة") + ")، " + omr(m[4]) + (m[5] === " each" ? " للوحدة" : " للوحدة باليوم"); }],
    [/^Cancel up to (\d+) hours before for a full refund$/, function (m) { return "ألغِ قبل " + m[1] + " ساعة وترجع فلوسك كاملة"; }],
    [/^(\d+) (car|boat)s?$/, function (m) { return m[2] === "boat" ? count(m[1], "قارب واحد", "قاربين", "قوارب", "قارب") : count(m[1], "سيارة وحدة", "سيارتين", "سيارات", "سيارة"); }],
    /* Explore */
    [/^(\d+) places across Oman, from a licensed guide\. For each one: the drive, the walk in, the entry fee, the right month, and whether I'd tell you to skip it\.$/,
      function (m) { return m[1] + " مكان في عُمان من مرشد مرخّص. لكل واحد: المشوار، والمشي، وسعر الدخول، والشهر الصح، وإذا كنت بقول لك تخليه."; }],
    [/^Mark as been here: (.+)$/, function (m) { return "رحت هنا: " + m[1]; }],
    [/^Oman's best (\w+)$/, null]
  ];

  function lookup(t) {
    if (UI[t] != null) return UI[t];
    for (var i = 0; i < PATTERNS.length; i++) {
      var p = PATTERNS[i];
      if (!p[1]) continue;
      var m = p[0].exec(t);
      if (m) { var r = p[1](m); if (r != null) return r; }
    }
    return null;
  }
  function tr(raw) {
    var t = raw.replace(/\s+/g, " ").trim();
    var nr = /^([\d:.]+)\s*[–-]\s*([\d:.]+)$/.exec(t);  /* a bare "10–20" or "13:05–13:25": a dash between numbers flips in Arabic */
    if (nr) return (/^\s/.test(raw) ? " " : "") + (UI[t] != null ? UI[t] : nr[1] + " إلى " + nr[2]) + (/\s$/.test(raw) ? " " : "");
    if (!t || !/[A-Za-z]/.test(t)) return null;
    var r = lookup(t);
    if (r == null) {                                     /* an emoji, symbol or "→" in front or behind */
      var m = /^([^A-Za-z0-9(«"']*)(.*?)([^A-Za-z0-9.)»"'?!]*)$/.exec(t);
      if (m && (m[1] || m[3])) { var inner = lookup(m[2]); if (inner != null) r = m[1].replace(/→/g, "←") + inner + m[3].replace(/→/g, "←"); }
    }
    if (r == null) return null;
    return (/^\s/.test(raw) ? " " : "") + r + (/\s$/.test(raw) ? " " : "");
  }

  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1 };
  var ATTRS = ["placeholder", "aria-label", "title", "alt"];
  function doText(n) {
    var p = n.parentNode;
    if (!p || SKIP[p.nodeName] || (p.closest && p.closest("[data-no-ar]"))) return;
    var r = tr(n.nodeValue);
    if (r != null && r !== n.nodeValue) {
      /* Info pop-ups build their address (/info/<slug>.html) from the title's text:
         keep the English title on the element so the address stays the same */
      if (p.nodeName === "STRONG" && !p.hasAttribute("data-en")) p.setAttribute("data-en", n.nodeValue.trim());
      n.nodeValue = r;
    }
  }
  /* WhatsApp links (to Hussain, or a share): the message inside, line by line, in Arabic */
  function msgLine(line) {
    var b = line.indexOf("• ") === 0 ? "• " : "", l = b ? line.slice(2) : line;
    if (!/[A-Za-z]/.test(l)) return line;
    var r = tr(l);
    return r != null ? b + r.trim() : line;
  }
  function waText(href) {
    var m = /^(https:\/\/api\.whatsapp\.com\/send[^#]*?[?&]text=)([^&#]*)([\s\S]*)$/.exec(href);
    if (!m) return null;
    var txt;
    try { txt = decodeURIComponent(m[2].replace(/\+/g, " ")); } catch (_) { return null; }
    var ar = txt.split("\n").map(msgLine).join("\n");
    return ar === txt ? null : m[1] + encodeURIComponent(ar) + m[3];
  }
  window.OMAN_AR_WA = waText;
  function doAttrs(el) {
    if (el.tagName === "A") {
      var h = el.getAttribute("href");
      if (h && h.indexOf("api.whatsapp.com/send") >= 0) { var nh = waText(h); if (nh) el.setAttribute("href", nh); }
    }
    for (var i = 0; i < ATTRS.length; i++) {
      var v = el.getAttribute && el.getAttribute(ATTRS[i]);
      if (v && /[A-Za-z]/.test(v)) { var r = tr(v); if (r != null) el.setAttribute(ATTRS[i], r.trim()); }
    }
  }
  /* the Arabic site offers riyal, dollar and euro only (his call, 1 Dec): no pound option,
     and a saved or London-default pound choice becomes dollars */
  try {
    var savedCur = localStorage.getItem("oman_cur"), tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (_) {}
    if (savedCur === "GBP" || (!savedCur && /^Europe\/London$/.test(tz))) localStorage.setItem("oman_cur", "USD");
  } catch (_) {}
  function noPound(root) {
    if (root.querySelectorAll) root.querySelectorAll('option[value="GBP"]').forEach(function (o) { o.remove(); });
  }
  /* The welcome screen's three lines have a bold part in the middle, so no single
     piece of text is a whole sentence and the piece-by-piece swap left them English
     (found 4 Dec). They are swapped as whole lines, before the piece-by-piece pass. */
  var WC = [
    [/^(\d+) places, pinned to the parking, not the middle of the valley$/,
      function (m) { return "<b>" + m[1] + " مكان</b>، كل واحد محدد عند المواقف، مو في نص الوادي"; }],
    [/^The drive, the walk in, the entry fee and the right month$/,
      function () { return "الطريق، والمشي، و<b>سعر الدخول</b>، والشهر الصح"; }],
    [/^Day plans with what they actually cost, to the rial$/,
      function () { return "برامج أيام فيها <b>كم بتكلفك بالضبط</b>، لين آخر بيسة"; }]
  ];
  function wcLines(root) {
    var els = root.matches && root.matches(".wc-list li") ? [root]
      : root.querySelectorAll ? root.querySelectorAll(".wc-list li") : [];
    for (var k = 0; k < els.length; k++) {
      var li = els[k], t = li.textContent.replace(/\s+/g, " ").trim();
      for (var i = 0; i < WC.length; i++) {
        var m = WC[i][0].exec(t);
        if (m) { li.innerHTML = WC[i][1](m); break; }
      }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || SKIP[root.nodeName]) return;
    wcLines(root);
    noPound(root);
    doAttrs(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  var busy = false;
  var mo = new MutationObserver(function (list) {
    if (busy) return;
    busy = true;
    try {
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (r.type === "characterData") doText(r.target);
        else if (r.type === "attributes") doAttrs(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
      }
    } finally { busy = false; }
  });
  function start() {
    walk(document.body);
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS.concat(["href"]) });
    switcher();
  }

  /* The way back to English: same place, same tab. */
  function enHref() {                                    /* the English twin of the page you are on */
    var h = location.hash || "", e = /^\/ar(\/experiences\/[\w-]*(?:\.html)?)$/.exec(location.pathname);
    if (e) return e[1];                                  /* an open Experience card */
    var m = /^#\/s\/([\w-]+)/.exec(h);
    if (m) return "/s/" + m[1] + ".html" + h;
    var q = /^\/ar(\/(?:s|info|places)\/[\w-]*(?:\.html)?)$/.exec(location.pathname);
    return (q ? q[1] : "/") + h;
  }
  function switcher() {
    var box = document.querySelector(".topbar-actions");
    if (!box || box.querySelector(".lang-pill")) return;
    var a = document.createElement("a");
    a.className = "pill pill-ghost lang-pill"; a.lang = "en"; a.dir = "ltr"; a.setAttribute("data-no-ar", "");
    a.textContent = "English"; a.href = enHref();
    a.addEventListener("click", function () {
      a.href = enHref();
      try { localStorage.setItem("oman_lang", "en"); } catch (e) {}
      try { window.Analytics && Analytics.track("lang_switch", { to: "en" }); } catch (e) {}
    });
    box.insertBefore(a, box.firstChild);
    addEventListener("hashchange", function () { a.href = enHref(); });
  }

  /* Numbers, prices and links stay left-to-right inside Arabic sentences. */
  var st = document.createElement("style");
  st.textContent = "bdi,.ltr{direction:ltr;unicode-bidi:isolate}";
  document.head.appendChild(st);

  window.OMAN_AR_TR = tr;                 /* for testing in the console */
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
