import { Router } from 'express';
import { authenticate, requireRoles } from '../../plugins/rbac.js';
import * as FleetController from './fleet.controller.js';

const router = Router();

// B2B Fleet Management — operators (agency MANAGER / OWNER) manage their
// fleet's journeys, view travellers and notify them of operational changes.
router.use(authenticate, requireRoles('MANAGER', 'OWNER'));

router.get('/journeys', FleetController.listJourneys);
router.get('/journeys/:id/alternatives', FleetController.listAlternatives);
router.post('/journeys/:id/announce', FleetController.announceChange);
router.post('/journeys/:id/reassign-vehicle', FleetController.reassignVehicle);
router.get('/clients', FleetController.listClients);
router.get('/vehicles', FleetController.listVehicles);

export default router;
