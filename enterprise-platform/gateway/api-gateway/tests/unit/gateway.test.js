const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
process.env.APPOINTMENT_SERVICE_URL = 'http://127.0.0.1:1';
process.env.LABORATORY_SERVICE_URL = 'http://127.0.0.1:1';
const app = require('../../src/app');
const routes = require('../../src/routes');
const patientServiceConfig = require('../../src/config/services.json')
  .find((service) => service.slug === 'patient-service');
const maternityServiceConfig = require('../../src/config/services.json')
  .find((service) => service.slug === 'maternity-service');
const appointmentServiceConfig = require('../../src/config/services.json')
  .find((service) => service.slug === 'appointment-service');
const laboratoryServiceConfig = require('../../src/config/services.json')
  .find((service) => service.slug === 'laboratory-service');
const identityServiceConfig = require('../../src/config/services.json')
  .find((service) => service.slug === 'identity-service');
const { exclusionReason, loadRegisteredServices } = require('../../src/config/swagger.config');
const createAuthFailureThrottle = require('../../src/middlewares/auth-failure-throttle.middleware');

function withTimeout(promise, timeoutMs, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]).finally(() => clearTimeout(timer));
}

describe('API Gateway unit tests', () => {
  let server;
  let baseUrl;
  let mockServiceServer;
  let mockServicePort;
  let patientGatewayServer;
  let patientGatewayBaseUrl;
  let appointmentGatewayServer;
  let appointmentGatewayBaseUrl;
  let identityGatewayServer;
  let identityGatewayBaseUrl;
  let maternityGatewayServer;
  let maternityGatewayBaseUrl;
  let releaseAppointmentStream;

  before(async () => {
    const mockApp = express();
    mockApp.get('/docs/openapi.json', (_req, res) => {
      res.json({
        openapi: '3.0.3',
        info: { title: 'Mock Service', version: '1.0.0' },
        servers: [{ url: 'http://localhost:9999' }],
      });
    });
    mockApp.get('/api/mocks', (req, res) => {
      res.json({
        ok: true,
        path: req.originalUrl,
        correlationId: req.headers['x-correlation-id'] || null,
        forwardedFor: req.headers['x-forwarded-for'] || null,
      });
    });
    mockApp.get('/api/queue/stream', async (req, res) => {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.flushHeaders();
      res.write(`event: ready\ndata: ${req.headers.authorization || 'missing'}\n\n`);
      await new Promise((resolve) => { releaseAppointmentStream = resolve; });
      res.end();
    });
    mockApp.use((req, res) => {
      res.json({ path: req.originalUrl, authorization: req.headers.authorization || null });
    });

    await new Promise((resolve) => {
      mockServiceServer = http.createServer(mockApp).listen(0, '127.0.0.1', () => {
        mockServicePort = mockServiceServer.address().port;
        resolve();
      });
    });

    routes.registerServiceRoutes(routes, [
      {
        name: 'Mock Service',
        slug: 'mock-service',
        target: `http://127.0.0.1:${mockServicePort}`,
        openApiPath: '/docs/openapi.json',
        swaggerServerUrl: '/api/v1',
        routePrefixes: ['/api/v1/mocks'],
        rewritePrefixFrom: '/api/v1',
        rewritePrefixTo: '/api',
      },
      {
        name: 'Down Service',
        slug: 'down-service',
        target: 'http://127.0.0.1:1',
        openApiPath: '/api-docs.json',
        routePrefixes: ['/api/v1/downs'],
      },
    ]);

    const patientRoutes = express.Router();
    routes.registerServiceRoutes(patientRoutes, [{
      ...patientServiceConfig,
      target: `http://127.0.0.1:${mockServicePort}`,
      targetEnv: null,
    }]);
    const patientGatewayApp = express();
    patientGatewayApp.use(patientRoutes);
    await new Promise((resolve) => {
      patientGatewayServer = http.createServer(patientGatewayApp).listen(0, '127.0.0.1', () => {
        patientGatewayBaseUrl = `http://127.0.0.1:${patientGatewayServer.address().port}`;
        resolve();
      });
    });

    const appointmentRoutes = express.Router();
    routes.registerServiceRoutes(appointmentRoutes, [{
      ...appointmentServiceConfig,
      target: `http://127.0.0.1:${mockServicePort}`,
      targetEnv: null,
    }]);
    const appointmentGatewayApp = express();
    appointmentGatewayApp.use(appointmentRoutes);
    await new Promise((resolve) => {
      appointmentGatewayServer = http.createServer(appointmentGatewayApp).listen(0, '127.0.0.1', () => {
        appointmentGatewayBaseUrl = `http://127.0.0.1:${appointmentGatewayServer.address().port}`;
        resolve();
      });
    });

    const identityRoutes = express.Router();
    routes.registerServiceRoutes(identityRoutes, [{
      ...identityServiceConfig,
      target: `http://127.0.0.1:${mockServicePort}`,
      targetEnv: null,
    }]);
    const identityGatewayApp = express();
    identityGatewayApp.use(identityRoutes);
    await new Promise((resolve) => {
      identityGatewayServer = http.createServer(identityGatewayApp).listen(0, '127.0.0.1', () => {
        identityGatewayBaseUrl = `http://127.0.0.1:${identityGatewayServer.address().port}`;
        resolve();
      });
    });

    const maternityRoutes = express.Router();
    routes.registerServiceRoutes(maternityRoutes, [{
      ...maternityServiceConfig,
      target: `http://127.0.0.1:${mockServicePort}`,
      targetEnv: null,
    }]);
    const maternityGatewayApp = express();
    maternityGatewayApp.use(maternityRoutes);
    await new Promise((resolve) => {
      maternityGatewayServer = http.createServer(maternityGatewayApp).listen(0, '127.0.0.1', () => {
        maternityGatewayBaseUrl = `http://127.0.0.1:${maternityGatewayServer.address().port}`;
        resolve();
      });
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => patientGatewayServer.close(resolve));
    await new Promise((resolve) => appointmentGatewayServer.close(resolve));
    await new Promise((resolve) => identityGatewayServer.close(resolve));
    await new Promise((resolve) => maternityGatewayServer.close(resolve));
    await new Promise((resolve) => mockServiceServer.close(resolve));
  });

  it('GET /health returns 200 and attaches x-correlation-id header', async () => {
    const response = await fetch(`${baseUrl}/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.status, 'OK');
    assert.equal(body.service, 'api-gateway');
    assert.ok(response.headers.get('x-correlation-id'));
  });

  it('serves explicit liveness and readiness probes without checking upstream services', async () => {
    for (const path of ['/health/live', '/health/ready']) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: 'OK', service: 'api-gateway' });
    }
  });

  it('preserves incoming x-correlation-id header', async () => {
    const traceId = 'test-correlation-123';
    const response = await fetch(`${baseUrl}/health`, {
      headers: { 'x-correlation-id': traceId },
    });

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-correlation-id'), traceId);
  });

  it('serves Gateway OpenAPI JSON at /docs/gateway.json and Swagger UI at /api-docs/', async () => {
    const specRes = await fetch(`${baseUrl}/docs/gateway.json`);
    const spec = await specRes.json();
    assert.equal(specRes.status, 200);
    assert.equal(spec.openapi, '3.0.3');
    assert.ok(spec.paths['/health']);
    assert.ok(spec.paths['/health/live']);
    assert.ok(spec.paths['/health/ready']);

    const allRes = await fetch(`${baseUrl}/docs/all.json`);
    const allSpec = await allRes.json();
    assert.equal(allRes.status, 200);
    assert.equal(allSpec.openapi, '3.0.3');
    assert.ok(allSpec.paths['/health']);
    assert.ok(allSpec.paths['/health/live']);
    assert.ok(allSpec.paths['/health/ready']);
    assert.ok(allSpec.paths['/api/v1/appointments']?.get);
    assert.ok(allSpec.paths['/api/v1/appointments']?.post);
    assert.ok(allSpec.paths['/api/v1/appointments/{id}/checkin']?.put);
    assert.ok(allSpec.paths['/api/v1/queue/walk-in']?.post);
    assert.ok(allSpec.paths['/api/v1/queue']?.get);
    assert.ok(allSpec.paths['/api/v1/lab-requests']?.get);
    assert.ok(allSpec.paths['/api/v1/lab-requests/{id}']?.get);
    assert.ok(allSpec.paths['/api/v1/lab-requests/{id}/status']?.put);
    assert.ok(allSpec.paths['/api/v1/test-catalogue']?.get);
    assert.ok(allSpec.paths['/api/v1/test-catalogue/{id}']?.get);
    for (const [path, method] of [
      ['/api/v1/appointments', 'get'],
      ['/api/v1/appointments', 'post'],
      ['/api/v1/appointments/{id}/checkin', 'put'],
      ['/api/v1/queue/walk-in', 'post'],
      ['/api/v1/queue', 'get'],
    ]) {
      assert.deepEqual(allSpec.paths[path][method].security, [{ bearerAuth: [] }]);
    }
    assert.ok(allSpec.paths['/api/v1/auth/login']);
    assert.ok(allSpec.paths['/api/v1/security/sessions']?.get);
    assert.ok(allSpec.paths['/api/v1/backup/status']?.get);
    assert.ok(allSpec.paths['/api/v1/PatientServices']?.get);
    assert.ok(allSpec.paths['/api/v1/PatientServices']?.post);
    assert.ok(allSpec.paths['/api/v1/patient-auth/register']?.post);
    assert.ok(allSpec.paths['/api/v1/patient-portal/me']?.get);
    assert.ok(allSpec.paths['/api/v1/drugs']);
    assert.ok(allSpec.paths['/api/v1/billing/invoices']);
    assert.ok(allSpec.paths['/api/v1/reports/dashboard']);
    assert.equal(allSpec.paths['/api/v1/notifications/{notificationId}'], undefined);
    assert.ok(allSpec.tags.some((t) => t.name === 'M2 — Appointment & Queue'));
    assert.ok(allSpec.tags.some((t) => t.name === 'M9 — Identity, Access & Audit'));
    assert.deepEqual(allSpec.paths['/api/v1/appointments'].post.tags, ['M2 — Appointment & Queue']);
    assert.ok(allSpec.components.securitySchemes.bearerAuth);

    const uiRes = await fetch(`${baseUrl}/api-docs/`);
    const html = await uiRes.text();
    assert.equal(uiRes.status, 200);
    assert.match(html, /swagger-ui/i);
  });

  it('only registers AppointmentService when its API target is configured', () => {
    assert.equal(appointmentServiceConfig.requireTargetEnv, true);
    assert.equal(exclusionReason(appointmentServiceConfig, {}), 'APPOINTMENT_SERVICE_URL is not set');
    assert.equal(exclusionReason(appointmentServiceConfig, {
      APPOINTMENT_SERVICE_URL: 'http://127.0.0.1:3001',
    }), null);
    assert.equal(loadRegisteredServices({}).some((service) => service.slug === 'appointment-service'), false);
    assert.equal(loadRegisteredServices({
      APPOINTMENT_SERVICE_URL: 'http://127.0.0.1:3001',
    }).some((service) => service.slug === 'appointment-service'), true);
  });

  it('only registers LaboratoryService when its API target is configured', () => {
    assert.equal(laboratoryServiceConfig.requireTargetEnv, true);
    assert.equal(exclusionReason(laboratoryServiceConfig, {}), 'LABORATORY_SERVICE_URL is not set');
    assert.equal(exclusionReason(laboratoryServiceConfig, {
      LABORATORY_SERVICE_URL: 'http://127.0.0.1:3004',
    }), null);
    assert.equal(loadRegisteredServices({}).some((service) => service.slug === 'laboratory-service'), false);
    assert.equal(loadRegisteredServices({
      LABORATORY_SERVICE_URL: 'http://127.0.0.1:3004',
    }).some((service) => service.slug === 'laboratory-service'), true);
  });

  it('inherits service-level security while preserving operation-level overrides', async () => {
    const { buildUnifiedGatewaySpec } = require('../../src/config/openapi.aggregator');
    const spec = await buildUnifiedGatewaySpec({ paths: {} }, [{
      slug: 'security-test',
      module: 'Security Test',
      swaggerServerUrl: '/',
      routePrefixes: ['/items'],
    }], async () => ({
      security: [{ bearerAuth: [] }],
      paths: {
        '/items': {
          get: { operationId: 'inheritsSecurity' },
          post: { operationId: 'overridesSecurity', security: [] },
        },
      },
    }));

    assert.deepEqual(spec.paths['/items'].get.security, [{ bearerAuth: [] }]);
    assert.deepEqual(spec.paths['/items'].post.security, []);
  });

  it('fetches live service OpenAPI spec, normalizes servers, and proxies rewritten routes', async () => {
    const docsRes = await fetch(`${baseUrl}/docs/mock-service.json`);
    const docsBody = await docsRes.json();
    assert.equal(docsRes.status, 200);
    assert.equal(docsBody.info.title, 'Mock Service');
    assert.deepEqual(docsBody.servers, [{ url: '/api/v1', description: 'API Gateway' }]);

    const apiRes = await fetch(`${baseUrl}/api/v1/mocks`, {
      headers: { 'x-correlation-id': 'proxy-trace-1' },
    });
    const apiBody = await apiRes.json();
    assert.equal(apiRes.status, 200);
    assert.equal(apiBody.ok, true);
    assert.equal(apiBody.path, '/api/mocks');
    assert.equal(apiBody.correlationId, 'proxy-trace-1');
    const spoofedIpRes = await fetch(`${baseUrl}/api/v1/mocks`, {
      headers: { 'x-forwarded-for': '203.0.113.99' },
    });
    const spoofedIpBody = await spoofedIpRes.json();
    assert.equal(spoofedIpRes.status, 200);
    assert.notEqual(spoofedIpBody.forwardedFor, '203.0.113.99');
  });

  it('rewrites the staff patient route while preserving patient auth and portal prefixes', async () => {
    assert.deepEqual(patientServiceConfig.routePrefixes, [
      '/api/v1/PatientServices',
      '/api/v1/patient-auth',
      '/api/v1/patient-portal',
    ]);

    const paths = [
      ['/api/v1/PatientServices', '/api/v1/patients'],
      ['/api/v1/patient-auth/login', '/api/v1/patient-auth/login'],
      ['/api/v1/patient-portal/me', '/api/v1/patient-portal/me'],
    ];
    for (const [incomingPath, expectedPath] of paths) {
      const response = await fetch(`${patientGatewayBaseUrl}${incomingPath}`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.path, expectedPath);
    }
  });

  it('rewrites Appointment, queue, and schedule requests to the service API prefix', async () => {
    const paths = [
      ['/api/v1/appointments/a-1', '/api/appointments/a-1'],
      ['/api/v1/queue', '/api/queue'],
      ['/api/v1/schedule-config', '/api/schedule-config'],
    ];
    for (const [incomingPath, expectedPath] of paths) {
      const response = await fetch(`${appointmentGatewayBaseUrl}${incomingPath}`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.path, expectedPath);
    }
  });

  it('streams authenticated Appointment queue events through the Gateway without buffering', async () => {
    let response;
    let reader;
    try {
      response = await withTimeout(fetch(`${appointmentGatewayBaseUrl}/api/v1/queue/stream?doctorId=doctor-1`, {
        headers: { Authorization: 'Bearer queue-stream-test' },
      }), 2000, 'Gateway response headers did not arrive');
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /text\/event-stream/);
      reader = response.body.getReader();
      const { value, done } = await withTimeout(reader.read(), 2000, 'First SSE event did not arrive');
      assert.equal(done, false);
      assert.match(new TextDecoder().decode(value), /event: ready\ndata: Bearer queue-stream-test/);

      releaseAppointmentStream?.();
      releaseAppointmentStream = undefined;
      const end = await withTimeout(reader.read(), 2000, 'Released SSE response did not close');
      assert.equal(end.done, true);
    } finally {
      releaseAppointmentStream?.();
      releaseAppointmentStream = undefined;
      await reader?.cancel().catch(() => {});
    }
  });

  it('proxies Identity security and backup operations unchanged', async () => {
    const paths = [
      ['/api/v1/security/sessions', '/api/v1/security/sessions'],
      ['/api/v1/backup/status', '/api/v1/backup/status'],
    ];
    for (const [incomingPath, expectedPath] of paths) {
      const response = await fetch(`${identityGatewayBaseUrl}${incomingPath}`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.path, expectedPath);
    }
  });

  it('forwards the full maternity path, query and bearer token to maternity-service unchanged', async () => {
    const response = await fetch(`${maternityGatewayBaseUrl}/api/v1/maternity/pregnancies?patientId=p-1&page=2`, {
      headers: { authorization: 'Bearer staff-token' },
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.path, '/api/v1/maternity/pregnancies?patientId=p-1&page=2');
    assert.equal(body.authorization, 'Bearer staff-token');
  });

  it('serves maternity only when its URL is set, and only over https unless plain http is opted in', () => {
    assert.match(exclusionReason(maternityServiceConfig, {}), /MATERNITY_SVC_URL is not set/);
    assert.match(exclusionReason(maternityServiceConfig, { MATERNITY_SVC_URL: 'http://maternity-service:8008' }), /not https/);
    assert.match(exclusionReason(maternityServiceConfig, { MATERNITY_SVC_URL: 'http://maternity-service:8008', MATERNITY_SVC_ALLOW_HTTP: '1' }), /not https/);
    assert.equal(exclusionReason(maternityServiceConfig, { MATERNITY_SVC_URL: 'http://maternity-service:8008', MATERNITY_SVC_ALLOW_HTTP: 'true' }), null);
    assert.equal(exclusionReason(maternityServiceConfig, { MATERNITY_SVC_URL: 'https://maternity.internal' }), null);
    assert.equal(exclusionReason(maternityServiceConfig, { MATERNITY_SVC_URL: 'http://localhost:8008' }), null);
    assert.equal(exclusionReason(patientServiceConfig, {}), null);
  });

  it('stops forwarding to a protected prefix after repeated 401s from one client, without counting valid requests', async () => {
    const throttleApp = express();
    throttleApp.use(createAuthFailureThrottle({ prefixes: ['/api/v1/maternity'], limit: 2 }));
    throttleApp.use('/api/v1/maternity', (req, res) => res.status(req.headers.authorization ? 200 : 401).json({}));
    throttleApp.use('/other', (_req, res) => res.status(401).json({}));
    const throttleServer = http.createServer(throttleApp);
    await new Promise((resolve) => throttleServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${throttleServer.address().port}`;
    try {
      assert.equal((await fetch(`${url}/api/v1/maternity/x`, { headers: { authorization: 'Bearer ok' } })).status, 200);
      assert.equal((await fetch(`${url}/api/v1/maternity/x`)).status, 401);
      assert.equal((await fetch(`${url}/other`)).status, 401);
      assert.equal((await fetch(`${url}/api/v1/maternity/x`)).status, 401);
      const limited = await fetch(`${url}/api/v1/maternity/x`, { headers: { authorization: 'Bearer ok' } });
      assert.equal(limited.status, 429);
      assert.ok(Number(limited.headers.get('retry-after')) > 0);
    } finally {
      await new Promise((resolve) => throttleServer.close(resolve));
    }
  });

  it('routes maternity under /api/v1/maternity unchanged and lists its contract from the bundled fallback', async () => {
    const { buildUnifiedGatewaySpec } = require('../../src/config/openapi.aggregator');
    const maternity = maternityServiceConfig;
    assert.deepEqual(maternity.routePrefixes, ['/api/v1/maternity']);
    assert.equal(maternity.rewritePrefixFrom, undefined);
    assert.equal(maternity.targetEnv, 'MATERNITY_SVC_URL');
    const offline = { ...maternity, target: 'http://127.0.0.1:9', targetEnv: undefined };
    const spec = await buildUnifiedGatewaySpec({ paths: {} }, [offline]);
    for (const path of ['/api/v1/maternity/pregnancies', '/api/v1/maternity/pregnancies/{pregnancyId}/visits',
      '/api/v1/maternity/labour-episodes', '/api/v1/maternity/pregnancies/{pregnancyId}/delivery']) {
      assert.ok(spec.paths[path], `${path} is in the gateway contract`);
    }
    assert.equal(spec.paths['/api/v1/health/live'], undefined);
  });

  it('falls back to registered service YAML OpenAPI spec when upstream service is offline', async () => {
    const res = await fetch(`${baseUrl}/docs/appointment-service.json`);
    const spec = await res.json();
    assert.equal(res.status, 200);
    assert.ok(spec.paths['/appointments']);
    assert.deepEqual(spec.servers, [{ url: '/api/v1', description: 'API Gateway' }]);
  });

  it('returns 503 JSON when an upstream service and its fallback spec are unavailable', async () => {
    const apiRes = await fetch(`${baseUrl}/api/v1/downs`);
    const apiBody = await apiRes.json();
    assert.equal(apiRes.status, 503);
    assert.equal(apiBody.status, 'error');
    assert.equal(apiBody.service, 'api-gateway');

    const docsRes = await fetch(`${baseUrl}/docs/down-service.json`);
    assert.equal(docsRes.status, 503);
  });

  it('returns 404 for unknown routes', async () => {
    const response = await fetch(`${baseUrl}/unknown-route`);
    assert.equal(response.status, 404);
  });
});
