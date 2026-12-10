// Carregado pelo api.sh (`node --import`) quando a API roda de um build fora do
// repositório (API_DIST). O NODE_PATH resolve só o `require`; pacote ESM puxado
// por `import()` (ex.: @hocuspocus/server) não seria achado e o boot cairia.
// Os ganchos repetem a resolução a partir da raiz da API (o diretório atual,
// porque o api.sh entra nele antes de subir) quando o pacote não é achado.
import { register } from 'node:module'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

register('./esm-resolve-hooks.mjs', import.meta.url, {
  data: { apiRoot: pathToFileURL(path.join(process.cwd(), 'package.json')).href },
})
