// بديل next/server للاختبارات — نفس نمط tests/lockdb/shim-next.mjs:
// تجميع next الحقيقي ينكسر في حزمة ESM، والاختبارات لا تحتاج إلا الشكل.
export class NextResponse {
  constructor(body, init = {}) { this._body = body; this.status = init.status ?? 200; this.headers = new Map(Object.entries(init.headers || {})); }
  static json(data, init = {}) { const r = new NextResponse(JSON.stringify(data), init); r.data = data; return r; }
  static redirect(u, s = 307) { return new NextResponse(null, { status: s }); }
  async json() { return this.data ?? JSON.parse(this._body); }
}
export class NextRequest extends Request { get nextUrl() { return new URL(this.url); } }
