// Reduce dense series for display, keeping each bucket's measured extremes in
// chronological order. Keep missing samples as breaks and leave raw data for
// summaries and exports.
export function compactMonitoringTrend<T>(
  points: readonly T[],
  valueOf: (point: T) => number | null | undefined,
  targetPoints = 480,
): T[] {
  const bucketSize = Math.max(1, Math.ceil(points.length / (targetPoints / 2)))
  const sampled: T[] = []
  let minIndex = -1
  let maxIndex = -1
  let minimum = Infinity
  let maximum = -Infinity
  let missing = false

  function flushBucket() {
    if (minIndex < 0) return
    sampled.push(points[Math.min(minIndex, maxIndex)])
    if (minIndex !== maxIndex) sampled.push(points[Math.max(minIndex, maxIndex)])
    minIndex = maxIndex = -1
    minimum = Infinity
    maximum = -Infinity
  }

  for (const [index, point] of points.entries()) {
    if (index % bucketSize === 0 || index === points.length - 1) flushBucket()
    const value = valueOf(point)
    if (value == null || !Number.isFinite(value)) {
      flushBucket()
      if (!missing) sampled.push(point)
      missing = true
      continue
    }

    missing = false
    if (value < minimum) {
      minimum = value
      minIndex = index
    }
    if (value > maximum) {
      maximum = value
      maxIndex = index
    }

    // Keep the endpoints of the recorded period even when they are not extrema.
    if (bucketSize > 1 && index === 0) flushBucket()
  }

  flushBucket()
  return sampled
}
