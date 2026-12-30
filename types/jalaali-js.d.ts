declare module 'jalaali-js' {
  export interface JalaliDateObject { jy: number; jm: number; jd: number; }
  export interface GregorianDateObject { gy: number; gm: number; gd: number; }
  export function toJalaali(gy: number, gm: number, gd: number): JalaliDateObject;
  export function toGregorian(jy: number, jm: number, jd: number): GregorianDateObject;
  export function jalaaliMonthLength(jy: number, jm: number): number;
}
