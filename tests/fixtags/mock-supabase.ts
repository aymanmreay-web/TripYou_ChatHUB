/**
 * بديل supabase لاختبارات FIX-TAGS: يسجّل كل نداء (جدول/عملية/حمولة/مرشحات/
 * ترتيب) ويعيد نتائج مبرمجة من الاختبار عبر __mockControl.responder —
 * حتى نثبت أي استعلامات تُبنى فعلاً (وأي أعمدة تُلمس) دون خادم حقيقي.
 */
export interface RecordedCall {
  table: string;
  op: string;
  payload?: any;
  filters: { op: string; col: string; val: any }[];
  orders: string[];
}

type Responder = (call: RecordedCall) => { data: any; error: any };

export const __mockControl: {
  calls: RecordedCall[];
  responder: Responder;
  reset: (responder?: Responder) => void;
} = {
  calls: [],
  responder: () => ({ data: [], error: null }),
  reset(responder?: Responder) {
    this.calls = [];
    this.responder = responder ?? (() => ({ data: [], error: null }));
  },
};

class Builder {
  constructor(private call: RecordedCall) {}

  private record() {
    __mockControl.calls.push(this.call);
    return __mockControl.responder(this.call);
  }

  select() {
    if (this.call.op === 'query') this.call.op = 'select';
    return this;
  }
  order(col: string) {
    this.call.orders.push(col);
    return this;
  }
  eq(col: string, val: any) {
    this.call.filters.push({ op: 'eq', col, val });
    return this;
  }
  neq(col: string, val: any) {
    this.call.filters.push({ op: 'neq', col, val });
    return this;
  }
  not(col: string, op: string, val: any) {
    this.call.filters.push({ op: `not:${op}`, col, val });
    return this;
  }
  insert(payload: any) {
    this.call.op = 'insert';
    this.call.payload = payload;
    return this;
  }
  update(payload: any) {
    this.call.op = 'update';
    this.call.payload = payload;
    return this;
  }
  upsert(payload: any) {
    this.call.op = 'upsert';
    this.call.payload = payload;
    return this;
  }
  delete() {
    this.call.op = 'delete';
    return this;
  }
  single() {
    return Promise.resolve(this.record());
  }
  maybeSingle() {
    return Promise.resolve(this.record());
  }
  then(resolve: any, reject: any) {
    return Promise.resolve(this.record()).then(resolve, reject);
  }
}

const storageChain: any = new Proxy(function () {}, {
  get: (_, k) => (k === 'then' ? (res: any) => res({ data: { publicUrl: '' }, error: null }) : storageChain),
  apply: () => storageChain,
});

export const supabase = {
  from: (table: string) =>
    new Builder({ table, op: 'query', filters: [], orders: [] }),
  storage: { from: () => storageChain },
  auth: { getUser: async () => ({ data: { user: null }, error: { message: 'mock' } }) },
};

export const getSupabaseAdmin = () => supabase;
export const createClient = () => supabase;
