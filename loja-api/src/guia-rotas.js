// GUIA PET — roteador das rotas públicas /api/guia/...
import { json, erro } from "./guia-base.js";
import {
  planosPublicos, assinar, verAssinatura, cancelarAssinatura, renovarPix, verCadastro, salvarCadastro, enviarCadastro,
  fotoCliente, apagarFotoCliente, fotoPublica, busca, perfisPublicados, evento, rotinaGuia,
} from "./guia.js";

export { rotinaGuia };

export async function rotaGuia(env, db, req, p) {
  const m = req.method, u = new URL(req.url);
  const corpo = async () => req.json().catch(() => ({}));
  const t = u.searchParams.get("t");
  const [r, cod, acao, id] = p;

  if (r === "planos" && m === "GET") return json(await planosPublicos(db), 200, { "cache-control": "public, max-age=60" });
  if (r === "assinar" && m === "POST") return assinar(env, db, await corpo());
  if (r === "assinatura" && cod) {
    if (m === "GET" && !acao) return verAssinatura(env, db, cod, t);
    if (m === "POST" && acao === "cancelar") return cancelarAssinatura(env, db, cod, await corpo(), "cliente");
    if (m === "POST" && acao === "pix") return renovarPix(env, db, cod, await corpo());
  }
  if (r === "cadastro" && cod) {
    if (m === "GET" && !acao) return verCadastro(env, db, cod, t);
    if (m === "PUT" && !acao) return salvarCadastro(env, db, cod, await corpo());
    if (m === "POST" && acao === "enviar") return enviarCadastro(env, db, cod, await corpo());
    if (m === "POST" && acao === "fotos") return fotoCliente(env, db, cod, t, u.searchParams.get("tipo") || "", req);
    if (m === "DELETE" && acao === "fotos" && id) return apagarFotoCliente(env, db, cod, t, id);
  }
  if (r === "fotos" && cod && m === "GET") return fotoPublica(env, db, cod, u);
  if (r === "busca" && m === "GET") return busca(env, db, u);
  if (r === "publicos" && m === "GET") return perfisPublicados(env, db);
  if (r === "ev" && m === "POST") return evento(db, await corpo());
  return erro(404, "Rota do Guia Pet não encontrada.");
}
