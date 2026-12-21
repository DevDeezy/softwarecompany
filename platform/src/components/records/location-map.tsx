export type MapLocation = {
  lat: number
  lon: number
  label: string
  precision: "address" | "municipality" | "district" | "entity"
}

const CAPTION: Record<MapLocation["precision"], string> = {
  address: "Local de execução",
  municipality: "Concelho",
  district: "Distrito",
  entity: "Local aproximado da entidade",
}

export function readLocation(value: unknown): MapLocation | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<MapLocation>
  const lat = Number(row.lat)
  const lon = Number(row.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (lat < 32 || lat > 43 || lon < -32 || lon > -6) return null
  const precision = row.precision
  if (precision !== "address" && precision !== "municipality" && precision !== "district" && precision !== "entity") {
    return null
  }
  const label = typeof row.label === "string" && row.label.trim() ? row.label.trim() : "Portugal"
  return { lat, lon, label, precision }
}

export function LocationMap({ location }: { location: MapLocation }) {
  const pad = location.precision === "district" ? 0.28 : location.precision === "municipality" ? 0.08 : 0.02
  const bbox = [location.lon - pad, location.lat - pad, location.lon + pad, location.lat + pad].join(",")
  const embed = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${location.lat}%2C${location.lon}`
  const osm = `https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lon}#map=14/${location.lat}/${location.lon}`
  const google = `https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lon}`
  return (
    <div className="mt-4">
      <div className="overflow-hidden rounded-lg ring-1 ring-foreground/10">
        <iframe
          title={`Mapa de ${location.label}`}
          src={embed}
          className="h-52 w-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        {CAPTION[location.precision]}: {location.label}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <a href={osm} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
          Abrir no OpenStreetMap
        </a>
        <a href={google} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
          Abrir no Google Maps
        </a>
      </p>
    </div>
  )
}
