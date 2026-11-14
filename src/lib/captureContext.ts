// The day a page is showing, if it shows exactly one (Calendar's day view).
// Quick add uses it as the default date. Module state is enough: it is a
// hint for the next capture, not data.
let captureDate: string | null = null

export const setCaptureDate = (date: string | null) => {
  captureDate = date
}
export const getCaptureDate = () => captureDate
