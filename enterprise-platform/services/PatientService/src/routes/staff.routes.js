// WHAT: Defines authenticated staff patient API routes.
// COVERS: staff JSON API contract
// USES: staff controller and role policy middleware
import { Router } from 'express';
import { authorize, authorizeAny } from '../middleware/authorize.js';
import { asyncHandler as wrap } from '../lib/async-handler.js';

export function staffRoutes(controller, authenticate) {
  const router = Router();
  router.use(authenticate);
  router.post('/offline-registrations', authorize('offlineSync'), wrap(controller.offline));
  router.post('/', authorize('register'), wrap(controller.register));
  router.get('/', authorize('search'), wrap(controller.search));
  router.get('/:patientId/appointment-validation', authorizeAny(['CHECK_IN', 'ADD_WALK_IN']), wrap(controller.validateForAppointment));
  router.get('/:patientId/photo', authorize('photoDownload'), wrap(controller.downloadPhoto));
  router.put('/:patientId/photo', authorize('photoUpload'), wrap(controller.uploadPhoto));
  router.get('/:patientId/barcode', authorize('barcode'), wrap(controller.barcode));
  router.get('/:patientId/history', authorize('history'), wrap(controller.history));
  router.patch('/:patientId/deactivate', authorize('deactivate'), wrap(controller.deactivate));
  router.delete('/:patientId', wrap(controller.remove));
  router.get('/:patientId', authorize('get'), wrap(controller.get));
  router.put('/:patientId', authorize('update'), wrap(controller.update));
  return router;
}
