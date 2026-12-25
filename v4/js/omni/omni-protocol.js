export function normalizeThrow(event) {
  const fieldHit = Number(event.fieldHit) === 50 ? 25 : Number(event.fieldHit);
  const multiplier = Number(event.multiplier);
  const rho = Number(event.coordinate_rho);
  const theta = Number(event.coordinate_theta);
  const x = rho * Math.cos(theta);
  const y = -rho * Math.sin(theta);
  const outsideBounds = Math.abs(x) > 250 || Math.abs(y) > 250 || (!x && !fieldHit);
  const valid = !event.isBounceout && !outsideBounds && !event.has_exception;
  const ring = multiplier === 3 ? "Treble" : multiplier === 2 ? "Double" : "Single";
  const label = valid ? `${ring} ${fieldHit}` : event.isBounceout ? "Bounce-out" : "Miss";

  return {
    dartIndex: event.dartIndex,
    fieldHit,
    multiplier,
    label,
    total: valid ? fieldHit * multiplier : 0,
    valid,
    bounceOut: Boolean(event.isBounceout),
    exception: Boolean(event.has_exception),
    coordinates: { x, y },
    raw: event
  };
}
