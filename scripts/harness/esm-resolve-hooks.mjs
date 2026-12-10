// Ganchos de resolução do esm-resolve.mjs (rodam na thread de ganchos do Node).
let apiRoot = null

export function initialize(data) {
  apiRoot = data?.apiRoot ?? null
}

export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context)
  } catch (err) {
    const bare = !/^(\.|\/|file:|node:|data:|[A-Za-z]:)/.test(specifier)
    if (apiRoot && err && err.code === 'ERR_MODULE_NOT_FOUND' && bare) {
      return next(specifier, { ...context, parentURL: apiRoot })
    }
    throw err
  }
}
