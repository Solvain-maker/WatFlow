import express from 'express'
import cors from 'cors'
import Database from 'better-sqlite3'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { createHash, randomBytes } from 'node:crypto'
import { statfsSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { runMigrations } from './migrations.js'

const app = express()
const trustProxyHops = process.env.TRUST_PROXY?.trim()
if (trustProxyHops) {
  const hopCount = Number(trustProxyHops)
  if (!Number.isInteger(hopCount) || hopCount < 1 || hopCount > 5) {
    throw new Error('TRUST_PROXY must be a numeric hop count from 1 to 5; do not trust every proxy.')
  }
  app.set('trust proxy', hopCount)
}
const databasePath = process.env.DATABASE_PATH || 'dlww.db'
const db = new Database(databasePath)
const isProduction = process.env.NODE_ENV === 'production'
const JWT_SECRET = process.env.JWT_SECRET || (!isProduction ? randomBytes(32).toString('hex') : '')
if (JWT_SECRET.length < 32) throw new Error('Set JWT_SECRET to a persistent random value of at least 32 characters.')
const configuredOrigins = (process.env.CORS_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean)
if (isProduction && configuredOrigins.length === 0) throw new Error('Set CORS_ORIGINS to the deployed frontend origin in production.')
const allowedOrigins = new Set(isProduction ? configuredOrigins : [...configuredOrigins, 'http://localhost:5173', 'http://127.0.0.1:5173'])
const seedDemoData = !isProduction && process.env.SEED_DEMO_DATA !== 'false'

app.use(cors({ origin(origin, callback) { callback(null, !origin || allowedOrigins.has(origin)) } }))
app.use(express.json({ limit: '32kb' }))
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  })
  if (isProduction && req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  next()
})

db.exec(`
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password_hash TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS businesses (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, business_name TEXT, business_type TEXT, city TEXT, address TEXT);
CREATE TABLE IF NOT EXISTS equipment (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER, name TEXT, category TEXT, resource_type TEXT, location TEXT, normal_consumption REAL, threshold REAL, operating_hours TEXT, status TEXT, normal_water_rate REAL, threshold_water_rate REAL, normal_electric_rate REAL, threshold_electric_rate REAL);
CREATE TABLE IF NOT EXISTS consumption (id INTEGER PRIMARY KEY AUTOINCREMENT, reading_id TEXT, equipment_id INTEGER, resource_type TEXT, consumption_value REAL, measurement_unit TEXT, timestamp TEXT, simulation_flag INTEGER, interval_seconds INTEGER NOT NULL DEFAULT 60);
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER, equipment_id INTEGER, alert_type TEXT, severity TEXT, description TEXT, estimated_loss REAL, status TEXT, created_at TEXT, resolved_at TEXT, simulation_flag INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS simulation_interventions (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER NOT NULL, equipment_id INTEGER, alert_id INTEGER NOT NULL UNIQUE, duration_minutes INTEGER NOT NULL, water_m3 REAL NOT NULL, electricity_kwh REAL NOT NULL, estimated_loss REAL NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recommendations (id INTEGER PRIMARY KEY AUTOINCREMENT, alert_id INTEGER, description TEXT, suggested_action TEXT, estimated_savings REAL, priority TEXT);
CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER, water_tariff REAL, electricity_tariff REAL, water_threshold REAL, electricity_threshold REAL, language TEXT);
CREATE TABLE IF NOT EXISTS technician_profiles (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER UNIQUE NOT NULL, display_name TEXT NOT NULL, phone TEXT NOT NULL, city TEXT NOT NULL, specialties TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', verification_status TEXT NOT NULL DEFAULT 'unverified', verified_at TEXT, verified_by INTEGER, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS service_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, requester_user_id INTEGER NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, city TEXT NOT NULL, address TEXT NOT NULL, phone TEXT NOT NULL, urgency TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', selected_technician_id INTEGER, assigned_technician_id INTEGER, response_deadline TEXT, completion_proof TEXT NOT NULL DEFAULT '', dispute_reason TEXT NOT NULL DEFAULT '', cancelled_at TEXT, worker_confirmed_at TEXT, client_confirmed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS service_reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, service_request_id INTEGER NOT NULL UNIQUE, reviewer_user_id INTEGER NOT NULL, technician_user_id INTEGER NOT NULL, rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), comment TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS technician_verification_events (id INTEGER PRIMARY KEY AUTOINCREMENT, technician_user_id INTEGER NOT NULL, admin_user_id INTEGER NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hardware_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, contact_name TEXT NOT NULL, business_name TEXT NOT NULL, business_type TEXT NOT NULL, city TEXT NOT NULL, address TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', resource_scope TEXT NOT NULL, unit_count INTEGER NOT NULL DEFAULT 1, notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS devices (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER NOT NULL, equipment_id INTEGER NOT NULL, name TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, token_prefix TEXT NOT NULL, last_seen_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER, user_id INTEGER, event_type TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL, payload TEXT NOT NULL DEFAULT '{}', read_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS password_reset_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token_hash TEXT UNIQUE NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_user_id INTEGER, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT, details TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS service_review_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, review_id INTEGER NOT NULL, reporter_user_id INTEGER NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_blocks (id INTEGER PRIMARY KEY AUTOINCREMENT, blocker_user_id INTEGER NOT NULL, blocked_user_id INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, UNIQUE(blocker_user_id,blocked_user_id));
CREATE TABLE IF NOT EXISTS webhook_deliveries (id INTEGER PRIMARY KEY AUTOINCREMENT, event_type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '', delivered_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
`)
const consumptionColumns = new Set(db.prepare('PRAGMA table_info(consumption)').all().map(column => column.name))
if (!consumptionColumns.has('reading_id')) db.exec('ALTER TABLE consumption ADD COLUMN reading_id TEXT')
if (!consumptionColumns.has('interval_seconds')) db.exec('ALTER TABLE consumption ADD COLUMN interval_seconds INTEGER NOT NULL DEFAULT 60')
const alertColumns = new Set(db.prepare('PRAGMA table_info(alerts)').all().map(column => column.name))
if (!alertColumns.has('simulation_flag')) db.exec('ALTER TABLE alerts ADD COLUMN simulation_flag INTEGER NOT NULL DEFAULT 0')
const equipmentColumns = new Set(db.prepare('PRAGMA table_info(equipment)').all().map(column => column.name))
for (const column of ['normal_water_rate','threshold_water_rate','normal_electric_rate','threshold_electric_rate']) {
  if (!equipmentColumns.has(column)) db.exec(`ALTER TABLE equipment ADD COLUMN ${column} REAL`)
}
// Add legacy service-request columns before migrations that create indexes on them.
const serviceRequestColumns = new Set(db.prepare('PRAGMA table_info(service_requests)').all().map(column=>column.name))
if (!serviceRequestColumns.has('selected_technician_id')) db.exec('ALTER TABLE service_requests ADD COLUMN selected_technician_id INTEGER')
for (const [column, definition] of Object.entries({
  response_deadline: 'TEXT',
  completion_proof: "TEXT NOT NULL DEFAULT ''",
  dispute_reason: "TEXT NOT NULL DEFAULT ''",
  cancelled_at: 'TEXT',
  worker_confirmed_at: 'TEXT',
  client_confirmed_at: 'TEXT',
})) {
  if (!serviceRequestColumns.has(column)) db.exec(`ALTER TABLE service_requests ADD COLUMN ${column} ${definition}`)
}
const duplicateReadingId = db.prepare(`SELECT reading_id FROM consumption WHERE reading_id IS NOT NULL
  GROUP BY reading_id HAVING COUNT(*) > 1 LIMIT 1`).get()
if (duplicateReadingId) throw new Error(`Duplicate reading ID ${duplicateReadingId.reading_id}; resolve duplicates before starting the API.`)
await runMigrations(db)

// Redact reset tokens persisted by older versions
db.prepare("UPDATE notifications SET payload='{}' WHERE event_type='password_reset'").run()

const settingsColumns = new Set(db.prepare('PRAGMA table_info(settings)').all().map(column=>column.name))
if (!settingsColumns.has('work_start')) db.exec("ALTER TABLE settings ADD COLUMN work_start TEXT NOT NULL DEFAULT '08:00'")
if (!settingsColumns.has('work_end')) db.exec("ALTER TABLE settings ADD COLUMN work_end TEXT NOT NULL DEFAULT '18:00'")
if (!settingsColumns.has('notifications_enabled')) db.exec('ALTER TABLE settings ADD COLUMN notifications_enabled INTEGER NOT NULL DEFAULT 1')
if (!settingsColumns.has('currency')) db.exec("ALTER TABLE settings ADD COLUMN currency TEXT NOT NULL DEFAULT 'DH'")
const technicianProfileColumns = new Set(db.prepare('PRAGMA table_info(technician_profiles)').all().map(column=>column.name))
if (!technicianProfileColumns.has('verification_status')) db.exec("ALTER TABLE technician_profiles ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'unverified'")
if (!technicianProfileColumns.has('verified_at')) db.exec('ALTER TABLE technician_profiles ADD COLUMN verified_at TEXT')
if (!technicianProfileColumns.has('verified_by')) db.exec('ALTER TABLE technician_profiles ADD COLUMN verified_by INTEGER')

const reviewColumns = new Set(db.prepare('PRAGMA table_info(service_reviews)').all().map(column => column.name))
if (!reviewColumns.has('hidden_at')) db.exec('ALTER TABLE service_reviews ADD COLUMN hidden_at TEXT')
if (!reviewColumns.has('hidden_reason')) db.exec("ALTER TABLE service_reviews ADD COLUMN hidden_reason TEXT NOT NULL DEFAULT ''")

const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count
if (seedDemoData && !userCount) {
  const hash = bcrypt.hashSync('Demo123!', 10)
  const user = db.prepare('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)').run('مدير التعاونية','demo@dlww.ma',hash,'admin')
  const business = db.prepare('INSERT INTO businesses (user_id,business_name,business_type,city,address) VALUES (?,?,?,?,?)').run(user.lastInsertRowid,'تعاونية الأمل','تعاونية فلاحية','العيون','منطقة الاستقلال، العيون')
  const bid = business.lastInsertRowid
  const equip = db.prepare('INSERT INTO equipment (business_id,name,category,resource_type,location,normal_consumption,threshold,operating_hours,status) VALUES (?,?,?,?,?,?,?,?,?)')
  const equipmentSeed = [
    ['مضخة المياه الرئيسية','مضخة','ماء وكهرباء','غرفة المضخات',4.5,7.2,'08:00-22:00','normal'],
    ['نظام الري','ري','ماء','المزرعة',12,18,'06:00-12:00','normal'],
    ['خزان المياه','خزان','ماء','الساحة',70,85,'مراقبة مستمرة','warning'],
    ['إنارة الورشة','إضاءة','كهرباء','ورشة العمل',2.1,3.5,'18:00-23:00','normal'],
    ['المعدات الفلاحية','معدات','كهرباء','المحطة الزراعية',6.4,9,'08:00-18:00','normal']
  ]
  equipmentSeed.forEach(row => equip.run(bid,row[0],row[1],row[2],row[3],row[4],row[5],row[6],row[7]))
  db.prepare('INSERT INTO settings (business_id,water_tariff,electricity_tariff,water_threshold,electricity_threshold,language) VALUES (?,?,?,?,?,?)').run(bid,8.5,1.6,10,50,'ar')
}

// Keep a linked seven-day sample series available for the demo on first run.
if (seedDemoData) {
  const equipmentRows = db.prepare('SELECT id,name,resource_type FROM equipment').all()
  const insertReading = db.prepare('INSERT INTO consumption (equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds) VALUES (?,?,?,?,?,1,86400)')
  const hasSeedReading = db.prepare('SELECT 1 FROM consumption WHERE equipment_id=? AND resource_type=? AND simulation_flag=1 AND substr(timestamp,1,10)=? LIMIT 1')
  const seedReadings = db.transaction(() => {
    for (let day = 6; day >= 0; day--) {
      const date = new Date(); date.setDate(date.getDate() - day)
      for (const item of equipmentRows) {
        const water = item.resource_type.includes('ماء')
        const electric = item.resource_type.includes('كهرباء')
        const abnormal = day === 2 && (item.name.includes('مضخة') || item.name.includes('ري'))
        const stamp = new Date(date); stamp.setHours(12, 0, 0, 0)
        const dateKey = stamp.toISOString().slice(0, 10)
        if (water && !hasSeedReading.get(item.id, 'water', dateKey)) {
          insertReading.run(item.id, 'water', abnormal ? 11.2 : 8.1 + ((day * 7 + item.id) % 15) / 10, 'm3', stamp.toISOString())
        }
        if (electric && !hasSeedReading.get(item.id, 'electric', dateKey)) {
          insertReading.run(item.id, 'electric', abnormal ? 52 : 41 + ((day * 5 + item.id) % 12), 'kWh', stamp.toISOString())
        }
      }
    }
  })
  seedReadings()
}

if (seedDemoData && db.prepare('SELECT COUNT(*) AS count FROM alerts').get().count === 0) {
  const pump = db.prepare("SELECT id FROM equipment WHERE name LIKE '%مضخة%' LIMIT 1").get()
  const business = db.prepare('SELECT id FROM businesses LIMIT 1').get()
  if (pump && business) {
    const addAlert = db.prepare('INSERT INTO alerts (business_id,equipment_id,alert_type,severity,description,estimated_loss,status,created_at,simulation_flag) VALUES (?,?,?,?,?,?,?,?,1)')
    const waterAlert = addAlert.run(business.id,pump.id,'water_leak','مرتفع','تدفق ليلي أعلى من المعدل الطبيعي في بيانات المحاكاة.',2.04,'active',new Date(Date.now()-45*60000).toISOString())
    const electricAlert = addAlert.run(business.id,pump.id,'electric_waste','متوسط','استهلاك كهربائي مرصود خارج ساعات العمل في بيانات المحاكاة.',4.32,'active',new Date(Date.now()-90*60000).toISOString())
    const addRecommendation = db.prepare('INSERT INTO recommendations (alert_id,description,suggested_action,estimated_savings,priority) VALUES (?,?,?,?,?)')
    addRecommendation.run(waterAlert.lastInsertRowid,'تدفق ليلي أعلى من المعدل الطبيعي في بيانات المحاكاة.','فحص الأنابيب والصمامات والتأكد من عدم وجود تسرب.',2.04,'عالية')
    addRecommendation.run(electricAlert.lastInsertRowid,'استهلاك كهربائي مرصود خارج ساعات العمل في بيانات المحاكاة.','مراجعة جدول تشغيل المعدة وإيقافها خارج ساعات العمل.',4.32,'متوسطة')
  }
}

const bootstrapAdminEmail = typeof process.env.ADMIN_EMAIL === 'string' ? process.env.ADMIN_EMAIL.trim().toLowerCase() : ''
const bootstrapAdminPassword = typeof process.env.ADMIN_PASSWORD === 'string' ? process.env.ADMIN_PASSWORD : ''
const bootstrapAdminName = typeof process.env.ADMIN_NAME === 'string' && process.env.ADMIN_NAME.trim() ? process.env.ADMIN_NAME.trim() : 'مدير النظام'
if (bootstrapAdminEmail && bootstrapAdminPassword) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bootstrapAdminEmail) || bootstrapAdminPassword.length < 8 || bootstrapAdminPassword.length > 72) {
    throw new Error('Set valid ADMIN_EMAIL and ADMIN_PASSWORD (8-72 chars) to bootstrap an admin account.')
  }
  const existingAdmin = db.prepare('SELECT id FROM users WHERE email=?').get(bootstrapAdminEmail)
  if (!existingAdmin) {
    const createBootstrapAdmin = db.transaction(() => {
      const hash = bcrypt.hashSync(bootstrapAdminPassword, 10)
      const adminUser = db.prepare('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)').run(bootstrapAdminName, bootstrapAdminEmail, hash, 'admin')
      const business = db.prepare('INSERT INTO businesses (user_id,business_name,business_type,city,address) VALUES (?,?,?,?,?)').run(adminUser.lastInsertRowid, 'إدارة WatFlow', 'نشاط مهني', 'العيون', '')
      db.prepare('INSERT INTO settings (business_id,water_tariff,electricity_tariff,water_threshold,electricity_threshold,language) VALUES (?,?,?,?,?,?)').run(business.lastInsertRowid, 8.5, 1.6, 10, 50, 'ar')
    })
    createBootstrapAdmin()
  }
}

const loginAttempts = new Map()
const loginWindowMs = 15 * 60 * 1000
const loginAttemptLimit = 5
const pruneLoginAttempts = (now) => {
  for (const [key, entry] of loginAttempts.entries()) {
    if (now - entry.startedAt >= loginWindowMs) loginAttempts.delete(key)
  }
}
const limitLoginAttempts = (req, res, next) => {
  const key = req.ip || req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  if (loginAttempts.size > 1000) pruneLoginAttempts(now)
  let attempt = loginAttempts.get(key)
  if (!attempt || now - attempt.startedAt >= loginWindowMs) attempt = { startedAt: now, count: 0 }
  if (attempt.count >= loginAttemptLimit) {
    res.set('Retry-After', String(Math.ceil((loginWindowMs - (now - attempt.startedAt)) / 1000)))
    return res.status(429).json({ message: 'محاولات كثيرة. حاول مرة أخرى بعد قليل.' })
  }
  req.loginAttemptKey = key
  req.recordFailedLogin = () => {
    attempt.count += 1
    loginAttempts.set(key, attempt)
  }
  next()
}

const passwordResetAttempts = new Map()
const passwordResetWindowMs = 15 * 60 * 1000
const passwordResetLimit = 5
const limitPasswordResetAttempts = (req, res, next) => {
  const email = typeof req.body?.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : (typeof req.body?.token === 'string' ? `token:${req.body.token.trim().slice(0, 12)}` : 'unknown')
  const ip = req.ip || req.socket.remoteAddress || 'unknown'
  const key = `${ip}:${email}`
  const now = Date.now()
  if (passwordResetAttempts.size > 1000) {
    for (const [storedKey, entry] of passwordResetAttempts.entries()) {
      if (now - entry.startedAt >= passwordResetWindowMs) passwordResetAttempts.delete(storedKey)
    }
  }
  let entry = passwordResetAttempts.get(key)
  if (!entry || now - entry.startedAt >= passwordResetWindowMs) entry = { startedAt: now, count: 0 }
  if (entry.count >= passwordResetLimit) {
    res.set('Retry-After', String(Math.ceil((passwordResetWindowMs - (now - entry.startedAt)) / 1000)))
    return res.status(429).json({ message: 'محاولات استعادة كثيرة. حاول مرة أخرى بعد قليل.' })
  }
  entry.count += 1
  passwordResetAttempts.set(key, entry)
  next()
}

const sessionCookieName = 'watflow_session'
const sessionCookieOptions = `Path=/api; HttpOnly; SameSite=Strict; Max-Age=${8 * 60 * 60}${isProduction ? '; Secure' : ''}`
const setSessionCookie = (res, token) => res.set('Set-Cookie', `${sessionCookieName}=${token}; ${sessionCookieOptions}`)
const clearSessionCookie = (res) => res.set('Set-Cookie', `${sessionCookieName}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${isProduction ? '; Secure' : ''}`)
const authTokenFromRequest = (req) => {
  const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim()
  if (bearer) return bearer
  const cookieHeader = req.headers.cookie || ''
  const sessionCookie = cookieHeader.split(';').map(part => part.trim()).find(part => part.startsWith(`${sessionCookieName}=`))
  return sessionCookie ? sessionCookie.slice(sessionCookieName.length + 1) : ''
}

app.get('/api/health', (req, res) => {
  try {
    db.prepare('SELECT 1').get()
    res.json({ ok: true, status: 'healthy', uptime: Math.round(process.uptime()) })
  } catch {
    res.status(503).json({ ok: false, status: 'unhealthy' })
  }
})

app.post('/api/auth/login', limitLoginAttempts, (req,res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body.password === 'string' ? req.body.password : ''
  if (!email || !password || email.length > 254 || password.length > 72) return res.status(400).json({message:'أدخل بريداً إلكترونياً وكلمة مرور صالحين'})
  const user=db.prepare('SELECT * FROM users WHERE email=?').get(email)
  if (!user || (isProduction && user.email === 'demo@dlww.ma') || !bcrypt.compareSync(password,user.password_hash)) {
    req.recordFailedLogin()
    return res.status(401).json({message:'بيانات الدخول غير صحيحة'})
  }
  loginAttempts.delete(req.loginAttemptKey)
  const token=jwt.sign({id:user.id,email:user.email,role:user.role,pv:Number(user.password_version||0)},JWT_SECRET,{expiresIn:'8h'})
  setSessionCookie(res, token)
  res.json({...(isProduction ? {} : {token}),user:{id:user.id,name:user.name,email:user.email,role:user.role}})
})
app.post('/api/auth/register', (req,res) => {
  const {name,email,password,business_name,business_type,city,account_type='client'}=req.body && typeof req.body === 'object' ? req.body : {}
  if (!['client','worker'].includes(account_type) || typeof name !== 'string' || !name.trim() || name.trim().length > 100 || typeof email !== 'string' || !email.trim() || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof password !== 'string' || password.length < 8 || password.length > 72) return res.status(400).json({message:'تحقق من نوع الحساب والاسم والبريد وكلمة المرور'})
  if (account_type==='client' && (![business_name,business_type,city].every(value=>typeof value==='string') || !business_name.trim() || !business_type.trim() || !city.trim())) return res.status(400).json({message:'أدخل اسم المؤسسة ونوع النشاط والمدينة'})
  try {
    const createAccount=db.transaction(()=>{
      const hash=bcrypt.hashSync(password,10)
      const role=account_type==='worker'?'worker':'owner'
      const user=db.prepare('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)').run(name.trim(),email.trim().toLowerCase(),hash,role)
      if (role==='worker') return {id:user.lastInsertRowid,name:name.trim(),email:email.trim().toLowerCase(),role}
      const business=db.prepare('INSERT INTO businesses (user_id,business_name,business_type,city,address) VALUES (?,?,?,?,?)').run(user.lastInsertRowid,business_name?.trim()||name.trim(),business_type?.trim()||'نشاط مهني',city?.trim()||'','')
      db.prepare('INSERT INTO settings (business_id,water_tariff,electricity_tariff,water_threshold,electricity_threshold,language) VALUES (?,?,?,?,?,?)').run(business.lastInsertRowid,8.5,1.6,10,50,'ar')
      const addEquipment=db.prepare('INSERT INTO equipment (business_id,name,category,resource_type,location,normal_consumption,threshold,operating_hours,status) VALUES (?,?,?,?,?,?,?,?,?)')
      addEquipment.run(business.lastInsertRowid,'مضخة المياه الرئيسية','مضخة','ماء وكهرباء','غرفة المضخات',4.5,7.2,'08:00-22:00','normal')
      addEquipment.run(business.lastInsertRowid,'نظام الري','ري','ماء','المزرعة',12,18,'06:00-12:00','normal')
      addEquipment.run(business.lastInsertRowid,'خزان المياه','خزان','ماء','الساحة',70,85,'مراقبة مستمرة','normal')
      return {id:user.lastInsertRowid,name:name.trim(),email:email.trim().toLowerCase(),role:'owner'}
    })
    const user=createAccount()
    const token=jwt.sign({id:user.id,email:user.email,role:user.role,pv:0},JWT_SECRET,{expiresIn:'8h'})
    setSessionCookie(res, token)
    res.status(201).json({...(isProduction ? {} : {token}),user})
  } catch (error) {
    if (String(error).includes('UNIQUE')) return res.status(409).json({message:'البريد الإلكتروني مستخدم بالفعل'})
    res.status(500).json({message:'تعذر إنشاء الحساب'})
  }
})

const listDirectoryWorkers = (blockedByUserId = null) => {
  const hasBlocker = blockedByUserId !== null && blockedByUserId !== undefined && Number.isInteger(Number(blockedByUserId))
  const blockedFilter = hasBlocker
    ? 'AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_user_id=? AND b.blocked_user_id=p.user_id)'
    : ''
  const parameters = hasBlocker ? [Number(blockedByUserId)] : []
  const profiles = db.prepare(`SELECT p.user_id,p.display_name,p.city,p.specialties,p.bio,p.verification_status,
    COALESCE(AVG(CASE WHEN v.moderation_status='visible' THEN v.rating END),0) AS average_rating,
    COALESCE(SUM(CASE WHEN v.moderation_status='visible' THEN 1 ELSE 0 END),0) AS review_count
    FROM technician_profiles p JOIN users u ON u.id=p.user_id AND u.role='worker'
    LEFT JOIN service_reviews v ON v.technician_user_id=p.user_id
    WHERE 1=1 ${blockedFilter}
    GROUP BY p.user_id ORDER BY average_rating DESC,review_count DESC,p.display_name COLLATE NOCASE`).all(...parameters)
  const reviews = db.prepare(`SELECT v.id,v.technician_user_id,v.rating,v.comment,v.created_at,'Client WatFlow' AS reviewer_name
    FROM service_reviews v WHERE v.moderation_status='visible' ORDER BY v.created_at DESC`).all()
  return profiles.map(profile => ({
    ...profile,
    specialties: JSON.parse(profile.specialties),
    reviews: reviews.filter(review => review.technician_user_id === profile.user_id).slice(0, 5),
  }))
}

const hardwareOrderAttempts = new Map()
const hardwareOrderWindowMs = 15 * 60 * 1000
const hardwareOrderLimit = 10
const limitHardwareOrders = (req, res, next) => {
  const key = req.ip || req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  if (hardwareOrderAttempts.size > 1000) {
    for (const [k, entry] of hardwareOrderAttempts.entries()) {
      if (now - entry.startedAt >= hardwareOrderWindowMs) hardwareOrderAttempts.delete(k)
    }
  }
  let entry = hardwareOrderAttempts.get(key)
  if (!entry || now - entry.startedAt >= hardwareOrderWindowMs) entry = { startedAt: now, count: 0 }
  if (entry.count >= hardwareOrderLimit) {
    res.set('Retry-After', String(Math.ceil((hardwareOrderWindowMs - (now - entry.startedAt)) / 1000)))
    return res.status(429).json({ message: 'محاولات كثيرة. حاول مرة أخرى بعد قليل.' })
  }
  entry.count += 1
  hardwareOrderAttempts.set(key, entry)
  next()
}

const hashDeviceToken = token => createHash('sha256').update(token).digest('hex')
const isUniqueConstraint = error => error?.code === 'SQLITE_CONSTRAINT_UNIQUE'
const readingMatches = (reading, expected) => Number(reading.equipment_id) === Number(expected.equipmentId)
  && reading.resource_type === expected.resourceType
  && Number(reading.consumption_value) === Number(expected.value)
  && reading.measurement_unit === expected.unit
  && reading.timestamp === expected.timestamp
  && Number(reading.simulation_flag) === Number(expected.simulationFlag)
  && Number(reading.interval_seconds) === Number(expected.intervalSeconds)
const deviceOfflineMinutes = Math.max(1, Number(process.env.DEVICE_OFFLINE_MINUTES || 15))
const notificationWebhookUrl = typeof process.env.NOTIFICATION_WEBHOOK_URL === 'string' ? process.env.NOTIFICATION_WEBHOOK_URL.trim() : ''
const notificationWebhookSecret = typeof process.env.NOTIFICATION_WEBHOOK_SECRET === 'string' ? process.env.NOTIFICATION_WEBHOOK_SECRET.trim() : ''
const passwordResetDeliveryUrl = typeof process.env.PASSWORD_RESET_DELIVERY_URL === 'string' ? process.env.PASSWORD_RESET_DELIVERY_URL.trim() : ''
const passwordResetDeliverySecret = typeof process.env.PASSWORD_RESET_DELIVERY_SECRET === 'string' ? process.env.PASSWORD_RESET_DELIVERY_SECRET.trim() : ''

const notifyEvent = ({ businessId = null, userId = null, eventType, title, message, payload = {}, respectBusinessSetting = true, persist = true }) => {
  if (respectBusinessSetting && businessId) {
    const settings = db.prepare('SELECT notifications_enabled FROM settings WHERE business_id=?').get(businessId)
    if (settings && !settings.notifications_enabled) return null
  }
  const now = new Date().toISOString()
  const inserted = persist
    ? db.prepare('INSERT INTO notifications (business_id,user_id,event_type,title,message,payload,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(businessId, userId, eventType, title, message, JSON.stringify(payload), now)
    : null
  if (notificationWebhookUrl) {
    const webhookBody = { event_type: eventType, business_id: businessId, title, message, payload, created_at: now }
    const delivery=db.prepare('INSERT INTO webhook_deliveries (event_type,payload,status,attempts,last_error,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(eventType,JSON.stringify(webhookBody),'pending',0,'',now,now)
    deliverWebhookWithRetry({ body: webhookBody, deliveryId: delivery.lastInsertRowid }).catch(()=>{})
  }
  return inserted?.lastInsertRowid ?? null
}
const deliverWebhookWithRetry = async ({ body, deliveryId }) => {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)
    try {
      const response = await fetch(notificationWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(notificationWebhookSecret ? { 'x-webhook-secret': notificationWebhookSecret } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      clearTimeout(timeout)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const deliveredAt = new Date().toISOString()
      db.prepare('UPDATE webhook_deliveries SET status=?,attempts=?,last_error=?,delivered_at=?,updated_at=? WHERE id=?')
        .run('delivered',attempt,'',deliveredAt,deliveredAt,deliveryId)
      return true
    } catch (error) {
      clearTimeout(timeout)
      const now = new Date().toISOString()
      const message = error instanceof Error ? error.message : 'unknown delivery error'
      db.prepare('UPDATE webhook_deliveries SET status=?,attempts=?,last_error=?,updated_at=? WHERE id=?')
        .run(attempt === 3 ? 'failed' : 'retrying',attempt,message,now,deliveryId)
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 500))
    }
  }
  return false
}
const evaluateOfflineDevices = (staleMinutes = deviceOfflineMinutes) => {
  const cutoff = new Date(Date.now() - staleMinutes * 60 * 1000).toISOString()
  const candidates = db.prepare(`
    SELECT e.id AS equipment_id, e.business_id, e.name AS equipment_name, e.status,
      MAX(d.last_seen_at) AS latest_seen,COALESCE(MAX(d.last_seen_at),MIN(d.created_at)) AS last_activity
    FROM equipment e
    JOIN devices d ON d.equipment_id = e.id
    GROUP BY e.id
    HAVING COALESCE(MAX(d.last_seen_at),MIN(d.created_at)) < ? AND e.status != 'offline'
  `).all(cutoff)
  for (const row of candidates) {
    db.prepare("UPDATE equipment SET status='offline' WHERE id=? AND business_id=?").run(row.equipment_id, row.business_id)
    notifyEvent({
      businessId: row.business_id,
      eventType: 'device_offline',
      title: 'انقطاع اتصال جهاز القياس',
      message: row.latest_seen
        ? `توقف جهاز القياس المرتبط بالمعدة ${row.equipment_name} عن إرسال القراءات.`
        : `لم يتصل جهاز القياس المرتبط بالمعدة ${row.equipment_name} بعد انتهاء مهلة الاتصال الأولي.`,
      payload: { equipment_id: row.equipment_id, last_seen_at: row.latest_seen, last_activity_at: row.last_activity, first_connection_missing: row.latest_seen === null },
    })
  }
  return candidates.length
}

const offlineCheckTimer = setInterval(() => {
  try {
    evaluateOfflineDevices()
  } catch { /* Keep background check non-fatal. */ }
}, 60 * 1000)
offlineCheckTimer.unref()

const casablancaClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Casablanca',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const isOutsideWorkHours = (isoTimestamp, workStart = '08:00', workEnd = '18:00') => {
  const date = new Date(isoTimestamp)
  if (Number.isNaN(date.getTime())) return false
  const [sh, sm] = workStart.split(':').map(Number)
  const [eh, em] = workEnd.split(':').map(Number)
  if (![sh, sm, eh, em].every(Number.isFinite)) return false
  const parts = casablancaClock.formatToParts(date)
  const hour = Number(parts.find(p => p.type === 'hour')?.value ?? 0) % 24
  const minute = Number(parts.find(p => p.type === 'minute')?.value ?? 0)
  const mins = hour * 60 + minute
  const startMins = sh * 60 + sm
  const endMins = eh * 60 + em
  if (startMins <= endMins) return mins < startMins || mins > endMins
  return mins < startMins && mins > endMins
}

const recordConsumptionAndEvaluate = ({ businessId, equipment, resourceType, value, unit, simulationFlag, timestamp, readingId = null, deviceId = null, intervalSeconds = 60, deviceTelemetry = null }) => db.transaction(() => {
  const stamp = timestamp || new Date().toISOString()
  const latestLiveTimestamp = simulationFlag === 0
    ? db.prepare('SELECT timestamp FROM consumption WHERE equipment_id=? AND resource_type=? AND simulation_flag=0 ORDER BY timestamp DESC,id DESC LIMIT 1').get(equipment.id,resourceType)?.timestamp
    : null
  const insertReading = db.prepare('INSERT INTO consumption (reading_id,equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds) VALUES (?,?,?,?,?,?,?,?)')
    .run(readingId, equipment.id, resourceType, value, unit, stamp, simulationFlag, intervalSeconds)
  const reading = db.prepare('SELECT id,reading_id,equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds FROM consumption WHERE id=?').get(insertReading.lastInsertRowid)
  if (deviceId) db.prepare(`UPDATE devices SET last_seen_at=?,
    firmware_version=CASE WHEN ? IS NULL THEN firmware_version ELSE ? END,
    signal_rssi=CASE WHEN ? IS NULL THEN signal_rssi ELSE ? END,
    last_error=CASE WHEN ? IS NULL THEN last_error ELSE ? END,
    last_error_at=CASE WHEN ? IS NULL THEN last_error_at WHEN ?='' THEN NULL ELSE ? END
    WHERE id=?`).run(new Date().toISOString(),
      deviceTelemetry?.firmwareVersion ?? null, deviceTelemetry?.firmwareVersion ?? null,
      deviceTelemetry?.signalRssi ?? null, deviceTelemetry?.signalRssi ?? null,
      deviceTelemetry?.lastError ?? null, deviceTelemetry?.lastError ?? null,
      deviceTelemetry?.lastErrorAt ?? null, deviceTelemetry?.lastErrorAt ?? null, deviceTelemetry?.lastErrorAt ?? null, deviceId)
  if (deviceId) db.prepare(`INSERT INTO device_events (device_id,reading_id,firmware_version,signal_rssi,error_category,received_at)
    VALUES (?,?,?,?,?,?)`).run(deviceId, readingId || '', deviceTelemetry?.firmwareVersion || '', deviceTelemetry?.signalRssi ?? null, deviceTelemetry?.lastError || '', new Date().toISOString())
  if (simulationFlag !== 0 || (latestLiveTimestamp && stamp < latestLiveTimestamp)) return { reading, alert: null, recommendation: null }

  const settings = db.prepare('SELECT * FROM settings WHERE business_id=?').get(businessId)
  const normalized = value * 60 / intervalSeconds
  const fallbackLimit = resourceType === 'water' ? (settings?.water_threshold ?? 10) : (settings?.electricity_threshold ?? 50)
  const specificThreshold = resourceType === 'water' ? equipment.threshold_water_rate : equipment.threshold_electric_rate
  const limit = Number(specificThreshold) > 0 ? Number(specificThreshold) : Number(fallbackLimit)
  const exceedsThreshold = limit > 0 && normalized > limit
  const specificBaseline = resourceType === 'water' ? equipment.normal_water_rate : equipment.normal_electric_rate
  const baseline = Math.max(Number(specificBaseline ?? equipment.normal_consumption) || 0, 0)
  const continuous = equipment.operating_hours === 'مراقبة مستمرة'
  const outsideSchedule = resourceType === 'electric' && !continuous && normalized > Math.max(baseline, 0.5) && isOutsideWorkHours(stamp, settings?.work_start, settings?.work_end)
  const alertType = resourceType === 'water' ? 'water_leak' : 'electric_waste'
  const existingActiveAlert = db.prepare("SELECT id FROM alerts WHERE business_id=? AND equipment_id=? AND alert_type=? AND simulation_flag=? AND status='active' ORDER BY created_at DESC LIMIT 1")
    .get(businessId, equipment.id, alertType, simulationFlag)
  const priorSamples = db.prepare(`SELECT consumption_value,interval_seconds,timestamp FROM consumption
    WHERE equipment_id=? AND resource_type=? AND simulation_flag=0 AND timestamp<?
    ORDER BY timestamp DESC,id DESC LIMIT 2`).all(equipment.id,resourceType,stamp)
  const anomalyForSample = sample => {
    const rate = Number(sample.consumption_value) * 60 / Number(sample.interval_seconds || 60)
    const thresholdExceeded = limit > 0 && rate > limit
    const outside = resourceType === 'electric' && !continuous && rate > Math.max(baseline,0.5) && isOutsideWorkHours(sample.timestamp,settings?.work_start,settings?.work_end)
    return thresholdExceeded || outside
  }
  const chronologicalPrior = [...priorSamples].reverse()
  const sampleTimes = [...chronologicalPrior.map(sample=>({timestamp:sample.timestamp,interval:Number(sample.interval_seconds||60)})),{timestamp:stamp,interval:intervalSeconds}]
  const adjacentSamples = sampleTimes.length===3 && sampleTimes.slice(1).every((sample,index)=>{
    const previous=sampleTimes[index]
    const gap=(new Date(sample.timestamp).getTime()-new Date(previous.timestamp).getTime())/1000
    return gap>0 && gap<=Math.max(sample.interval,previous.interval)*2+5
  })
  const sustainedAnomaly = adjacentSamples && priorSamples.length===2 && priorSamples.every(anomalyForSample) && (exceedsThreshold || outsideSchedule)
  if ((!exceedsThreshold && !outsideSchedule) || (!sustainedAnomaly && !existingActiveAlert)) {
    if (equipment.status === 'offline') {
      db.prepare("UPDATE equipment SET status='normal' WHERE id=?").run(equipment.id)
    }
    return { reading, alert: null, recommendation: null }
  }

  const severity = exceedsThreshold && normalized > limit * 1.4 ? 'مرتفع' : 'متوسط'
  const excess = Math.max(normalized - baseline, normalized * 0.25)
  const tariff = resourceType === 'water' ? (settings?.water_tariff ?? 8.5) : (settings?.electricity_tariff ?? 1.6)
  const intervalAmount = excess * intervalSeconds / 60
  const estimatedLoss = Number((intervalAmount * tariff).toFixed(2))
  const rateUnit = resourceType === 'water' ? 'm³/min' : 'kWh/min'
  const baseDescription = exceedsThreshold
    ? (resourceType === 'water'
        ? `معدل استهلاك الماء ${normalized.toFixed(3)} ${rateUnit} تجاوز حد المعدة ${limit} ${rateUnit} للمعدة ${equipment.name} خلال فترة ${intervalSeconds} ثانية.`
        : `معدل استهلاك الكهرباء ${normalized.toFixed(3)} ${rateUnit} تجاوز حد المعدة ${limit} ${rateUnit} للمعدة ${equipment.name} خلال فترة ${intervalSeconds} ثانية.`)
    : `تشغيل كهربائي خارج ساعات الدوام (${settings?.work_start || '08:00'}-${settings?.work_end || '18:00'}) للمعدة ${equipment.name}.`
  const evidenceDescription = sustainedAnomaly
    ? ` رُصد النمط في 3 قراءات متتالية: ${[...chronologicalPrior.map(sample=>`${(Number(sample.consumption_value)*60/Number(sample.interval_seconds||60)).toFixed(3)} ${rateUnit}`),`${normalized.toFixed(3)} ${rateUnit}`].join('، ')}.`
    : ''
  const description = `${baseDescription}${evidenceDescription}`
  const suggestedAction = resourceType === 'water'
    ? 'فحص الأنابيب والصمامات والتأكد من عدم وجود تسرب.'
    : 'مراجعة جدول تشغيل المعدة وإيقافها خارج ساعات العمل.'

  const createOutcome = db.transaction(() => {
    const existingAlert = db.prepare("SELECT id,business_id,equipment_id,alert_type,severity,description,estimated_loss,status,created_at,resolved_at,simulation_flag FROM alerts WHERE business_id=? AND equipment_id=? AND alert_type=? AND simulation_flag=? AND status='active' ORDER BY created_at DESC LIMIT 1")
      .get(businessId, equipment.id, alertType, simulationFlag)
    if (existingAlert) {
      const nextSeverity = existingAlert.severity === 'مرتفع' || severity === 'مرتفع' ? 'مرتفع' : severity
      const nextLoss = Number(((Number(existingAlert.estimated_loss) || 0) + estimatedLoss).toFixed(2))
      db.prepare('UPDATE alerts SET severity=?,description=?,estimated_loss=? WHERE id=?')
        .run(nextSeverity, description, nextLoss, existingAlert.id)
      const existingRec = db.prepare('SELECT id FROM recommendations WHERE alert_id=?').get(existingAlert.id)
      if (existingRec) {
        db.prepare('UPDATE recommendations SET description=?,estimated_savings=?,priority=? WHERE alert_id=?')
          .run(description, nextLoss, nextSeverity === 'مرتفع' ? 'عالية' : 'متوسطة', existingAlert.id)
      } else {
        db.prepare('INSERT INTO recommendations (alert_id,description,suggested_action,estimated_savings,priority) VALUES (?,?,?,?,?)')
          .run(existingAlert.id, description, suggestedAction, nextLoss, nextSeverity === 'مرتفع' ? 'عالية' : 'متوسطة')
      }
      db.prepare('UPDATE equipment SET status=? WHERE id=?').run(exceedsThreshold ? 'danger' : 'warning', equipment.id)
      return {
        alert: db.prepare('SELECT id,business_id,equipment_id,alert_type,severity,description,estimated_loss,status,created_at,resolved_at,simulation_flag FROM alerts WHERE id=?').get(existingAlert.id),
        recommendation: db.prepare('SELECT id,alert_id,description,suggested_action,estimated_savings,priority FROM recommendations WHERE alert_id=?').get(existingAlert.id),
      }
    }

    const alertResult = db.prepare('INSERT INTO alerts (business_id,equipment_id,alert_type,severity,description,estimated_loss,status,created_at,simulation_flag) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(businessId, equipment.id, alertType, severity, description, estimatedLoss, 'active', stamp, 0)
    const recResult = db.prepare('INSERT INTO recommendations (alert_id,description,suggested_action,estimated_savings,priority) VALUES (?,?,?,?,?)')
      .run(alertResult.lastInsertRowid, description, suggestedAction, estimatedLoss, severity === 'مرتفع' ? 'عالية' : 'متوسطة')
    db.prepare('UPDATE equipment SET status=? WHERE id=?').run(exceedsThreshold ? 'danger' : 'warning', equipment.id)
    return {
      alert: db.prepare('SELECT id,business_id,equipment_id,alert_type,severity,description,estimated_loss,status,created_at,resolved_at,simulation_flag FROM alerts WHERE id=?').get(alertResult.lastInsertRowid),
      recommendation: db.prepare('SELECT id,alert_id,description,suggested_action,estimated_savings,priority FROM recommendations WHERE id=?').get(recResult.lastInsertRowid),
    }
  })

  const outcome = simulationFlag !== 0 ? { reading, alert: null, recommendation: null } : { reading, ...createOutcome() }
  return outcome
})()

app.post('/api/devices/readings', (req, res) => {
  const rawToken = typeof req.headers['x-device-token'] === 'string'
    ? req.headers['x-device-token'].trim()
    : (req.headers.authorization?.replace(/^Bearer\s+/i, '').trim() || '')
  if (!rawToken || rawToken.length > 200) return res.status(401).json({ message: 'رمز الجهاز مفقود أو غير صالح' })
  const device = db.prepare(`SELECT d.*,e.id AS eq_id,e.business_id AS eq_business_id,e.name AS eq_name,e.resource_type AS eq_resource_type,e.status AS eq_status,e.normal_consumption,e.threshold,e.normal_water_rate,e.threshold_water_rate,e.normal_electric_rate,e.threshold_electric_rate,e.operating_hours
    FROM devices d JOIN equipment e ON e.id=d.equipment_id WHERE d.token_hash=?`).get(hashDeviceToken(rawToken))
  if (!device) return res.status(401).json({ message: 'رمز الجهاز غير مصرح به' })

  const input = req.body && typeof req.body === 'object' ? req.body : {}
  const resourceType = input.resource_type
  const value = Number(input.consumption_value)
  const unit = input.measurement_unit
  const intervalSeconds = Number(input.interval_seconds)
  const readingId = typeof input.reading_id === 'string' ? input.reading_id.trim() : ''
  if (!readingId || readingId.length > 100 || !/^[A-Za-z0-9._:-]+$/.test(readingId)) return res.status(400).json({ message: 'معرّف القراءة مطلوب وغير صالح' })
  const firmwareVersion = input.firmware_version === undefined ? null : typeof input.firmware_version === 'string' ? input.firmware_version.trim() : null
  const signalRssi = input.signal_rssi === undefined || input.signal_rssi === null ? null : Number(input.signal_rssi)
  const lastSendError = input.last_send_error === undefined ? null : typeof input.last_send_error === 'string' ? input.last_send_error.trim() : null
  if ((input.firmware_version !== undefined && (firmwareVersion === null || firmwareVersion.length > 50 || /[\r\n\0]/.test(firmwareVersion))) ||
      (input.signal_rssi !== undefined && input.signal_rssi !== null && (!Number.isInteger(signalRssi) || signalRssi < -127 || signalRssi > 0)) ||
      (input.last_send_error !== undefined && (lastSendError === null || lastSendError.length > 80 || !/^[a-z0-9_:-]*$/.test(lastSendError)))) {
    return res.status(400).json({ message: 'بيانات تشخيص الجهاز غير صالحة' })
  }
  const validUnit = resourceType === 'water' ? ['m3', 'L'].includes(unit) : resourceType === 'electric' && unit === 'kWh'
  if (!['water', 'electric'].includes(resourceType) || !Number.isFinite(value) || value < 0 || !validUnit || !Number.isInteger(intervalSeconds) || intervalSeconds < 1 || intervalSeconds > 86400) {
    return res.status(400).json({ message: 'بيانات القراءة غير صالحة' })
  }
  const maxValue = resourceType === 'water' ? 100000 : 100000
  if (value > maxValue) return res.status(400).json({ message: 'قيمة القراءة خارج النطاق المسموح' })
  if (typeof input.timestamp !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(input.timestamp)) return res.status(400).json({ message: 'وقت القراءة مطلوب بصيغة ISO 8601' })
  const parsedTimestamp = new Date(input.timestamp)
  if (Number.isNaN(parsedTimestamp.getTime())) return res.status(400).json({ message: 'وقت القراءة غير صالح' })
  const timestampMs = parsedTimestamp.getTime()
  if (timestampMs < Date.now() - 30 * 24 * 60 * 60 * 1000 || timestampMs > Date.now() + 5 * 60 * 1000) {
    return res.status(400).json({ message: 'وقت القراءة بعيد جداً في الماضي أو المستقبل' })
  }
  const stamp = parsedTimestamp.toISOString()
  const supportsWater = String(device.eq_resource_type || '').includes('ماء')
  const supportsElectric = String(device.eq_resource_type || '').includes('كهرباء')
  if ((resourceType === 'water' && !supportsWater) || (resourceType === 'electric' && !supportsElectric)) {
    return res.status(400).json({ message: 'نوع المورد لا يطابق المعدة المرتبطة بالجهاز' })
  }
  const expectedReading = {
    equipmentId: device.eq_id,
    resourceType,
    value: unit === 'L' ? value / 1000 : value,
    unit: unit === 'L' ? 'm3' : unit,
    timestamp: stamp,
    simulationFlag: 0,
    intervalSeconds,
  }
  const existingReading = db.prepare('SELECT id,reading_id,equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds FROM consumption WHERE reading_id=?').get(readingId)
  if (existingReading) {
    if (!readingMatches(existingReading, expectedReading)) return res.status(409).json({ message: 'معرّف القراءة مستخدم لقراءة مختلفة' })
    return res.status(200).json({ duplicate: true, reading: existingReading, alert: null, recommendation: null })
  }
  let outcome
  try {
    outcome = recordConsumptionAndEvaluate({
      businessId: device.business_id,
      equipment: {
        id: device.eq_id,
        name: device.eq_name,
        status: device.eq_status,
        normal_consumption: device.normal_consumption,
        threshold: device.threshold,
      normal_water_rate: device.normal_water_rate,
      threshold_water_rate: device.threshold_water_rate,
      normal_electric_rate: device.normal_electric_rate,
      threshold_electric_rate: device.threshold_electric_rate,
        operating_hours: device.operating_hours,
      },
      resourceType,
      value: expectedReading.value,
      unit: expectedReading.unit,
      simulationFlag: 0,
      timestamp: stamp,
      readingId,
      deviceId: device.id,
      intervalSeconds,
      deviceTelemetry: {
        firmwareVersion,
        signalRssi,
        lastError: lastSendError,
        lastErrorAt: lastSendError === null ? null : lastSendError ? new Date().toISOString() : '',
      },
    })
  } catch (error) {
    if (isUniqueConstraint(error)) {
      const saved = db.prepare('SELECT id,reading_id,equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds FROM consumption WHERE reading_id=?').get(readingId)
      if (saved && readingMatches(saved, expectedReading)) return res.status(200).json({ duplicate: true, reading: saved, alert: null, recommendation: null })
      return res.status(409).json({ message: 'معرّف القراءة مستخدم لقراءة مختلفة' })
    }
    throw error
  }
  if (outcome.alert) {
    notifyEvent({
      businessId: device.business_id,
      eventType: outcome.alert.alert_type,
      title: outcome.alert.alert_type === 'water_leak' ? 'مؤشر تدفق ماء غير معتاد' : 'مؤشر استهلاك كهربائي غير معتاد',
      message: outcome.alert.description,
      payload: { alert_id: outcome.alert.id, equipment_id: device.eq_id, estimated_loss: outcome.alert.estimated_loss },
    })
  }
  res.status(201).json(outcome)
})

app.post('/api/hardware-orders', limitHardwareOrders, (req, res) => {
  const input = req.body && typeof req.body === 'object' ? req.body : {}
  const contactName = typeof input.contact_name === 'string' ? input.contact_name.trim() : ''
  const businessName = typeof input.business_name === 'string' ? input.business_name.trim() : ''
  const businessType = typeof input.business_type === 'string' ? input.business_type.trim() : ''
  const city = typeof input.city === 'string' ? input.city.trim() : ''
  const address = typeof input.address === 'string' ? input.address.trim() : ''
  const phone = typeof input.phone === 'string' ? input.phone.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const resourceScope = typeof input.resource_scope === 'string' ? input.resource_scope.trim() : ''
  const unitCount = Number(input.unit_count ?? 1)
  const notes = typeof input.notes === 'string' ? input.notes.trim() : ''
  if (
    !contactName || contactName.length > 100 ||
    !businessName || businessName.length > 120 ||
    !businessType || businessType.length > 100 ||
    !city || city.length > 100 ||
    !address || address.length > 240 ||
    !/^[+0-9()\s-]{8,20}$/.test(phone) ||
    (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
    !['water', 'electric', 'both'].includes(resourceScope) ||
    !Number.isInteger(unitCount) || unitCount < 1 || unitCount > 100 ||
    notes.length > 1000
  ) {
    return res.status(400).json({ message: 'تحقق من بيانات طلب تركيب الأجهزة' })
  }
  let userId = null
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET)
      if (['admin', 'owner'].includes(payload.role)) userId = payload.id
    } catch { /* Treat expired or invalid optional token as guest submission. */ }
  }
  const now = new Date().toISOString()
  const result = db.prepare(`INSERT INTO hardware_orders (user_id,contact_name,business_name,business_type,city,address,phone,email,resource_scope,unit_count,notes,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)`).run(userId, contactName, businessName, businessType, city, address, phone, email, resourceScope, unitCount, notes, now, now)
  const created = db.prepare('SELECT id,contact_name,business_name,business_type,city,resource_scope,unit_count,status,created_at FROM hardware_orders WHERE id=?').get(result.lastInsertRowid)
  notifyEvent({
    eventType: 'hardware_order_created',
    title: 'طلب جديد لتركيب الأجهزة',
    message: `${businessName} (${city}) — ${unitCount} نقاط قياس`,
    payload: { order_id: created.id, city, resource_scope: resourceScope, unit_count: unitCount },
    respectBusinessSetting: false,
  })
  res.status(201).json(created)
})

app.post('/api/auth/forgot-password', limitPasswordResetAttempts, async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: 'أدخل بريداً إلكترونياً صالحاً' })
  }
  const user = db.prepare('SELECT id,email,name FROM users WHERE email=?').get(email)
  let devResetToken
  if (user && !(isProduction && user.email === 'demo@dlww.ma')) {
    if (isProduction && !passwordResetDeliveryUrl) {
      return res.status(503).json({ message: 'خدمة استعادة كلمة المرور غير متاحة حالياً.' })
    }

    const rawToken = randomBytes(24).toString('hex')
    const now = new Date()
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString()
    db.prepare('INSERT INTO password_reset_tokens (user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?)')
      .run(user.id, hashDeviceToken(rawToken), expiresAt, now.toISOString())

    if (isProduction) {
      try {
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 5000)
        const response = await fetch(passwordResetDeliveryUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(passwordResetDeliverySecret ? { 'x-password-reset-secret': passwordResetDeliverySecret } : {}),
          },
          body: JSON.stringify({ email: user.email, reset_token: rawToken, expires_at: expiresAt }),
          signal: controller.signal,
        })
        clearTimeout(timeout)
        if (!response.ok) throw new Error('Reset delivery failed')
      } catch {
        db.prepare('UPDATE password_reset_tokens SET used_at=? WHERE token_hash=?')
          .run(new Date().toISOString(), hashDeviceToken(rawToken))
        return res.status(503).json({ message: 'تعذر إرسال تعليمات الاستعادة حالياً. حاول مرة أخرى.' })
      }
    } else {
      devResetToken = rawToken
    }
  }
  res.json({
    message: 'إذا كان البريد الإلكتروني مسجلاً فسيتم إرسال تعليمات استعادة كلمة المرور.',
    ...(devResetToken ? { dev_reset_token: devResetToken } : {}),
  })
})
app.post('/api/auth/reset-password', limitPasswordResetAttempts, (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : ''
  const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : ''
  if (!token || token.length > 200 || newPassword.length < 8 || newPassword.length > 72) {
    return res.status(400).json({ message: 'تحقق من رمز الاستعادة وكلمة المرور الجديدة (8 أحرف على الأقل)' })
  }
  const record = db.prepare('SELECT * FROM password_reset_tokens WHERE token_hash=? AND used_at IS NULL').get(hashDeviceToken(token))
  if (!record || new Date(record.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ message: 'رمز الاستعادة غير صالح أو منتهي الصلاحية' })
  }
  const now = new Date().toISOString()
  const applyReset = db.transaction(() => {
    db.prepare('UPDATE users SET password_hash=?,password_version=COALESCE(password_version,0)+1 WHERE id=?').run(bcrypt.hashSync(newPassword, 10), record.user_id)
    db.prepare("UPDATE password_reset_tokens SET used_at=? WHERE user_id=? AND used_at IS NULL").run(now, record.user_id)
  })
  applyReset()
  clearSessionCookie(res)
  res.json({ message: 'تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.' })
})

app.use('/api', (req,res,next) => {
  if (req.path === '/auth/login' || req.path === '/auth/forgot-password' || req.path === '/auth/reset-password' || req.path === '/health') return next()
  const token = authTokenFromRequest(req)
  if (!token) { clearSessionCookie(res); return res.status(401).json({message:'يلزم تسجيل الدخول'}) }
  try {
    req.user = jwt.verify(token,JWT_SECRET)
    const currentUser = db.prepare('SELECT password_version,role FROM users WHERE id=?').get(req.user.id)
    if (!currentUser || Number(req.user.pv||0)!==Number(currentUser.password_version||0) || req.user.role!==currentUser.role) { clearSessionCookie(res); return res.status(401).json({message:'جلسة الدخول غير صالحة'}) }
    if (!['admin','owner','worker'].includes(req.user.role)) return res.status(403).json({message:'صلاحية الحساب غير كافية'})
    if (req.user.role==='worker' && !req.path.startsWith('/services/') && !['/auth/me','/auth/logout'].includes(req.path)) return res.status(403).json({message:'هذه الخدمة مخصصة لحسابات العملاء'})
    next()
  }
  catch { clearSessionCookie(res); res.status(401).json({message:'جلسة الدخول غير صالحة'}) }
})

app.get('/api/admin/health', (req,res) => {
  if (req.user.role !== 'admin') return res.status(403).json({message:'مراقبة النظام مخصصة للإدارة'})
  try {
    db.prepare('SELECT 1').get()
    const pageCount=Number(db.pragma('page_count',{simple:true}))
    const pageSize=Number(db.pragma('page_size',{simple:true}))
    const freePages=Number(db.pragma('freelist_count',{simple:true}))
    const deviceCounts=db.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN e.status='offline' THEN 1 ELSE 0 END) AS offline
      FROM devices d JOIN equipment e ON e.id=d.equipment_id`).get()
    const telemetrySince=new Date(Date.now()-24*60*60*1000).toISOString()
    const deviceTelemetry=db.prepare(`SELECT COUNT(*) AS received_readings,
      SUM(CASE WHEN error_category!='' THEN 1 ELSE 0 END) AS readings_reporting_error
      FROM device_events WHERE received_at>=?`).get(telemetrySince)
    const databaseBytes=databasePath===':memory:'?pageCount*pageSize:statSync(resolve(databasePath)).size
    const disk=databasePath===':memory:'?null:statfsSync(dirname(resolve(databasePath)))
    const diskBytes=disk?disk.bsize*disk.blocks:null
    const freeDiskBytes=disk?disk.bsize*disk.bavail:null
    res.json({ok:true,database:{status:'healthy',bytes:databaseBytes,page_count:pageCount,page_size:pageSize,free_pages:freePages},disk:{status:freeDiskBytes!==null&&diskBytes>0&&freeDiskBytes/diskBytes<0.05?'low':'healthy',total_bytes:diskBytes,free_bytes:freeDiskBytes},devices:{total:Number(deviceCounts.total)||0,offline:Number(deviceCounts.offline)||0,reported_readings_24h:Number(deviceTelemetry.received_readings)||0,readings_reporting_prior_error_24h:Number(deviceTelemetry.readings_reporting_error)||0},checked_at:new Date().toISOString()})
  } catch {
    res.status(503).json({ok:false,database:{status:'unhealthy'},checked_at:new Date().toISOString()})
  }
})
app.get('/api/auth/me', (req,res) => {
  const user = db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(req.user.id)
  if (!user) return res.status(401).json({message:'جلسة الدخول غير صالحة'})
  res.json(user)
})
app.post('/api/auth/logout', (req,res) => {
  clearSessionCookie(res)
  res.status(204).end()
})
const businessFor = userId => db.prepare('SELECT id FROM businesses WHERE user_id=?').get(userId)
const activeDataSimulationFlag = businessId => {
  const hasLiveReading = db.prepare('SELECT 1 FROM consumption c JOIN equipment e ON e.id=c.equipment_id WHERE e.business_id=? AND COALESCE(c.simulation_flag,0)=0 LIMIT 1').get(businessId)
  return hasLiveReading || !seedDemoData ? 0 : 1
}
const technicianSummary = userId => {
  const profile=db.prepare(`SELECT p.user_id,p.display_name,p.phone,p.city,p.specialties,p.bio,p.verification_status,p.verified_at,p.created_at,
    COALESCE(AVG(CASE WHEN v.moderation_status='visible' THEN v.rating END),0) AS average_rating,
    COALESCE(SUM(CASE WHEN v.moderation_status='visible' THEN 1 ELSE 0 END),0) AS review_count
    FROM technician_profiles p LEFT JOIN service_reviews v ON v.technician_user_id=p.user_id
    WHERE p.user_id=? GROUP BY p.user_id`).get(userId)
  if (!profile) return null
  const reviews=db.prepare(`SELECT v.id,v.rating,v.comment,v.created_at,'Client WatFlow' AS reviewer_name
    FROM service_reviews v WHERE v.technician_user_id=? AND v.moderation_status='visible' ORDER BY v.created_at DESC LIMIT 10`).all(userId)
  return {...profile,specialties:JSON.parse(profile.specialties),reviews}
}

app.get('/api/business', (req,res) => {
  const business=db.prepare('SELECT b.id,b.user_id,b.business_name,b.business_type,b.city,b.address,u.name AS owner_name FROM businesses b JOIN users u ON u.id=b.user_id WHERE b.user_id=?').get(req.user.id)
  res.json(business)
})
app.put('/api/business', (req,res) => {
  const {business_name,business_type,city,address}=req.body && typeof req.body === 'object' ? req.body : {}
  const business=businessFor(req.user.id)
  if (!business) return res.status(404).json({message:'المؤسسة غير موجودة'})
  if (![business_name,business_type,city,address].every(value=>typeof value==='string') || business_name.trim().length<1 || business_name.length>120 || business_type.length>100 || city.length>100 || address.length>240) return res.status(400).json({message:'تحقق من بيانات المؤسسة المدخلة'})
  db.prepare('UPDATE businesses SET business_name=?,business_type=?,city=?,address=? WHERE id=?').run(business_name,business_type,city,address,business.id)
  res.json(db.prepare('SELECT id,user_id,business_name,business_type,city,address FROM businesses WHERE id=?').get(business.id))
})
const validEquipmentResources = new Set(['ماء', 'كهرباء', 'ماء وكهرباء', 'كهرباء وماء'])
const validEquipmentStatuses = new Set(['normal', 'warning', 'danger', 'offline'])
const parseEquipmentInput = (body) => {
  const input = body && typeof body === 'object' ? body : {}
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const category = typeof (input.category ?? input.type ?? 'معدات') === 'string' ? String(input.category ?? input.type ?? 'معدات').trim() : ''
  const resourceType = typeof (input.resource_type ?? input.resource ?? 'ماء') === 'string' ? String(input.resource_type ?? input.resource ?? 'ماء').trim() : ''
  const location = typeof input.location === 'string' ? input.location.trim() : ''
  const normal = Number(input.normal_consumption ?? input.normal ?? 0)
  const threshold = Number(input.threshold ?? 0)
  const supportsWater = resourceType.includes('ماء')
  const supportsElectric = resourceType.includes('كهرباء')
  const normalWaterRate = supportsWater ? Number(input.normal_water_rate ?? input.normal ?? normal) : null
  const thresholdWaterRate = supportsWater ? Number(input.threshold_water_rate ?? input.threshold ?? 0) : null
  const normalElectricRate = supportsElectric ? Number(input.normal_electric_rate ?? input.normal ?? normal) : null
  const thresholdElectricRate = supportsElectric ? Number(input.threshold_electric_rate ?? input.threshold ?? 0) : null
  const operatingHours = typeof (input.operating_hours ?? '08:00-18:00') === 'string' ? String(input.operating_hours ?? '08:00-18:00').trim() : ''
  const status = typeof (input.status ?? 'normal') === 'string' ? String(input.status ?? 'normal').trim() : ''
  const rates = [normalWaterRate,thresholdWaterRate,normalElectricRate,thresholdElectricRate].filter(value => value !== null)
  if (!name || name.length > 120 || !category || category.length > 80 || !validEquipmentResources.has(resourceType) || !location || location.length > 120 || rates.some(value => !Number.isFinite(value) || value < 0) || !Number.isFinite(normal) || normal < 0 || !Number.isFinite(threshold) || threshold < 0 || !operatingHours || operatingHours.length > 80 || !validEquipmentStatuses.has(status)) {
    return null
  }
  return { name, category, resourceType, location, normal, threshold, normalWaterRate, thresholdWaterRate, normalElectricRate, thresholdElectricRate, operatingHours, status }
}

const equipmentResponseFields = `id,business_id,name,category,resource_type,location,normal_consumption,threshold,operating_hours,status,normal_water_rate,threshold_water_rate,normal_electric_rate,threshold_electric_rate,
  (SELECT c.timestamp FROM consumption c WHERE c.equipment_id=equipment.id ORDER BY c.timestamp DESC,c.id DESC LIMIT 1) AS last_reading_at,
  (SELECT c.simulation_flag FROM consumption c WHERE c.equipment_id=equipment.id ORDER BY c.timestamp DESC,c.id DESC LIMIT 1) AS last_reading_simulation_flag`
app.get('/api/equipment', (req,res) => { evaluateOfflineDevices(); const business=businessFor(req.user.id); res.json(business?db.prepare(`SELECT ${equipmentResponseFields} FROM equipment WHERE business_id=?`).all(business.id):[]) })
app.post('/api/equipment', (req,res) => {
  const b=businessFor(req.user.id)
  if (!b) return res.status(404).json({message:'المؤسسة غير موجودة'})
  const parsed = parseEquipmentInput(req.body)
  if (!parsed) return res.status(400).json({message:'بيانات المعدة غير صالحة'})
  const legacyNormal=parsed.resourceType==='ماء وكهرباء'||parsed.resourceType==='كهرباء وماء'?0:parsed.resourceType.includes('ماء')?parsed.normalWaterRate:parsed.normalElectricRate
  const legacyThreshold=parsed.resourceType==='ماء وكهرباء'||parsed.resourceType==='كهرباء وماء'?0:parsed.resourceType.includes('ماء')?parsed.thresholdWaterRate:parsed.thresholdElectricRate
  const i=db.prepare(`INSERT INTO equipment (business_id,name,category,resource_type,location,normal_consumption,threshold,operating_hours,status,normal_water_rate,threshold_water_rate,normal_electric_rate,threshold_electric_rate)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(b.id,parsed.name,parsed.category,parsed.resourceType,parsed.location,legacyNormal,legacyThreshold,parsed.operatingHours,parsed.status,parsed.normalWaterRate,parsed.thresholdWaterRate,parsed.normalElectricRate,parsed.thresholdElectricRate)
  res.status(201).json(db.prepare(`SELECT ${equipmentResponseFields} FROM equipment WHERE id=?`).get(i.lastInsertRowid))
})
app.put('/api/equipment/:id', (req,res) => {
  const equipmentId = Number(req.params.id)
  if (!Number.isInteger(equipmentId) || equipmentId <= 0) return res.status(400).json({message:'معرّف المعدة غير صالح'})
  const business=businessFor(req.user.id)
  if (!business) return res.status(404).json({message:'المؤسسة غير موجودة'})
  const parsed = parseEquipmentInput(req.body)
  if (!parsed) return res.status(400).json({message:'بيانات المعدة غير صالحة'})
  const legacyNormal=parsed.resourceType==='ماء وكهرباء'||parsed.resourceType==='كهرباء وماء'?0:parsed.resourceType.includes('ماء')?parsed.normalWaterRate:parsed.normalElectricRate
  const legacyThreshold=parsed.resourceType==='ماء وكهرباء'||parsed.resourceType==='كهرباء وماء'?0:parsed.resourceType.includes('ماء')?parsed.thresholdWaterRate:parsed.thresholdElectricRate
  db.prepare(`UPDATE equipment SET name=?,category=?,resource_type=?,location=?,normal_consumption=?,threshold=?,operating_hours=?,status=?,normal_water_rate=?,threshold_water_rate=?,normal_electric_rate=?,threshold_electric_rate=? WHERE id=? AND business_id=?`)
    .run(parsed.name,parsed.category,parsed.resourceType,parsed.location,legacyNormal,legacyThreshold,parsed.operatingHours,parsed.status,parsed.normalWaterRate,parsed.thresholdWaterRate,parsed.normalElectricRate,parsed.thresholdElectricRate,equipmentId,business.id)
  const updated = db.prepare(`SELECT ${equipmentResponseFields} FROM equipment WHERE id=? AND business_id=?`).get(equipmentId,business.id)
  if (!updated) return res.status(404).json({message:'المعدة غير موجودة'})
  res.json(updated)
})
app.delete('/api/equipment/:id', (req,res) => {
  const equipmentId = Number(req.params.id)
  if (!Number.isInteger(equipmentId) || equipmentId <= 0) return res.status(400).json({message:'معرّف المعدة غير صالح'})
  const business=businessFor(req.user.id)
  if (!business) return res.status(404).json({message:'المعدة غير موجودة'})
  const removeEquipment = db.transaction(() => {
    const existing = db.prepare('SELECT id FROM equipment WHERE id=? AND business_id=?').get(equipmentId, business.id)
    if (!existing) return false
    db.prepare('DELETE FROM recommendations WHERE alert_id IN (SELECT id FROM alerts WHERE equipment_id=? AND business_id=?)').run(equipmentId, business.id)
    db.prepare('DELETE FROM alerts WHERE equipment_id=? AND business_id=?').run(equipmentId, business.id)
    db.prepare('DELETE FROM device_events WHERE device_id IN (SELECT id FROM devices WHERE equipment_id=? AND business_id=?)').run(equipmentId, business.id)
    db.prepare('DELETE FROM devices WHERE equipment_id=? AND business_id=?').run(equipmentId, business.id)
    db.prepare('DELETE FROM consumption WHERE equipment_id=?').run(equipmentId)
    db.prepare('DELETE FROM equipment WHERE id=? AND business_id=?').run(equipmentId, business.id)
    return true
  })
  if (!removeEquipment()) return res.status(404).json({message:'المعدة غير موجودة'})
  res.status(204).end()
})
const settingsResponseFields = 'id,business_id,water_tariff,electricity_tariff,water_threshold,electricity_threshold,language,work_start,work_end,notifications_enabled,currency'
app.get('/api/settings', (req,res) => { const business=businessFor(req.user.id); res.json(business?db.prepare(`SELECT ${settingsResponseFields} FROM settings WHERE business_id=?`).get(business.id):null) })
app.put('/api/settings', (req,res) => {
  const input=req.body && typeof req.body === 'object' ? req.body : {}
  const business=businessFor(req.user.id)
  const numbers=[input.water_tariff,input.electricity_tariff,input.water_threshold,input.electricity_threshold].map(Number)
  if (!business || !Number.isInteger(Number(input.id)) || numbers.some(value=>!Number.isFinite(value)||value<0) || numbers[2]===0 || numbers[3]===0 || !['ar','fr'].includes(input.language) || input.currency !== 'DH' || !/^\d{2}:\d{2}$/.test(input.work_start||'08:00') || !/^\d{2}:\d{2}$/.test(input.work_end||'18:00')) return res.status(400).json({message:'بيانات الإعدادات غير صالحة'})
  db.prepare('UPDATE settings SET water_tariff=?,electricity_tariff=?,water_threshold=?,electricity_threshold=?,language=?,work_start=?,work_end=?,notifications_enabled=?,currency=? WHERE id=? AND business_id=?').run(...numbers,input.language,input.work_start||'08:00',input.work_end||'18:00',input.notifications_enabled?1:0,input.currency||'DH',input.id,business.id)
  const saved=db.prepare(`SELECT ${settingsResponseFields} FROM settings WHERE id=? AND business_id=?`).get(input.id,business.id)
  if (!saved) return res.status(404).json({message:'الإعدادات غير موجودة'})
  res.json(saved)
})
app.get('/api/alerts', (req,res) => {
  const business=businessFor(req.user.id)
  if (!business) return res.json([])
  const from = req.query.from === undefined ? null : String(req.query.from)
  const before = req.query.before === undefined ? null : String(req.query.before)
  const isIso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) && !Number.isNaN(Date.parse(value))
  if ((from && !isIso(from)) || (before && !isIso(before)) || (from && before && Date.parse(from) >= Date.parse(before))) return res.status(400).json({message:'نطاق وقت التنبيهات غير صالح'})
  const includeSimulation = req.query.include_simulation === '1'
  const alertFields = 'a.id,a.business_id,a.equipment_id,a.alert_type,a.severity,a.description,a.estimated_loss,a.status,a.created_at,a.resolved_at,a.simulation_flag,e.name AS equipment_name'
  const sql = [`SELECT ${alertFields} FROM alerts a LEFT JOIN equipment e ON e.id=a.equipment_id WHERE a.business_id=?`,
    ...(from ? ['AND a.created_at>=?'] : []), ...(before ? ['AND a.created_at<?'] : []),
    ...(includeSimulation ? [] : ['AND COALESCE(a.simulation_flag,0)=?']), 'ORDER BY a.created_at DESC'].join(' ')
  const {limit,offset}=paginationFor(req,100)
  const sourceFlag = req.query.source === 'simulation' ? 1 : req.query.source === 'active' ? activeDataSimulationFlag(business.id) : 0
  const simulationFilter = includeSimulation ? [] : [sourceFlag]
  res.json(db.prepare(`${sql} LIMIT ? OFFSET ?`).all(business.id,...(from ? [new Date(from).toISOString()] : []),...(before ? [new Date(before).toISOString()] : []),...simulationFilter,limit,offset))
})
app.post('/api/alerts', (req,res) => {
  const {equipment_id,alert_type,severity,description,estimated_loss,simulation_flag=0}=req.body && typeof req.body === 'object' ? req.body : {}
  const business = businessFor(req.user.id)?.id
  if (!business || ![0,1].includes(Number(simulation_flag)) || !['water_leak','electric_waste'].includes(alert_type) || !['مرتفع','متوسط','منخفض'].includes(severity) || typeof description!=='string' || !description.trim() || description.length>500 || !Number.isFinite(Number(estimated_loss||0)) || Number(estimated_loss||0)<0 || (equipment_id && !db.prepare('SELECT id FROM equipment WHERE id=? AND business_id=?').get(equipment_id,business))) return res.status(400).json({message:'بيانات التنبيه غير صالحة'})
  const result=db.prepare('INSERT INTO alerts (business_id,equipment_id,alert_type,severity,description,estimated_loss,status,created_at,simulation_flag) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(business,equipment_id||null,alert_type,severity,description,estimated_loss||0,'active',new Date().toISOString(),Number(simulation_flag))
  res.status(201).json(db.prepare('SELECT id,business_id,equipment_id,alert_type,severity,description,estimated_loss,status,created_at,resolved_at,simulation_flag FROM alerts WHERE id=?').get(result.lastInsertRowid))
})
app.patch('/api/alerts/:id', (req,res) => {
  const input=req.body && typeof req.body === 'object' ? req.body : {}
  const status=input.status
  if (!['active','resolved'].includes(status) || (input.estimated_loss!==undefined && (!Number.isFinite(Number(input.estimated_loss)) || Number(input.estimated_loss)<0))) return res.status(400).json({message:'تحديث التنبيه غير صالح'})
  const business=businessFor(req.user.id)
  if (!business) return res.status(404).json({message:'المؤسسة غير موجودة'})
  const updateAlert = db.transaction(() => {
    const current = db.prepare('SELECT id,equipment_id FROM alerts WHERE id=? AND business_id=?').get(req.params.id,business.id)
    if (!current) return null
    const now = new Date().toISOString()
    db.prepare('UPDATE alerts SET status=?,estimated_loss=COALESCE(?,estimated_loss),resolved_at=? WHERE id=? AND business_id=?')
      .run(status,input.estimated_loss??null,status==='resolved'?now:null,req.params.id,business.id)
    if (current.equipment_id) {
      const active = db.prepare("SELECT severity FROM alerts WHERE business_id=? AND equipment_id=? AND status='active' ORDER BY CASE severity WHEN 'مرتفع' THEN 0 WHEN 'متوسط' THEN 1 ELSE 2 END LIMIT 1")
        .get(business.id,current.equipment_id)
      const equipmentStatus = active ? (active.severity === 'مرتفع' ? 'danger' : 'warning') : 'normal'
      db.prepare('UPDATE equipment SET status=? WHERE id=? AND business_id=?').run(equipmentStatus,current.equipment_id,business.id)
    }
    return db.prepare('SELECT id,business_id,equipment_id,alert_type,severity,description,estimated_loss,status,created_at,resolved_at,simulation_flag FROM alerts WHERE id=? AND business_id=?').get(req.params.id,business.id)
  })
  const alert=updateAlert()
  if (!alert) return res.status(404).json({message:'التنبيه غير موجود'})
  res.json(alert)
})
app.post('/api/simulation/interventions', (req,res) => {
  if (!['admin','owner'].includes(req.user.role)) return res.status(403).json({message:'تسجيل التدخل التجريبي مخصص للعملاء والإدارة'})
  const business=businessFor(req.user.id)
  const alertId=Number(req.body?.alert_id)
  const durationMinutes=Number(req.body?.duration_minutes)
  const waterM3=Number(req.body?.water_m3)
  const electricityKwh=Number(req.body?.electricity_kwh)
  const estimatedLoss=Number(req.body?.estimated_loss)
  if (!business || !Number.isInteger(alertId) || alertId<=0 || !Number.isInteger(durationMinutes) || durationMinutes<0 || durationMinutes>1000000 || ![waterM3,electricityKwh,estimatedLoss].every(Number.isFinite) || [waterM3,electricityKwh,estimatedLoss].some(value=>value<0)) return res.status(400).json({message:'بيانات التدخل التجريبي غير صالحة'})
  const now=new Date().toISOString()
  try {
    const save=db.transaction(()=>{
      const alert=db.prepare("SELECT id,equipment_id FROM alerts WHERE id=? AND business_id=? AND simulation_flag=1 AND status='active'").get(alertId,business.id)
      if (!alert) return null
      if (alert.equipment_id && durationMinutes>0) {
        const intervalSeconds=durationMinutes*60
        if (waterM3>0) db.prepare("INSERT INTO consumption (equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds) VALUES (?,'water',?,'m3',?,1,?)").run(alert.equipment_id,waterM3,now,intervalSeconds)
        if (electricityKwh>0) db.prepare("INSERT INTO consumption (equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds) VALUES (?,'electric',?,'kWh',?,1,?)").run(alert.equipment_id,electricityKwh,now,intervalSeconds)
      }
      const inserted=db.prepare('INSERT INTO simulation_interventions (business_id,equipment_id,alert_id,duration_minutes,water_m3,electricity_kwh,estimated_loss,created_at) VALUES (?,?,?,?,?,?,?,?)').run(business.id,alert.equipment_id,alertId,durationMinutes,waterM3,electricityKwh,estimatedLoss,now)
      db.prepare("UPDATE alerts SET status='resolved',resolved_at=?,estimated_loss=? WHERE id=? AND business_id=? AND simulation_flag=1 AND status='active'").run(now,estimatedLoss,alertId,business.id)
      db.prepare('INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?)').run(req.user.id,'simulation_intervention_recorded','simulation_intervention',String(inserted.lastInsertRowid),JSON.stringify({alert_id:alertId,equipment_id:alert.equipment_id,duration_minutes:durationMinutes}),now)
      return db.prepare('SELECT id,business_id,equipment_id,alert_id,duration_minutes,water_m3,electricity_kwh,estimated_loss,created_at FROM simulation_interventions WHERE id=?').get(inserted.lastInsertRowid)
    })()
    if (!save) return res.status(404).json({message:'التنبيه التجريبي غير موجود أو سبق حله'})
    res.status(201).json(save)
  } catch (error) {
    if (String(error).includes('UNIQUE')) return res.status(409).json({message:'تم تسجيل التدخل لهذا التنبيه من قبل'})
    throw error
  }
})
app.get('/api/consumption', (req,res) => {
  const business=businessFor(req.user.id)
  if (!business) return res.json([])
  const from = req.query.from === undefined ? null : String(req.query.from)
  const before = req.query.before === undefined ? null : String(req.query.before)
  const isIso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) && !Number.isNaN(Date.parse(value))
  if ((from && !isIso(from)) || (before && !isIso(before)) || (from && before && Date.parse(from) >= Date.parse(before))) return res.status(400).json({message:'نطاق وقت القراءات غير صالح'})
  const includeSimulation = req.query.include_simulation === '1'
  const sql = ['SELECT c.id,c.reading_id,c.equipment_id,c.resource_type,c.consumption_value,c.measurement_unit,c.timestamp,c.simulation_flag,c.interval_seconds,e.name AS equipment_name FROM consumption c JOIN equipment e ON e.id=c.equipment_id WHERE e.business_id=?',
    ...(from ? ['AND c.timestamp>=?'] : []), ...(before ? ['AND c.timestamp<?'] : []),
    ...(includeSimulation ? [] : ['AND COALESCE(c.simulation_flag,0)=?']), 'ORDER BY c.timestamp'].join(' ')
  const {limit,offset}=paginationFor(req,100)
  const sourceFlag = req.query.source === 'simulation' ? 1 : req.query.source === 'active' ? activeDataSimulationFlag(business.id) : 0
  const simulationFilter = includeSimulation ? [] : [sourceFlag]
  res.json(db.prepare(`${sql} LIMIT ? OFFSET ?`).all(business.id,...(from ? [new Date(from).toISOString()] : []),...(before ? [new Date(before).toISOString()] : []),...simulationFilter,limit,offset))
})
app.post('/api/consumption', (req,res) => {
  const {equipment_id,resource_type,consumption_value,measurement_unit,simulation_flag=1,timestamp,reading_id,interval_seconds=60}=req.body && typeof req.body === 'object' ? req.body : {}
  const business=businessFor(req.user.id)
  const eq = business && Number.isInteger(Number(equipment_id)) ? db.prepare(`SELECT ${equipmentResponseFields} FROM equipment WHERE id=? AND business_id=?`).get(equipment_id,business.id) : null
  const validUnit = resource_type === 'water' ? ['m3','L'].includes(measurement_unit) : resource_type === 'electric' && measurement_unit === 'kWh'
  const simulationFlag = Number(simulation_flag)
  const intervalSeconds = Number(interval_seconds)
  const readingId = typeof reading_id === 'string' ? reading_id.trim() : ''
  if (!business || !eq || !validUnit || !Number.isFinite(Number(consumption_value)) || Number(consumption_value)<0 || ![0,1].includes(simulationFlag) || !Number.isInteger(intervalSeconds) || intervalSeconds < 1 || intervalSeconds > 86400 || (resource_type === 'water' && !String(eq.resource_type).includes('ماء')) || (resource_type === 'electric' && !String(eq.resource_type).includes('كهرباء'))) return res.status(400).json({message:'بيانات القراءة غير صالحة'})
  if (timestamp !== undefined && (typeof timestamp !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(timestamp) || Number.isNaN(new Date(timestamp).getTime()))) return res.status(400).json({message:'وقت القراءة غير صالح'})
  if (simulationFlag === 0 && (!timestamp || !req.body?.interval_seconds)) return res.status(400).json({message:'وقت القراءة وفترتها مطلوبان للقراءة الفعلية'})
  if (simulationFlag === 0 && (!readingId || readingId.length > 100 || !/^[A-Za-z0-9._:-]+$/.test(readingId))) return res.status(400).json({message:'معرّف فريد مطلوب للقراءة الفعلية'})
  let outcome
  const stamp = timestamp ? new Date(timestamp).toISOString() : new Date().toISOString()
  const expectedReading = {
    equipmentId: Number(equipment_id),
    resourceType: resource_type,
    value: resource_type === 'water' && measurement_unit === 'L' ? Number(consumption_value) / 1000 : Number(consumption_value),
    unit: resource_type === 'water' && measurement_unit === 'L' ? 'm3' : measurement_unit,
    timestamp: stamp,
    simulationFlag,
    intervalSeconds,
  }
  if (simulationFlag === 0) {
    const prior = db.prepare('SELECT id,reading_id,equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds FROM consumption WHERE reading_id=?').get(readingId)
    if (prior) {
      if (!readingMatches(prior, expectedReading)) return res.status(409).json({message:'معرّف القراءة مستخدم لقراءة مختلفة'})
      return res.status(200).json({duplicate:true,reading:prior,alert:null,recommendation:null})
    }
  }
  try {
    outcome = recordConsumptionAndEvaluate({
      businessId: business.id,
      equipment: eq,
      resourceType: resource_type,
      value: expectedReading.value,
      unit: expectedReading.unit,
      simulationFlag,
      timestamp: stamp,
      readingId: readingId || null,
      intervalSeconds,
    })
  } catch (error) {
    if (isUniqueConstraint(error)) {
      const saved = db.prepare('SELECT id,reading_id,equipment_id,resource_type,consumption_value,measurement_unit,timestamp,simulation_flag,interval_seconds FROM consumption WHERE reading_id=?').get(readingId)
      if (saved && readingMatches(saved, expectedReading)) return res.status(200).json({duplicate:true,reading:saved,alert:null,recommendation:null})
      return res.status(409).json({message:'معرّف القراءة مستخدم لقراءة مختلفة'})
    }
    throw error
  }
  res.status(201).json(outcome.reading)
})
app.get('/api/recommendations', (req, res) => {
  const business = businessFor(req.user.id)
  if (!business) return res.json([])
  const simulationFlag = req.query.source === 'simulation' ? 1 : req.query.source === 'active' ? activeDataSimulationFlag(business.id) : 0
  res.json(db.prepare(`SELECT r.id,r.alert_id,r.description,r.suggested_action,r.estimated_savings,r.priority,
      a.alert_type,a.severity,a.status AS alert_status,a.created_at,a.simulation_flag,e.name AS equipment_name
    FROM recommendations r JOIN alerts a ON a.id=r.alert_id LEFT JOIN equipment e ON e.id=a.equipment_id
    WHERE a.business_id=? AND a.status!='resolved' AND COALESCE(a.simulation_flag,0)=? ORDER BY a.created_at DESC`).all(business.id,simulationFlag))
})
app.get('/api/devices', (req, res) => {
  evaluateOfflineDevices()
  const business = businessFor(req.user.id)
  if (!business) return res.json([])
  res.json(db.prepare(`SELECT d.id,d.equipment_id,e.name AS equipment_name,d.name,d.token_prefix,d.last_seen_at,d.firmware_version,d.signal_rssi,d.last_error,d.last_error_at,d.created_at
    FROM devices d JOIN equipment e ON e.id=d.equipment_id WHERE d.business_id=? ORDER BY d.created_at DESC`).all(business.id))
})
app.get('/api/devices/:id/events', (req, res) => {
  const deviceId = Number(req.params.id)
  const business = businessFor(req.user.id)
  const device = Number.isInteger(deviceId) && business && db.prepare('SELECT id FROM devices WHERE id=? AND business_id=?').get(deviceId,business.id)
  if (!device) return res.status(404).json({message:'الجهاز غير موجود'})
  const {limit,offset}=paginationFor(req,50)
  res.json(db.prepare(`SELECT id,device_id,reading_id,firmware_version,signal_rssi,error_category,received_at
    FROM device_events WHERE device_id=? ORDER BY received_at DESC,id DESC LIMIT ? OFFSET ?`).all(deviceId,limit,offset))
})
app.get('/api/notifications', (req, res) => {
  const business = businessFor(req.user.id)
  const {limit,offset}=paginationFor(req,50)
  const rows = req.user.role === 'admin'
    ? db.prepare('SELECT id,business_id,user_id,event_type,title,message,payload,read_at,created_at FROM notifications WHERE business_id=? OR business_id IS NULL ORDER BY created_at DESC LIMIT ? OFFSET ?').all(business?.id || -1,limit,offset)
    : db.prepare('SELECT id,business_id,user_id,event_type,title,message,payload,read_at,created_at FROM notifications WHERE business_id=? ORDER BY created_at DESC LIMIT ? OFFSET ?').all(business?.id || -1,limit,offset)
  res.json(rows)
})
app.patch('/api/notifications/:id/read', (req, res) => {
  const notificationId = Number(req.params.id)
  if (!Number.isInteger(notificationId) || notificationId <= 0) return res.status(400).json({ message: 'معرّف الإشعار غير صالح' })
  const business = businessFor(req.user.id)
  const row = db.prepare('SELECT id,business_id,user_id FROM notifications WHERE id=?').get(notificationId)
  if (!row || (row.business_id !== business?.id && !(req.user.role === 'admin' && row.business_id === null))) {
    return res.status(404).json({ message: 'الإشعار غير موجود' })
  }
  const now = new Date().toISOString()
  db.prepare('UPDATE notifications SET read_at=? WHERE id=?').run(now, notificationId)
  res.json(db.prepare('SELECT id,business_id,user_id,event_type,title,message,payload,read_at,created_at FROM notifications WHERE id=?').get(notificationId))
})
app.post('/api/devices', (req, res) => {
  const business = businessFor(req.user.id)
  const input = req.body && typeof req.body === 'object' ? req.body : {}
  const equipmentId = Number(input.equipment_id)
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const eq = business && Number.isInteger(equipmentId) ? db.prepare('SELECT id,name FROM equipment WHERE id=? AND business_id=?').get(equipmentId, business.id) : null
  if (!business || !eq || !name || name.length > 100) return res.status(400).json({ message: 'بيانات الجهاز غير صالحة' })
  const rawToken = `wf_${randomBytes(24).toString('hex')}`
  const now = new Date().toISOString()
  const result = db.prepare('INSERT INTO devices (business_id,equipment_id,name,token_hash,token_prefix,created_at) VALUES (?,?,?,?,?,?)')
    .run(business.id, eq.id, name, hashDeviceToken(rawToken), rawToken.slice(0, 10), now)
  const created = db.prepare(`SELECT d.id,d.equipment_id,e.name AS equipment_name,d.name,d.token_prefix,d.last_seen_at,d.firmware_version,d.signal_rssi,d.last_error,d.last_error_at,d.created_at
    FROM devices d JOIN equipment e ON e.id=d.equipment_id WHERE d.id=?`).get(result.lastInsertRowid)
  res.status(201).json({ ...created, token: rawToken })
})
app.post('/api/devices/:id/rotate-token', (req, res) => {
  const deviceId = Number(req.params.id)
  if (!Number.isInteger(deviceId) || deviceId <= 0) return res.status(400).json({ message: 'معرّف الجهاز غير صالح' })
  const business = businessFor(req.user.id)
  const device = business && db.prepare('SELECT id FROM devices WHERE id=? AND business_id=?').get(deviceId, business.id)
  if (!device) return res.status(404).json({ message: 'الجهاز غير موجود' })
  const rawToken = `wf_${randomBytes(24).toString('hex')}`
  const rotate = db.transaction(() => {
    db.prepare('UPDATE devices SET token_hash=?,token_prefix=? WHERE id=? AND business_id=?')
      .run(hashDeviceToken(rawToken), rawToken.slice(0, 10), deviceId, business.id)
    db.prepare('INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?)')
      .run(req.user.id, 'device_token_rotated', 'device', String(deviceId), JSON.stringify({ token_prefix: rawToken.slice(0, 10) }), new Date().toISOString())
    return db.prepare(`SELECT d.id,d.equipment_id,e.name AS equipment_name,d.name,d.token_prefix,d.last_seen_at,d.firmware_version,d.signal_rssi,d.last_error,d.last_error_at,d.created_at
      FROM devices d JOIN equipment e ON e.id=d.equipment_id WHERE d.id=? AND d.business_id=?`).get(deviceId, business.id)
  })
  res.json({ ...rotate(), token: rawToken })
})
app.delete('/api/devices/:id', (req, res) => {
  const deviceId = Number(req.params.id)
  if (!Number.isInteger(deviceId) || deviceId <= 0) return res.status(400).json({ message: 'معرّف الجهاز غير صالح' })
  const business = businessFor(req.user.id)
  if (!business) return res.status(404).json({ message: 'الجهاز غير موجود' })
  const deleteDevice = db.transaction(() => {
    db.prepare('DELETE FROM device_events WHERE device_id=? AND EXISTS (SELECT 1 FROM devices WHERE id=? AND business_id=?)').run(deviceId,deviceId,business.id)
    return db.prepare('DELETE FROM devices WHERE id=? AND business_id=?').run(deviceId,business.id)
  })
  const deleted = deleteDevice()
  if (!deleted.changes) return res.status(404).json({ message: 'الجهاز غير موجود' })
  res.status(204).end()
})

app.get('/api/services/profile', (req,res) => {
  if (req.user.role!=='worker') return res.status(403).json({message:'هذه الصفحة مخصصة لحسابات المهنيين'})
  res.json(technicianSummary(req.user.id))
})
app.put('/api/services/profile', (req,res) => {
  if (req.user.role!=='worker') return res.status(403).json({message:'هذه الصفحة مخصصة لحسابات المهنيين'})
  const input=req.body && typeof req.body==='object'?req.body:{}
  const specialties=Array.isArray(input.specialties)?[...new Set(input.specialties)]:[]
  if (typeof input.display_name!=='string' || !input.display_name.trim() || input.display_name.trim().length>100 || typeof input.phone!=='string' || !/^[+0-9()\s-]{8,20}$/.test(input.phone.trim()) || typeof input.city!=='string' || !input.city.trim() || input.city.trim().length>100 || !specialties.length || specialties.some(item=>!['plumber','electrician'].includes(item)) || typeof (input.bio||'')!=='string' || (input.bio||'').length>400) return res.status(400).json({message:'تحقق من بيانات الملف المهني'})
  const now=new Date().toISOString()
  db.prepare(`INSERT INTO technician_profiles (user_id,display_name,phone,city,specialties,bio,created_at) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,phone=excluded.phone,city=excluded.city,specialties=excluded.specialties,bio=excluded.bio`).run(req.user.id,input.display_name.trim(),input.phone.trim(),input.city.trim(),JSON.stringify(specialties),input.bio||'',now)
  res.json(technicianSummary(req.user.id))
})
app.get('/api/services/workers', (req,res) => {
  if (!['admin','owner'].includes(req.user.role)) return res.status(403).json({message:'دليل المهنيين مخصص للعملاء'})
  res.json(listDirectoryWorkers(req.user.role === 'owner' ? req.user.id : null))
})
app.get('/api/services/blocks', (req,res) => {
  if (req.user.role !== 'owner') return res.status(403).json({message:'إدارة الحظر متاحة لحسابات العملاء فقط'})
  res.json(db.prepare(`SELECT b.blocked_user_id AS user_id,b.reason,b.created_at,p.display_name,p.city
    FROM user_blocks b JOIN technician_profiles p ON p.user_id=b.blocked_user_id
    WHERE b.blocker_user_id=? ORDER BY b.created_at DESC`).all(req.user.id))
})
app.post('/api/services/workers/:id/block', (req,res) => {
  if (req.user.role !== 'owner') return res.status(403).json({message:'حظر المهنيين متاح لحسابات العملاء فقط'})
  const workerId=Number(req.params.id)
  const profile=Number.isInteger(workerId) && db.prepare("SELECT user_id FROM technician_profiles WHERE user_id=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND role='worker')").get(workerId,workerId)
  const reason=typeof req.body?.reason==='string'?req.body.reason.trim():''
  if (!profile || workerId===req.user.id || reason.length>240) return res.status(400).json({message:'بيانات الحظر غير صالحة'})
  try {
    db.prepare('INSERT INTO user_blocks (blocker_user_id,blocked_user_id,reason,created_at) VALUES (?,?,?,?)').run(req.user.id,workerId,reason,new Date().toISOString())
  } catch(error) {
    if (String(error).includes('UNIQUE')) return res.status(409).json({message:'هذا المهني محظور بالفعل'})
    throw error
  }
  res.status(201).json({blocked_user_id:workerId})
})
app.delete('/api/services/workers/:id/block', (req,res) => {
  if (req.user.role !== 'owner') return res.status(403).json({message:'إدارة الحظر متاحة لحسابات العملاء فقط'})
  const workerId=Number(req.params.id)
  const deleted=db.prepare('DELETE FROM user_blocks WHERE blocker_user_id=? AND blocked_user_id=?').run(req.user.id,workerId)
  if (!deleted.changes) return res.status(404).json({message:'المهني غير موجود في قائمة الحظر'})
  res.status(204).end()
})
app.get('/api/services/admin/workers', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({message:'مراجعة ملفات المهنيين مخصصة للإدارة'})
  res.json(db.prepare(`SELECT p.user_id,p.display_name,p.phone,p.city,p.specialties,p.bio,p.verification_status,p.verified_at,u.name AS account_name,u.email,
    COALESCE(AVG(CASE WHEN v.moderation_status='visible' THEN v.rating END),0) AS average_rating,
    COALESCE(SUM(CASE WHEN v.moderation_status='visible' THEN 1 ELSE 0 END),0) AS review_count
    FROM technician_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN service_reviews v ON v.technician_user_id=p.user_id
    GROUP BY p.user_id ORDER BY CASE p.verification_status WHEN 'unverified' THEN 0 ELSE 1 END,p.created_at DESC`).all().map(profile=>({...profile,specialties:JSON.parse(profile.specialties)})))
})
app.patch('/api/services/admin/workers/:id/verification', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({message:'مراجعة ملفات المهنيين مخصصة للإدارة'})
  const status=req.body?.status
  if (!['verified','unverified'].includes(status)) return res.status(400).json({message:'حالة التحقق غير صالحة'})
  const profile=db.prepare('SELECT user_id FROM technician_profiles WHERE user_id=?').get(req.params.id)
  if (!profile) return res.status(404).json({message:'الملف المهني غير موجود'})
  const now=status==='verified'?new Date().toISOString():null
  const update=db.transaction(()=>{
    db.prepare('UPDATE technician_profiles SET verification_status=?,verified_at=?,verified_by=? WHERE user_id=?').run(status,now,status==='verified'?req.user.id:null,profile.user_id)
    db.prepare('INSERT INTO technician_verification_events (technician_user_id,admin_user_id,status,created_at) VALUES (?,?,?,?)').run(profile.user_id,req.user.id,status,new Date().toISOString())
    db.prepare('INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?)').run(req.user.id,'worker_verification_changed','technician_profile',String(profile.user_id),JSON.stringify({ status }),new Date().toISOString())
  })
  update()
  res.json(technicianSummary(profile.user_id))
})
app.get('/api/services/requests', (req,res) => {
  expireServiceRequests()
  if (!['admin','owner','worker'].includes(req.user.role)) return res.status(403).json({message:'صلاحية الحساب غير كافية'})
  const technician=req.user.role==='worker'?db.prepare('SELECT id FROM technician_profiles WHERE user_id=?').get(req.user.id):null
  if (req.user.role==='worker' && !technician) return res.status(403).json({message:'أنشئ ملفك المهني أولاً'})
  let rows
  if (req.user.role === 'admin') {
    rows=db.prepare(`SELECT r.id,r.category,r.description,r.city,r.address,r.phone,r.urgency,r.status,
      r.selected_technician_id,r.assigned_technician_id,r.response_deadline,r.completion_proof,r.dispute_reason,
      r.cancelled_at,r.worker_confirmed_at,r.client_confirmed_at,r.created_at,r.updated_at,
      b.business_name AS requester_name,t.display_name AS technician_name,t.phone AS technician_phone
      FROM service_requests r JOIN businesses b ON b.user_id=r.requester_user_id
      LEFT JOIN technician_profiles t ON t.user_id=r.assigned_technician_id
      WHERE r.status='disputed' ORDER BY r.updated_at DESC`).all()
  } else if (technician) {
    rows=db.prepare(`SELECT r.id,r.category,r.description,r.city,r.urgency,r.status,
      r.selected_technician_id,r.assigned_technician_id,r.response_deadline,r.completion_proof,r.dispute_reason,
      r.worker_confirmed_at,r.client_confirmed_at,r.created_at,r.updated_at,b.business_name AS requester_name,t.display_name AS technician_name,
      r.address,r.phone
      FROM service_requests r JOIN businesses b ON b.user_id=r.requester_user_id
      LEFT JOIN technician_profiles t ON t.user_id=COALESCE(r.assigned_technician_id,r.selected_technician_id)
      WHERE (r.status='pending' AND r.selected_technician_id=?) OR (r.status IN ('assigned','completed','disputed') AND r.assigned_technician_id=?)
      ORDER BY CASE r.urgency WHEN 'urgent' THEN 0 ELSE 1 END,r.created_at DESC`).all(req.user.id,req.user.id)
    rows=rows.map(row=>row.assigned_technician_id===req.user.id
      ?{...row,contact_shared:true}
      :{...row,address:null,phone:null,contact_shared:false})
  } else rows=db.prepare(`SELECT r.id,r.category,r.description,r.city,r.address,r.phone,
    r.urgency,r.status,r.selected_technician_id,r.assigned_technician_id,r.response_deadline,
    r.completion_proof,r.dispute_reason,r.cancelled_at,r.worker_confirmed_at,r.client_confirmed_at,
    r.created_at,r.updated_at,b.business_name AS requester_name,t.display_name AS technician_name,
    CASE WHEN r.assigned_technician_id IS NOT NULL THEN t.phone ELSE NULL END AS technician_phone,
    COALESCE(p.average_rating,0) AS technician_rating,COALESCE(p.review_count,0) AS technician_review_count,
    v.id AS client_review_id,v.rating AS client_rating,v.comment AS client_review
    FROM service_requests r JOIN businesses b ON b.user_id=r.requester_user_id
    LEFT JOIN technician_profiles t ON t.user_id=COALESCE(r.assigned_technician_id,r.selected_technician_id)
    LEFT JOIN (SELECT technician_user_id,AVG(rating) AS average_rating,COUNT(*) AS review_count FROM service_reviews WHERE moderation_status='visible' GROUP BY technician_user_id) p ON p.technician_user_id=t.user_id
    LEFT JOIN service_reviews v ON v.service_request_id=r.id AND v.moderation_status='visible'
    WHERE r.requester_user_id=? ORDER BY r.created_at DESC`).all(req.user.id)
  const {limit,offset}=paginationFor(req,100)
  res.json(rows.slice(offset,offset+limit))
})
app.post('/api/services/requests', (req,res) => {
  if (!['admin','owner'].includes(req.user.role)) return res.status(403).json({message:'إنشاء الطلب متاح لحسابات العملاء فقط'})
  const input=req.body && typeof req.body==='object'?req.body:{}
  const business=businessFor(req.user.id)
  const selectedId=Number(input.technician_id)
  const selected=db.prepare("SELECT p.user_id,p.city,p.specialties FROM technician_profiles p JOIN users u ON u.id=p.user_id AND u.role='worker' WHERE p.user_id=? AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_user_id=? AND b.blocked_user_id=p.user_id)").get(selectedId,req.user.id)
  if (!business || !['plumber','electrician'].includes(input.category) || !selected || !JSON.parse(selected.specialties).includes(input.category) || selected.city.trim().toLocaleLowerCase()!==String(input.city||'').trim().toLocaleLowerCase() || typeof input.description!=='string' || input.description.trim().length<10 || input.description.length>1200 || typeof input.city!=='string' || !input.city.trim() || input.city.length>100 || typeof input.address!=='string' || !input.address.trim() || input.address.length>240 || typeof input.phone!=='string' || !/^[+0-9()\s-]{8,20}$/.test(input.phone.trim()) || !['standard','urgent'].includes(input.urgency)) return res.status(400).json({message:'تحقق من بيانات طلب الخدمة واختيار المهني المناسب'})
  const now=new Date().toISOString()
  const deadlineMs = input.urgency === 'urgent' ? 2 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000
  const responseDeadline = new Date(Date.now() + deadlineMs).toISOString()
  const result=db.prepare('INSERT INTO service_requests (requester_user_id,category,description,city,address,phone,urgency,status,selected_technician_id,response_deadline,created_at,updated_at) VALUES (?,?,?,?,?,?,?,\'pending\',?,?,?,?)').run(req.user.id,input.category,input.description.trim(),input.city.trim(),input.address.trim(),input.phone.trim(),input.urgency,selectedId,responseDeadline,now,now)
  notifyEvent({ userId: selectedId, eventType: 'service_request_created', title: 'طلب خدمة جديد', message: 'وصلت إليك طلب خدمة جديد في تخصصك ومدينتك.', payload: { request_id: result.lastInsertRowid }, respectBusinessSetting: false })
  res.status(201).json(db.prepare(`SELECT id,category,description,city,address,phone,urgency,status,
    selected_technician_id,assigned_technician_id,response_deadline,created_at,updated_at
    FROM service_requests WHERE id=?`).get(result.lastInsertRowid))
})
app.patch('/api/services/requests/:id', (req,res) => {
  expireServiceRequests()
  const request=db.prepare('SELECT * FROM service_requests WHERE id=?').get(req.params.id)
  if (!request) return res.status(404).json({message:'طلب الخدمة غير موجود'})
  const input=req.body && typeof req.body === 'object' ? req.body : {}
  const technician=req.user.role==='worker'?db.prepare('SELECT id FROM technician_profiles WHERE user_id=?').get(req.user.id):null
  const now=new Date().toISOString()

  let nextStatus=request.status
  let selectedTo=request.selected_technician_id
  let assignedTo=request.assigned_technician_id
  let completionProof=request.completion_proof
  let disputeReason=request.dispute_reason
  let cancelledAt=request.cancelled_at
  const confirmCompletion = request.requester_user_id===req.user.id && input.action==='confirm_completion' && request.status==='completed' && !request.client_confirmed_at

  if (technician && input.action==='accept' && request.status==='pending' && request.selected_technician_id===req.user.id) {
    if (request.response_deadline && new Date(request.response_deadline).getTime() <= Date.now()) {
      return res.status(409).json({message:'انتهت مهلة رد المهني لهذا الطلب'})
    }
    const profile=db.prepare('SELECT city,specialties FROM technician_profiles WHERE user_id=?').get(req.user.id)
    if (!JSON.parse(profile.specialties).includes(request.category)) return res.status(403).json({message:'هذه المهمة خارج تخصصك'})
    nextStatus='assigned'; assignedTo=req.user.id
  }
  else if (technician && input.action==='decline' && request.status==='pending' && request.selected_technician_id===req.user.id) {
    nextStatus='open'; selectedTo=null; assignedTo=null
  }
  else if (technician && input.action==='complete' && request.status==='assigned' && request.assigned_technician_id===req.user.id) {
    const proof=typeof input.completion_proof==='string'?input.completion_proof.trim():''
    if (proof.length<10 || proof.length>1000) return res.status(400).json({message:'أدخل إثباتاً واضحاً لإنجاز الخدمة (10 أحرف على الأقل)'})
    nextStatus='completed'; completionProof=proof
  }
  else if (request.requester_user_id===req.user.id && input.action==='cancel' && ['open','pending','assigned'].includes(request.status)) {
    if (request.status==='assigned') nextStatus='disputed'
    else nextStatus='cancelled'
    disputeReason=request.status==='assigned'?'إلغاء طلب مقبول بواسطة العميل':''
    cancelledAt=now
  }
  else if (confirmCompletion) {
    // The worker's completion action is the first confirmation; the requester records the second.
  }
  else if (['owner','admin'].includes(req.user.role) && request.requester_user_id===req.user.id && input.action==='dispute') {
    const reason=typeof input.dispute_reason==='string'?input.dispute_reason.trim():''
    if (reason.length<10 || reason.length>1000) return res.status(400).json({message:'اكتب سبب النزاع بوضوح (10 أحرف على الأقل)'})
    nextStatus='disputed'; disputeReason=reason
  }
  else if (req.user.role==='worker' && input.action==='dispute' && request.assigned_technician_id===req.user.id) {
    const reason=typeof input.dispute_reason==='string'?input.dispute_reason.trim():''
    if (reason.length<10 || reason.length>1000) return res.status(400).json({message:'اكتب سبب النزاع بوضوح (10 أحرف على الأقل)'})
    nextStatus='disputed'; disputeReason=reason
  }
  else if (req.user.role==='admin' && input.action==='close_dispute' && request.status==='disputed') {
    nextStatus=typeof input.resolution==='string' && input.resolution==='cancelled'?'cancelled':'completed'
    cancelledAt=nextStatus==='cancelled'?now:null
  }
  else if (request.requester_user_id===req.user.id && input.action==='choose_worker' && request.status==='open' && Number.isInteger(Number(input.technician_id))) {
    const selected=db.prepare("SELECT p.user_id,p.city,p.specialties FROM technician_profiles p JOIN users u ON u.id=p.user_id AND u.role='worker' WHERE p.user_id=? AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_user_id=? AND b.blocked_user_id=p.user_id)").get(Number(input.technician_id),req.user.id)
    if (!selected || selected.city.trim().toLocaleLowerCase()!==request.city.trim().toLocaleLowerCase() || !JSON.parse(selected.specialties).includes(request.category)) return res.status(400).json({message:'المهني المختار لا يطابق نوع الخدمة والمدينة'})
    const deadlineMs=request.urgency==='urgent'?2*60*60*1000:24*60*60*1000
    const deadline=new Date(Date.now()+deadlineMs).toISOString()
    db.transaction(() => {
      db.prepare("UPDATE service_requests SET status='pending',selected_technician_id=?,assigned_technician_id=NULL,response_deadline=?,updated_at=? WHERE id=? AND status='open'").run(selected.user_id,deadline,now,request.id)
      db.prepare('INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?)').run(req.user.id,'service_request_worker_changed','service_request',String(request.id),JSON.stringify({ technician_id:selected.user_id }),now)
    })()
    notifyEvent({ userId:selected.user_id,eventType:'service_request_created',title:'طلب خدمة جديد',message:'تمت إعادة توجيه طلب خدمة إليك.',payload:{request_id:request.id},respectBusinessSetting:false })
    return res.json(db.prepare(`SELECT r.id,r.category,r.description,r.city,r.address,r.phone,r.urgency,r.status,
      r.selected_technician_id,r.assigned_technician_id,r.response_deadline,r.completion_proof,r.dispute_reason,r.cancelled_at,r.worker_confirmed_at,r.client_confirmed_at,
      r.created_at,r.updated_at,t.display_name AS technician_name
      FROM service_requests r LEFT JOIN technician_profiles t ON t.user_id=r.selected_technician_id WHERE r.id=?`).get(request.id))
  }
  else return res.status(403).json({message:'لا يمكن تنفيذ هذا الإجراء على الطلب'})

  db.transaction(() => {
    db.prepare("UPDATE service_requests SET status=?,selected_technician_id=?,assigned_technician_id=?,completion_proof=?,dispute_reason=?,cancelled_at=?,worker_confirmed_at=CASE WHEN ? THEN COALESCE(worker_confirmed_at,?) ELSE worker_confirmed_at END,client_confirmed_at=CASE WHEN ? THEN COALESCE(client_confirmed_at,?) ELSE client_confirmed_at END,updated_at=? WHERE id=?")
      .run(nextStatus,selectedTo,assignedTo,completionProof,disputeReason,cancelledAt,input.action==='complete'?1:0,now,confirmCompletion?1:0,now,now,request.id)
    db.prepare('INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?)')
      .run(req.user.id,`service_request_${input.action}`,'service_request',String(request.id),JSON.stringify({ from:request.status,to:nextStatus }),now)
  })()

  if (nextStatus==='assigned') notifyEvent({ userId:request.requester_user_id,eventType:'service_request_assigned',title:'تم قبول طلبك',message:'قبل المهني طلب الخدمة.',payload:{request_id:request.id},respectBusinessSetting:false })
  if (nextStatus==='open') notifyEvent({ userId:request.requester_user_id,eventType:'service_request_declined',title:'تم رفض الطلب من المهني',message:'يمكنك اختيار مهني آخر.',payload:{request_id:request.id},respectBusinessSetting:false })
  if (nextStatus==='completed') notifyEvent({ userId:request.requester_user_id,eventType:'service_request_completed',title:'تم إكمال الخدمة',message:'سجّل المهني إثبات الإنجاز ويمكنك تقييمه.',payload:{request_id:request.id},respectBusinessSetting:false })
  if (nextStatus==='disputed') notifyEvent({ userId:request.requester_user_id,eventType:'service_request_disputed',title:'تم فتح نزاع',message:'تم رفع الطلب للمراجعة الإدارية.',payload:{request_id:request.id},respectBusinessSetting:false })
  if (confirmCompletion && request.assigned_technician_id) notifyEvent({ userId:request.assigned_technician_id,eventType:'service_request_client_confirmed',title:'أكد العميل إنجاز الخدمة',message:'أكد العميل اكتمال الخدمة المسجلة لهذا الطلب.',payload:{request_id:request.id},respectBusinessSetting:false })

  const response = db.prepare(`SELECT r.id,r.category,r.description,r.city,r.address,r.phone,
    r.urgency,r.status,r.selected_technician_id,r.assigned_technician_id,r.response_deadline,
    r.completion_proof,r.dispute_reason,r.cancelled_at,r.worker_confirmed_at,r.client_confirmed_at,r.created_at,r.updated_at,
    t.display_name AS technician_name
    FROM service_requests r LEFT JOIN technician_profiles t ON t.user_id=COALESCE(r.assigned_technician_id,r.selected_technician_id)
    WHERE r.id=?`).get(request.id)
  if (req.user.role === 'worker' && response.assigned_technician_id !== req.user.id) { response.address = null; response.phone = null }
  res.json(response)
})

app.post('/api/services/requests/:id/review', (req,res) => {
  if (!['admin','owner'].includes(req.user.role)) return res.status(403).json({message:'إضافة التقييم متاحة للعملاء فقط'})
  const request=db.prepare('SELECT * FROM service_requests WHERE id=? AND requester_user_id=?').get(req.params.id,req.user.id)
  const rating=Number(req.body?.rating),comment=typeof req.body?.comment==='string'?req.body.comment.trim():''
  if (!request || request.status!=='completed' || !request.assigned_technician_id) return res.status(400).json({message:'يمكن تقييم المهني بعد إكمال الخدمة فقط'})
  if (!Number.isInteger(rating) || rating<1 || rating>5 || comment.length>1000) return res.status(400).json({message:'أدخل تقييماً من نجمة إلى خمس نجوم'})
  try {
    const created=db.prepare('INSERT INTO service_reviews (service_request_id,reviewer_user_id,technician_user_id,rating,comment,created_at) VALUES (?,?,?,?,?,?)').run(request.id,req.user.id,request.assigned_technician_id,rating,comment,new Date().toISOString())
    res.status(201).json(db.prepare('SELECT id,rating,comment,created_at FROM service_reviews WHERE id=?').get(created.lastInsertRowid))
  } catch(error) {
    if (String(error).includes('UNIQUE')) return res.status(409).json({message:'تم تقييم هذه الخدمة بالفعل'})
    throw error
  }
})
app.post('/api/services/reviews/:id/report', (req,res) => {
  const reviewId=Number(req.params.id)
  const reason=typeof req.body?.reason==='string'?req.body.reason.trim():''
  const review=Number.isInteger(reviewId) && db.prepare('SELECT id,reviewer_user_id,technician_user_id FROM service_reviews WHERE id=? AND moderation_status=\'visible\'').get(reviewId)
  if (!review || !['owner','worker'].includes(req.user.role) || (req.user.role==='worker' && req.user.id!==review.technician_user_id) || reason.length<10 || reason.length>1000) return res.status(400).json({message:'تحقق من صلاحيتك وسبب البلاغ (10 أحرف على الأقل)'})
  try {
    const result=db.prepare("INSERT INTO service_review_reports (review_id,reporter_user_id,reason,status,created_at) VALUES (?,?,?,'open',?)").run(reviewId,req.user.id,reason,new Date().toISOString())
    res.status(201).json({id:result.lastInsertRowid,review_id:reviewId,status:'open'})
  } catch(error) {
    if (String(error).includes('UNIQUE')) return res.status(409).json({message:'سبق إرسال بلاغ عن هذا التقييم'})
    throw error
  }
})
app.get('/api/services/admin/review-reports', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({message:'مراجعة البلاغات مخصصة للإدارة'})
  const {limit,offset}=paginationFor(req,100)
  res.json(db.prepare(`SELECT rr.id,rr.review_id,rr.reporter_user_id,rr.reason,rr.status,rr.created_at,
    v.rating,v.comment,v.moderation_status,u.name AS reporter_name,t.display_name AS technician_name
    FROM service_review_reports rr JOIN service_reviews v ON v.id=rr.review_id
    JOIN users u ON u.id=rr.reporter_user_id LEFT JOIN technician_profiles t ON t.user_id=v.technician_user_id
    WHERE rr.status='open' ORDER BY rr.created_at DESC LIMIT ? OFFSET ?`).all(limit,offset))
})
app.patch('/api/services/admin/review-reports/:id', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({message:'مراجعة البلاغات مخصصة للإدارة'})
  const reportId=Number(req.params.id)
  const status=req.body?.status
  if (!Number.isInteger(reportId) || !['dismissed','hidden'].includes(status)) return res.status(400).json({message:'حالة البلاغ غير صالحة'})
  const reviewReport=db.prepare('SELECT id,review_id FROM service_review_reports WHERE id=? AND status=\'open\'').get(reportId)
  if (!reviewReport) return res.status(404).json({message:'البلاغ غير موجود أو تمت مراجعته'})
  const reviewModeration=db.transaction(() => {
    const now=new Date().toISOString()
    db.prepare('UPDATE service_review_reports SET status=? WHERE id=?').run(status,reportId)
    if (status==='hidden') db.prepare("UPDATE service_reviews SET moderation_status='hidden',moderation_reason=? WHERE id=?").run('أخفي بعد مراجعة بلاغ إساءة استخدام.',reviewReport.review_id)
    db.prepare('INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?)')
      .run(req.user.id,'service_review_moderated','service_review',String(reviewReport.review_id),JSON.stringify({report_id:reportId,status}),now)
    return db.prepare('SELECT id,review_id,status FROM service_review_reports WHERE id=?').get(reportId)
  })
  res.json(reviewModeration())
})

app.get('/api/hardware-orders', (req, res) => {
  if (!['admin', 'owner'].includes(req.user.role)) return res.status(403).json({ message: 'هذه الخدمة مخصصة لحسابات العملاء والإدارة' })
  const {limit,offset}=paginationFor(req,50)
  const orderFields = 'id,contact_name,business_name,business_type,city,address,phone,email,resource_scope,unit_count,notes,status,created_at,updated_at'
  const rows = req.user.role === 'admin'
    ? db.prepare(`SELECT ${orderFields} FROM hardware_orders ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(limit,offset)
    : db.prepare(`SELECT ${orderFields} FROM hardware_orders WHERE user_id=? OR (user_id IS NULL AND email!='' AND LOWER(email)=LOWER(?)) ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(req.user.id, req.user.email || '',limit,offset)
  res.json(rows)
})
app.patch('/api/hardware-orders/:id', (req, res) => {
  const orderId = Number(req.params.id)
  if (!Number.isInteger(orderId) || orderId <= 0) return res.status(400).json({ message: 'معرّف الطلب غير صالح' })
  const order = db.prepare('SELECT * FROM hardware_orders WHERE id=?').get(orderId)
  if (!order) return res.status(404).json({ message: 'طلب تركيب الأجهزة غير موجود' })
  const nextStatus = req.body?.status
  const previousStatus = order.status
  const ownsByEmail = order.user_id === null && order.email && order.email.toLowerCase() === String(req.user.email || '').toLowerCase()
  if (req.user.role === 'admin') {
    if (!['pending', 'scheduled', 'installed', 'cancelled'].includes(nextStatus)) return res.status(400).json({ message: 'حالة الطلب غير صالحة' })
  } else if (req.user.role === 'owner' && (order.user_id === req.user.id || ownsByEmail)) {
    if (nextStatus !== 'cancelled' || order.status !== 'pending') return res.status(403).json({ message: 'يمكن إلغاء الطلبات قيد الانتظار فقط' })
  } else return res.status(403).json({ message: 'لا تملك صلاحية تعديل هذا الطلب' })
  const updateOrder = db.transaction(() => {
    const now = new Date().toISOString()
    db.prepare('UPDATE hardware_orders SET status=?,updated_at=? WHERE id=?').run(nextStatus, now, order.id)
    if (req.user.role === 'admin') {
      db.prepare('INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?)')
        .run(req.user.id, 'hardware_order_status_changed', 'hardware_order', String(order.id), JSON.stringify({ from: previousStatus, to: nextStatus }), now)
    }
    return db.prepare(`SELECT id,contact_name,business_name,business_type,city,address,phone,email,resource_scope,unit_count,notes,status,created_at,updated_at
      FROM hardware_orders WHERE id=?`).get(order.id)
  })
  res.json(updateOrder())
})

app.use('/api', (req,res) => res.status(404).json({message:'مسار API غير موجود'}))
app.use((error,req,res,next) => {
  if (res.headersSent) return next(error)
  if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({message:'صيغة بيانات الطلب غير صالحة'})
  console.error('API request failed:', error)
  res.status(500).json({message:'حدث خطأ غير متوقع. حاول مرة أخرى.'})
})

const port=process.env.PORT||3001
app.listen(port,()=>console.log(`DLWW simulation API listening on http://localhost:${port}`))

const expireServiceRequests = () => {
  const now = new Date().toISOString()
  const expired = db.prepare("SELECT * FROM service_requests WHERE status='pending' AND response_deadline IS NOT NULL AND response_deadline<=?").all(now)
  for (const request of expired) {
    db.transaction(() => {
      db.prepare("UPDATE service_requests SET status='open', selected_technician_id=NULL, assigned_technician_id=NULL, response_deadline=NULL, updated_at=? WHERE id=?")
        .run(now, request.id)
      db.prepare('INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?)')
        .run(null,'service_request_response_expired','service_request',String(request.id),JSON.stringify({ previous_technician_id: request.selected_technician_id }),now)
    })()
    notifyEvent({ userId: request.requester_user_id, eventType: 'service_request_expired', title: 'انتهت مهلة رد المهني', message: 'يمكنك اختيار مهني آخر لهذا الطلب.', payload: { request_id: request.id }, respectBusinessSetting: false })
  }
  return expired.length
}
setInterval(expireServiceRequests, 60 * 1000)

const paginationFor = (req, defaultLimit = 100) => {
  const limitRaw = Number(req.query.limit ?? defaultLimit)
  const offsetRaw = Number(req.query.offset ?? 0)
  const limit = Number.isInteger(limitRaw) ? Math.min(Math.max(limitRaw, 1), 500) : defaultLimit
  const offset = Number.isInteger(offsetRaw) ? Math.max(offsetRaw, 0) : 0
  return { limit, offset }
}

