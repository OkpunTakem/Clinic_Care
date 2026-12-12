// WHAT: Adapts staff API requests to patient services and safe projections.
// COVERS: staff patient JSON API, OPEN(OD-PRINTER)
// USES: services, presenters, and photo storage
import { AppError } from '../domain/errors.js';
import { presentPatient, presentSearchPatient } from '../presenters/patient.presenter.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const actorFor = (req) => ({ ...req.user, requestId: req.requestId, ip: req.ip });
function validateId(id) {
  if (!uuid.test(id)) throw new AppError('ERR_VALIDATION', 'Invalid patient identifier.', { fields: [{ field: 'patientId', code: 'INVALID_FORMAT', message: 'Invalid identifier.' }] });
}
export function staffController({ patientService, offlineService, historyService, photoStorage }) {
  return {
    async register(req, res) {
      const { patient, existing } = await patientService.register(req.body, actorFor(req));
      if (existing) return res.success(presentPatient(patient, req.user.role));
      res.location(`/api/v1/patients/${patient.patientId}`);
      return res.success(presentPatient(patient, req.user.role), {}, 201);
    },
    async search(req, res) {
      const result = await patientService.search(req.query, { ...req.user, requestId: req.requestId, ip: req.ip });
      return res.success(result.rows.map((row) => presentSearchPatient(row, req.user.role)),
        { page: result.page, pageSize: result.pageSize, total: result.total });
    },
    async get(req, res) {
      validateId(req.params.patientId);
      const row = await patientService.get(req.params.patientId, { ...req.user, requestId: req.requestId, ip: req.ip });
      return res.success(presentPatient(row, req.user.role));
    },
    async validateForAppointment(req, res) {
      validateId(req.params.patientId);
      return res.success(await patientService.validateForAppointment(
        req.params.patientId,
        { ...req.user, requestId: req.requestId, ip: req.ip },
      ));
    },
    async update(req, res) {
      validateId(req.params.patientId);
      const row = await patientService.update(req.params.patientId, req.body, { ...req.user, requestId: req.requestId, ip: req.ip });
      return res.success(presentPatient(row, req.user.role));
    },
    async deactivate(req, res) {
      validateId(req.params.patientId);
      const row = await patientService.deactivate(req.params.patientId, req.body, { ...req.user, requestId: req.requestId, ip: req.ip });
      return res.success(presentPatient(row, req.user.role));
    },
    async remove(_req, _res) { throw new AppError('ERR_DELETION_NOT_ALLOWED', 'Patients cannot be physically deleted.'); },
    async barcode(req, res) {
      validateId(req.params.patientId);
      validateId(req.params.patientId);
      return res.success(await patientService.barcode(req.params.patientId, actorFor(req)));
    },
    async history(req, res) {
      validateId(req.params.patientId);
      const result = await historyService.get(req.params.patientId, req.query, { ...req.user, requestId: req.requestId, ip: req.ip });
      return res.success(result.items, { page: result.page, pageSize: result.pageSize, total: result.total, unavailableCategories: result.unavailableCategories });
    },
    async offline(req, res) {     return res.success(await offlineService.sync(req.body.operations, actorFor(req))); },
    async uploadPhoto(req, res) {
      validateId(req.params.patientId);
      if (req.get('content-type')?.split(';')[0] !== 'image/jpeg') throw new AppError('ERR_UNSUPPORTED_MEDIA_TYPE', 'JPEG files are required.');
      const bytes = req.body;
      if (!Buffer.isBuffer(bytes) || bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
        throw new AppError('ERR_VALIDATION', 'The uploaded file is not a valid JPEG.');
      }
      if (bytes.length > 2 * 1024 * 1024) throw new AppError('ERR_PAYLOAD_TOO_LARGE', 'Photo exceeds 2 MB.');
      const exists = await patientService.get(req.params.patientId, actorFor(req));
      await photoStorage.save(exists.patientId, bytes);
      const row = await patientService.setPhoto(exists.patientId, `/api/v1/patients/${exists.patientId}/photo`, actorFor(req));
      return res.success({ photoUrl: row.photoUrl });
    },
    async downloadPhoto(req, res) {
      validateId(req.params.patientId);
      await patientService.get(req.params.patientId, actorFor(req));
      const photo = await photoStorage.get(req.params.patientId);
      if (!photo) throw new AppError('ERR_NOT_FOUND', 'Photo not found.');
      res.type('image/jpeg').set('Cache-Control', 'no-store').send(photo);
    }
  };
}
