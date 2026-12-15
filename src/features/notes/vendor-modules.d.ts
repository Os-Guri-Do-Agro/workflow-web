/**
 * `mammoth` (importar `.docx`, spec notas-v2, item 18) entra por import
 * dinâmico em `note-import-docx.ts` e é tipado lá por uma interface mínima.
 * Esta declaração só existe para a checagem de tipos não depender do pacote
 * já instalado; com ele no `node_modules`, nada muda no código.
 */
declare module 'mammoth'
