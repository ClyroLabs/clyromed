// Integrações externas simuladas. Substituir por chamadas reais mantendo as mesmas assinaturas.
function seed(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export async function consultarReceita(doc: string) {
  const d = doc.replace(/\D/g, "");
  const h = seed(d);
  return {
    fonte: "Receita Federal (simulado)",
    documento: d,
    situacao: d.length === 11 || d.length === 14 ? (h % 10 === 0 ? "PENDENTE DE REGULARIZAÇÃO" : "REGULAR") : "INVÁLIDO",
    tipo: d.length === 14 ? "CNPJ" : "CPF",
  };
}

export async function consultarTributos(inscricao: string) {
  const h = seed(inscricao || "0");
  return {
    fonte: "Tributos Municipais (simulado)",
    inscricao,
    iptu: h % 7 === 0 ? "EM ATRASO" : "EM DIA",
    itbi: h % 5 === 0 ? "PENDENTE" : "QUITADO",
    valor_venal: 120000 + (h % 400) * 1000,
  };
}

// gov.br (simulado): devolve CPF validado e nível da conta.
function cpfFromSeed(h: number) {
  const n = String(100000000 + (h % 899999999)).slice(0, 9).split("").map(Number);
  for (const len of [9, 10]) {
    let s = 0;
    for (let i = 0; i < len; i++) s += n[i]! * (len + 1 - i);
    n.push(((s * 10) % 11) % 10);
  }
  return n.join("");
}
export async function autenticarGovBr(email: string, nome: string) {
  const h = seed(email.toLowerCase());
  return { fonte: "gov.br (simulado)", cpf: cpfFromSeed(h), nome, nivel: h % 3 === 0 ? "ouro" : "prata" };
}

// Comparação facial selfie x documento (simulada). Nota 0..1.
export async function compararFaces(selfieBytes: number, documentoBytes: number) {
  if (selfieBytes < 5000 || documentoBytes < 5000) return { fonte: "Biometria facial (simulado)", score: 0.3 };
  const h = seed(`${selfieBytes}:${documentoBytes}`);
  return { fonte: "Biometria facial (simulado)", score: Math.round((0.72 + (h % 27) / 100) * 100) / 100 };
}
