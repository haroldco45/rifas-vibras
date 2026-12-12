// Rifas Vibras — panel del administrador. Vibras Positivas HM.
(() => {
  const $ = (s) => document.querySelector(s);
  const TZ = "America/Bogota";
  let clave = sessionStorage.getItem("rifa_clave") || "";
  let datos = { config: null, filas: [] };
  let creando = false;

  const money = (v) => (v < 0 ? "-$" : "$") + Math.abs(Math.round(v || 0)).toLocaleString("es-CO");
  const pad = (n, c) => String(n).padStart(c, "0");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fechaCo = (iso) => iso ? new Intl.DateTimeFormat("es-CO", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "";
  const telWa = (t) => { const d = String(t || "").replace(/\D/g, ""); return d.length === 10 ? "57" + d : d; };

  async function api(path, body) {
    const r = await fetch("/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", "x-clave": clave },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { salir(); throw new Error("Clave incorrecta"); }
    if (!r.ok) throw new Error(d.error || "Error de conexión");
    return d;
  }

  // ---------- LOGIN ----------
  async function iniciar() {
    if (clave) {
      try { await api("admin/login", {}); return entrar(); } catch { clave = ""; }
    }
    try {
      const r = await fetch("/api/admin/estado-clave").then((x) => x.json());
      if (!r.configurada) {
        creando = true;
        $("#loginTitulo").textContent = "Crea la clave del administrador";
        $("#loginTexto").textContent = "Es la primera vez. Esta clave te deja manejar la rifa. Mínimo 6 caracteres.";
        $("#clave2").hidden = false; $("#clave2").required = true;
        $("#btnLogin").textContent = "Crear clave";
      }
    } catch {}
  }

  $("#formLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#errLogin").textContent = "";
    const c = $("#clave").value;
    try {
      if (creando) {
        if (c !== $("#clave2").value) throw new Error("Las claves no coinciden");
        const r = await fetch("/api/admin/crear-clave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: c }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
      }
      clave = c;
      await api("admin/login", {});
      sessionStorage.setItem("rifa_clave", clave);
      entrar();
    } catch (err) { $("#errLogin").textContent = err.message; }
  });

  function salir() { sessionStorage.removeItem("rifa_clave"); clave = ""; $("#panel").hidden = true; $("#login").hidden = false; }
  $("#btnSalir").addEventListener("click", salir);

  async function entrar() {
    $("#login").hidden = true; $("#panel").hidden = false;
    await cargar();
    llenarConfig();
  }

  async function cargar() {
    datos = await api("admin/lista");
    render();
  }

  // ---------- RENDER ----------
  function render() {
    const c = datos.config;
    $("#phNombre").textContent = c.nombre;
    const total = c.cifras === 3 ? 1000 : 100;
    const vendidos = datos.filas.length;
    const pagados = datos.filas.filter((f) => f.pagado).length;
    const recaudo = pagados * c.valor;
    const porCobrar = (vendidos - pagados) * c.valor;
    const premios = c.premios.filter((p) => p.activo).reduce((a, p) => a + p.valor, 0);
    $("#stats").innerHTML = `
      <div class="st"><small>Separados</small><b>${vendidos} / ${total}</b><div class="barra-p"><i style="width:${(vendidos / total) * 100}%"></i></div></div>
      <div class="st v"><small>Pagados</small><b>${pagados}</b></div>
      <div class="st v"><small>Recaudado</small><b>${money(recaudo)}</b></div>
      <div class="st o"><small>Por cobrar</small><b>${money(porCobrar)}</b></div>
      <div class="st"><small>Premios</small><b>${money(premios)}</b></div>
      <div class="st ${recaudo - premios >= 0 ? "v" : "o"}"><small>Utilidad (pagado − premios)</small><b>${money(recaudo - premios)}</b></div>`;
    renderTabla();
    renderGanadores();
  }

  function renderTabla() {
    const q = $("#fBuscar").value.trim().toLowerCase();
    const est = $("#fEstado").value;
    const filas = datos.filas.filter((f) => {
      if (est === "sep" && f.pagado) return false;
      if (est === "pag" && !f.pagado) return false;
      if (!q) return true;
      return [f.numero, f.nombre, f.whatsapp, f.ciudad].some((x) => String(x || "").toLowerCase().includes(q));
    });
    $("#vacio").hidden = datos.filas.length > 0;
    const ahora = Date.now();
    $("#tbody").innerHTML = filas.map((f) => {
      const horas = (ahora - new Date(f.fecha).getTime()) / 36e5;
      const viejo = !f.pagado && horas > 24;
      const msg = `Hola ${f.nombre.split(" ")[0]}, te escribo de la ${datos.config.nombre}. Tienes separado el número ${f.numero}. ¿Ya hiciste el pago de ${money(datos.config.valor)}? Envíame el comprobante para confirmarlo.`;
      return `<tr>
        <td class="n">${f.numero}</td>
        <td>${esc(f.nombre)}${f.directa ? ' <small class="muted">(directa)</small>' : ""}</td>
        <td>${f.whatsapp ? `<a href="https://wa.me/${telWa(f.whatsapp)}?text=${encodeURIComponent(msg)}" target="_blank">${esc(f.whatsapp)}</a>` : ""}</td>
        <td>${esc(f.ciudad || "")}</td>
        <td>${fechaCo(f.fecha)}${viejo ? `<span class="vieja">hace ${Math.floor(horas)} h sin pagar</span>` : ""}</td>
        <td>${f.pagado ? '<span class="tag pag">Pagado</span>' : '<span class="tag sep">Por pagar</span>'}</td>
        <td><div class="acc-b">
          ${f.pagado ? `<button data-despagar="${f.numero}">Quitar pago</button>` : `<button class="pagar" data-pagar="${f.numero}">Marcar pagado</button>`}
          <button class="lib" data-liberar="${f.numero}">Liberar</button>
        </div></td>
      </tr>`;
    }).join("");
  }

  $("#fBuscar").addEventListener("input", renderTabla);
  $("#fEstado").addEventListener("change", renderTabla);

  $("#tbody").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    try {
      if (b.dataset.pagar) { b.disabled = true; await api("admin/pagado", { numero: b.dataset.pagar, pagado: true }); toast(`Número ${b.dataset.pagar} pagado`); }
      else if (b.dataset.despagar) { await api("admin/pagado", { numero: b.dataset.despagar, pagado: false }); }
      else if (b.dataset.liberar) {
        if (!confirm(`¿Liberar el número ${b.dataset.liberar}? Queda disponible otra vez para todos.`)) return;
        await api("admin/liberar", { numero: b.dataset.liberar }); toast(`Número ${b.dataset.liberar} liberado`);
      }
      await cargar();
    } catch (err) { toast(err.message); }
  });

  // Venta directa
  $("#btnVender").addEventListener("click", () => { $("#formVender").reset(); $("#errVender").textContent = ""; $("#dlgVender").showModal(); });
  $("#cancelVender").addEventListener("click", () => $("#dlgVender").close());
  $("#formVender").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const numero = pad(f.numero.value.replace(/\D/g, ""), datos.config.cifras);
    try {
      await api("admin/vender", { numero, nombre: f.nombre.value, whatsapp: f.whatsapp.value, ciudad: f.ciudad.value, pagado: f.pagado.checked });
      $("#dlgVender").close(); toast(`Número ${numero} vendido`); cargar();
    } catch (err) { $("#errVender").textContent = err.message; }
  });

  // ---------- TABS ----------
  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b) return;
    document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
    document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + b.dataset.tab));
  });

  // ---------- CONFIG ----------
  function etiquetaPremio(pos, cifras) {
    const ej = "6237";
    const parte = ej.substr(pos, cifras);
    const tipo = pos === 0 ? "primeras" : pos + cifras >= 4 ? "últimas" : "del medio";
    return `Las ${cifras} ${tipo} (${parte})`;
  }

  function premiosPara(cifras, actuales) {
    const posiciones = cifras === 3 ? [0, 1] : [0, 1, 2];
    return posiciones.map((pos) => actuales.find((p) => p.pos === pos) || { pos, activo: true, valor: 0 });
  }

  function dibujarPremios(cifras, premios) {
    $("#premiosForm").innerHTML = premiosPara(cifras, premios).map((p) => `
      <div class="premio-f" data-pos="${p.pos}">
        <input type="checkbox" ${p.activo ? "checked" : ""}>
        <span>${etiquetaPremio(p.pos, cifras)}</span>
        <input type="number" min="0" step="10000" value="${p.valor}">
      </div>`).join("");
  }

  function llenarConfig() {
    const c = datos.config, f = $("#formConfig");
    ["nombre", "subtitulo", "valor", "loteria", "fechaSorteo", "horaSorteo", "whatsapp", "responsable"].forEach((k) => (f[k].value = c[k] ?? ""));
    f.cifras.value = String(c.cifras);
    f.abierta.checked = c.abierta !== false;
    ["nequi", "breb", "titular", "otro"].forEach((k) => (f[k].value = c.pago?.[k] || ""));
    dibujarPremios(c.cifras, c.premios);
    $("#resultado").value = c.resultado || "";
    fetch("/api/estado").then((r) => r.json()).then((d) => {
      if (d.foto) { $("#fotoPrev").src = d.foto; $("#fotoPrev").hidden = false; } else $("#fotoPrev").hidden = true;
    }).catch(() => {});
  }

  $("#formConfig").cifras.addEventListener("change", (e) => {
    const cif = Number(e.target.value);
    if (datos.filas.length && cif !== datos.config.cifras) {
      alert("Ya hay números separados. Para cambiar las cifras empieza una rifa nueva en Herramientas.");
      e.target.value = String(datos.config.cifras); return;
    }
    dibujarPremios(cif, datos.config.premios);
    const f = $("#formConfig");
    if (!f.subtitulo.value || /\d\s*cifras/i.test(f.subtitulo.value)) f.subtitulo.value = `Rifa de ${cif} cifras`;
  });

  function leerConfig() {
    const f = $("#formConfig");
    return {
      nombre: f.nombre.value, subtitulo: f.subtitulo.value, cifras: Number(f.cifras.value), valor: Number(f.valor.value),
      loteria: f.loteria.value, fechaSorteo: f.fechaSorteo.value, horaSorteo: f.horaSorteo.value,
      abierta: f.abierta.checked, whatsapp: f.whatsapp.value, responsable: f.responsable.value,
      resultado: datos.config.resultado,
      pago: { nequi: f.nequi.value, breb: f.breb.value, titular: f.titular.value, otro: f.otro.value },
      premios: [...document.querySelectorAll(".premio-f")].map((el) => ({
        pos: Number(el.dataset.pos), activo: el.querySelector("[type=checkbox]").checked, valor: Number(el.querySelector("[type=number]").value),
      })),
    };
  }

  $("#formConfig").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await api("admin/config", { config: leerConfig() }); toast("Cambios guardados"); await cargar(); }
    catch (err) { toast(err.message); }
  });

  // Foto: se reduce en el celular antes de subirla
  $("#fotoFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const dataUrl = await reducir(file, 1400, 0.82);
      await api("admin/foto", { dataUrl });
      $("#fotoPrev").src = dataUrl; $("#fotoPrev").hidden = false;
      toast("Foto del premio guardada");
    } catch (err) { toast(err.message || "No se pudo subir la foto"); }
    e.target.value = "";
  });
  $("#btnQuitarFoto").addEventListener("click", async () => {
    await api("admin/quitar-foto", {}); $("#fotoPrev").hidden = true; toast("Foto quitada");
  });
  function reducir(file, max, q) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        res(cv.toDataURL("image/jpeg", q));
      };
      img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }

  // ---------- RESULTADO ----------
  function renderGanadores() {
    const c = datos.config;
    if (!c.resultado) { $("#ganadores").innerHTML = ""; return; }
    const mapa = Object.fromEntries(datos.filas.map((f) => [f.numero, f]));
    $("#ganadores").innerHTML = `<h3>Ganadores con el ${c.resultado}</h3>` + c.premios.filter((p) => p.activo).map((p) => {
      const n = c.resultado.substr(p.pos, c.cifras);
      const f = mapa[n];
      const quien = !f ? "Número sin vender: el premio queda para la rifa"
        : f.pagado ? `<b>${esc(f.nombre)}</b> · ${esc(f.ciudad || "")} · <a href="https://wa.me/${telWa(f.whatsapp)}" target="_blank">${esc(f.whatsapp)}</a>`
        : `<b>${esc(f.nombre)}</b> — separado pero NO pagado`;
      return `<div class="gan"><div><span class="n">${n}</span><div class="muted small">${etiquetaPremio(p.pos, c.cifras)}</div></div><div>${quien}</div><div class="v">${money(p.valor)}</div></div>`;
    }).join("");
  }

  $("#resultado").addEventListener("input", (e) => (e.target.value = e.target.value.replace(/\D/g, "")));
  $("#btnResultado").addEventListener("click", async () => {
    const r = $("#resultado").value;
    if (!/^\d{4}$/.test(r)) return toast("Escribe las 4 cifras");
    if (!confirm(`¿Publicar el resultado ${r}? La venta se cierra.`)) return;
    try { await api("admin/config", { config: { ...leerConfig(), resultado: r } }); await cargar(); toast("Resultado publicado"); }
    catch (err) { toast(err.message); }
  });
  $("#btnBorrarRes").addEventListener("click", async () => {
    if (!confirm("¿Borrar el resultado?")) return;
    await api("admin/config", { config: { ...leerConfig(), resultado: "" } }); $("#resultado").value = ""; await cargar();
  });

  // ---------- HERRAMIENTAS ----------
  $("#btnCsv").addEventListener("click", () => {
    const filas = [["Numero", "Nombre", "WhatsApp", "Ciudad", "Fecha (Colombia)", "Estado", "Valor"]];
    datos.filas.forEach((f) => filas.push([f.numero, f.nombre, f.whatsapp, f.ciudad || "", fechaCo(f.fecha), f.pagado ? "Pagado" : "Por pagar", datos.config.valor]));
    const csv = "﻿" + filas.map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
    a.download = `rifa-${hoy}.csv`; a.click();
  });

  $("#btnImprimir").addEventListener("click", () => {
    const c = datos.config;
    const total = c.cifras === 3 ? 1000 : 100;
    const mapa = Object.fromEntries(datos.filas.map((f) => [f.numero, f]));
    let rows = "";
    for (let k = 0; k < total; k++) {
      const n = pad(k, c.cifras), f = mapa[n];
      rows += `<tr><td><b>${n}</b></td><td>${f ? esc(f.nombre) : ""}</td><td>${f ? esc(f.whatsapp) : ""}</td><td>${f ? (f.pagado ? "Pagado" : "Por pagar") : ""}</td></tr>`;
    }
    $("#print").innerHTML = `<h2>${esc(c.nombre)} — ${esc(c.loteria)} ${c.fechaSorteo || ""}</h2><p>Impreso: ${fechaCo(new Date().toISOString())} (hora Colombia)</p><table><tr><th>N.º</th><th>Cliente</th><th>WhatsApp</th><th>Estado</th></tr>${rows}</table>`;
    window.print();
  });

  $("#btnRecordar").addEventListener("click", () => {
    const c = datos.config;
    const pend = datos.filas.filter((f) => !f.pagado && f.whatsapp);
    const porCliente = {};
    pend.forEach((f) => { (porCliente[f.whatsapp] ||= { ...f, nums: [] }).nums.push(f.numero); });
    $("#recordarLista").innerHTML = Object.values(porCliente).map((f) => {
      const msg = `Hola ${f.nombre.split(" ")[0]}, te escribo de la ${c.nombre}. Tienes separado${f.nums.length > 1 ? "s los números" : " el número"} ${f.nums.join(", ")}. El valor es ${money(f.nums.length * c.valor)}. Envíame el comprobante para confirmarlo. ¡Gracias!`;
      return `<div class="rec"><span><b>${f.nums.join(", ")}</b> · ${esc(f.nombre)}</span><a href="https://wa.me/${telWa(f.whatsapp)}?text=${encodeURIComponent(msg)}" target="_blank">WhatsApp</a></div>`;
    }).join("") || '<p class="muted">Todos han pagado.</p>';
    $("#dlgRecordar").showModal();
  });

  $("#btnClave").addEventListener("click", async () => {
    const n = $("#nuevaClave").value;
    try { await api("admin/cambiar-clave", { nueva: n }); clave = n; sessionStorage.setItem("rifa_clave", n); $("#nuevaClave").value = ""; toast("Clave cambiada"); }
    catch (err) { toast(err.message); }
  });

  $("#btnReiniciar").addEventListener("click", async () => {
    const t = prompt("Esto borra TODOS los números vendidos. Escribe REINICIAR para confirmar.");
    if (t !== "REINICIAR") return;
    try { await api("admin/reiniciar", { confirmar: "REINICIAR" }); toast("Rifa nueva lista"); await cargar(); llenarConfig(); }
    catch (err) { toast(err.message); }
  });

  let toastT;
  function toast(msg) { const el = $("#toast"); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 3000); }

  setInterval(() => { if (clave && !$("#panel").hidden && !document.hidden && !document.querySelector("dialog[open]")) cargar().catch(() => {}); }, 20000);
  iniciar();
})();
