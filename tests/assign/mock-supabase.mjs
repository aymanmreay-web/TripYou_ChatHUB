// محاكاة Supabase Auth فقط: serverAuth يتحقق من الرمز عبر auth.getUser.
export const supabase = {
  auth: {
    getUser: async (token) => {
      const u = (globalThis.__DB?.tokens || {})[token];
      return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid token' } };
    },
  },
};
export default supabase;
