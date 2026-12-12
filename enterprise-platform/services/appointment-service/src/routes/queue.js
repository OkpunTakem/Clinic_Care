import { authorize } from '../auth/authenticate.js';
import { sendSuccess } from '../http/envelope.js';
import { asyncHandler, unauthorized } from '../http/errors.js';
import { getQueue, parseQueueQuery } from '../queue/queue.js';
import { addWalkIn, callPatient, cancelQueueEntry, checkIn, startConsultation } from '../queue/workflows.js';

/** FR-APT-03 / FR-APT-06 — INT-APT-03, 04, 07, 08 and the live stream. */
export function queueRoutes(router, deps) {
  router.put(
    '/appointments/:id/checkin',
    authorize('CHECK_IN'),
    asyncHandler(async (req, res) => sendSuccess(req, res, await checkIn(deps, req.params.id, req.user, req.token))),
  );

  router.get(
    '/queue',
    authorize('VIEW_QUEUE'),
    asyncHandler(async (req, res) => {
      const filter = parseQueueQuery(req.query, req.user, deps.config.clinicTz);
      return sendSuccess(req, res, await getQueue(deps, filter, req.token));
    }),
  );

  // Server-Sent Events: pushes `queue.updated` within ~ms of any change, same
  // access rules as GET /api/queue (BR-APT-10). Clients then re-fetch the queue.
  router.get(
    '/queue/stream',
    authorize('VIEW_QUEUE'),
    (req, res, next) => {
      try {
        if (!Number.isFinite(req.user.tokenExpiresAt)) {
          throw unauthorized('Queue event streams require an expiring access token');
        }
        const filter = parseQueueQuery(req.query, req.user, deps.config.clinicTz);
        deps.queueHub.subscribe(req, res, filter);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/queue/walk-in',
    authorize('ADD_WALK_IN'),
    asyncHandler(async (req, res) => sendSuccess(req, res, await addWalkIn(deps, req.body, req.user, req.token), 201)),
  );

  router.put(
    '/queue/:queueEntryId/call',
    authorize('CALL_NEXT'),
    asyncHandler(async (req, res) =>
      sendSuccess(req, res, await callPatient(deps, req.params.queueEntryId, req.user, req.token))),
  );

  // Two-step flow only (QUEUE_TWO_STEP_CALL, OD-M2-06): CALLED → IN_PROGRESS.
  router.put(
    '/queue/:queueEntryId/start',
    authorize('CALL_NEXT'),
    asyncHandler(async (req, res) => sendSuccess(req, res, await startConsultation(deps, req.params.queueEntryId, req.user))),
  );

  router.put(
    '/queue/:queueEntryId/cancel',
    authorize('CANCEL_QUEUE_ENTRY'),
    asyncHandler(async (req, res) =>
      sendSuccess(req, res, await cancelQueueEntry(deps, req.params.queueEntryId, req.user))),
  );
}
