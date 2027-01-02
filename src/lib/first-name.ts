/** For places with room for one name only. */
export const firstName = (name: string) => name.trim().split(/\s+/u)[0] ?? name;
