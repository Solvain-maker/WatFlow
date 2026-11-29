import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer, connect } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const serverPath = fileURLToPath(new URL('./index.js', import.meta.url))
const adminScriptPath = fileURLToPath(new URL('./promote-admin.js', import.meta.url))
let baseUrl
let processHandle
let dataDirectory
let serverStderr = ''
let adminToken = ''
let reportedReviewId = 0

async function unusedPort() {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address()
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()))
  return port
}

async function waitForServer(port, child) {
  const deadline = Date.now() + 25000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`API server exited early with code ${child.exitCode}${serverStderr ? `: ${serverStderr.trim()}` : ''}`)
    }
    try {
      await new Promise((resolve, reject) => {
        const socket = connect(port, '127.0.0.1')
        socket.once('connect', () => { socket.destroy(); resolve() })
        socket.once('error', reject)
      })
      return
    } catch { await new Promise(resolve => setTimeout(resolve, 100)) }
  }
  throw new Error(`API server did not start in time${serverStderr ? `: ${serverStderr.trim()}` : ''}`)
}

async function call(route, { token, cookie, method = 'GET', body } = {}) {
  const response = await fetch(`${baseUrl}/api${route}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: response.status, body: response.status === 204 ? null : await response.json(), setCookie: response.headers.get('set-cookie') }
}

before(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), 'watflow-api-test-'))
  const port = await unusedPort()
  baseUrl = `http://127.0.0.1:${port}`
  serverStderr = ''
  processHandle = spawn(process.execPath, [serverPath], {
    cwd: dataDirectory,
    env: { ...process.env, PORT: String(port), DATABASE_PATH: path.join(dataDirectory, 'test.db'), JWT_SECRET: 'integration-test-secret-at-least-32-chars', SEED_DEMO_DATA: 'true', NODE_ENV: 'test' },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  processHandle.stderr?.on('data', chunk => { serverStderr += chunk.toString() })
  await waitForServer(port, processHandle)
})

after(async () => {
  if (processHandle && processHandle.exitCode === null) {
    processHandle.kill('SIGTERM')
    await Promise.race([once(processHandle, 'exit'), new Promise(resolve => setTimeout(resolve, 2000))])
  }
  if (dataDirectory) await rm(dataDirectory, { recursive: true, force: true })
})

test('authentication, business isolation, service requests, equipment and alert lifecycle', async t => {
  const login = await call('/auth/login', { method: 'POST', body: { email: 'demo@dlww.ma', password: 'Demo123!' } })
  assert.equal(login.status, 200)
  assert.match(login.setCookie || '', /HttpOnly/i)
  assert.match(login.setCookie || '', /SameSite=Strict/i)
  const sessionCookie = login.setCookie.split(';')[0]
  assert.equal((await call('/auth/me', { cookie: sessionCookie })).status, 200)
  const logout = await call('/auth/logout', { cookie: sessionCookie, method: 'POST' })
  assert.equal(logout.status, 204)
  assert.match(logout.setCookie || '', /Max-Age=0/i)
  const ownerToken = login.body.token
  const activeDemoReadings = await call('/consumption?source=active', { token: ownerToken })
  assert.ok(activeDemoReadings.body.length > 0)
  assert.ok(activeDemoReadings.body.every(row => row.simulation_flag === 1))
  const activeDemoAlerts = await call('/alerts?source=active', { token: ownerToken })
  assert.ok(activeDemoAlerts.body.length > 0)
  assert.ok(activeDemoAlerts.body.every(row => row.simulation_flag === 1))
  const activeDemoRecommendations = await call('/recommendations?source=active', { token: ownerToken })
  assert.ok(activeDemoRecommendations.body.length > 0)
  assert.ok(activeDemoRecommendations.body.every(row => row.simulation_flag === 1))

  await t.test('equipment CRUD validates input and stays inside the owner business', async () => {
    const invalid = await call('/equipment', { token: ownerToken, method: 'POST', body: { name: '', location: 'North field', resource: 'ماء', normal: 1, threshold: -5 } })
    assert.equal(invalid.status, 400)
    const created = await call('/equipment', { token: ownerToken, method: 'POST', body: { name: 'Test valve', type: 'Valve', location: 'North field', resource: 'ماء', normal: 1, threshold: 2 } })
    assert.equal(created.status, 201)
    const invalidUpdate = await call(`/equipment/${created.body.id}`, { token: ownerToken, method: 'PUT', body: { name: 'Test valve', type: 'Valve', location: 'North field', resource: 'ماء', normal: 1, threshold: 2, status: 'bogus' } })
    assert.equal(invalidUpdate.status, 400)
    const deleted = await call(`/equipment/${created.body.id}`, { token: ownerToken, method: 'DELETE' })
    assert.equal(deleted.status, 204)
  })

  await t.test('alerts can be created and resolved', async () => {
    const equipment = await call('/equipment', { token: ownerToken })
    const created = await call('/alerts', { token: ownerToken, method: 'POST', body: { equipment_id: equipment.body[0].id, alert_type: 'water_leak', severity: 'متوسط', description: 'Integration test leak alert', estimated_loss: 1 } })
    assert.equal(created.status, 201)
    const resolved = await call(`/alerts/${created.body.id}`, { token: ownerToken, method: 'PATCH', body: { status: 'resolved' } })
    assert.equal(resolved.status, 200)
    assert.equal(resolved.body.status, 'resolved')
  })

  await t.test('service workers can accept and complete a request, with account isolation', async () => {
    const registration = await call('/auth/register', { method: 'POST', body: { name: 'Worker Test', email: 'worker@example.ma', password: 'StrongPass123', account_type: 'worker' } })
    assert.equal(registration.status, 201)
    const workerToken = registration.body.token
    assert.equal(registration.body.user.role, 'worker')
    assert.equal((await call('/water', { token: workerToken })).status, 403)
    assert.equal((await call('/services/requests', { token: workerToken, method: 'POST', body: { category: 'plumber' } })).status, 403)
    const profile = await call('/services/profile', { token: workerToken, method: 'PUT', body: { display_name: 'Technician Test', phone: '+212600000000', city: 'العيون', specialties: ['plumber'], bio: 'Test professional profile' } })
    assert.equal(profile.status, 200)
    assert.equal(profile.body.verification_status, 'unverified')
    const reviewQueue = await call('/services/admin/workers', { token: ownerToken })
    assert.equal(reviewQueue.status, 200)
    assert.ok(reviewQueue.body.some(row => row.user_id === profile.body.user_id && row.verification_status === 'unverified'))
    assert.equal((await call(`/services/admin/workers/${profile.body.user_id}/verification`, { token: workerToken, method: 'PATCH', body: { status: 'verified' } })).status, 403)
    const verified = await call(`/services/admin/workers/${profile.body.user_id}/verification`, { token: ownerToken, method: 'PATCH', body: { status: 'verified' } })
    assert.equal(verified.status, 200)
    assert.equal(verified.body.verification_status, 'verified')
    assert.ok(verified.body.verified_at)
    const electricianRegistration = await call('/auth/register', { method: 'POST', body: { name: 'Electrician Test', email: 'electrician@example.ma', password: 'StrongPass222', account_type: 'worker' } })
    const serviceClient = await call('/auth/register', { method: 'POST', body: { name: 'Service Client', email: 'service-client@example.ma', password: 'StrongPass333', account_type: 'client', business_name: 'Service Test Farm', business_type: 'Farm', city: 'Ø§Ù„Ø¹ÙŠÙˆÙ†' } })
    const serviceToken = serviceClient.body.token
    const electricianProfile = await call('/services/profile', { token: electricianRegistration.body.token, method: 'PUT', body: { display_name: 'Electrician Test', phone: '+212600000001', city: 'العيون', specialties: ['electrician', 'plumber'], bio: 'Electrical repairs' } })
    const directory = await call('/services/workers', { token: serviceToken })
    assert.equal(directory.status, 200)
    assert.ok(directory.body.some(worker => worker.user_id === profile.body.user_id && worker.review_count === 0 && worker.verification_status === 'verified'))
    assert.equal((await call('/services/workers', { token: workerToken })).status, 403)
    const created = await call('/services/requests', { token: serviceToken, method: 'POST', body: { technician_id: profile.body.user_id, category: 'plumber', description: 'Inspect a leaking irrigation pipe near the pump.', city: 'العيون', address: 'North field', phone: '+212611111111', urgency: 'urgent' } })
    assert.equal(created.status, 201)
    assert.equal(created.body.status, 'pending')
    const electricJob = await call('/services/requests', { token: serviceToken, method: 'POST', body: { technician_id: electricianProfile.body.user_id, category: 'electrician', description: 'Check the workshop pump electrical connection.', city: 'العيون', address: 'North field', phone: '+212611111111', urgency: 'standard' } })
    assert.equal(electricJob.status, 201)
    const invalidMatch = await call('/services/requests', { token: serviceToken, method: 'POST', body: { technician_id: profile.body.user_id, category: 'electrician', description: 'Check the workshop pump electrical connection.', city: 'العيون', address: 'North field', phone: '+212611111111', urgency: 'standard' } })
    assert.equal(invalidMatch.status, 400)
    const ownerRequests = await call('/services/requests', { token: serviceToken })
    assert.equal(ownerRequests.status, 200, JSON.stringify(ownerRequests.body))
    const clientRequest = ownerRequests.body.find(request => request.id === created.body.id)
    assert.ok(clientRequest, JSON.stringify({ id: created.body.id, requests: ownerRequests.body }))
    assert.equal(clientRequest.phone, '+212611111111')
    const jobs = await call('/services/requests', { token: workerToken })
    const openJob = jobs.body.find(request => request.id === created.body.id)
    assert.ok(openJob)
    assert.equal(openJob.phone, null)
    assert.equal(openJob.address, null)
    assert.equal(openJob.contact_shared, false)
    assert.equal(Object.hasOwn(openJob, 'requester_user_id'), false)
    assert.equal(openJob.dispute_reason, '')
    assert.ok(!jobs.body.some(request => request.id === electricJob.body.id))
    const wrongSpecialty = await call(`/services/requests/${electricJob.body.id}`, { token: workerToken, method: 'PATCH', body: { action: 'accept' } })
    assert.equal(wrongSpecialty.status, 403)
    const accepted = await call(`/services/requests/${created.body.id}`, { token: workerToken, method: 'PATCH', body: { action: 'accept' } })
    assert.equal(accepted.body.status, 'assigned')
    const assignedJob = await call('/services/requests', { token: workerToken })
    const acceptedContact = assignedJob.body.find(request => request.id === created.body.id)
    assert.equal(acceptedContact.phone, '+212611111111')
    assert.equal(acceptedContact.address, 'North field')
    assert.equal(acceptedContact.contact_shared, true)
    const completed = await call(`/services/requests/${created.body.id}`, { token: workerToken, method: 'PATCH', body: { action: 'complete', completion_proof: 'تمت إصلاح وصلة الري وفحص الأنابيب بنجاح.' } })
    assert.equal(completed.body.status, 'completed')
    assert.ok(completed.body.worker_confirmed_at)
    assert.equal(completed.body.client_confirmed_at, null)
    const confirmedCompletion = await call(`/services/requests/${created.body.id}`, { token: serviceToken, method: 'PATCH', body: { action: 'confirm_completion' } })
    assert.equal(confirmedCompletion.status, 200)
    assert.ok(confirmedCompletion.body.client_confirmed_at)
    const workerAfterConfirmation = await call('/services/requests', { token: workerToken })
    assert.ok(workerAfterConfirmation.body.find(request => request.id === created.body.id).client_confirmed_at)
    assert.equal((await call(`/services/requests/${created.body.id}`, { token: serviceToken, method: 'PATCH', body: { action: 'confirm_completion' } })).status, 403)
    const review = await call(`/services/requests/${created.body.id}/review`, { token: serviceToken, method: 'POST', body: { rating: 4, comment: 'Arrived on time and fixed the leak.' } })
    assert.equal(review.status, 201)
    assert.equal((await call(`/services/requests/${created.body.id}/review`, { token: serviceToken, method: 'POST', body: { rating: 5, comment: 'Duplicate' } })).status, 409)
    const ratedDirectory = await call('/services/workers', { token: serviceToken })
    const ratedWorker = ratedDirectory.body.find(worker => worker.user_id === profile.body.user_id)
    assert.equal(ratedWorker.average_rating, 4)
    assert.equal(ratedWorker.review_count, 1)
    reportedReviewId = review.body.id
    const reported = await call(`/services/reviews/${reportedReviewId}/report`, { token: serviceToken, method: 'POST', body: { reason: 'This review contains inaccurate information.' } })
    assert.equal(reported.status, 201)
    assert.equal((await call(`/services/reviews/${reportedReviewId}/report`, { token: serviceToken, method: 'POST', body: { reason: 'Duplicate review report reason.' } })).status, 409)
    const blocked = await call(`/services/workers/${profile.body.user_id}/block`, { token: serviceToken, method: 'POST', body: { reason: 'Do not show this worker.' } })
    assert.equal(blocked.status, 201)
    assert.ok(!(await call('/services/workers', { token: serviceToken })).body.some(worker => worker.user_id === profile.body.user_id))
    const refusedBlockedRequest = await call('/services/requests', { token: serviceToken, method: 'POST', body: { technician_id: profile.body.user_id, category: 'plumber', description: 'Inspect an irrigation pipe near the storage tank.', city: 'Ø§Ù„Ø¹ÙŠÙˆÙ†', address: 'North field', phone: '+212611111111', urgency: 'standard' } })
    assert.equal(refusedBlockedRequest.status, 400)
    assert.equal((await call('/services/blocks', { token: serviceToken })).body[0].user_id, profile.body.user_id)
    assert.equal((await call(`/services/workers/${profile.body.user_id}/block`, { token: serviceToken, method: 'DELETE' })).status, 204)

    const dispute = await call(`/services/requests/${created.body.id}`, { token: serviceToken, method: 'PATCH', body: { action: 'dispute', dispute_reason: 'الإصلاح لم يعالج التسرب كما هو موضح في الاتفاق.' } })
    assert.equal(dispute.body.status, 'disputed')
    const workerDispute = (await call('/services/requests', { token: workerToken })).body.find(request => request.id === created.body.id)
    assert.equal(workerDispute.dispute_reason, 'الإصلاح لم يعالج التسرب كما هو موضح في الاتفاق.')
    const adminDisputes = await call('/services/requests?limit=100', { token: ownerToken })
    assert.ok(adminDisputes.body.some(request => request.id === created.body.id && request.requester_name))
    const disputeClosed = await call(`/services/requests/${created.body.id}`, { token: ownerToken, method: 'PATCH', body: { action: 'close_dispute', resolution: 'completed' } })
    assert.equal(disputeClosed.body.status, 'completed')

    const retry = await call('/services/requests', { token: serviceToken, method: 'POST', body: { technician_id: profile.body.user_id, category: 'plumber', description: 'Inspect another leaking irrigation pipe near the pump.', city: 'العيون', address: 'South field', phone: '+212611111111', urgency: 'standard' } })
    const declined = await call(`/services/requests/${retry.body.id}`, { token: workerToken, method: 'PATCH', body: { action: 'decline' } })
    assert.equal(declined.body.status, 'open')
    assert.equal(declined.body.phone, null)
    assert.equal(declined.body.address, null)
    assert.equal(Object.hasOwn(declined.body, 'requester_user_id'), false)
    const assignedToOther = await call(`/services/requests/${retry.body.id}`, { token: serviceToken, method: 'PATCH', body: { action: 'choose_worker', technician_id: electricianProfile.body.user_id } })
    assert.equal(assignedToOther.status, 200)
    assert.equal(assignedToOther.body.status, 'pending')
    const formerWorkerRequests = await call('/services/requests', { token: workerToken })
    assert.ok(!formerWorkerRequests.body.some(request => request.id === retry.body.id))
    assert.equal((await call(`/services/requests/${retry.body.id}`, { token: serviceToken, method: 'PATCH', body: { action: 'cancel' } })).body.status, 'cancelled')
    const afterCancel = await call('/services/requests', { token: workerToken })
    assert.ok(!afterCancel.body.some(request => request.id === retry.body.id))

    const otherRegistration = await call('/auth/register', { method: 'POST', body: { name: 'Other', email: 'other@example.ma', password: 'StrongPass456', business_name: 'Other Shop', business_type: 'نشاط مهني', city: 'العيون', account_type: 'client' } })
    const otherRequests = await call('/services/requests', { token: otherRegistration.body.token })
    assert.equal(otherRequests.body.length, 0)
    const privateEquipment = await call('/equipment', { token: ownerToken, method: 'POST', body: { name: 'Private demo asset', type: 'Valve', location: 'Field', resource: 'ماء', normal: 1, threshold: 2 } })
    const otherEquipment = await call('/equipment', { token: otherRegistration.body.token })
    assert.ok(!otherEquipment.body.some(item => item.id === privateEquipment.body.id))
  })

  await t.test('client registration requires business details and client accounts cannot create worker profiles', async () => {
    const invalid = await call('/auth/register', { method: 'POST', body: { name: 'Missing Business', email: 'missing@example.ma', password: 'StrongPass789', account_type: 'client' } })
    assert.equal(invalid.status, 400)
    const client = await call('/auth/register', { method: 'POST', body: { name: 'Client Test', email: 'client@example.ma', password: 'StrongPass789', account_type: 'client', business_name: 'Client Shop', business_type: 'نشاط مهني', city: 'العيون' } })
    assert.equal(client.status, 201)
    assert.equal(client.body.user.role, 'owner')
    assert.equal((await call('/services/profile', { token: client.body.token })).status, 403)
  })

  await t.test('administrator access can only be promoted through the confirmed local command', async () => {
    const account = await call('/auth/register', { method: 'POST', body: { name: 'Admin Bootstrap', email: 'admin-bootstrap@example.ma', password: 'StrongPass321', account_type: 'client', business_name: 'Bootstrap Shop', business_type: 'نشاط مهني', city: 'العيون' } })
    assert.equal(account.status, 201)
    const command = spawn(process.execPath, [adminScriptPath, 'admin-bootstrap@example.ma'], {
      cwd: dataDirectory,
      env: { ...process.env, DATABASE_PATH: path.join(dataDirectory, 'test.db') },
      stdio: ['pipe', 'ignore', 'ignore'],
    })
    const exited = once(command, 'exit')
    command.stdin.end('PROMOTE\n')
    const [code] = await exited
    assert.equal(code, 0)
    const login = await call('/auth/login', { method: 'POST', body: { email: 'admin-bootstrap@example.ma', password: 'StrongPass321' } })
    assert.equal(login.body.user.role, 'admin')
    adminToken = login.body.token
    const health = await call('/admin/health', { token: adminToken })
    assert.equal(health.status, 200)
    assert.equal(health.body.ok, true)
    assert.equal(health.body.database.status, 'healthy')
    assert.ok(Number.isFinite(health.body.disk.free_bytes))
    const client = await call('/auth/register', { method: 'POST', body: { name: 'Health Access Check', email: 'health-access@example.ma', password: 'StrongPass999', account_type: 'client', business_name: 'Health Check Farm', business_type: 'Farm', city: 'Agadir' } })
    assert.equal((await call('/admin/health', { token: client.body.token })).status, 403)
  })

  await t.test('public hardware installation orders can be submitted and managed by admin/owner', async () => {
    const invalidOrder = await call('/hardware-orders', { method: 'POST', body: { contact_name: '', business_name: 'Farm' } })
    assert.equal(invalidOrder.status, 400)
    const guestOrder = await call('/hardware-orders', {
      method: 'POST',
      body: {
        contact_name: 'Karim',
        business_name: 'Ferme Souss',
        business_type: 'ضيعة فلاحية',
        city: 'أكادير',
        address: 'Route Taroudant Km 12',
        phone: '+212622334455',
        email: 'karim@ferme.ma',
        resource_scope: 'both',
        unit_count: 3,
        notes: 'Main borehole pump and irrigation lines',
      },
    })
    assert.equal(guestOrder.status, 201)
    assert.equal(guestOrder.body.status, 'pending')
    const adminOrders = await call('/hardware-orders', { token: ownerToken })
    assert.equal(adminOrders.status, 200)
    assert.ok(adminOrders.body.some(order => order.id === guestOrder.body.id && order.phone === '+212622334455'))
    const scheduled = await call(`/hardware-orders/${guestOrder.body.id}`, { token: ownerToken, method: 'PATCH', body: { status: 'scheduled' } })
    assert.equal(scheduled.status, 200)
    assert.equal(scheduled.body.status, 'scheduled')
    const auditDb = new Database(path.join(dataDirectory, 'test.db'), { readonly: true })
    const statusAudit = auditDb.prepare("SELECT action,details FROM audit_log WHERE entity_type='hardware_order' AND entity_id=? ORDER BY id DESC LIMIT 1").get(String(guestOrder.body.id))
    auditDb.close()
    assert.equal(statusAudit.action, 'hardware_order_status_changed')
    assert.deepEqual(JSON.parse(statusAudit.details), { from: 'pending', to: 'scheduled' })
  })

  await t.test('reported reviews can be dismissed or hidden by administrators', async () => {
    const queue = await call('/services/admin/review-reports', { token: adminToken })
    assert.equal(queue.status, 200)
    assert.ok(queue.body.some(report => report.review_id === reportedReviewId), JSON.stringify({ reportedReviewId, body: queue.body }))
    const firstReportId = queue.body.find(report => report.review_id === reportedReviewId).id
    const dismissed = await call(`/services/admin/review-reports/${firstReportId}`, { token: adminToken, method: 'PATCH', body: { status: 'dismissed' } })
    assert.equal(dismissed.status, 200)
    const secondReporter = await call('/auth/register', { method: 'POST', body: { name: 'Second Reviewer', email: 'second-reviewer@example.ma', password: 'StrongPass444', account_type: 'client', business_name: 'Second Farm', business_type: 'Farm', city: 'Agadir' } })
    assert.equal((await call(`/services/reviews/${reportedReviewId}/report`, { token: secondReporter.body.token, method: 'POST', body: { reason: 'Please review this comment for accuracy.' } })).status, 201)
    const openReports = await call('/services/admin/review-reports', { token: adminToken })
    const secondReportId = openReports.body.find(report => report.review_id === reportedReviewId).id
    const hidden = await call(`/services/admin/review-reports/${secondReportId}`, { token: adminToken, method: 'PATCH', body: { status: 'hidden' } })
    assert.equal(hidden.status, 200)
    const directory = await call('/services/workers', { token: ownerToken })
    assert.ok(directory.body.every(worker => worker.review_count === 0))
    assert.equal((await call(`/services/admin/review-reports/${secondReportId}`, { token: adminToken, method: 'PATCH', body: { status: 'dismissed' } })).status, 404)
  })

  await t.test('device registration, reading ingestion, and automatic alert evaluation', async () => {
    const equipment = await call('/equipment', { token: ownerToken })
    const pump = equipment.body.find(item => item.resource_type.includes('ماء'))
    assert.ok(pump)

    const registered = await call('/devices', {
      token: ownerToken,
      method: 'POST',
      body: { equipment_id: pump.id, name: 'ESP32 Pump Sensor' },
    })
    assert.equal(registered.status, 201)
    assert.ok(registered.body.token.startsWith('wf_'))
    let deviceToken = registered.body.token
    const missingReadingId = await call('/devices/readings', {
      method: 'POST',
      token: deviceToken,
      body: { resource_type: 'water', consumption_value: 1, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T11:59:00.000Z' },
    })
    assert.equal(missingReadingId.status, 400)

    const deviceList = await call('/devices', { token: ownerToken })
    assert.equal(deviceList.status, 200)
    assert.ok(deviceList.body.some(d => d.id === registered.body.id && d.token === undefined))
    const originalDeviceToken = deviceToken
    const rotatedDevice = await call(`/devices/${registered.body.id}/rotate-token`, { token: ownerToken, method: 'POST' })
    assert.equal(rotatedDevice.status, 200)
    assert.ok(rotatedDevice.body.token.startsWith('wf_'))
    assert.equal(rotatedDevice.body.token_prefix, rotatedDevice.body.token.slice(0, 10))
    assert.equal((await call('/devices/readings', { token: originalDeviceToken, method: 'POST', body: { reading_id: 'revoked-token-reading', resource_type: 'water', consumption_value: 1, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T11:59:00.000Z' } })).status, 401)
    deviceToken = rotatedDevice.body.token

    const rejected = await call('/devices/readings', {
      method: 'POST',
      body: { reading_id: 'unauthorized-reading', resource_type: 'water', consumption_value: 2, measurement_unit: 'm3' },
    })
    assert.equal(rejected.status, 401)

    const normalReading = await call('/devices/readings', {
      method: 'POST',
      token: deviceToken,
      body: { reading_id: 'pump-normal-001', resource_type: 'water', consumption_value: 2.5, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:00:00.000Z', firmware_version: '0.2.0', signal_rssi: -67, last_send_error: 'wifi_disconnected' },
    })
    assert.equal(normalReading.status, 201)
    assert.equal(normalReading.body.alert, null)
    assert.equal(normalReading.body.recommendation, null)
    const telemetry = await call('/devices', { token: ownerToken })
    const registeredTelemetry = telemetry.body.find(device => device.id === registered.body.id)
    assert.equal(registeredTelemetry.firmware_version, '0.2.0')
    assert.equal(registeredTelemetry.signal_rssi, -67)
    assert.equal(registeredTelemetry.last_error, 'wifi_disconnected')
    assert.ok(registeredTelemetry.last_error_at)
    const deviceEvents = await call(`/devices/${registered.body.id}/events`, { token: ownerToken })
    assert.equal(deviceEvents.status, 200)
    assert.equal(deviceEvents.body[0].reading_id, 'pump-normal-001')
    assert.equal(deviceEvents.body[0].error_category, 'wifi_disconnected')
    assert.equal((await call(`/devices/${registered.body.id}/events`, { token: adminToken })).status, 404)
    const invalidTelemetry = await call('/devices/readings', {
      method: 'POST', token: deviceToken,
      body: { reading_id: 'invalid-telemetry', resource_type: 'water', consumption_value: 2, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:00:30.000Z', signal_rssi: -200 },
    })
    assert.equal(invalidTelemetry.status, 400)
    const recoveredTelemetry = await call('/devices/readings', {
      method: 'POST', token: deviceToken,
      body: { reading_id: 'pump-normal-002', resource_type: 'water', consumption_value: 2.5, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:00:30.000Z', firmware_version: '0.2.0', signal_rssi: -64, last_send_error: '' },
    })
    assert.equal(recoveredTelemetry.status, 201)
    const recoveredDevice = (await call('/devices', { token: ownerToken })).body.find(device => device.id === registered.body.id)
    assert.equal(recoveredDevice.last_error, '')
    assert.equal(recoveredDevice.last_error_at, null)
    const operationalReadings = await call('/consumption?source=active', { token: ownerToken })
    assert.ok(operationalReadings.body.some(row => row.simulation_flag === 0))
    assert.ok(operationalReadings.body.every(row => row.simulation_flag === 0))
    const duplicateReading = await call('/devices/readings', {
      method: 'POST',
      token: deviceToken,
      body: { reading_id: 'pump-normal-001', resource_type: 'water', consumption_value: 2.5, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:00:00.000Z' },
    })
    assert.equal(duplicateReading.status, 200)
    assert.equal(duplicateReading.body.duplicate, true)
    const dateFilteredReadings = await call('/consumption?source=active&from=2026-11-26T12%3A00%3A00.000Z&before=2026-11-26T12%3A01%3A00.000Z', { token: ownerToken })
    assert.equal(dateFilteredReadings.status, 200)
    assert.ok(dateFilteredReadings.body.some(row => row.reading_id === 'pump-normal-001'))
    assert.ok(dateFilteredReadings.body.every(row => row.timestamp >= '2026-11-26T12:00:00.000Z' && row.timestamp < '2026-11-26T12:01:00.000Z'))
    assert.equal((await call('/consumption?from=not-a-date', { token: ownerToken })).status, 400)
    const conflictingReadingId = await call('/devices/readings', {
      method: 'POST',
      token: deviceToken,
      body: { reading_id: 'pump-normal-001', resource_type: 'water', consumption_value: 2.6, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:00:00.000Z' },
    })
    assert.equal(conflictingReadingId.status, 409)

    const spikeReading = await call('/devices/readings', {
      method: 'POST',
      token: deviceToken,
      body: { reading_id: 'pump-spike-001', resource_type: 'water', consumption_value: Number(pump.threshold) + 5, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:05:00.000Z' },
    })
    assert.equal(spikeReading.status, 201)
    assert.equal(spikeReading.body.alert, null)

    const secondSpike = await call('/devices/readings', {
      method: 'POST',
      token: deviceToken,
      body: { reading_id: 'pump-spike-002', resource_type: 'water', consumption_value: Number(pump.threshold) + 6, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:06:00.000Z' },
    })
    assert.equal(secondSpike.status, 201)
    assert.equal(secondSpike.body.alert, null)
    const thirdSpike = await call('/devices/readings', {
      method: 'POST', token: deviceToken,
      body: { reading_id: 'pump-spike-003', resource_type: 'water', consumption_value: Number(pump.threshold) + 7, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:07:00.000Z' },
    })
    assert.equal(thirdSpike.status, 201)
    assert.equal(thirdSpike.body.alert.alert_type, 'water_leak')
    assert.equal(thirdSpike.body.alert.simulation_flag, 0)
    assert.match(thirdSpike.body.alert.description, /3 قراءات متتالية/)
    assert.ok(thirdSpike.body.recommendation.id)
    const lateArrival = await call('/devices/readings', {
      method: 'POST', token: deviceToken,
      body: { reading_id: 'pump-spike-late-arrival', resource_type: 'water', consumption_value: Number(pump.threshold) + 8, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:05:30.000Z' },
    })
    assert.equal(lateArrival.status, 201)
    assert.equal(lateArrival.body.alert, null)
    const alertRange = await call('/alerts?source=active&from=2026-11-26T12%3A06%3A00.000Z&before=2026-11-26T12%3A08%3A00.000Z', { token: ownerToken })
    assert.equal(alertRange.status, 200)
    assert.ok(alertRange.body.some(row => row.id === thirdSpike.body.alert.id))
    assert.equal((await call('/alerts?from=invalid-date', { token: ownerToken })).status, 400)

    const waterOnlyEq = await call('/equipment', {
      token: ownerToken,
      method: 'POST',
      body: { name: 'Water Sensor Only', type: 'Flow', location: 'Well', resource: 'ماء', normal: 2, threshold: 4 },
    })
    assert.equal(waterOnlyEq.status, 201)
    const waterDevice = await call('/devices', {
      token: ownerToken,
      method: 'POST',
      body: { equipment_id: waterOnlyEq.body.id, name: 'Water Meter 1' },
    })
    assert.equal(waterDevice.status, 201)
    const mismatchedResource = await call('/devices/readings', {
      method: 'POST',
      token: waterDevice.body.token,
      body: { reading_id: 'water-meter-electric-invalid', resource_type: 'electric', consumption_value: 3, measurement_unit: 'kWh', interval_seconds: 60, timestamp: '2026-11-26T12:08:00.000Z' },
    })
    assert.equal(mismatchedResource.status, 400)

    const litersReading = await call('/devices/readings', {
      method: 'POST',
      token: waterDevice.body.token,
      body: { reading_id: 'water-meter-liters-001', resource_type: 'water', consumption_value: 0.5, measurement_unit: 'L', interval_seconds: 60, timestamp: '2026-11-26T12:09:00.000Z' },
    })
    assert.equal(litersReading.status, 201)
    assert.equal(litersReading.body.reading.measurement_unit, 'm3')
    assert.equal(litersReading.body.reading.consumption_value, 0.0005)

    const waterSpike = await call('/devices/readings', {
      method: 'POST',
      token: waterDevice.body.token,
      body: { reading_id: 'water-meter-spike-001', resource_type: 'water', consumption_value: 8, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:10:00.000Z' },
    })
    assert.equal(waterSpike.status, 201)
    assert.equal(waterSpike.body.alert, null)
    await call('/devices/readings', { method: 'POST', token: waterDevice.body.token, body: { reading_id: 'water-meter-spike-002', resource_type: 'water', consumption_value: 9, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:11:00.000Z' } })
    const thirdWaterSpike = await call('/devices/readings', { method: 'POST', token: waterDevice.body.token, body: { reading_id: 'water-meter-spike-003', resource_type: 'water', consumption_value: 10, measurement_unit: 'm3', interval_seconds: 60, timestamp: '2026-11-26T12:12:00.000Z' } })
    assert.equal(thirdWaterSpike.body.alert.alert_type, 'water_leak')
    await call(`/alerts/${thirdWaterSpike.body.alert.id}`, { token: ownerToken, method: 'PATCH', body: { status: 'resolved' } })
    const eqAfterResolve = await call('/equipment', { token: ownerToken })
    assert.equal(eqAfterResolve.body.find(item => item.id === waterOnlyEq.body.id)?.status, 'normal')

    const deleteCascade = await call(`/equipment/${waterOnlyEq.body.id}`, { token: ownerToken, method: 'DELETE' })
    assert.equal(deleteCascade.status, 204)
    const devicesAfterCascade = await call('/devices', { token: ownerToken })
    assert.ok(!devicesAfterCascade.body.some(d => d.id === waterDevice.body.id))

    await call('/devices/readings', { method: 'POST', token: deviceToken, body: { reading_id: 'pump-electric-001', resource_type: 'electric', consumption_value: 5.2, measurement_unit: 'kWh', interval_seconds: 60, timestamp: '2026-11-26T23:29:00.000Z' } })
    await call('/devices/readings', { method: 'POST', token: deviceToken, body: { reading_id: 'pump-electric-002', resource_type: 'electric', consumption_value: 5.3, measurement_unit: 'kWh', interval_seconds: 60, timestamp: '2026-11-26T23:30:00.000Z' } })
    const offHoursElectric = await call('/devices/readings', { method: 'POST', token: deviceToken, body: { reading_id: 'pump-electric-003', resource_type: 'electric', consumption_value: 5.4, measurement_unit: 'kWh', interval_seconds: 60, timestamp: '2026-11-26T23:31:00.000Z' } })
    assert.equal(offHoursElectric.status, 201)
    assert.equal(offHoursElectric.body.alert.alert_type, 'electric_waste')

    const recs = await call('/recommendations', { token: ownerToken })
    assert.equal(recs.status, 200)
    assert.ok(recs.body.some(r => r.id === thirdSpike.body.recommendation.id))

    const notifications = await call('/notifications', { token: ownerToken })
    assert.equal(notifications.status, 200)
    assert.ok(notifications.body.some(n => n.event_type === 'water_leak'))
    const deviceHealth = await call('/admin/health', { token: adminToken })
    assert.ok(deviceHealth.body.devices.reported_readings_24h >= 1)
    assert.ok(deviceHealth.body.devices.readings_reporting_prior_error_24h >= 1)
    const firstNote = notifications.body[0]
    const markedRead = await call(`/notifications/${firstNote.id}/read`, { token: ownerToken, method: 'PATCH' })
    assert.equal(markedRead.status, 200)
    assert.ok(markedRead.body.read_at)

    const deleted = await call(`/devices/${registered.body.id}`, { token: ownerToken, method: 'DELETE' })
    assert.equal(deleted.status, 204)
    const afterDelete = await call('/devices/readings', {
      method: 'POST',
      token: deviceToken,
      body: { resource_type: 'water', consumption_value: 2, measurement_unit: 'm3' },
    })
    assert.equal(afterDelete.status, 401)

    const neverConnectedEquipment = await call('/equipment', { token: ownerToken, method: 'POST', body: { name: 'Never Connected Probe', type: 'Flow', location: 'Test', resource: 'ماء', normal: 1, threshold: 3 } })
    const neverConnectedDevice = await call('/devices', { token: ownerToken, method: 'POST', body: { equipment_id: neverConnectedEquipment.body.id, name: 'Uncommissioned Meter' } })
    const clockDb = new Database(path.join(dataDirectory, 'test.db'))
    clockDb.prepare('UPDATE devices SET created_at=? WHERE id=?').run(new Date(Date.now() - 60 * 60 * 1000).toISOString(), neverConnectedDevice.body.id)
    clockDb.close()
    const equipmentAfterOfflineCheck = await call('/equipment', { token: ownerToken })
    assert.equal(equipmentAfterOfflineCheck.body.find(row => row.id === neverConnectedEquipment.body.id).status, 'offline')
    const offlineNotifications = await call('/notifications', { token: ownerToken })
    assert.ok(offlineNotifications.body.some(row => row.event_type === 'device_offline' && JSON.parse(row.payload).first_connection_missing === true))
  })

  await t.test('health check and password reset lifecycle work end-to-end', async () => {
    const health = await call('/health')
    assert.equal(health.status, 200)
    assert.equal(health.body.ok, true)

    const oldLogin = await call('/auth/login', {
      method: 'POST',
      body: { email: 'client@example.ma', password: 'StrongPass789' },
    })
    assert.equal(oldLogin.status, 200)

    const forgot = await call('/auth/forgot-password', {
      method: 'POST',
      body: { email: 'client@example.ma' },
    })
    assert.equal(forgot.status, 200)
    assert.ok(forgot.body.dev_reset_token)

    const reset = await call('/auth/reset-password', {
      method: 'POST',
      body: { token: forgot.body.dev_reset_token, new_password: 'NewStrongPassword123' },
    })
    assert.equal(reset.status, 200)
    assert.equal((await call('/auth/me', { token: oldLogin.body.token })).status, 401)

    const loginNew = await call('/auth/login', {
      method: 'POST',
      body: { email: 'client@example.ma', password: 'NewStrongPassword123' },
    })
    assert.equal(loginNew.status, 200)
    assert.equal((await call('/auth/me', { token: loginNew.body.token })).status, 200)
  })

  await t.test('login attempts are throttled after five failures', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = await call('/auth/login', { method: 'POST', body: { email: 'demo@dlww.ma', password: 'wrong-password' } })
      assert.equal(result.status, 401)
    }
    const blocked = await call('/auth/login', { method: 'POST', body: { email: 'demo@dlww.ma', password: 'Demo123!' } })
    assert.equal(blocked.status, 429)
  })

  await t.test('simulation alerts and readings stay separate from live data', async () => {
    const equipment = await call('/equipment', { token: ownerToken })
    const unsupportedFlowUnit = await call('/consumption', { token: ownerToken, method: 'POST', body: { equipment_id: equipment.body[0].id, resource_type: 'water', consumption_value: 2, measurement_unit: 'L/min', simulation_flag: 1 } })
    assert.equal(unsupportedFlowUnit.status, 400)
    const missingLiveId = await call('/consumption', { token: ownerToken, method: 'POST', body: { equipment_id: equipment.body[0].id, resource_type: 'water', consumption_value: 0.5, measurement_unit: 'm3', simulation_flag: 0, interval_seconds: 60, timestamp: '2026-11-26T12:20:00.000Z' } })
    assert.equal(missingLiveId.status, 400)
    const liveReading = await call('/consumption', { token: ownerToken, method: 'POST', body: { equipment_id: equipment.body[0].id, resource_type: 'water', consumption_value: 0.5, measurement_unit: 'm3', simulation_flag: 0, reading_id: 'manual-live-reading-001', interval_seconds: 60, timestamp: '2026-11-26T12:20:00.000Z' } })
    assert.equal(liveReading.status, 201)
    const duplicatedLiveReading = await call('/consumption', { token: ownerToken, method: 'POST', body: { equipment_id: equipment.body[0].id, resource_type: 'water', consumption_value: 0.5, measurement_unit: 'm3', simulation_flag: 0, reading_id: 'manual-live-reading-001', interval_seconds: 60, timestamp: '2026-11-26T12:20:00.000Z' } })
    assert.equal(duplicatedLiveReading.status, 200)
    assert.equal(duplicatedLiveReading.body.duplicate, true)
    const created = await call('/alerts', { token: ownerToken, method: 'POST', body: { equipment_id: equipment.body[0].id, alert_type: 'water_leak', severity: 'متوسط', description: 'Simulation-only test alert', estimated_loss: 1, simulation_flag: 1 } })
    assert.equal(created.status, 201)
    assert.equal(created.body.simulation_flag, 1)

    const liveAlerts = await call('/alerts', { token: ownerToken })
    assert.ok(!liveAlerts.body.some(alert => alert.id === created.body.id))
    const withSimulation = await call('/alerts?include_simulation=1', { token: ownerToken })
    assert.ok(withSimulation.body.some(alert => alert.id === created.body.id))
    const beforeInterventionEquipment = equipment.body.find(row => row.id === equipment.body[0].id)
    const intervention = await call('/simulation/interventions', { token: ownerToken, method: 'POST', body: { alert_id: created.body.id, duration_minutes: 30, water_m3: 0.24, electricity_kwh: 0, estimated_loss: 2.04 } })
    assert.equal(intervention.status, 201)
    assert.equal(intervention.body.alert_id, created.body.id)
    assert.equal(intervention.body.water_m3, 0.24)
    assert.equal((await call('/simulation/interventions', { token: ownerToken, method: 'POST', body: { alert_id: created.body.id, duration_minutes: 30, water_m3: 0.24, electricity_kwh: 0, estimated_loss: 2.04 } })).status, 404)
    const resolvedSimulationAlerts = await call('/alerts?include_simulation=1', { token: ownerToken })
    assert.equal(resolvedSimulationAlerts.body.find(row => row.id === created.body.id).status, 'resolved')
    const equipmentAfterIntervention = await call('/equipment', { token: ownerToken })
    assert.equal(equipmentAfterIntervention.body.find(row => row.id === beforeInterventionEquipment.id).status, beforeInterventionEquipment.status)
    const simulationReadingRows = await call(`/consumption?include_simulation=1&from=${encodeURIComponent(intervention.body.created_at.slice(0, 19) + 'Z')}`, { token: ownerToken })
    assert.ok(simulationReadingRows.body.some(row => row.simulation_flag === 1 && row.consumption_value === 0.24))

    const reading = await call('/consumption', { token: ownerToken, method: 'POST', body: { equipment_id: equipment.body[0].id, resource_type: 'water', consumption_value: 0.5, measurement_unit: 'm3', simulation_flag: 1 } })
    assert.equal(reading.status, 201)
    const liveReadings = await call('/consumption', { token: ownerToken })
    assert.ok(!liveReadings.body.some(row => row.id === reading.body.id))
    const allReadings = await call('/consumption?include_simulation=1', { token: ownerToken })
    assert.ok(allReadings.body.some(row => row.id === reading.body.id))
  })
})

test('production startup enforces proxy and CORS configuration', async () => {
  const invalidProxy = spawn(process.execPath, [serverPath], {
    cwd: dataDirectory,
    env: { ...process.env, PORT: String(await unusedPort()), DATABASE_PATH: path.join(dataDirectory, 'invalid-proxy.db'), JWT_SECRET: 'integration-test-secret-at-least-32-chars', NODE_ENV: 'production', CORS_ORIGINS: 'https://watflow.example', TRUST_PROXY: 'all' },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let invalidProxyStderr = ''
  invalidProxy.stderr?.on('data', chunk => { invalidProxyStderr += chunk.toString() })
  const [invalidProxyCode] = await once(invalidProxy, 'exit')
  assert.notEqual(invalidProxyCode, 0)
  assert.match(invalidProxyStderr, /TRUST_PROXY must be a numeric hop count/)

  const port = await unusedPort()
  const productionDb = path.join(dataDirectory, 'production-cors.db')
  const productionProcess = spawn(process.execPath, [serverPath], {
    cwd: dataDirectory,
    env: { ...process.env, PORT: String(port), DATABASE_PATH: productionDb, JWT_SECRET: 'integration-test-secret-at-least-32-chars', NODE_ENV: 'production', CORS_ORIGINS: 'https://watflow.example', TRUST_PROXY: '1', SEED_DEMO_DATA: 'false' },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  try {
    await waitForServer(port, productionProcess)
    const allowed = await fetch(`http://127.0.0.1:${port}/api/health`, { headers: { Origin: 'https://watflow.example' } })
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://watflow.example')
    const rejected = await fetch(`http://127.0.0.1:${port}/api/health`, { headers: { Origin: 'https://attacker.example' } })
    assert.equal(rejected.headers.get('access-control-allow-origin'), null)
    const productionDbCheck = new Database(productionDb, { readonly: true })
    assert.equal(productionDbCheck.prepare("SELECT COUNT(*) AS count FROM users WHERE email='demo@dlww.ma'").get().count, 0)
    productionDbCheck.close()
  } finally {
    if (productionProcess.exitCode === null) {
      productionProcess.kill('SIGTERM')
      await Promise.race([once(productionProcess, 'exit'), new Promise(resolve => setTimeout(resolve, 2000))])
    }
  }
})
