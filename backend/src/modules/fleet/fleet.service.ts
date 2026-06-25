import { db } from '../../lib/db.js';
import { invalidateCacheTags } from '../../lib/cache.js';
import { cacheTags } from '../../lib/cache-keys.js';
import { publishDomainEvent } from '../../lib/domain-events.js';
import { publishNotification } from '../notifications/notifications.service.js';
import type { PaginationInput } from '../../lib/pagination.js';
import { toPagination } from '../../lib/pagination.js';
import {
  AuthorizationError,
  NotFoundError,
  ValidationError,
} from '../../lib/errors.js';
import type { AnnounceChangeDto, ReassignVehicleDto } from './fleet.schema.js';

type OperatorRole = 'MANAGER' | 'OWNER';

/**
 * Resolve the set of agency ids a fleet operator is allowed to manage.
 * - MANAGER: the single agency they manage.
 * - OWNER: every agency they own.
 */
async function getOperatorAgencyIds(userId: string, role: OperatorRole): Promise<string[]> {
  if (role === 'MANAGER') {
    const manager = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { managedAgencyId: true },
    });
    return manager.managedAgencyId ? [manager.managedAgencyId] : [];
  }

  const agencies = await db.agency.findMany({
    where: { ownerId: userId },
    select: { id: true },
  });
  return agencies.map((a) => a.id);
}

/** Ensure a journey belongs to one of the operator's agencies and return it. */
async function getOwnedJourney(journeyId: string, agencyIds: string[]) {
  const journey = await db.journey.findUnique({
    where: { id: journeyId },
    include: {
      sourceStation: { select: { id: true, name: true } },
      destinationStation: { select: { id: true, name: true } },
      vehicle: { select: { id: true, plateNumber: true, capacity: true, agencyId: true } },
    },
  });
  if (!journey) throw new NotFoundError('Journey not found');
  if (!agencyIds.includes(journey.vehicle.agencyId)) {
    throw new AuthorizationError('This journey does not belong to your fleet');
  }
  return journey;
}

const changeTitles: Record<AnnounceChangeDto['changeType'], string> = {
  VEHICLE_CHANGE: 'Bus changed for your trip',
  DELAY: 'Your trip is delayed',
  RESCHEDULE: 'Your trip has been rescheduled',
  CANCELLATION: 'Your trip has been cancelled',
  OTHER: 'Update about your trip',
};

/** Upcoming journeys for the operator's fleet, with booking counts. */
export async function listFleetJourneys(
  userId: string,
  role: OperatorRole,
  pagination: PaginationInput,
) {
  const agencyIds = await getOperatorAgencyIds(userId, role);
  const { page, pageSize, skip, take } = toPagination(pagination);

  if (agencyIds.length === 0) {
    return { items: [], page, pageSize, total: 0, totalPages: 0 };
  }

  const where = {
    vehicle: { agencyId: { in: agencyIds } },
    departureTime: { gte: new Date() },
  };

  const [journeys, total] = await Promise.all([
    db.journey.findMany({
      where,
      include: {
        sourceStation: { select: { name: true } },
        destinationStation: { select: { name: true } },
        vehicle: { select: { id: true, plateNumber: true, model: true, capacity: true } },
        _count: { select: { tickets: { where: { status: 'PAID' } } } },
      },
      orderBy: { departureTime: 'asc' },
      skip,
      take,
    }),
    db.journey.count({ where }),
  ]);

  return {
    items: journeys.map((j) => ({
      id: j.id,
      departureTime: j.departureTime,
      price: j.price,
      route: { from: j.sourceStation.name, to: j.destinationStation.name },
      vehicle: j.vehicle,
      bookedSeats: j._count.tickets,
    })),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

/** Distinct travellers who hold seats across the operator's fleet. */
export async function listFleetClients(
  userId: string,
  role: OperatorRole,
  pagination: PaginationInput,
) {
  const agencyIds = await getOperatorAgencyIds(userId, role);
  const { page, pageSize, skip, take } = toPagination(pagination);

  if (agencyIds.length === 0) {
    return { items: [], page, pageSize, total: 0, totalPages: 0 };
  }

  const grouped = await db.ticket.groupBy({
    by: ['userId'],
    where: { status: 'PAID', journey: { vehicle: { agencyId: { in: agencyIds } } } },
    _count: { _all: true },
    orderBy: { _count: { userId: 'desc' } },
  });

  const total = grouped.length;
  const pageRows = grouped.slice(skip, skip + take);
  const users = await db.user.findMany({
    where: { id: { in: pageRows.map((g) => g.userId) } },
    select: { id: true, email: true, phone: true },
  });
  const userById = new Map(users.map((u) => [u.id, u]));

  return {
    items: pageRows.map((g) => ({
      id: g.userId,
      email: userById.get(g.userId)?.email ?? null,
      phone: userById.get(g.userId)?.phone ?? null,
      activeTickets: g._count._all,
    })),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

/** Vehicles available to the operator for reassignment. */
export async function listFleetVehicles(userId: string, role: OperatorRole) {
  const agencyIds = await getOperatorAgencyIds(userId, role);
  if (agencyIds.length === 0) return [];

  return db.vehicle.findMany({
    where: { agencyId: { in: agencyIds } },
    select: { id: true, plateNumber: true, model: true, capacity: true },
    orderBy: { plateNumber: 'asc' },
  });
}

/**
 * Alternative upcoming journeys on the same route the operator can offer.
 *
 * Intentionally NOT scoped to the operator's own agencies: when a trip is
 * disrupted, operators should be able to suggest any suitable departure on the
 * same route (including other agencies') so stranded travellers have real
 * options. Only public schedule data is returned.
 */
export async function getAlternativeJourneys(
  userId: string,
  role: OperatorRole,
  journeyId: string,
) {
  const agencyIds = await getOperatorAgencyIds(userId, role);
  const journey = await getOwnedJourney(journeyId, agencyIds);

  const alternatives = await db.journey.findMany({
    where: {
      id: { not: journeyId },
      sourceStationId: journey.sourceStationId,
      destinationStationId: journey.destinationStationId,
      departureTime: { gte: new Date() },
    },
    include: {
      sourceStation: { select: { name: true } },
      destinationStation: { select: { name: true } },
      vehicle: { select: { plateNumber: true, model: true, capacity: true } },
      _count: { select: { tickets: { where: { status: 'PAID' } } } },
    },
    orderBy: { departureTime: 'asc' },
    take: 10,
  });

  return alternatives.map((j) => ({
    id: j.id,
    departureTime: j.departureTime,
    price: j.price,
    route: { from: j.sourceStation.name, to: j.destinationStation.name },
    vehicle: j.vehicle,
    seatsLeft: Math.max(j.vehicle.capacity - j._count.tickets, 0),
  }));
}

/** Build a human-readable suffix listing suggested alternative journeys. */
async function describeAlternatives(suggestedJourneyIds: string[] | undefined): Promise<string> {
  if (!suggestedJourneyIds || suggestedJourneyIds.length === 0) return '';
  const journeys = await db.journey.findMany({
    where: { id: { in: suggestedJourneyIds } },
    include: {
      sourceStation: { select: { name: true } },
      destinationStation: { select: { name: true } },
    },
    orderBy: { departureTime: 'asc' },
  });
  if (journeys.length === 0) return '';
  const lines = journeys.map((j) => {
    const when = new Date(j.departureTime).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${j.sourceStation.name} → ${j.destinationStation.name} at ${when}`;
  });
  return ` Suggested alternatives: ${lines.join('; ')}.`;
}

/** Notify every active traveller on a journey, returning how many were reached. */
async function notifyTravellers(
  journeyId: string,
  title: string,
  message: string,
): Promise<number> {
  const tickets = await db.ticket.findMany({
    where: { journeyId, status: 'PAID' },
    select: { userId: true },
    distinct: ['userId'],
  });

  await Promise.all(
    tickets.map((t) =>
      publishNotification(t.userId, {
        type: 'TRIP',
        title,
        message,
        href: '/dashboard/trips',
      }),
    ),
  );

  return tickets.length;
}

/** Announce an operational change and notify affected travellers. */
export async function announceJourneyChange(
  userId: string,
  role: OperatorRole,
  journeyId: string,
  dto: AnnounceChangeDto,
) {
  const agencyIds = await getOperatorAgencyIds(userId, role);
  const journey = await getOwnedJourney(journeyId, agencyIds);

  const routeLabel = `${journey.sourceStation.name} → ${journey.destinationStation.name}`;
  const alternativesText = await describeAlternatives(dto.suggestedJourneyIds);
  const message = `${routeLabel}: ${dto.message}${alternativesText}`;

  const notified = await notifyTravellers(journeyId, changeTitles[dto.changeType], message);

  await publishDomainEvent('journey.changed', {
    journeyId,
    changeType: dto.changeType,
    notified,
  });

  return { notified, changeType: dto.changeType };
}

/** Swap the assigned vehicle on a journey and notify affected travellers. */
export async function reassignVehicle(
  userId: string,
  role: OperatorRole,
  journeyId: string,
  dto: ReassignVehicleDto,
) {
  const agencyIds = await getOperatorAgencyIds(userId, role);
  const journey = await getOwnedJourney(journeyId, agencyIds);

  if (dto.vehicleId === journey.vehicle.id) {
    throw new ValidationError('This vehicle is already assigned to the journey');
  }

  const newVehicle = await db.vehicle.findUnique({
    where: { id: dto.vehicleId },
    select: { id: true, plateNumber: true, capacity: true, agencyId: true },
  });
  if (!newVehicle) throw new NotFoundError('Vehicle not found');
  if (!agencyIds.includes(newVehicle.agencyId)) {
    throw new AuthorizationError('That vehicle does not belong to your fleet');
  }

  const updated = await db.$transaction(async (tx) => {
    const seats = await tx.ticket.aggregate({
      where: { journeyId, status: 'PAID' },
      _count: { _all: true },
      _max: { seatNumber: true },
    });
    const bookedSeats = seats._count._all;
    const highestSeat = seats._max.seatNumber ?? 0;

    // The new bus must have enough seats AND cover every assigned seat number,
    // since travellers keep their specific seat after a swap.
    if (newVehicle.capacity < bookedSeats) {
      throw new ValidationError(
        `The new bus seats ${newVehicle.capacity} but ${bookedSeats} are already booked`,
      );
    }
    if (newVehicle.capacity < highestSeat) {
      throw new ValidationError(
        `A traveller holds seat ${highestSeat}, which does not exist on a ${newVehicle.capacity}-seat bus`,
      );
    }

    return tx.journey.update({
      where: { id: journeyId },
      data: { vehicleId: newVehicle.id },
      include: {
        sourceStation: { select: { name: true } },
        destinationStation: { select: { name: true } },
        vehicle: { select: { plateNumber: true, model: true, capacity: true } },
      },
    });
  });

  const routeLabel = `${updated.sourceStation.name} → ${updated.destinationStation.name}`;
  const note = dto.message ? ` ${dto.message}` : '';
  const message =
    `${routeLabel}: your bus has changed from ${journey.vehicle.plateNumber} to ` +
    `${newVehicle.plateNumber}. Your seat and booking remain valid.${note}`;

  const notified = await notifyTravellers(journeyId, changeTitles.VEHICLE_CHANGE, message);

  await invalidateCacheTags([cacheTags.journeys, cacheTags.journey(journeyId)]);
  await publishDomainEvent('journey.changed', {
    journeyId,
    changeType: 'VEHICLE_CHANGE',
    notified,
  });

  return {
    journey: {
      id: updated.id,
      route: { from: updated.sourceStation.name, to: updated.destinationStation.name },
      vehicle: updated.vehicle,
    },
    notified,
  };
}
