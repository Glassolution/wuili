/*
  Fotos do painel da tela de login (public/landing/login-painel-*.webp).

  A 1ª leva uma faixa de vidro canelado na altura dos olhos, como na referência do dono
  (30/12/2026): prismas em triângulo que desviam a imagem para os lados e somem nas pontas.
  Requer ffmpeg e cwebp. Rode de novo se trocar uma foto: node scripts/gerar-fotos-login.mjs
*/
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = mkdtempSync(join(tmpdir(), "login-"));
const SAIDA = "public/landing";

const webp = (origem, nome, larguras) => {
  for (const l of larguras) execFileSync("cwebp", ["-quiet", "-q", "72", "-sharp_yuv", "-resize", String(l), "0", origem, "-o", `${SAIDA}/${nome}-${l}.webp`]);
};

const sorteio = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function vidroCanelado({ origem, w, h, topo, linhas, centro, alcance }) {
  const LADO = 26;
  const foto = execFileSync("ffmpeg", ["-loglevel", "error", "-i", origem, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  const saida = Buffer.from(foto);
  for (let y = topo; y < topo + linhas * LADO; y++) {
    for (let x = 0; x < w; x++) {
      const col = Math.floor(x / LADO);
      const lin = Math.floor((y - topo) / LADO);
      const u = (x % LADO) / LADO;
      const v = ((y - topo) % LADO) / LADO;
      // Diagonal alternada a cada célula: os triângulos formam losangos.
      const cima = (col + lin) % 2 ? u + v < 1 : u > v;
      const longe = Math.abs(x - centro) / alcance;
      if (longe > 0.5 && sorteio(col * 2 + (cima ? 1 : 0), lin) < (longe - 0.5) / 0.5) continue;
      const desvio = cima ? 58 : -44;
      const sx = Math.min(w - 1, Math.max(0, Math.round(x + desvio + (u - 0.5) * 26)));
      const sy = Math.min(h - 1, Math.max(0, Math.round(y + (cima ? -10 : 12))));
      const luz = cima ? 1.03 : 0.95;
      const brilho = cima ? 4 : 0;
      for (let c = 0; c < 3; c++) saida[(y * w + x) * 3 + c] = Math.min(255, foto[(sy * w + sx) * 3 + c] * luz + brilho);
    }
  }
  const png = join(tmp, "vidro.png");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${w}x${h}`, "-i", "-", png], { input: saida });
  return png;
}

try {
  webp(vidroCanelado({ origem: "public/pessoa 04.webp", w: 1176, h: 1337, topo: 244, linhas: 8, centro: 610, alcance: 600 }), "login-painel-1", [720, 1176]);
  // Só o lado direito da foto da sala (sem a pessoa): fica atrás da frase da Rafaela, que não é a moça da foto.
  const sala = join(tmp, "sala.png");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", "public/login-fundo.webp", "-vf", "crop=900:1080:1020:0", sala]);
  webp(sala, "login-painel-2", [900]);
  const morro = join(tmp, "morro.png");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", "public/pessoa 02.png", "-vf", "crop=790:941:760:0", morro]);
  webp(morro, "login-painel-3", [790]);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
