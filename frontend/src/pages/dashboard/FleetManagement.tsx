import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '../../lib/api'
import { rwf } from '../../lib/utils'
import Fa from '../../components/Fa'
import { SkeletonHeader, SkeletonListItem } from '../../components/Skeleton'

interface FleetVehicle {
  id: string
  plateNumber: string
  model: string
  capacity: number
}

interface FleetJourney {
  id: string
  departureTime: string
  price: number
  route: { from: string; to: string }
  vehicle: FleetVehicle
  bookedSeats: number
}

interface FleetClient {
  id: string
  email: string | null
  phone: string | null
  activeTickets: number
}

interface Alternative {
  id: string
  departureTime: string
  price: number
  route: { from: string; to: string }
  vehicle: { plateNumber: string; model: string; capacity: number }
  seatsLeft: number
}

const changeTypes: Array<{ value: string; label: string }> = [
  { value: 'VEHICLE_CHANGE', label: 'Bus change' },
  { value: 'DELAY', label: 'Delay' },
  { value: 'RESCHEDULE', label: 'Reschedule' },
  { value: 'CANCELLATION', label: 'Cancellation' },
  { value: 'OTHER', label: 'Other update' },
]

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function FleetManagement() {
  const [tab, setTab] = useState<'journeys' | 'clients'>('journeys')
  const [journeys, setJourneys] = useState<FleetJourney[]>([])
  const [clients, setClients] = useState<FleetClient[]>([])
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const [notifyFor, setNotifyFor] = useState<FleetJourney | null>(null)
  const [reassignFor, setReassignFor] = useState<FleetJourney | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [journeyData, clientData, vehicleData] = await Promise.all([
        api.get('/api/fleet/journeys'),
        api.get('/api/fleet/clients'),
        api.get('/api/fleet/vehicles'),
      ])
      setJourneys(journeyData.items ?? [])
      setClients(clientData.items ?? [])
      setVehicles(vehicleData ?? [])
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load fleet data')
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([
      api.get('/api/fleet/journeys'),
      api.get('/api/fleet/clients'),
      api.get('/api/fleet/vehicles'),
    ])
      .then(([journeyData, clientData, vehicleData]) => {
        if (!active) return
        setJourneys(journeyData.items ?? [])
        setClients(clientData.items ?? [])
        setVehicles(vehicleData ?? [])
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Failed to load fleet data')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const onAnnounced = (count: number) => {
    setNotifyFor(null)
    setBanner(`Notification sent to ${count} traveller${count === 1 ? '' : 's'}.`)
  }

  const onReassigned = (count: number) => {
    setReassignFor(null)
    setBanner(`Bus reassigned. ${count} traveller${count === 1 ? '' : 's'} notified.`)
    void refresh()
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-ink-900 to-ink-700 p-6 text-white sm:p-8">
        <div className="relative max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide">
            <Fa name="truck" className="h-3.5 w-3.5" /> B2B Fleet Management
          </div>
          <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">Operations control</h1>
          <p className="mt-1 text-white/70">
            Keep travellers informed. Reassign buses, flag delays and notify everyone affected in one click.
          </p>
        </div>
      </div>

      {banner && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <span className="flex items-center gap-2">
            <Fa name="circle-check" className="h-4 w-4 shrink-0" />
            {banner}
          </span>
          <button onClick={() => setBanner(null)} aria-label="dismiss">
            <Fa name="x" className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-flame-50 px-4 py-3 text-sm text-flame-700">
          <Fa name="alert-circle" className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-xl border border-ink-100 bg-white p-1">
        <button
          onClick={() => setTab('journeys')}
          className={
            'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ' +
            (tab === 'journeys' ? 'bg-ink-900 text-white' : 'text-ink-500 hover:bg-ink-50')
          }
        >
          <Fa name="route" className="h-4 w-4" /> Journeys
        </button>
        <button
          onClick={() => setTab('clients')}
          className={
            'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ' +
            (tab === 'clients' ? 'bg-ink-900 text-white' : 'text-ink-500 hover:bg-ink-50')
          }
        >
          <Fa name="users" className="h-4 w-4" /> Travellers
        </button>
      </div>

      {loading ? (
        <div className="card p-5 space-y-4">
          <SkeletonHeader />
          <SkeletonListItem />
          <SkeletonListItem />
          <SkeletonListItem />
        </div>
      ) : tab === 'journeys' ? (
        <JourneysList
          journeys={journeys}
          onNotify={setNotifyFor}
          onReassign={(j) => (vehicles.length <= 1 ? setBanner('Add another bus to your fleet to reassign.') : setReassignFor(j))}
        />
      ) : (
        <ClientsList clients={clients} />
      )}

      {notifyFor && (
        <NotifyModal journey={notifyFor} onClose={() => setNotifyFor(null)} onDone={onAnnounced} />
      )}
      {reassignFor && (
        <ReassignModal
          journey={reassignFor}
          vehicles={vehicles.filter((v) => v.id !== reassignFor.vehicle.id)}
          onClose={() => setReassignFor(null)}
          onDone={onReassigned}
        />
      )}
    </div>
  )
}

function JourneysList({
  journeys,
  onNotify,
  onReassign,
}: {
  journeys: FleetJourney[]
  onNotify: (j: FleetJourney) => void
  onReassign: (j: FleetJourney) => void
}) {
  if (journeys.length === 0) {
    return (
      <div className="card grid place-items-center gap-2 p-10 text-center text-ink-400">
        <Fa name="route" className="h-8 w-8" />
        <p className="text-sm">No upcoming journeys in your fleet yet.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {journeys.map((j) => (
        <div key={j.id} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-semibold text-ink-900">
              <span className="truncate">{j.route.from}</span>
              <Fa name="arrow-right" className="h-3.5 w-3.5 shrink-0 text-flame-600" />
              <span className="truncate">{j.route.to}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-500">
              <span className="flex items-center gap-1.5">
                <Fa name="clock" className="h-3.5 w-3.5" /> {formatWhen(j.departureTime)}
              </span>
              <span className="flex items-center gap-1.5">
                <Fa name="bus" className="h-3.5 w-3.5" /> {j.vehicle.plateNumber} · {j.vehicle.model}
              </span>
              <span className="flex items-center gap-1.5">
                <Fa name="users" className="h-3.5 w-3.5" /> {j.bookedSeats}/{j.vehicle.capacity} booked
              </span>
              <span className="font-semibold text-ink-700">{rwf(j.price)}</span>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <button onClick={() => onReassign(j)} className="btn-outline px-4 py-2">
              <Fa name="bus" className="h-4 w-4" /> Change bus
            </button>
            <button onClick={() => onNotify(j)} className="btn-primary px-4 py-2">
              <Fa name="bell" className="h-4 w-4" /> Notify
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

function ClientsList({ clients }: { clients: FleetClient[] }) {
  if (clients.length === 0) {
    return (
      <div className="card grid place-items-center gap-2 p-10 text-center text-ink-400">
        <Fa name="users" className="h-8 w-8" />
        <p className="text-sm">No travellers have booked with your fleet yet.</p>
      </div>
    )
  }

  return (
    <div className="card divide-y divide-ink-100">
      {clients.map((c) => (
        <div key={c.id} className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <img
              src={`https://api.dicebear.com/7.x/bottts/svg?seed=${c.email || c.id}`}
              alt="avatar"
              className="h-9 w-9 rounded-full bg-ink-50"
            />
            <div className="min-w-0">
              <div className="truncate font-semibold text-ink-900">{c.email ?? 'Traveller'}</div>
              <div className="text-xs text-ink-400">{c.phone ?? '—'}</div>
            </div>
          </div>
          <span className="chip bg-ink-50 text-ink-700">
            {c.activeTickets} active ticket{c.activeTickets === 1 ? '' : 's'}
          </span>
        </div>
      ))}
    </div>
  )
}

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string
  subtitle: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/40 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-lg rounded-t-2xl bg-white p-6 shadow-card sm:rounded-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-ink-900">{title}</h3>
            <p className="mt-0.5 text-sm text-ink-500">{subtitle}</p>
          </div>
          <button
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-100 text-ink-500 hover:bg-ink-50"
            aria-label="close"
          >
            <Fa name="x" className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function NotifyModal({
  journey,
  onClose,
  onDone,
}: {
  journey: FleetJourney
  onClose: () => void
  onDone: (count: number) => void
}) {
  const [changeType, setChangeType] = useState('DELAY')
  const [message, setMessage] = useState('')
  const [alternatives, setAlternatives] = useState<Alternative[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    api
      .get(`/api/fleet/journeys/${journey.id}/alternatives`)
      .then((data) => {
        if (active) setAlternatives(data ?? [])
      })
      .catch(() => {
        if (active) setAlternatives([])
      })
    return () => {
      active = false
    }
  }, [journey.id])

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const submit = async () => {
    if (message.trim().length < 5) {
      setErr('Please write a short message (at least 5 characters).')
      return
    }
    setSubmitting(true)
    setErr(null)
    try {
      const res = await api.post(`/api/fleet/journeys/${journey.id}/announce`, {
        changeType,
        message: message.trim(),
        suggestedJourneyIds: selected.length ? selected : undefined,
      })
      onDone(res.notified ?? 0)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Failed to send notification')
      setSubmitting(false)
    }
  }

  return (
    <ModalShell
      title="Notify travellers"
      subtitle={`${journey.route.from} → ${journey.route.to} · ${journey.bookedSeats} booked`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div>
          <label className="label">Type of change</label>
          <div className="flex flex-wrap gap-2">
            {changeTypes.map((c) => (
              <button
                key={c.value}
                onClick={() => setChangeType(c.value)}
                className={
                  'chip border transition ' +
                  (changeType === c.value
                    ? 'border-ink-900 bg-ink-900 text-white'
                    : 'border-ink-100 bg-white text-ink-600 hover:bg-ink-50')
                }
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="notify-message">Message to travellers</label>
          <textarea
            id="notify-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="e.g. Your bus will depart 30 minutes late due to traffic."
            className="input resize-none"
          />
        </div>

        {alternatives.length > 0 && (
          <div>
            <label className="label">Offer alternative trips (optional)</label>
            <div className="space-y-2">
              {alternatives.map((a) => (
                <label
                  key={a.id}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-ink-100 px-3 py-2 text-sm hover:bg-ink-50"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selected.includes(a.id)}
                      onChange={() => toggle(a.id)}
                      className="h-4 w-4 accent-ink-900"
                    />
                    <span className="text-ink-700">
                      {formatWhen(a.departureTime)} · {a.vehicle.plateNumber}
                    </span>
                  </span>
                  <span className="text-xs text-ink-400">{a.seatsLeft} seats left</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {err && <p className="text-sm text-flame-600">{err}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-ghost px-4 py-2">Cancel</button>
          <button onClick={submit} disabled={submitting} className="btn-flame px-4 py-2">
            {submitting ? <Fa name="spinner" className="h-4 w-4 animate-spin" /> : <Fa name="bell" className="h-4 w-4" />}
            Send notification
          </button>
        </div>
      </div>
    </ModalShell>
  )
}

function ReassignModal({
  journey,
  vehicles,
  onClose,
  onDone,
}: {
  journey: FleetJourney
  vehicles: FleetVehicle[]
  onClose: () => void
  onDone: (count: number) => void
}) {
  const [vehicleId, setVehicleId] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    if (!vehicleId) {
      setErr('Select a replacement bus.')
      return
    }
    setSubmitting(true)
    setErr(null)
    try {
      const res = await api.post(`/api/fleet/journeys/${journey.id}/reassign-vehicle`, {
        vehicleId,
        message: message.trim() || undefined,
      })
      onDone(res.notified ?? 0)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Failed to reassign bus')
      setSubmitting(false)
    }
  }

  return (
    <ModalShell
      title="Change bus"
      subtitle={`Currently ${journey.vehicle.plateNumber} · ${journey.bookedSeats} booked`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="reassign-vehicle">Replacement bus</label>
          <select
            id="reassign-vehicle"
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            className="input"
          >
            <option value="">Select a bus…</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id} disabled={v.capacity < journey.bookedSeats}>
                {v.plateNumber} · {v.model} ({v.capacity} seats)
                {v.capacity < journey.bookedSeats ? ' — too small' : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="reassign-message">Note to travellers (optional)</label>
          <textarea
            id="reassign-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="e.g. The new bus has the same amenities."
            className="input resize-none"
          />
        </div>

        {err && <p className="text-sm text-flame-600">{err}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-ghost px-4 py-2">Cancel</button>
          <button onClick={submit} disabled={submitting} className="btn-flame px-4 py-2">
            {submitting ? <Fa name="spinner" className="h-4 w-4 animate-spin" /> : <Fa name="bus" className="h-4 w-4" />}
            Reassign &amp; notify
          </button>
        </div>
      </div>
    </ModalShell>
  )
}
