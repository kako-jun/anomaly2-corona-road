import { useEffect, useState } from 'react'

/** RT-RULE-02: how long the REPORT lamp stays lit after the first press (ms; one short flash, well under 3 a second). */
const REPORT_FLASH_MS = 300

/** What a press of the REPORT key does; `reportDouble` = RT-RULE-02 is running. */
export const useReportKey = (
  reportDouble: boolean,
  reportOpen: boolean,
  setReportOpen: (open: boolean) => void
) => {
  // RT-RULE-02: while it runs, the first press of REPORT only lights the lamp for a moment; the second opens the picker.
  // A second press may come whenever the player likes (no time limit; to tune). Reset when the effect ends.
  const [reportArmed, setReportArmed] = useState(false)
  const [reportFlash, setReportFlash] = useState(false)
  useEffect(() => {
    if (!reportDouble) {
      setReportArmed(false)
      setReportFlash(false)
    }
  }, [reportDouble])
  useEffect(() => {
    if (!reportFlash) return
    const t = window.setTimeout(() => setReportFlash(false), REPORT_FLASH_MS)
    return () => window.clearTimeout(t)
  }, [reportFlash])
  const toggleReport = () => {
    if (reportOpen) {
      setReportOpen(false)
    } else if (reportDouble && !reportArmed) {
      setReportArmed(true)
      setReportFlash(true)
    } else {
      setReportArmed(false)
      setReportOpen(true)
    }
  }

  return { reportFlash, toggleReport }
}
