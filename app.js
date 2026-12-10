(function () {
  "use strict";
  var RELAY = "https://itrs-form-relay.onrender.com/hcg-showing";
  var TZ = "America/Toronto";
  var DOW = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  var S = { props: [], cfg: null, cat: "all", q: "", prop: null, date: null, time: null, sending: false };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); };

  // ---- Toronto time helpers -------------------------------------------------
  function torParts(d) {
    var f = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    var o = {}; f.formatToParts(d).forEach(function (p) { o[p.type] = p.value; }); return o;
  }
  function offsetMin(ymd, hm) { // Toronto UTC offset (minutes) at that local wall time
    var guess = new Date(ymd + "T" + hm + ":00Z");
    var p = torParts(guess);
    var asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    return Math.round((asUTC - guess.getTime()) / 60000);
  }
  function epoch(ymd, hm) { var off = offsetMin(ymd, hm); return new Date(ymd + "T" + hm + ":00Z").getTime() - off * 60000; }
  function addDays(ymd, n) { var d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dowOf(ymd) { return new Date(ymd + "T12:00:00Z").getUTCDay(); }
  function fmtTime(hm) { var h = +hm.slice(0, 2), m = hm.slice(3); return ((h % 12) || 12) + ":" + m + " " + (h < 12 ? "AM" : "PM"); }
  function fmtDate(ymd, long) {
    return new Date(ymd + "T12:00:00Z").toLocaleDateString("en-CA", { timeZone: "UTC", weekday: long ? "long" : "short", month: "long", day: "numeric", year: long ? "numeric" : undefined });
  }
  function plusMin(hm, n) { var t = +hm.slice(0, 2) * 60 + +hm.slice(3) + n; return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); }
  function slotsFor(ymd) {
    var w = S.cfg.weekly[DOW[dowOf(ymd)]];
    if (!w || (S.cfg.closed_dates || []).indexOf(ymd) >= 0) return [];
    var out = [], t = w[0], dur = S.cfg.duration_minutes;
    while (plusMin(t, dur) <= w[1]) { out.push(t); t = plusMin(t, dur); }
    return out;
  }
  function open(ymd, hm) { return epoch(ymd, hm) - Date.now() >= S.cfg.min_notice_hours * 3600e3; }

  // ---- step control ---------------------------------------------------------
  function go(n) {
    [1, 2, 3, 4].forEach(function (i) { $("s" + i).hidden = i !== n; });
    document.querySelectorAll(".steps li").forEach(function (li) { li.classList.toggle("is-on", +li.dataset.s <= Math.min(n, 3)); });
    var tgt = n === 1 ? document.querySelector(".hero") : $("s" + n);
    var y = tgt.getBoundingClientRect().top + window.scrollY - 80;
    window.scrollTo({ top: n === 1 ? 0 : Math.max(0, y), behavior: "smooth" });
    if (n === 4) $("s4").focus({ preventScroll: true });
  }

  // ---- step 1: properties ---------------------------------------------------
  function meta(p) {
    var m = [];
    if (p.beds) m.push(p.beds + " bed");
    if (p.baths) m.push(p.baths + " bath");
    return m.join(" · ");
  }
  function renderGrid() {
    var q = S.q.toLowerCase();
    var list = S.props.filter(function (p) {
      return (S.cat === "all" || p.category === S.cat) && (!q || (p.name + " " + p.address).toLowerCase().indexOf(q) >= 0);
    });
    $("count").textContent = list.length + (list.length === 1 ? " residence" : " residences") + " available to view";
    $("grid").innerHTML = list.map(function (p) {
      return '<li class="card"><button type="button" data-id="' + esc(p.id) + '" aria-label="Book a showing at ' + esc(p.name) + '">' +
        '<div class="ph"><img loading="lazy" decoding="async" src="' + esc(p.img) + '" alt="' + esc(p.name) + '" width="488" height="326"></div>' +
        '<div class="bd"><h3>' + esc(p.name) + '</h3><p class="ad">' + esc(p.address.replace(/, Canada$/, "")) + '</p>' +
        '<div class="meta"><span class="rent">' + esc(p.rent_display) + '</span><span>' + esc(meta(p)) + '</span></div>' +
        (p.available_display ? '<div class="av">Available ' + esc(p.available_display) + '</div>' : "") +
        '</div></button></li>';
    }).join("");
  }
  function pickedHTML(withWhen) {
    var p = S.prop;
    return '<img src="' + esc(p.img) + '" alt="" width="96" height="72"><div><h3>' + esc(p.name) + '</h3><p>' +
      esc(p.address.replace(/, Canada$/, "")) + ' · ' + esc(p.rent_display) + (meta(p) ? ' · ' + esc(meta(p)) : "") + '</p>' +
      (withWhen && S.date ? '<p class="when">' + esc(fmtDate(S.date, true)) + ', ' + esc(fmtTime(S.time)) + ' ET · 30 minutes</p>' : "") + '</div>';
  }

  // ---- step 2: date + time --------------------------------------------------
  function renderDays() {
    var today = torParts(new Date()); var start = today.year + "-" + today.month + "-" + today.day;
    var html = "", first = null;
    for (var i = 0; i < S.cfg.days_ahead; i++) {
      var d = addDays(start, i);
      var avail = slotsFor(d).some(function (t) { return open(d, t); });
      if (avail && !first) first = d;
      var dt = new Date(d + "T12:00:00Z");
      html += '<button type="button" class="day" role="option" data-d="' + d + '" aria-selected="false"' + (avail ? "" : " disabled") + '>' +
        '<span>' + dt.toLocaleDateString("en-CA", { timeZone: "UTC", weekday: "short" }) + '</span><b>' + dt.getUTCDate() + '</b>' +
        '<span>' + dt.toLocaleDateString("en-CA", { timeZone: "UTC", month: "short" }) + '</span></button>';
    }
    $("days").innerHTML = html;
    selectDay(S.date && slotsFor(S.date).length ? S.date : first);
  }
  function selectDay(d) {
    S.date = d; S.time = null; $("to3").disabled = true;
    document.querySelectorAll(".day").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.d === d)); });
    if (!d) { $("times").innerHTML = '<p class="none">No times are open in the next few weeks. Please call (519) 473-8300.</p>'; return; }
    var ts = slotsFor(d);
    $("times").innerHTML = ts.map(function (t) {
      return '<button type="button" class="slot" data-t="' + t + '" aria-pressed="false"' + (open(d, t) ? "" : " disabled") + '>' + fmtTime(t) + '</button>';
    }).join("");
  }

  // ---- step 3: submit -------------------------------------------------------
  function bookingId() {
    var p = torParts(new Date()), A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", r = "";
    var a = new Uint8Array(4); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256; });
    a.forEach(function (x) { r += A[x % A.length]; });
    return "HCG-" + p.year.slice(2) + p.month + p.day + "-" + r;
  }
  function validate(f) {
    var bad = [], v = function (n) { return (f.elements[n].value || "").trim(); };
    document.querySelectorAll(".f.bad").forEach(function (x) { x.classList.remove("bad"); });
    if (v("name").length < 2) bad.push(["name", "Please enter your full name."]);
    if (v("phone").replace(/\D/g, "").length < 10) bad.push(["phone", "Please enter a phone number with area code."]);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("email"))) bad.push(["email", "Please enter a valid email address."]);
    if (!v("move_in")) bad.push(["move_in", "Please choose your desired move-in date."]);
    if (!f.elements.consent.checked) bad.push(["consent", "Please confirm your consent to be contacted."]);
    bad.forEach(function (b) { var el = f.elements[b[0]].closest(".f"); if (el) el.classList.add("bad"); });
    return bad;
  }
  function icsText(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
  function calLinks(b) {
    var loc = b.location, title = "Apartment showing - " + S.prop.name;
    var details = "Harrison Carter Group showing. Booking " + b.id + ". Questions: (519) 473-8300";
    var s = S.date.replace(/-/g, "") + "T" + S.time.replace(":", "") + "00";
    var eT = plusMin(S.time, S.cfg.duration_minutes), e = S.date.replace(/-/g, "") + "T" + eT.replace(":", "") + "00";
    var off = offsetMin(S.date, S.time), sign = off < 0 ? "-" : "+", oa = Math.abs(off);
    var offs = sign + String(Math.floor(oa / 60)).padStart(2, "0") + ":" + String(oa % 60).padStart(2, "0");
    var g = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(title) + "&dates=" + s + "/" + e +
      "&ctz=" + encodeURIComponent(TZ) + "&location=" + encodeURIComponent(loc) + "&details=" + encodeURIComponent(details);
    var o = "https://outlook.live.com/calendar/0/deeplink/compose?path=%2Fcalendar%2Faction%2Fcompose&rru=addevent&subject=" + encodeURIComponent(title) +
      "&startdt=" + encodeURIComponent(S.date + "T" + S.time + ":00" + offs) + "&enddt=" + encodeURIComponent(S.date + "T" + eT + ":00" + offs) +
      "&location=" + encodeURIComponent(loc) + "&body=" + encodeURIComponent(details);
    var ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//IT Rapid Support//HCG Showings//EN", "METHOD:PUBLISH",
      "BEGIN:VTIMEZONE", "TZID:America/Toronto", "BEGIN:DAYLIGHT", "TZOFFSETFROM:-0500", "TZOFFSETTO:-0400", "TZNAME:EDT", "DTSTART:19700308T020000",
      "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT", "BEGIN:STANDARD", "TZOFFSETFROM:-0400", "TZOFFSETTO:-0500", "TZNAME:EST",
      "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD", "END:VTIMEZONE",
      "BEGIN:VEVENT", "UID:" + b.id + "@harrison-carter-showings", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z",
      "DTSTART;TZID=America/Toronto:" + s, "DTEND;TZID=America/Toronto:" + e, "SUMMARY:" + icsText(title), "LOCATION:" + icsText(loc),
      "DESCRIPTION:" + icsText(details), "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    var a = "data:text/calendar;charset=utf-8," + encodeURIComponent(ics);
    return '<a href="' + g + '" target="_blank" rel="noopener">Google Calendar</a>' +
      '<a href="' + o + '" target="_blank" rel="noopener">Outlook</a>' +
      '<a href="' + a + '" download="showing.ics">Apple Calendar (.ics)</a>';
  }
  function submit(ev) {
    ev.preventDefault();
    if (S.sending) return;
    var f = $("form"), bad = validate(f);
    if (bad.length) { $("err").textContent = bad[0][1]; return; }
    if (!open(S.date, S.time)) { $("err").textContent = "That time is no longer available. Please choose another."; return; }
    $("err").textContent = "";
    var p = S.prop, el = f.elements;
    var b = {
      id: bookingId(), property: p.name, address: p.address.replace(/, Canada$/, ""), unit: p.unit || "", rent: p.rent_display,
      beds: p.beds || "", baths: p.baths || "", listing_url: p.listing_url, photo: new URL("img/e/" + p.id + ".jpg", location.href).href, date: S.date, time: S.time,
      name: el.name.value.trim(), phone: el.phone.value.trim(), email: el.email.value.trim(), people: el.people.value,
      move_in: el.move_in.value, note: el.note.value.trim(), consent: true, website: el.website.value
    };
    b.location = b.address + (b.unit && b.address.toLowerCase().indexOf(b.unit.toLowerCase()) < 0 ? " (Unit " + b.unit + ")" : "");
    S.sending = true; $("submit").disabled = true; $("submit").textContent = "Confirming…";
    var tries = 0;
    (function send() {
      tries++;
      fetch(RELAY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })
        .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
        .then(function (r) {
          if (r.j && r.j.ok) return done(b);
          var m = { rate: "Too many bookings from this connection. Please call (519) 473-8300.", slot: "That time is not available. Please choose another.",
            email: "Please check your email address.", phone: "Please check your phone number." }[r.j && r.j.error];
          fail(m || "We could not confirm the booking. Please try again or call (519) 473-8300.");
        })
        .catch(function () { if (tries < 3) setTimeout(send, 2500 * tries); else fail("Connection problem. Please try again in a moment."); });
    })();
  }
  function fail(m) { S.sending = false; $("submit").disabled = false; $("submit").textContent = "Confirm showing"; $("err").textContent = m; }
  function done(b) {
    S.sending = false; $("submit").disabled = false; $("submit").textContent = "Confirm showing";
    $("doneLede").textContent = "Thank you, " + b.name.split(" ")[0] + ". A confirmation with a calendar invitation is on its way to " + b.email + ". Reference " + b.id + ".";
    $("doneSummary").innerHTML = pickedHTML(true);
    $("cal").innerHTML = calLinks(b);
    try { sessionStorage.setItem("hcgs.last", b.id); } catch (e) { /* private mode */ }
    go(4);
  }

  // ---- wire up --------------------------------------------------------------
  document.addEventListener("click", function (e) {
    var t = e.target.closest("button, a"); if (!t) return;
    if (t.matches(".card button")) {
      S.prop = S.props.filter(function (p) { return String(p.id) === t.dataset.id; })[0];
      $("picked").innerHTML = pickedHTML(false); renderDays(); go(2);
    } else if (t.matches(".seg button")) {
      S.cat = t.dataset.cat; document.querySelectorAll(".seg button").forEach(function (x) { x.classList.toggle("is-on", x === t); }); renderGrid();
    } else if (t.matches(".day")) { selectDay(t.dataset.d); }
    else if (t.matches(".slot")) {
      S.time = t.dataset.t; document.querySelectorAll(".slot").forEach(function (x) { x.setAttribute("aria-pressed", String(x === t)); });
      $("to3").disabled = false;
    } else if (t.id === "to3") { $("summary").innerHTML = pickedHTML(true); go(3); }
    else if (t.dataset.back) { go(+t.dataset.back); }
    else if (t.id === "again") { $("form").reset(); S.prop = null; S.date = null; S.time = null; go(1); }
  });
  $("q").addEventListener("input", function () { S.q = this.value; renderGrid(); });
  $("form").addEventListener("submit", submit);
  var mi = $("form").elements.move_in; var tp = torParts(new Date()); mi.min = tp.year + "-" + tp.month + "-" + tp.day;

  Promise.all([fetch("data/properties.json?v=3").then(function (r) { return r.json(); }), fetch("data/slots.json?v=1").then(function (r) { return r.json(); })])
    .then(function (r) {
      S.props = r[0]; S.cfg = r[1]; renderGrid();
      var want = new URLSearchParams(location.search).get("property");
      if (want) { var b = document.querySelector('.card button[data-id="' + want.replace(/\D/g, "") + '"]'); if (b) b.click(); }
    })
    .catch(function () { $("count").textContent = "Listings could not load. Please refresh or call (519) 473-8300."; });
})();
