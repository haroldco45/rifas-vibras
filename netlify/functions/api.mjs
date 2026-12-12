// API de Rifas Vibras — Vibras Positivas HM
// Datos guardados en Netlify Blobs (store "rifa").
//  config        -> configuración de la rifa
//  admin         -> hash de la clave de administrador (si no hay ADMIN_KEY)
//  n/<numero>    -> número separado {nombre, whatsapp, ciudad, fecha, token}
//  p/<numero>    -> marca de número pagado
//  foto          -> foto del premio (binario) + metadata {type}
import { getStore } from "@netlify/blobs";

export const config = { path: "/api/*" };

const DEFAULT_CONFIG = {
  nombre: "Rifa Vibras",
  subtitulo: "Rifa de 2 cifras",
  cifras: 2,
  valor: 20000,
  loteria: "Lotería de Boyacá",
  fechaSorteo: "",
  horaSorteo: "22:40",
  premios: [
    { pos: 0, activo: true, valor: 200000 },
    { pos: 1, activo: true, valor: 200000 },
    { pos: 2, activo: true, valor: 800000 },
  ],
  pago: { nequi: "", breb: "", titular: "", otro: "" },
  whatsapp: "",
  responsable: "",
  mensaje: "",
  resultado: "",
  abierta: true,
};

const store = () => getStore({ name: "rifa", consistency: "strong" });

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const pad = (n, c) => String(n).padStart(c, "0");
const limpiar = (s, max = 80) => String(s ?? "").replace(/[<>]/g, "").trim().slice(0, max);

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function getConfig(s) {
  const c = (await s.get("config", { type: "json" })) || {};
  return { ...DEFAULT_CONFIG, ...c, pago: { ...DEFAULT_CONFIG.pago, ...(c.pago || {}) } };
}

function configPublica(c) {
  return { ...c };
}


async function listarKeys(s, prefix) {
  const { blobs } = await s.list({ prefix });
  return blobs.map((b) => b.key.slice(prefix.length));
}

async function esAdmin(req, s) {
  const clave = req.headers.get("x-clave") || "";
  if (!clave) return false;
  const env = (globalThis.Netlify?.env?.get?.("ADMIN_KEY")) || process.env.ADMIN_KEY;
  if (env) return clave === env;
  const guardada = await s.get("admin", { type: "json" });
  if (!guardada) return false;
  return (await sha256("rifa:" + clave)) === guardada.hash;
}

function numeroValido(n, cifras) {
  return typeof n === "string" && new RegExp(`^\\d{${cifras}}$`).test(n);
}

export default async (req) => {
  const url = new URL(req.url);
  const ruta = url.pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  const s = store();
  let body = {};
  if (req.method === "POST") {
    try { body = await req.json(); } catch { body = {}; }
  }

  try {
    // ---------- PÚBLICO ----------
    if (ruta === "estado" && req.method === "GET") {
      const [cfg, separados, pagados, foto] = await Promise.all([
        getConfig(s),
        listarKeys(s, "n/"),
        listarKeys(s, "p/"),
        s.getMetadata("foto"),
      ]);
      let ganadores = [];
      if (cfg.resultado && /^\d{4}$/.test(cfg.resultado)) {
        ganadores = await calcularGanadores(s, cfg);
      }
      return json({
        config: configPublica(cfg),
        separados,
        pagados,
        foto: foto ? `/api/foto?v=${encodeURIComponent(foto.etag || "1")}` : null,
        ganadores,
        ahora: new Date().toISOString(),
      });
    }

    if (ruta === "foto" && req.method === "GET") {
      const r = await s.getWithMetadata("foto", { type: "arrayBuffer" });
      if (!r) return new Response("Sin foto", { status: 404 });
      return new Response(r.data, {
        headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "public, max-age=300" },
      });
    }

    // Imagen de vista previa al compartir: la foto real del premio si existe
    if (ruta === "og" && req.method === "GET") {
      const r = await s.getWithMetadata("foto", { type: "arrayBuffer" });
      if (!r) return Response.redirect(new URL("/og.jpg", url.origin), 302);
      return new Response(r.data, {
        headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "public, max-age=600" },
      });
    }

    if (ruta === "separar" && req.method === "POST") {
      const cfg = await getConfig(s);
      if (!cfg.abierta) return json({ error: "La rifa está cerrada" }, 400);
      if (cfg.resultado) return json({ error: "La rifa ya jugó" }, 400);
      const nombre = limpiar(body.nombre, 60);
      const whatsapp = limpiar(body.whatsapp, 20).replace(/[^\d+]/g, "");
      const ciudad = limpiar(body.ciudad, 40);
      const numeros = [...new Set((body.numeros || []).map(String))].slice(0, 20);
      if (!nombre || whatsapp.replace(/\D/g, "").length < 7) return json({ error: "Faltan nombre o WhatsApp" }, 400);
      if (!numeros.length || !numeros.every((n) => numeroValido(n, cfg.cifras))) return json({ error: "Números inválidos" }, 400);
      const token = crypto.randomUUID();
      const fecha = new Date().toISOString();
      const resultados = await Promise.all(
        numeros.map(async (n) => {
          const r = await s.setJSON(`n/${n}`, { nombre, whatsapp, ciudad, fecha, token }, { onlyIfNew: true });
          return { n, ok: r.modified !== false };
        })
      );
      return json({
        token,
        separados: resultados.filter((r) => r.ok).map((r) => r.n),
        ocupados: resultados.filter((r) => !r.ok).map((r) => r.n),
      });
    }

    if (ruta === "liberar-mio" && req.method === "POST") {
      const n = String(body.numero || "");
      const d = await s.get(`n/${n}`, { type: "json" });
      if (!d || d.token !== body.token) return json({ error: "No autorizado" }, 403);
      if (await s.getMetadata(`p/${n}`)) return json({ error: "Este número ya está pagado" }, 400);
      await s.delete(`n/${n}`);
      return json({ ok: true });
    }

    // ---------- ADMIN ----------
    if (ruta === "admin/estado-clave" && req.method === "GET") {
      const env = (globalThis.Netlify?.env?.get?.("ADMIN_KEY")) || process.env.ADMIN_KEY;
      const guardada = env ? true : !!(await s.get("admin", { type: "json" }));
      return json({ configurada: guardada });
    }

    if (ruta === "admin/crear-clave" && req.method === "POST") {
      const env = (globalThis.Netlify?.env?.get?.("ADMIN_KEY")) || process.env.ADMIN_KEY;
      if (env || (await s.get("admin", { type: "json" }))) return json({ error: "La clave ya existe" }, 400);
      const clave = String(body.clave || "");
      if (clave.length < 6) return json({ error: "Mínimo 6 caracteres" }, 400);
      await s.setJSON("admin", { hash: await sha256("rifa:" + clave) }, { onlyIfNew: true });
      return json({ ok: true });
    }

    if (ruta.startsWith("admin/")) {
      if (!(await esAdmin(req, s))) return json({ error: "Clave incorrecta" }, 401);
      const accion = ruta.slice(6);

      if (accion === "login") return json({ ok: true });

      if (accion === "lista") {
        const cfg = await getConfig(s);
        const [separados, pagados] = await Promise.all([listarKeys(s, "n/"), listarKeys(s, "p/")]);
        const setPag = new Set(pagados);
        const filas = await Promise.all(
          separados.map(async (n) => {
            const d = (await s.get(`n/${n}`, { type: "json" })) || {};
            delete d.token;
            return { numero: n, ...d, pagado: setPag.has(n) };
          })
        );
        filas.sort((a, b) => a.numero.localeCompare(b.numero));
        return json({ config: cfg, filas });
      }

      if (accion === "pagado") {
        const n = String(body.numero || "");
        if (!(await s.getMetadata(`n/${n}`))) return json({ error: "Ese número no está separado" }, 400);
        if (body.pagado) await s.set(`p/${n}`, new Date().toISOString());
        else await s.delete(`p/${n}`);
        return json({ ok: true });
      }

      if (accion === "liberar") {
        const n = String(body.numero || "");
        await Promise.all([s.delete(`n/${n}`), s.delete(`p/${n}`)]);
        return json({ ok: true });
      }

      if (accion === "vender") {
        const cfg = await getConfig(s);
        const n = String(body.numero || "");
        if (!numeroValido(n, cfg.cifras)) return json({ error: "Número inválido" }, 400);
        const r = await s.setJSON(
          `n/${n}`,
          {
            nombre: limpiar(body.nombre, 60) || "Venta directa",
            whatsapp: limpiar(body.whatsapp, 20).replace(/[^\d+]/g, ""),
            ciudad: limpiar(body.ciudad, 40),
            fecha: new Date().toISOString(),
            token: crypto.randomUUID(),
            directa: true,
          },
          { onlyIfNew: true }
        );
        if (r.modified === false) return json({ error: "Ese número ya está ocupado" }, 400);
        if (body.pagado !== false) await s.set(`p/${n}`, new Date().toISOString());
        return json({ ok: true });
      }

      if (accion === "config") {
        const actual = await getConfig(s);
        const c = body.config || {};
        const nueva = {
          ...actual,
          nombre: limpiar(c.nombre ?? actual.nombre, 60),
          subtitulo: limpiar(c.subtitulo ?? actual.subtitulo, 60),
          cifras: [2, 3].includes(Number(c.cifras)) ? Number(c.cifras) : actual.cifras,
          valor: Math.max(0, Math.round(Number(c.valor ?? actual.valor)) || 0),
          loteria: limpiar(c.loteria ?? actual.loteria, 60),
          fechaSorteo: /^\d{4}-\d{2}-\d{2}$/.test(c.fechaSorteo || "") ? c.fechaSorteo : "",
          horaSorteo: /^\d{2}:\d{2}$/.test(c.horaSorteo || "") ? c.horaSorteo : actual.horaSorteo,
          premios: Array.isArray(c.premios)
            ? c.premios.slice(0, 3).map((p, i) => ({ pos: Number(p.pos ?? i), activo: !!p.activo, valor: Math.max(0, Math.round(Number(p.valor)) || 0) }))
            : actual.premios,
          pago: {
            nequi: limpiar(c.pago?.nequi, 20),
            breb: limpiar(c.pago?.breb, 40),
            titular: limpiar(c.pago?.titular, 60),
            otro: limpiar(c.pago?.otro, 120),
          },
          whatsapp: limpiar(c.whatsapp, 20).replace(/\D/g, ""),
          responsable: limpiar(c.responsable, 60),
          mensaje: limpiar(c.mensaje, 300),
          resultado: /^\d{4}$/.test(c.resultado || "") ? c.resultado : "",
          abierta: c.abierta !== false,
        };
        await s.setJSON("config", nueva);
        return json({ ok: true, config: nueva });
      }

      if (accion === "foto") {
        const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(body.dataUrl || "");
        if (!m) return json({ error: "Imagen inválida" }, 400);
        const bin = Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0));
        if (bin.length > 4_000_000) return json({ error: "La foto pesa demasiado" }, 400);
        await s.set("foto", bin, { metadata: { type: m[1] } });
        return json({ ok: true });
      }

      if (accion === "quitar-foto") {
        await s.delete("foto");
        return json({ ok: true });
      }

      if (accion === "reiniciar") {
        if (body.confirmar !== "REINICIAR") return json({ error: "Confirmación requerida" }, 400);
        const [a, b] = await Promise.all([listarKeys(s, "n/"), listarKeys(s, "p/")]);
        await Promise.all([...a.map((n) => s.delete(`n/${n}`)), ...b.map((n) => s.delete(`p/${n}`))]);
        const cfg = await getConfig(s);
        await s.setJSON("config", { ...cfg, resultado: "", abierta: true });
        return json({ ok: true });
      }

      if (accion === "cambiar-clave") {
        const env = (globalThis.Netlify?.env?.get?.("ADMIN_KEY")) || process.env.ADMIN_KEY;
        if (env) return json({ error: "La clave está fijada en Netlify (ADMIN_KEY)" }, 400);
        const clave = String(body.nueva || "");
        if (clave.length < 6) return json({ error: "Mínimo 6 caracteres" }, 400);
        await s.setJSON("admin", { hash: await sha256("rifa:" + clave) });
        return json({ ok: true });
      }
    }

    return json({ error: "Ruta no encontrada" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "Error del servidor", detalle: String(e?.message || e) }, 500);
  }
};

async function calcularGanadores(s, cfg) {
  const out = [];
  for (const p of cfg.premios) {
    if (!p.activo) continue;
    const n = cfg.resultado.substr(p.pos, cfg.cifras);
    if (n.length !== cfg.cifras) continue;
    const d = await s.get(`n/${n}`, { type: "json" });
    const pagado = !!(await s.getMetadata(`p/${n}`));
    out.push({
      pos: p.pos,
      valor: p.valor,
      numero: n,
      ganador: d && pagado ? `${(d.nombre || "").split(" ")[0]}${d.ciudad ? " · " + d.ciudad : ""}` : null,
      vendido: !!(d && pagado),
    });
  }
  return out;
}

