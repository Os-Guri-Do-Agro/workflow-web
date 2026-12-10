// Boas-vindas dos modos já vistas por todo mundo do banco do harness (spec
// docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md, v1.1, M17).
//
// A primeira vez em cada modo mostra uma faixa no topo do conteúdo. Os
// roteiros que medem a tela (a coluna vai até o pé, sem rolagem lateral,
// posição dos itens) não são sobre ela: marcam os quatro modos como vistos
// antes de abrir o app. O `modos-e2e.cjs` é quem prova a faixa.
const SEEN = '["board","marketing","finance","all"]'

/** Marca `modes.seen` com os quatro modos para todas as contas (mantém o resto das preferências). */
async function markModesSeen(db) {
  await db.query(`
    INSERT INTO "UserPreference" ("userId", "data", "updatedAt")
    SELECT id, jsonb_build_object('modes', jsonb_build_object('seen', '${SEEN}'::jsonb)), now() FROM "User"
    ON CONFLICT ("userId") DO UPDATE SET
      "data" = COALESCE("UserPreference"."data", '{}'::jsonb)
        || jsonb_build_object('modes', COALESCE("UserPreference"."data"->'modes', '{}'::jsonb) || jsonb_build_object('seen', '${SEEN}'::jsonb)),
      "updatedAt" = now()`)
}

module.exports = { markModesSeen }
