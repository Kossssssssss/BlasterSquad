// Спільне для адаптерів порталів.

/** Телефон чи планшет — за типом вказівника (портали без системної інформації про пристрій). */
export const coarse = (): boolean => matchMedia('(pointer: coarse)').matches;

/** Звичайний localStorage (портали, що не мають власного сховища). */
export const local = {
  getItem(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k: string, v: string): void {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* сховище недоступне — граємо без збережень */
    }
  },
};
