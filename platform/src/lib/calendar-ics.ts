export type DeadlineEvent = {
  uid: string
  title: string
  reference: string
  authority: string
  deadline: string
  deadlineTime?: string | null
}

function stamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")
}

function fold(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;")
}

function localStamp(deadline: string, deadlineTime?: string | null) {
  const day = deadline.slice(0, 10).replace(/-/g, "")
  const time = (deadlineTime && /^\d{1,2}:\d{2}/.test(deadlineTime) ? deadlineTime : "23:59").slice(0, 5).replace(":", "")
  return `${day}T${time.padStart(4, "0")}00`
}

export function buildDeadlineIcs(event: DeadlineEvent) {
  const start = localStamp(event.deadline, event.deadlineTime)
  const description = [
    event.reference ? `Referência: ${event.reference}` : null,
    event.authority ? `Entidade adjudicante: ${event.authority}` : null,
    `Prazo: ${event.deadline.slice(0, 10)}${event.deadlineTime ? ` ${event.deadlineTime}` : ""} (Europe/Lisbon)`,
  ].filter(Boolean).join("\\n")
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Portico//Prazos de concurso//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VTIMEZONE",
    "TZID:Europe/Lisbon",
    "BEGIN:STANDARD",
    "DTSTART:19701025T020000",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0000",
    "TZNAME:WET",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "BEGIN:DAYLIGHT",
    "DTSTART:19700329T010000",
    "TZOFFSETFROM:+0000",
    "TZOFFSETTO:+0100",
    "TZNAME:WEST",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${fold(event.uid)}@portico`,
    `DTSTAMP:${stamp()}`,
    `DTSTART;TZID=Europe/Lisbon:${start}`,
    `SUMMARY:${fold(event.title)}`,
    `DESCRIPTION:${description}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Prazo de entrega dentro de 48 horas",
    "TRIGGER:-P2D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n")
}

export function downloadDeadlineIcs(event: DeadlineEvent) {
  const blob = new Blob([buildDeadlineIcs(event)], { type: "text/calendar;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = `${(event.reference || "prazo").replace(/[^\w.-]+/g, "-")}.ics`
  link.click()
  URL.revokeObjectURL(url)
}
