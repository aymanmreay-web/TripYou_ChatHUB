// بديل lib/evolution لاختبارات WP9: evoFetch يفُوَّض إلى
// globalThis.__EVO (دالة async (path, opts) => data) — الاختبار يقرر
// شكل رد Evolution أو يرمي EvolutionError لمحاكاة تعذّر الفحص.
export class EvolutionError extends Error {
  constructor(message, status) {
    super(message || 'evolution error');
    this.name = 'EvolutionError';
    this.status = status;
  }
}
export async function evoFetch(path, opts = {}) {
  const handler = globalThis.__EVO;
  if (!handler) throw new EvolutionError('no __EVO handler in test');
  return handler(path, opts);
}
