/** "1 meal", "3 meals": a count with the word in the right number. */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "yam", "yam and plantain", "yam, plantain and rice" */
export const listWords = (xs: string[]) => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** Minutes rounded to five and said the way a cook would: "25 min", "1 h 55 min", "2 h". */
export function duration(minutes: number) {
  const m = Math.max(5, Math.round(minutes / 5) * 5);
  const h = Math.floor(m / 60);
  return [h ? `${h} h` : "", m % 60 ? `${m % 60} min` : ""].filter(Boolean).join(" ");
}
