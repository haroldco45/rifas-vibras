// Rifas Vibras — vista pública. Vibras Positivas HM.
(() => {
  const $ = (s) => document.querySelector(s);
  const TZ = "America/Bogota";
  let lang = getLang();
  let T = I18N[lang];
  let estado = null;
  let seleccion = new Set();
  let rango = 0; // para 3 cifras: bloque de 100
  let filtro = "";
  let liberarPendiente = null;

  const mios = {
    get() { try { return JSON.parse(localStorage.getItem("rifa_mios") || "[]"); } catch { return []; } },
    set(v) { try { localStorage.setItem("rifa_mios", JSON.stringify(v)); } catch {} },
  };

  const money = (v) => "$" + Math.round(v || 0).toLocaleString("es-CO");
  const pad = (n, c) => String(n).padStart(c, "0");

  // ---------- API ----------
  async function api(path, body) {
    const r = await fetch("/api/" + path, body
      ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || T.errorRed);
    return d;
  }

  async function cargar() {
    try {
      estado = await api("estado");
      render();
    } catch (e) {
      if (!estado) toast(T.errorRed);
    }
  }

  // ---------- Fechas (hora real de Colombia) ----------
  function fechaBogota(d = new Date()) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  }
  function textoFecha(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const fecha = new Date(Date.UTC(y, m - 1, d, 17));
    return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-CO", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(fecha);
  }
  function diaRelativo(iso) {
    const hoy = fechaBogota();
    const manana = fechaBogota(new Date(Date.now() + 864e5));
    if (iso === hoy) return T.hoy;
    if (iso === manana) return T.manana;
    return "";
  }
  function objetivo(c) {
    if (!c.fechaSorteo) return null;
    return new Date(`${c.fechaSorteo}T${c.horaSorteo || "22:00"}:00-05:00`).getTime();
  }

  // ---------- Etiquetas de premios ----------
  function tipoPremio(pos, cifras) {
    if (pos === 0) return "primeras";
    if (pos + cifras >= 4) return "ultimas";
    return "medio";
  }

  function digitos(numero, pos, cifras, grande) {
    return `<div class="digs ${grande ? "big" : ""}">${numero.split("").map((d, i) =>
      `<span class="dig ${i >= pos && i < pos + cifras ? "on" : ""}">${d}</span>`).join("")}</div>`;
  }

  // ---------- Render ----------
  function render() {
    const c = estado.config;
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-t]").forEach((el) => {
      const v = T[el.dataset.t];
      if (typeof v === "string") el.textContent = v;
    });
    $("#btnLang").dataset.lang = lang;
    $("#buscar").placeholder = T.buscar;
    document.title = `${c.nombre} — ${T.eligeNumero}`;

    $("#nombreRifa").textContent = c.nombre.toUpperCase();
    const sub = c.subtitulo || "";
    const m = /(\d+\s*cifras?)/i.exec(sub);
    $("#titulo").innerHTML = lang === "en"
      ? `${c.cifras}-digit <span class="acc">raffle</span>`
      : m ? esc(sub.slice(0, m.index)) + `<span class="acc">${esc(m[1])}</span>` + esc(sub.slice(m.index + m[1].length)) : esc(sub);

    const activos = c.premios.filter((p) => p.activo);
    const totalPremios = activos.reduce((a, p) => a + p.valor, 0);
    $("#lead").innerHTML = `${T.valorBoleta} <b class="verde">${money(c.valor)}</b> <span class="sep">·</span> <b class="monto">${money(totalPremios)}</b> ${T.enPremios} <span class="sep">·</span> <b class="verde">${T.oportunidades(activos.length)}</b>`;

    if (estado.foto) { $("#fotoImg").src = estado.foto; $("#fotoPremio").hidden = false; }
    else $("#fotoPremio").hidden = true;

    $("#chipLoteria").textContent = `${T.conLa} ${c.loteria}`.toUpperCase();

    // Juega hoy / mañana
    if (c.fechaSorteo) {
      const rel = diaRelativo(c.fechaSorteo);
      $("#juega").innerHTML = `${T.juega} <b>${rel ? rel + " " : ""}${textoFecha(c.fechaSorteo)}</b> ${lang === "en" ? "with" : "con la"} ${esc(c.loteria)}`;
      $("#juega").hidden = false;
    } else $("#juega").hidden = true;

    renderExplica(c, activos);
    renderGrid(c);
    renderMios(c);
    renderBarra(c);

    const cerrada = !c.abierta || !!c.resultado;
    $("#avisoCerrada").hidden = c.abierta || !!c.resultado;
    $("#btnAzar").disabled = cerrada;
    $("#actualizado").textContent = `${T.actualizado}: ${new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-CO", { timeZone: TZ, hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date())} (Colombia)`;
    tick();
  }

  function renderExplica(c, activos) {
    if (c.resultado) {
      const g = estado.ganadores || [];
      $("#explica").innerHTML = `
        <div class="ejemplo resultado"><span>${T.resultado} ${esc(c.loteria)}</span><b>${c.resultado}</b></div>
        <div class="cards">${g.map((x) => `
          <div class="card ${x.vendido ? "gano" : ""}">
            ${digitos(c.resultado, x.pos, c.cifras, tipoPremio(x.pos, c.cifras) === "ultimas")}
            <div class="card-num">${x.numero}</div>
            <div class="card-t">${x.vendido ? `${T.ganador}: <b>${esc(x.ganador)}</b>` : T.sinVender}</div>
            <div class="card-v">${money(x.valor)}</div>
          </div>`).join("")}</div>`;
      return;
    }
    const ej = "6237";
    $("#explica").innerHTML = `
      <div class="ejemplo"><span>${T.ejemplo}</span><b>${ej}</b></div>
      <div class="flecha"></div>
      <div class="cards">${activos.map((p) => {
        const tipo = tipoPremio(p.pos, c.cifras);
        const mayor = activos.every((o) => o.valor <= p.valor);
        return `<div class="card ${mayor ? "mayor" : ""}">
          ${digitos(ej, p.pos, c.cifras, mayor)}
          <div class="card-t">${T.siCoge(T[tipo], c.cifras)}</div>
          <div class="card-v">${money(p.valor)}</div>
        </div>`;
      }).join("")}</div>`;
  }

  function renderGrid(c) {
    const total = c.cifras === 3 ? 1000 : 100;
    const sep = new Set(estado.separados);
    const pag = new Set(estado.pagados);
    const misNums = new Set(mios.get().map((m) => m.n));
    const libres = total - sep.size;
    $("#libres").textContent = T.libres(libres);
    const cerrada = !c.abierta || !!c.resultado;

    // Rangos para 3 cifras
    if (c.cifras === 3 && !filtro) {
      $("#rangos").hidden = false;
      $("#rangos").innerHTML = Array.from({ length: 10 }, (_, i) => {
        let lib = 0;
        for (let k = i * 100; k < i * 100 + 100; k++) if (!sep.has(pad(k, 3))) lib++;
        return `<button class="${i === rango ? "on" : ""}" data-r="${i}">${pad(i * 100, 3)}<small>${lib}</small></button>`;
      }).join("");
    } else $("#rangos").hidden = true;

    let nums = [];
    if (filtro) {
      for (let k = 0; k < total; k++) { const n = pad(k, c.cifras); if (n.includes(filtro)) nums.push(n); }
    } else if (c.cifras === 3) {
      for (let k = rango * 100; k < rango * 100 + 100; k++) nums.push(pad(k, 3));
    } else {
      for (let k = 0; k < 100; k++) nums.push(pad(k, 2));
    }

    $("#grid").className = "grid" + (c.cifras === 3 ? " tres" : "");
    $("#grid").innerHTML = nums.map((n) => {
      let cls = "libre";
      if (pag.has(n)) cls = "pag";
      else if (sep.has(n)) cls = "sep";
      if (misNums.has(n) && sep.has(n)) cls += " mio";
      if (seleccion.has(n)) cls += " sel";
      const dis = sep.has(n) || cerrada ? "disabled" : "";
      return `<button class="num ${cls}" data-n="${n}" ${dis} aria-label="${n}">${n}</button>`;
    }).join("");
  }

  function renderMios(c) {
    const sep = new Set(estado.separados);
    const pag = new Set(estado.pagados);
    // Limpia los que ya no existen (liberados por el admin)
    let lista = mios.get().filter((m) => sep.has(m.n));
    mios.set(lista);
    if (!lista.length) { $("#mis").hidden = true; return; }
    $("#mis").hidden = false;
    $("#misLista").innerHTML = lista.map((m) => {
      const pagado = pag.has(m.n);
      return `<div class="mi">
        <span class="mi-n">${m.n}</span>
        <span class="tag ${pagado ? "pag" : "sep"}">${pagado ? T.pagado : T.separado}</span>
        ${pagado ? "" : `<button class="btn-mini" data-comp="${m.n}">${T.enviarComprobante}</button>
        <button class="btn-mini txt" data-lib="${m.n}">${T.liberar}</button>`}
      </div>`;
    }).join("");
  }

  function renderBarra(c) {
    if (!seleccion.size) { $("#barra").hidden = true; document.body.classList.remove("con-barra"); return; }
    $("#barra").hidden = false;
    document.body.classList.add("con-barra");
    const nums = [...seleccion].sort();
    $("#barraN").textContent = `${T.seleccionados(nums.length)}: ${nums.join(", ")}`;
    $("#barraT").textContent = `${T.total} ${money(nums.length * c.valor)}`;
  }

  // ---------- Cuenta regresiva ----------
  function tick() {
    if (!estado) return;
    const c = estado.config;
    const el = $("#cuenta");
    if (c.resultado) { el.innerHTML = `<span class="ya">${T.yaJugo}</span>`; return; }
    const t = objetivo(c);
    if (!t) { el.innerHTML = ""; return; }
    let ms = t - Date.now();
    if (ms <= 0) { el.innerHTML = `<span class="ya">${T.yaJugo}</span>`; return; }
    const d = Math.floor(ms / 864e5); ms -= d * 864e5;
    const h = Math.floor(ms / 36e5); ms -= h * 36e5;
    const m = Math.floor(ms / 6e4); ms -= m * 6e4;
    const s = Math.floor(ms / 1e3);
    const box = (v, l) => `<div class="cb"><b>${pad(v, 2)}</b><small>${l}</small></div>`;
    el.innerHTML = `<span class="cl">${T.faltan}</span>${d ? box(d, T.dias) : ""}${box(h, T.horas)}${box(m, T.min)}${box(s, T.seg)}`;
  }
  setInterval(tick, 1000);

  // ---------- Eventos ----------
  $("#grid").addEventListener("click", (e) => {
    const b = e.target.closest(".num");
    if (!b || b.disabled) return;
    const n = b.dataset.n;
    if (seleccion.has(n)) seleccion.delete(n); else seleccion.add(n);
    if (seleccion.size > 20) { seleccion.delete(n); return; }
    b.classList.toggle("sel");
    renderBarra(estado.config);
    if (navigator.vibrate) navigator.vibrate(12);
  });

  $("#rangos").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-r]");
    if (!b) return;
    rango = Number(b.dataset.r);
    renderGrid(estado.config);
  });

  $("#buscar").addEventListener("input", (e) => {
    filtro = e.target.value.replace(/\D/g, "");
    e.target.value = filtro;
    renderGrid(estado.config);
  });

  $("#btnAzar").addEventListener("click", () => {
    const c = estado.config;
    const total = c.cifras === 3 ? 1000 : 100;
    const sep = new Set(estado.separados);
    const libres = [];
    for (let k = 0; k < total; k++) { const n = pad(k, c.cifras); if (!sep.has(n) && !seleccion.has(n)) libres.push(n); }
    if (!libres.length) return;
    const n = libres[Math.floor(Math.random() * libres.length)];
    seleccion.add(n);
    if (c.cifras === 3) { filtro = ""; $("#buscar").value = ""; rango = Math.floor(Number(n) / 100); }
    renderGrid(c);
    renderBarra(c);
    const b = document.querySelector(`.num[data-n="${n}"]`);
    if (b) { b.scrollIntoView({ behavior: "smooth", block: "center" }); b.classList.add("pop"); }
  });

  $("#btnLimpiar").addEventListener("click", () => { seleccion.clear(); renderGrid(estado.config); renderBarra(estado.config); });

  $("#btnSeparar").addEventListener("click", () => {
    const c = estado.config;
    const nums = [...seleccion].sort();
    $("#selNums").innerHTML = nums.map((n) => `<span>${n}</span>`).join("");
    $("#totalDlg").textContent = money(nums.length * c.valor);
    $("#errSeparar").textContent = "";
    const prev = (() => { try { return JSON.parse(localStorage.getItem("rifa_datos") || "{}"); } catch { return {}; } })();
    const f = $("#formSeparar");
    ["nombre", "whatsapp", "ciudad"].forEach((k) => { if (prev[k] && !f[k].value) f[k].value = prev[k]; });
    $("#dlgSeparar").showModal();
  });
  $("#cancelSeparar").addEventListener("click", () => $("#dlgSeparar").close());

  $("#formSeparar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const datos = { nombre: f.nombre.value.trim(), whatsapp: f.whatsapp.value.trim(), ciudad: f.ciudad.value.trim() };
    if (!datos.nombre || datos.whatsapp.replace(/\D/g, "").length < 7) { $("#errSeparar").textContent = T.llenaDatos; return; }
    try { localStorage.setItem("rifa_datos", JSON.stringify(datos)); } catch {}
    const btn = $("#okSeparar");
    btn.disabled = true;
    try {
      const r = await api("separar", { ...datos, numeros: [...seleccion] });
      const lista = mios.get();
      r.separados.forEach((n) => lista.push({ n, token: r.token, nombre: datos.nombre }));
      mios.set(lista);
      seleccion.clear();
      $("#dlgSeparar").close();
      await cargar();
      if (r.separados.length) mostrarGracias(r.separados, datos.nombre);
      if (r.ocupados.length) toast(T.ocupadosAviso(r.ocupados.join(", ")), 6000);
    } catch (err) {
      $("#errSeparar").textContent = err.message;
    } finally { btn.disabled = false; }
  });

  function linkWhats(nums, nombre) {
    const c = estado.config;
    const msg = T.msgWhats(nums, nombre, c.nombre, money(nums.length * c.valor));
    const tel = c.whatsapp ? (c.whatsapp.length === 10 ? "57" + c.whatsapp : c.whatsapp) : "";
    return `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
  }

  function mostrarGracias(nums, nombre) {
    const c = estado.config;
    const total = money(nums.length * c.valor);
    const medios = [];
    if (c.pago.nequi) medios.push({ t: "Nequi", v: c.pago.nequi });
    if (c.pago.breb) medios.push({ t: "Llave Bre-B", v: c.pago.breb });
    if (c.pago.otro) medios.push({ t: lang === "en" ? "Other" : "Otro", v: c.pago.otro });
    $("#graciasBody").innerHTML = `
      <div class="gr-head">
        <h3>${nums.length === 1 ? T.graciasTitulo : T.graciasTituloVarios}</h3>
        <div class="sel-nums grandes">${nums.map((n) => `<span>${n}</span>`).join("")}</div>
      </div>
      <div class="gr-total"><span>${T.totalPagar}</span><b>${total}</b></div>
      ${medios.length ? `<p class="muted center">${T.medios}</p>
      <div class="medios">${medios.map((m) => `
        <div class="medio">
          <div><small>${m.t}</small><b>${esc(m.v)}</b>${c.pago.titular ? `<em>${esc(c.pago.titular)}</em>` : ""}</div>
          <button class="btn-mini" data-copiar="${esc(m.v)}">${T.copiar}</button>
        </div>`).join("")}</div>` : ""}
      <ol class="pasos">
        <li>${T.paso1(`<b>${total}</b>`)}</li>
        <li>${T.paso2}</li>
        <li>${T.paso3}</li>
      </ol>
      <a class="btn-whats" href="${linkWhats(nums, nombre)}" target="_blank" rel="noopener">${T.confirmar}</a>
      <p class="muted center small">${T.seConfirma}</p>
      <button class="btn-txt center-b" id="cerrarGracias">${T.volver}</button>`;
    $("#dlgGracias").showModal();
  }

  $("#dlgGracias").addEventListener("click", async (e) => {
    const cp = e.target.closest("[data-copiar]");
    if (cp) {
      try { await navigator.clipboard.writeText(cp.dataset.copiar.replace(/\s/g, "")); } catch {}
      cp.textContent = T.copiado;
      setTimeout(() => (cp.textContent = T.copiar), 1500);
    }
    if (e.target.id === "cerrarGracias") $("#dlgGracias").close();
  });

  $("#misLista").addEventListener("click", (e) => {
    const comp = e.target.closest("[data-comp]");
    if (comp) {
      const lista = mios.get().filter((m) => !estado.pagados.includes(m.n));
      const yo = lista.find((m) => m.n === comp.dataset.comp);
      const mismos = lista.filter((m) => m.token === yo.token).map((m) => m.n);
      mostrarGracias(mismos, yo.nombre || "");
      return;
    }
    const lib = e.target.closest("[data-lib]");
    if (lib) {
      liberarPendiente = lib.dataset.lib;
      $("#liberarNum").textContent = liberarPendiente;
      $("#dlgLiberar").showModal();
    }
  });
  $("#cancelLiberar").addEventListener("click", () => $("#dlgLiberar").close());
  $("#okLiberar").addEventListener("click", async () => {
    const m = mios.get().find((x) => x.n === liberarPendiente);
    if (!m) return $("#dlgLiberar").close();
    try {
      await api("liberar-mio", { numero: m.n, token: m.token });
      mios.set(mios.get().filter((x) => x.n !== m.n));
      $("#dlgLiberar").close();
      cargar();
    } catch (err) { toast(err.message); $("#dlgLiberar").close(); }
  });

  $("#btnLang").addEventListener("click", () => {
    lang = lang === "es" ? "en" : "es";
    T = I18N[lang];
    try { localStorage.setItem("rifa_lang", lang); } catch {}
    if (estado) render();
  });

  // ---------- Utilidades ----------
  function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])); }
  let toastT;
  function toast(msg, ms = 3000) {
    const el = $("#toast");
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), ms);
  }

  // Se actualiza solo: cada 15 s y al volver a la app
  cargar();
  setInterval(() => { if (!document.hidden && !document.querySelector("dialog[open]")) cargar(); }, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) cargar(); });

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
