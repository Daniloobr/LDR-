import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const template = gunzipSync(readFileSync(new URL('./vendor/gavu/templates/horizonte.html.gz', import.meta.url))).toString('utf8');
const marker = '<script id="data" type="text/plain">{}</script>';
if (!template.includes(marker)) throw new Error('Marcador de dados ausente no template.');
const logo = 'data:image/svg+xml;base64,' + readFileSync(new URL('./assets/ldr-logo.svg', import.meta.url)).toString('base64');
// Identidade visual aplicada ao painel existente.
const branded = template
  .replace('<title>Gavu · Meu painel de treino</title>', '<title>LDR · Dashboard</title>')
  .replace('</head>', `<style>
    .brand-row img, .panel-brand img { display: none !important; }
    .brand-row::before, .panel-brand::before {
      content: "LDR"; font: 700 28px Arial, sans-serif; letter-spacing: -1px;
      color: inherit; display: inline-block; padding-left: 34px; min-height: 28px;
      background: url("${logo}") no-repeat left center / 28px 28px;
    }
    #page-content > .live-notice:first-child { display: none !important; }
    #conheca-a-gavu, a[href*="conheca-a-gavu"] { display: none !important; }
    .canvas-zones-note { font-size: 0 !important; visibility: hidden; }
    .canvas-zones-note::after {
      content: "Zonas estimadas com médias de frequência cardíaca por intervalo do Garmin. Cobertura parcial.";
      font-size: 14px; visibility: visible;
    }
    .chart-empty-note > span { font-size: 0 !important; visibility: hidden; }
    .chart-empty-note > span::after {
      content: "Os dados aparecem após a sincronização com a Garmin.";
      font-size: 14px; visibility: visible;
    }
  </style></head>`);
export function render(data, options = {}) {
  // O conteúdo do elemento é texto JSON. Escape de "<" preserva o HTML do template.
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  const navigation = `<style>
    .ldr-links{position:fixed;top:12px;right:64px;z-index:1000;display:flex;gap:6px}
    .ldr-links a{background:#302823;color:#ffb47d;border:1px solid #765642;border-radius:20px;padding:8px 13px;font:600 13px Arial;text-decoration:none}
    @media(max-width:600px){.ldr-links{position:static;padding:10px 14px;background:#211c19;justify-content:flex-start}}
    </style><nav class="ldr-links" aria-label="LDR"><a href="/metas">Metas e objetivos</a><a href="/registros">Dados salvos</a></nav>${options.manual ? '<div style="position:fixed;bottom:12px;right:12px;z-index:1000;background:#302823;color:#ffb47d;padding:7px 12px;border-radius:12px;font:12px Arial">Inclui medições manuais</div>' : ''}`;
  return branded.replace(marker, '<script id="data" type="text/plain">' + json + '</script>')
    .replace('</body>', navigation + '</body>');
}
