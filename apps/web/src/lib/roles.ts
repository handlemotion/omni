export const isManager = (role: string) => /\b(owner|admin)\b/.test(role);
