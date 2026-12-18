/* Wiki Inspi — Planche : les sections d'un projet en tas, à trier à la main.
   Un tas = une section (tableau « projet-section ») : déplacer une image change son champ `tableaux:`.
   La disposition (place des tas, tas masqués, ordre des images, espace) va dans .wiki-inspi/planche.json.
   Chargé après la page principale : utilise items, TABS, proj, rootOf, sectionsOf, inProj, lc, gone,
   postTab, chips, openSide, openLightbox, esc, tr. */
(() => {
  const RH = 120, LAB = 30;
  const host = document.createElement("div");
  host.id = "planche";
  host.innerHTML = `
    <div class="pbar"><button class="chip" id="pBack" hidden>← Tous les tas</button><div class="pchips"></div>
      <label class="psp">Espace <input type="range" min="4" max="40" step="2"></label>
      <button class="chip ptbtn" title="Images du projet dans aucune section">À ranger <i></i></button></div>
    <div class="pstage"><div class="pworld"><div class="pph"></div></div></div>
    <aside class="ptray"><header><b>À ranger</b><i></i><button title="Fermer">×</button></header>
      <p>Images du projet dans aucune section. Glisse-les sur la planche.</p><div class="plist"></div></aside>
    <div class="pempty">Choisis un projet en haut : ses sections s'affichent en tas.</div>
    <div class="ptoast"><span></span><button>Annuler</button></div>
    <div class="phint">Clic sur un nom : gros plan · double-clic : renommer · Espace : aperçu · ⌘Z : annuler</div>`;
  document.body.appendChild(host);
  const q = s => host.querySelector(s);
  const stage = q(".pstage"), world = q(".pworld"), ph = q(".pph"), tray = q(".ptray"), tbtn = q(".ptbtn"), chipsEl = q(".pchips"), gapIn = q(".psp input");

  let PLALL = null, P = null, shownProj = undefined, G = 12, FOCUS = null, target = null, chipT = null, G0 = null, hov = null;
  const undoStack = [];
  const V = { tx: 0, ty: 0, s: 1 };
  const cur = () => (PLALL[proj] = PLALL[proj] || { gap: 12, piles: {}, order: {} });
  const short = name => name.slice(proj.length + 1);
  const pretty = s => s.replace(/-/g, " ").replace(/^./, c => c.toUpperCase());
  const label = name => pretty(short(name));
  const slugify = s => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40);  // accents gardés
  const asp = it => { const [w, h] = it.wh || [4, 3]; return Math.max(.55, Math.min(2.2, (w || 4) / (h || 3))); };
  const inT = (it, t) => (it.tb || []).some(x => lc(x) === lc(t));

  /* ---------- état : construit depuis les tableaux des images ---------- */
  function build() {
    const pl = cur(), secs = sectionsOf(proj).slice().sort((a, b) => /-parking$/i.test(a) - /-parking$/i.test(b));
    const members = items.filter(it => !gone.has(it.i) && inProj(it, proj));
    const ordered = (name, list) => {
      const o = pl.order[name] || [], pos = new Map(o.map((r, k) => [r, k]));
      return list.sort((a, b) => (pos.has(a.r) ? pos.get(a.r) : 1e6 - (a.d || 0) / 1e10) - (pos.has(b.r) ? pos.get(b.r) : 1e6 - (b.d || 0) / 1e10));
    };
    const piles = secs.map(name => {
      const p = pl.piles[name] || {};
      return { name, x: p.x, y: p.y, hidden: !!p.hidden, placed: name in pl.piles,
        items: ordered(name, members.filter(it => inT(it, name))).map(it => ({ k: name + "|" + it.i, it })) };
    });
    const tray = members.filter(it => !(it.tb || []).some(t => rootOf(t) === proj && lc(t) !== lc(proj))).map(it => ({ k: "tray|" + it.i, it }));
    P = { piles, tray };
    placeNew();
  }
  function placeNew() {  // les tas jamais placés vont en rangées sous ceux qui le sont
    const vis = P.piles.filter(p => !p.hidden), done = vis.filter(p => p.placed), todo = vis.filter(p => !p.placed);
    if (!todo.length) return;
    let y0 = 0;
    if (done.length) y0 = boxOf(done)[3] + 110;
    let x = 0, y = y0, rowH = 0;
    for (const p of todo) {
      const L = layout(p.items);
      if (x > 0 && x + L.w > 2600) { x = 0; y += rowH + 110; rowH = 0; }
      p.x = x; p.y = y; p.placed = true; x += L.w + 110; rowH = Math.max(rowH, LAB + L.h);
      cur().piles[p.name] = { x: p.x, y: p.y, hidden: false };
    }
    savePL();
  }
  function reflow() {
    let x = 0, y = 0, rowH = 0;
    for (const p of P.piles.filter(p => !p.hidden)) {
      const L = layout(p.items);
      if (x > 0 && x + L.w > 2600) { x = 0; y += rowH + 110; rowH = 0; }
      p.x = x; p.y = y; x += L.w + 110; rowH = Math.max(rowH, LAB + L.h);
    }
  }
  let saveT = 0;
  function savePL() {
    if (!P) return;
    const pl = cur(), pj = proj;
    P.piles.forEach(p => { if (!p.temp) pl.piles[p.name] = { x: p.x, y: p.y, hidden: p.hidden }; });
    const live = new Set(sectionsOf(pj).map(lc));  // oublier les sections qui n'existent plus
    Object.keys(pl.piles).forEach(k => { if (!live.has(lc(k))) delete pl.piles[k]; });
    Object.keys(pl.order).forEach(k => { if (!live.has(lc(k))) delete pl.order[k]; });
    pl.gap = G;
    clearTimeout(saveT);
    saveT = setTimeout(() => fetch("/planche", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projet: pj, data: PLALL[pj] }) }).catch(() => {}), 400);
  }

  /* ---------- mise en page d'un tas : rangées justifiées ---------- */
  function layout(list, Wf) {
    const n = list.length;
    if (!n) return { w: 240, h: 110, pos: [] };
    const W = Wf || Math.max(280, Math.min(980, Math.sqrt(n) * 165));
    const rows = []; let row = [], sum = 0;
    for (const x of list) {
      const a = asp(x.it); row.push(a); sum += a;
      if (sum * RH + G * (row.length - 1) >= W) { rows.push({ row, sum, full: true }); row = []; sum = 0; }
    }
    if (row.length) rows.push({ row, sum, full: false });
    let y = 0, wmax = 0; const pos = [];
    for (const r of rows) {
      const rh = r.full ? (W - G * (r.row.length - 1)) / r.sum : RH;
      let x = 0;
      for (const a of r.row) { const w = a * rh; pos.push({ x, y, w, h: rh }); x += w + G; }
      wmax = Math.max(wmax, x - G); y += rh + G;
    }
    return { w: wmax, h: y - G, pos };
  }

  /* ---------- vue ---------- */
  function applyView() { world.style.transform = `translate(${V.tx}px,${V.ty}px) scale(${V.s})`; world.style.setProperty("--inv", 1 / V.s); }
  const toWorld = (x, y) => { const r = stage.getBoundingClientRect(); return { x: (x - r.left - V.tx) / V.s, y: (y - r.top - V.ty) / V.s }; };
  function boxOf(piles) {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
    for (const p of piles) { const L = p._L || layout(p.items); a = Math.min(a, p.x - 8); b = Math.min(b, p.y - 10); c = Math.max(c, p.x + L.w + 8); d = Math.max(d, p.y + LAB + L.h + 8); }
    return [a, b, c, d];
  }
  function area() {
    const r = stage.getBoundingClientRect(), right = tray.classList.contains("open") ? 250 : 28;
    return { left: 28, top: 60, aw: r.width - 28 - right, ah: r.height - 60 - 56 };
  }
  function viewFor([a, b, c, d], max) {
    const A = area(), s = Math.min(A.aw / (c - a), A.ah / (d - b), max);
    return { s, tx: A.left + (A.aw - (c - a) * s) / 2 - a * s, ty: A.top + (A.ah - (d - b) * s) / 2 - b * s };
  }
  let anim = 0;
  function goTo(t, ms = 380) {
    const f = { ...V }, t0 = performance.now(), id = ++anim;
    const step = now => {
      if (id !== anim) return;
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      V.s = f.s + (t.s - f.s) * e; V.tx = f.tx + (t.tx - f.tx) * e; V.ty = f.ty + (t.ty - f.ty) * e;
      applyView();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function fit(animate) {
    const vis = P.piles.filter(p => !p.hidden);
    if (!vis.length) return;
    const t = viewFor(boxOf(vis), 1.2);
    if (animate) goTo(t); else { anim++; Object.assign(V, t); applyView(); }
  }
  function focusPile(p) {
    if (FOCUS === p.name) return unfocus();
    FOCUS = p.name;
    const A = area(), r = A.ah / A.aw;  // largeur choisie pour que le tas ait la forme de l'écran
    let lo = 280, hi = 9000;
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2, L = layout(p.items, m); if ((L.h + LAB + 18) / (L.w + 16) > r) lo = m; else hi = m; }
    p._W = hi;
    q("#pBack").hidden = false;
    render(); goTo(viewFor(boxOf([p]), 4));
  }
  function unfocus() {
    if (!FOCUS) return;
    const p = P.piles.find(x => x.name === FOCUS);
    if (p) delete p._W;
    FOCUS = null; q("#pBack").hidden = true;
    render(); fit(true);
  }

  /* ---------- rendu ---------- */
  const imgEls = new Map(), pileEls = new Map();
  function mkImg(x) {
    const el = document.createElement("div");
    el.className = "pim"; el.dataset.k = x.k; el.title = x.it.t;
    el.innerHTML = `<img loading="lazy" draggable="false" alt="">`;
    el.firstChild.src = x.it.img;
    el.style.transition = "none";
    world.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = ""; }));
    return el;
  }
  function mkPile() {
    const el = document.createElement("div");
    el.className = "ppile";
    el.innerHTML = `<div class="pbox"></div><div class="plab"><b></b><i></i></div>`;
    world.insertBefore(el, world.firstChild);
    return el;
  }
  function render() {
    if (!P) return;
    const seen = new Set(), pseen = new Set();
    ph.style.display = "none";
    for (const p of P.piles) {
      if (p.hidden) continue;
      const id = p.temp ? "__new" : p.name;
      pseen.add(id);
      const el = pileEls.get(id) || (pileEls.set(id, mkPile()), pileEls.get(id));
      el.dataset.name = id;
      const L = p._L = layout(p.items, FOCUS === p.name ? p._W : 0), off = !!FOCUS && FOCUS !== p.name;
      el.style.transform = `translate(${p.x}px,${p.y}px)`;
      el.firstChild.style.width = L.w + 16 + "px"; el.firstChild.style.height = L.h + 16 + "px";
      const b = el.querySelector("b");
      if (b.contentEditable !== "true") b.textContent = p.temp ? "" : label(p.name);
      el.querySelector("i").textContent = p.temp ? "" : p.items.filter(x => x.k !== "ph").length;
      el.classList.toggle("parking", /-parking$/i.test(p.name || ""));
      el.classList.toggle("empty", !p.items.length);
      el.classList.toggle("target", target === p);
      el.classList.toggle("off", off);
      p.items.forEach((x, j) => {
        const r = L.pos[j], X = p.x + r.x, Y = p.y + LAB + r.y;
        if (x.k === "ph") { Object.assign(ph.style, { display: "block", transform: `translate(${X}px,${Y}px)`, width: r.w + "px", height: r.h + "px" }); return; }
        seen.add(x.k);
        const e = imgEls.get(x.k) || (imgEls.set(x.k, mkImg(x)), imgEls.get(x.k));
        e.classList.toggle("off", off);
        e.style.transform = `translate(${X}px,${Y}px)`; e.style.width = r.w + "px"; e.style.height = r.h + "px";
      });
    }
    for (const [k, e] of imgEls) if (!seen.has(k)) { e.remove(); imgEls.delete(k); }
    for (const [k, e] of pileEls) if (!pseen.has(k)) { e.remove(); pileEls.delete(k); }
    renderTray(); renderChips();
  }
  let trayShown = null;
  function renderTray() {
    const n = P.tray.length, dragPile = !!(G0 && G0.drag && G0.from === "pile");
    q(".ptray i").textContent = n; tbtn.querySelector("i").textContent = n;
    tbtn.style.display = n || dragPile ? "" : "none";  // pendant un glisser, il reçoit l'image
    tbtn.classList.toggle("on", tray.classList.contains("open"));
    if (!n && !dragPile) tray.classList.remove("open");
    const sig = P.tray.map(x => x.k).join(",");
    if (sig === trayShown) return;
    trayShown = sig;
    const list = q(".plist"); list.innerHTML = "";
    for (const x of P.tray) {
      const d = document.createElement("div");
      d.className = "pti"; d.dataset.k = x.k; d.title = x.it.t;
      d.innerHTML = `<img loading="lazy" draggable="false" alt="">`; d.firstChild.src = x.it.img;
      list.appendChild(d);
    }
  }
  function renderChips() {
    chipsEl.innerHTML = "";
    for (const p of P.piles) {
      if (p.temp) continue;
      const c = document.createElement("button");
      c.className = "chip" + (p.hidden ? " poff" : " on") + (chipT === p ? " pdrop" : "");
      c.dataset.name = p.name;
      c.innerHTML = `${esc(label(p.name))} <i>${p.items.filter(x => x.k !== "ph").length}</i>`;
      c.title = p.hidden ? tr("Afficher ce tas") : tr("Masquer ce tas (il reste dans le tableau)");
      c.onclick = () => {
        p.hidden = !p.hidden;
        if (FOCUS === p.name) { FOCUS = null; q("#pBack").hidden = true; }
        reflow(); render(); savePL(); fit(true);  // les tas restants se resserrent, sans trou
      };
      chipsEl.appendChild(c);
    }
  }

  /* ---------- écrire un déplacement ---------- */
  let toastT = 0;
  function say(msg, undo) {
    const t = q(".ptoast"); t.querySelector("span").textContent = msg;
    t.querySelector("button").style.display = undo ? "" : "none"; t.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 6000);
  }
  async function writeTabs(it, list) {
    const js = await postTab({ note: it.r, tableaux: list });
    it.tb = js.tableaux || [];
  }
  function orderOf(name) { const p = P.piles.find(x => x.name === name); return p ? p.items.filter(x => x.k !== "ph").map(x => x.it.r) : []; }
  async function move(it, from, to) {  // from / to : nom de section, ou null pour « À ranger »
    const before = (it.tb || []).slice(), plBefore = JSON.stringify(cur());
    let next = from && to && lc(from) === lc(to) ? before.slice() : before.filter(t => !from || lc(t) !== lc(from));
    if (to && !next.some(t => lc(t) === lc(to))) next.push(to);
    if (!to && !next.some(t => rootOf(t) === proj)) next.push(proj);  // reste dans le projet
    const pl = cur();
    [from, to].forEach(n => { if (n) pl.order[n] = orderOf(n); });
    const same = next.length === before.length && next.every((t, k) => t === before[k]);
    undoStack.push({ it, before, plBefore, tabs: !same });
    if (undoStack.length > 100) undoStack.shift();
    if (same) { savePL(); return; }
    it.tb = next;
    savePL();
    say(`« ${it.t} » : ${from ? label(from) : tr("À ranger")} → ${to ? label(to) : tr("À ranger")}`, true);
    try { await writeTabs(it, next); chips(); }
    catch (e) { it.tb = before; undoStack.pop(); say(tr("Échec : " + e.message), false); build(); render(); }
  }
  async function undo() {
    const u = undoStack.pop(); if (!u) return;
    PLALL[proj] = JSON.parse(u.plBefore);
    if (u.tabs) { u.it.tb = u.before; try { await writeTabs(u.it, u.before); chips(); } catch (e) { say(tr("Échec : " + e.message), false); } }
    G = cur().gap || 12; gapIn.value = G;
    build(); render(); savePL();
    q(".ptoast").classList.remove("on");
  }
  q(".ptoast button").onclick = undo;

  /* ---------- gestes ---------- */
  function findItem(k) {
    for (const p of P.piles) { const j = p.items.findIndex(x => x.k === k); if (j >= 0) return { p, j }; }
    return null;
  }
  function pileAt(wx, wy) {
    let best = null, bd = 1e9;
    for (const p of P.piles) {
      if (p.hidden || p.temp || (FOCUS && FOCUS !== p.name)) continue;
      const L = p._L, m = 30;
      if (wx < p.x - 8 - m || wx > p.x + L.w + 8 + m || wy < p.y - m || wy > p.y + LAB + L.h + 8 + m) continue;
      const d = Math.hypot(wx - (p.x + L.w / 2), wy - (p.y + LAB + L.h / 2));
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  const inRect = (el, x, y) => { const r = el.getBoundingClientRect(); return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  const overTray = (x, y) => (tbtn.style.display !== "none" && inRect(tbtn, x, y)) || (tray.classList.contains("open") && inRect(tray, x, y));
  function removePh() { for (const p of P.piles) p.items = p.items.filter(x => x.k !== "ph"); }
  function placePh(p, wx, wy, it) {
    const L = p._L, cu = p.items.findIndex(x => x.k === "ph");
    let hit = -1;
    L.pos.forEach((r, j) => { const X = p.x + r.x, Y = p.y + LAB + r.y; if (wx >= X && wx <= X + r.w && wy >= Y && wy <= Y + r.h) hit = j; });
    if (hit >= 0 && hit === cu) return;
    const rest = p.items.filter(x => x.k !== "ph");
    let idx;
    if (hit >= 0) { const r = L.pos[hit], j = hit - (cu >= 0 && cu < hit ? 1 : 0); idx = j + (wx > p.x + r.x + r.w / 2 ? 1 : 0); }
    else if (cu >= 0) return;
    else idx = rest.length;
    removePh();
    rest.splice(idx, 0, { k: "ph", it });
    p.items = rest;
  }
  stage.addEventListener("pointerdown", e => {
    if (e.button !== 0 || !P) return;
    const im = e.target.closest(".pim"), lab = e.target.closest(".plab");
    if (lab && e.target.closest("b")?.contentEditable === "true") return;
    stage.setPointerCapture(e.pointerId);
    if (im) G0 = { kind: "img", from: "pile", k: im.dataset.k, x0: e.clientX, y0: e.clientY, el: im };
    else if (lab) { const p = P.piles.find(x => x.name === lab.parentNode.dataset.name); G0 = p && !p.temp ? { kind: "pile", p, x0: e.clientX, y0: e.clientY, moved: false } : null; }
    else { G0 = { kind: "pan", x0: e.clientX, y0: e.clientY, tx: V.tx, ty: V.ty }; stage.classList.add("pan"); }
  });
  tray.addEventListener("pointerdown", e => {
    const ti = e.target.closest(".pti");
    if (!ti || e.button !== 0) return;
    tray.setPointerCapture(e.pointerId);
    G0 = { kind: "img", from: "tray", k: ti.dataset.k, x0: e.clientX, y0: e.clientY, el: ti };
  });
  function startDrag() {
    let x, w, h, ox, oy;
    if (G0.from === "pile") {
      const f = findItem(G0.k); x = f.p.items[f.j];
      const r = G0.el.getBoundingClientRect(); w = r.width; h = r.height; ox = G0.x0 - r.left; oy = G0.y0 - r.top;
      f.p.items[f.j] = { k: "ph", it: x.it };
      G0.origin = f.p.name; target = f.p;
    } else {
      const j = P.tray.findIndex(t => t.k === G0.k); x = P.tray.splice(j, 1)[0];
      h = RH * V.s; w = asp(x.it) * h; ox = w / 2; oy = h / 2; G0.origin = null;
    }
    const g = document.createElement("div");
    g.className = "pghost"; g.innerHTML = `<img alt="">`; g.firstChild.src = x.it.img;
    g.style.width = w + "px"; g.style.height = h + "px";
    document.body.appendChild(g);
    Object.assign(G0, { drag: true, x, g, ox, oy });
    render();
  }
  function moveDrag(e) {
    G0.g.style.transform = `translate(${e.clientX - G0.ox}px,${e.clientY - G0.oy}px) rotate(-1.5deg)`;
    const inTray = overTray(e.clientX, e.clientY);
    tray.classList.toggle("target", inTray); tbtn.classList.toggle("pdrop", inTray);
    const ce = document.elementFromPoint(e.clientX, e.clientY)?.closest(".pchips .chip");
    chipT = ce ? P.piles.find(p => p.name === ce.dataset.name) : null;
    const w = toWorld(e.clientX, e.clientY);
    const p = inTray || chipT ? null : pileAt(w.x, w.y);
    if (p !== target) { removePh(); target = p; }
    if (p) placePh(p, w.x, w.y, G0.x.it);
    G0.g.classList.toggle("new", !p && !inTray && !chipT && !FOCUS);
    render();
  }
  function endDrag(e) {
    const x = G0.x, it = x.it, from = G0.origin, w = toWorld(e.clientX, e.clientY);
    G0.g.remove(); tray.classList.remove("target"); tbtn.classList.remove("pdrop");
    let to, isNew = false;
    if (overTray(e.clientX, e.clientY)) { removePh(); to = null; }
    else if (chipT) { removePh(); to = chipT.name; if (!inT(it, to)) chipT.items.push({ k: to + "|" + it.i, it }); }
    else if (target) {
      to = target.name;
      const dup = from !== to && inT(it, to);
      target.items = target.items.flatMap(y => y.k === "ph" ? (dup ? [] : [{ k: to + "|" + it.i, it }]) : [y]);
    } else if (FOCUS) { removePh(); to = from; }  // en gros plan, lâcher dans le vide : rien ne change
    else { removePh(); isNew = true; }
    target = null; chipT = null;
    const g = G0; G0 = null;
    if (isNew) return newPile(it, from, w);
    if (to === null && from === null) { build(); render(); return; }  // de « À ranger » à « À ranger »
    render();
    move(it, from, to).then(() => { build(); render(); });
  }
  function newPile(it, from, w) {  // tas provisoire : la section n'existe qu'une fois nommée
    const p = { temp: true, name: null, x: w.x - asp(it) * RH / 2, y: w.y - LAB - RH / 2, hidden: false, items: [{ k: "new|" + it.i, it }] };
    P.piles.push(p);
    render();
    const b = pileEls.get("__new").querySelector("b");
    b.contentEditable = "true"; b.dataset.ph = tr("Nom de la piste"); b.focus();
    let done = false;
    const finish = async ok => {
      if (done) return; done = true;
      b.contentEditable = "false";
      const v = slugify(b.textContent.trim()), name = proj + "-" + v;
      P.piles = P.piles.filter(o => o !== p);
      if (!ok || !v) { build(); render(); return; }
      if (TABS.some(t => lc(t) === lc(name))) { say(tr("Cette section existe déjà : glisse l'image sur son tas."), false); build(); render(); return; }
      cur().piles[name] = { x: p.x, y: p.y, hidden: false };
      await move(it, from, name);
      if (!TABS.some(t => lc(t) === lc(name))) TABS.push(name);
      rootMemoN = -1;
      build(); render(); chips();
    };
    b.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); finish(true); } if (e.key === "Escape") finish(false); });
    b.addEventListener("blur", () => finish(true));
  }
  function onMove(e) {
    if (!G0) return;
    const dx = e.clientX - G0.x0, dy = e.clientY - G0.y0;
    if (G0.kind === "pan") { anim++; V.tx = G0.tx + dx; V.ty = G0.ty + dy; applyView(); return; }
    if (G0.kind === "pile") {
      if (!G0.moved && Math.hypot(dx, dy) < 4) return;
      if (!G0.moved) { G0.moved = true; G0.px = G0.p.x; G0.py = G0.p.y; world.classList.add("still"); }
      G0.p.x = G0.px + dx / V.s; G0.p.y = G0.py + dy / V.s; render(); return;
    }
    if (!G0.drag) { if (Math.hypot(dx, dy) < 4) return; startDrag(); }
    moveDrag(e);
  }
  function onUp(e) {
    if (!G0) return;
    stage.classList.remove("pan"); world.classList.remove("still");
    if (G0.kind === "img" && G0.drag) return endDrag(e);
    const g = G0; G0 = null;
    if (g.kind === "img") {
      const f = g.from === "pile" ? findItem(g.k) : null, x = f ? f.p.items[f.j] : P.tray.find(t => t.k === g.k);
      if (x) openSide(x.it);
    }
    if (g.kind === "pile") {
      if (g.moved) savePL();
      else if (lastClick && lastClick.p === g.p && performance.now() - lastClick.t < 350) { clearTimeout(lastClick.timer); lastClick = null; rename(g.p); }
      else { const c = { p: g.p, t: performance.now() }; c.timer = setTimeout(() => { lastClick = null; focusPile(g.p); }, 260); lastClick = c; }
    }
    if (g.kind === "pan" && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 4) unfocus();
  }
  [stage, tray].forEach(el => { el.addEventListener("pointermove", onMove); el.addEventListener("pointerup", onUp); el.addEventListener("pointercancel", onUp); });
  stage.addEventListener("wheel", e => {
    e.preventDefault(); anim++;
    if (e.ctrlKey || e.metaKey) {
      const r = stage.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const s = Math.max(.12, Math.min(4, V.s * Math.exp(-e.deltaY * .01)));
      V.tx = mx - (mx - V.tx) * s / V.s; V.ty = my - (my - V.ty) * s / V.s; V.s = s;
    } else { V.tx -= e.deltaX; V.ty -= e.deltaY; }
    applyView();
  }, { passive: false });
  let lastClick = null;  // un clic sur un nom : gros plan ; deux clics rapides : renommer
  function rename(p) {
    const b = pileEls.get(p.name).querySelector("b");
    b.contentEditable = "true"; b.focus();
    const r = document.createRange(); r.selectNodeContents(b); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    let done = false;
    const finish = async ok => {
      if (done) return; done = true;
      b.contentEditable = "false";
      const v = slugify(b.textContent.trim()), name = proj + "-" + v;
      if (!ok || !v || lc(name) === lc(p.name)) { render(); return; }
      try {
        const js = await postTab({ rename: p.name, to: name });
        items.forEach(it => { if (it.tb) it.tb = it.tb.map(t => lc(t) === lc(p.name) ? js.to : t); });
        TABS.splice(0, TABS.length, ...js.all); rootMemoN = -1;
        PLALL = await (await fetch("/planche")).json();
        undoStack.length = 0;
        say(`${label(p.name)} → ${label(js.to)}`, false);
      } catch (err) { say(tr("Échec : " + err.message), false); }
      build(); render(); chips();
    };
    b.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); finish(true); } if (e.key === "Escape") finish(false); });
    b.addEventListener("blur", () => finish(true), { once: true });
  }
  stage.addEventListener("pointerover", e => { const im = e.target.closest(".pim"); hov = im ? im.dataset.k : null; });
  tray.addEventListener("pointerover", e => { const ti = e.target.closest(".pti"); hov = ti ? ti.dataset.k : null; });
  addEventListener("keydown", e => {
    if (mode !== "planche" || !P || e.target.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === " ") {
      e.preventDefault();
      const lb = document.getElementById("lb");
      if (lb.classList.contains("open")) { lb.click(); return; }
      const f = hov && findItem(hov), x = f ? f.p.items[f.j] : P.tray.find(t => t.k === hov);
      if (x) openLightbox(x.it.full || x.it.img, x.it.t);
    } else if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); undo(); }
    else if (e.key === "0") { if (FOCUS) unfocus(); else fit(true); }
    else if (e.key === "Escape" && !document.getElementById("side").classList.contains("open")) unfocus();
  });
  q("#pBack").onclick = unfocus;
  const setTray = open => { tray.classList.toggle("open", open); tbtn.classList.toggle("on", open); };
  tbtn.onclick = () => setTray(!tray.classList.contains("open"));
  q(".ptray header button").onclick = () => setTray(false);
  gapIn.addEventListener("input", () => { G = +gapIn.value; reflow(); render(); fit(); });
  gapIn.addEventListener("change", savePL);
  addEventListener("resize", () => { if (mode !== "planche" || !P) return; if (FOCUS) { const p = P.piles.find(x => x.name === FOCUS); FOCUS = null; focusPile(p); } else fit(); });

  /* ---------- branchement sur la page ---------- */
  async function refresh() {
    if (host.style.display !== "block") return;
    if (PLALL === null) { try { PLALL = await (await fetch("/planche")).json(); } catch (e) { PLALL = {}; } }
    const empty = proj === null || !sectionsOf(proj).length && !items.some(it => inProj(it, proj));
    q(".pempty").style.display = empty ? "" : "none";
    [stage, tray, q(".pbar")].forEach(el => el.style.visibility = empty ? "hidden" : "");
    if (shownProj !== proj) { setTray(false); trayShown = null; }
    if (empty) { P = null; imgEls.forEach(e => e.remove()); imgEls.clear(); pileEls.forEach(e => e.remove()); pileEls.clear(); shownProj = proj; return; }
    if (G0) return;
    const fresh = shownProj !== proj;
    if (fresh) { FOCUS = null; q("#pBack").hidden = true; undoStack.length = 0; G = cur().gap || 12; gapIn.value = G; }
    build(); render();
    if (fresh) { shownProj = proj; fit(); }
  }
  window.Planche = {
    show(top) { host.style.top = top + "px"; const was = host.style.display === "block"; host.style.display = "block"; if (!was) refresh(); else if (P) fit(); },
    hide() { host.style.display = "none"; },
    refresh,
  };
})();
