/** Live Activities gibt es nur auf dem iPhone – überall sonst tut das nichts (siehe rest-activity.ios.tsx). */
export const restActivity = {
  start(_endsAt: number, _totalSeconds: number, _label: string | null): void {},
  update(_endsAt: number, _totalSeconds: number, _label: string | null): void {},
  end(): void {},
};
