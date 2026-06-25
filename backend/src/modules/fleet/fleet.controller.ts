import { Request, Response, NextFunction } from 'express';
import { paginationSchema } from '../../lib/pagination.js';
import { announceChangeSchema, reassignVehicleSchema } from './fleet.schema.js';
import * as FleetService from './fleet.service.js';

type OperatorRole = 'MANAGER' | 'OWNER';

function operator(req: Request) {
  const user = req.user as { id: string; role: OperatorRole };
  return { id: user.id, role: user.role };
}

export async function listJourneys(req: Request, res: Response, next: NextFunction) {
  try {
    const { id, role } = operator(req);
    const pagination = paginationSchema.parse(req.query);
    res.json(await FleetService.listFleetJourneys(id, role, pagination));
  } catch (error) {
    next(error);
  }
}

export async function listClients(req: Request, res: Response, next: NextFunction) {
  try {
    const { id, role } = operator(req);
    const pagination = paginationSchema.parse(req.query);
    res.json(await FleetService.listFleetClients(id, role, pagination));
  } catch (error) {
    next(error);
  }
}

export async function listVehicles(req: Request, res: Response, next: NextFunction) {
  try {
    const { id, role } = operator(req);
    res.json(await FleetService.listFleetVehicles(id, role));
  } catch (error) {
    next(error);
  }
}

export async function listAlternatives(req: Request, res: Response, next: NextFunction) {
  try {
    const { id, role } = operator(req);
    const journeyId = req.params['id'] as string;
    res.json(await FleetService.getAlternativeJourneys(id, role, journeyId));
  } catch (error) {
    next(error);
  }
}

export async function announceChange(req: Request, res: Response, next: NextFunction) {
  try {
    const { id, role } = operator(req);
    const journeyId = req.params['id'] as string;
    const dto = announceChangeSchema.parse(req.body);
    res.json(await FleetService.announceJourneyChange(id, role, journeyId, dto));
  } catch (error) {
    next(error);
  }
}

export async function reassignVehicle(req: Request, res: Response, next: NextFunction) {
  try {
    const { id, role } = operator(req);
    const journeyId = req.params['id'] as string;
    const dto = reassignVehicleSchema.parse(req.body);
    res.json(await FleetService.reassignVehicle(id, role, journeyId, dto));
  } catch (error) {
    next(error);
  }
}
