export function withLeast(search: string, least: number): string {
  const wanted = `downloads >= ${least}`
  const filters = /([?&]new_filters=[^&]+)/
  return filters.test(search) ? search.replace(filters, `$1${encodeURIComponent(` AND ${wanted}`)}`) : `${search}&new_filters=${encodeURIComponent(wanted)}`
}
