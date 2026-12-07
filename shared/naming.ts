/**
 * Heuristics for the curated catalog. CelesTrak's `visual` group mixes working
 * satellites with spent rocket bodies and old payloads; those are excellent for
 * a density visualisation but noise for a pass planner.
 */

const SPENT_STAGE = /\b(R\/B|R[B]?|DEB|DEBRIS|AKM|PKM|ROCKET|STAGE|MOTOR|FAIRING|ADAPTER|SHROUD|UPPER)\b/i

export function isSpentStage(name: string): boolean {
  return SPENT_STAGE.test(name)
}

export function isCrewed(name: string): boolean {
  return /(ISS|CSS|TIANGONG|CREW DRAGON|SOYUZ|CYGNUS|PROGRESS|SHENZHOU|TIANZHOU|HTV)/i.test(name)
}
