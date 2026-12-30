/** `next/headers` の cookies() の代わり。テストで Cookie の中身を置いたり覗いたりする。 */
export const cookieJar = new Map<string, { value: string; options?: Record<string, unknown> }>();

export const fakeCookies = async () => ({
  get: (name: string) => {
    const entry = cookieJar.get(name);
    return entry ? { name, value: entry.value } : undefined;
  },
  set: (name: string, value: string, options?: Record<string, unknown>) => {
    cookieJar.set(name, { value, options });
  },
  delete: (name: string) => {
    cookieJar.delete(name);
  },
});
