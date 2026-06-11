import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { URL } from 'node:url'

const PORT = Number(process.env.PORT || 3000)
const masterDataFile = new URL('./data/masterData.json', import.meta.url)

const ok = data => ({ code: 200, message: 'success', data })
const fail = (message, code = 400, data = null) => ({ code, message, data })

const masterDataMeta = {
  factories: { prefix: 'PLT', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  workshops: { prefix: 'WS', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  buildings: { prefix: 'BLD', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  equipment: { prefix: 'EQ', codeField: 'code', nameField: 'name', statusDefault: '运行' },
  machineModels: { prefix: 'MDL', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  operationRooms: { prefix: 'OPR', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  processes: { prefix: 'PROC', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  workSteps: { prefix: 'STEP', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  specialWorks: { prefix: 'SW', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  employees: { prefix: 'EMP', codeField: 'code', nameField: 'name', statusDefault: '在职' },
  thirdParties: { prefix: 'TP', codeField: 'code', nameField: 'name', statusDefault: '有效' },
  responsibilities: { prefix: 'DUTY', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  hazardousChemicals: { prefix: 'CHEM', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  emergencySupplies: { prefix: 'EMS', codeField: 'code', nameField: 'name', statusDefault: '正常' },
  spareParts: { prefix: 'SP', codeField: 'code', nameField: 'name', statusDefault: '正常' },
  productionMaterials: { prefix: 'MAT', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  products: { prefix: 'PRD', codeField: 'code', nameField: 'name', statusDefault: '启用' },
  riskKnowledge: { prefix: 'RK', codeField: 'code', nameField: 'name', statusDefault: '启用' },
}

const deleteGuards = {
  factories: [{ entity: 'workshops', field: 'factoryName', message: '请先删除该厂区下的车间档案' }],
  workshops: [{ entity: 'buildings', field: 'workshopName', message: '请先删除该车间下的工房档案' }],
  buildings: [
    { entity: 'equipment', field: 'buildingName', message: '该工房下存在设备档案，请先删除或迁移设备' },
    { entity: 'operationRooms', field: 'buildingName', message: '该工房下存在操作间档案，请先删除操作间' },
  ],
  machineModels: [
    { entity: 'equipment', field: 'modelName', message: '该机型已被设备档案引用，请先解除设备关联' },
    { entity: 'spareParts', field: 'modelNames', message: '该机型已被备品备件引用，请先解除备件关联' },
  ],
  employees: [{ entity: 'responsibilities', field: 'personName', message: '该人员已被职责管理引用，请先解除职责关联' }],
  hazardousChemicals: [
    { entity: 'processes', field: 'chemicalNames', message: '该危化品已被工艺档案引用，请先解除工艺关联' },
    { entity: 'productionMaterials', field: 'chemicalName', message: '该危化品已被生产物料引用，请先解除物料关联' },
    { entity: 'products', field: 'chemicalName', message: '该危化品已被产品档案引用，请先解除产品关联' },
  ],
  workSteps: [{ entity: 'processes', field: 'workSteps', message: '该作业步骤已被工艺档案引用，请先解除工艺步骤关联' }],
}

const dictionaries = [
  { id: 1, code: 'status', name: '状态', value: 'enabled', label: '启用' },
  { id: 2, code: 'status', name: '状态', value: 'disabled', label: '禁用' },
  { id: 3, code: 'riskLevel', name: '风险等级', value: 'major', label: '重大风险' },
  { id: 4, code: 'riskLevel', name: '风险等级', value: 'high', label: '较大风险' },
  { id: 5, code: 'riskLevel', name: '风险等级', value: 'normal', label: '一般风险' },
  { id: 6, code: 'riskLevel', name: '风险等级', value: 'low', label: '低风险' },
  { id: 7, code: 'alarmLevel', name: '报警等级', value: 'critical', label: '紧急' },
  { id: 8, code: 'alarmLevel', name: '报警等级', value: 'warning', label: '预警' },
]

const overview = {
  metrics: [
    { label: '重大风险源', value: 12, unit: '处', status: 'warning', icon: 'icon-park-outline:fire' },
    { label: '今日报警', value: 28, unit: '条', status: 'error', icon: 'icon-park-outline:alarm' },
    { label: '待处置隐患', value: 17, unit: '项', status: 'warning', icon: 'icon-park-outline:list-bottom' },
    { label: '特殊作业中', value: 6, unit: '票', status: 'info', icon: 'icon-park-outline:workbench' },
    { label: '设备在线率', value: 97.6, unit: '%', status: 'success', icon: 'icon-park-outline:heartbeat' },
    { label: '人员在岗', value: 486, unit: '人', status: 'success', icon: 'icon-park-outline:people' },
  ],
  alarmTrend: [
    { time: '08:00', alarms: 3, hazards: 1 },
    { time: '10:00', alarms: 8, hazards: 3 },
    { time: '12:00', alarms: 5, hazards: 2 },
    { time: '14:00', alarms: 9, hazards: 4 },
    { time: '16:00', alarms: 3, hazards: 1 },
  ],
  riskDistribution: [
    { level: '重大风险', count: 4, color: '#d03050' },
    { level: '较大风险', count: 8, color: '#f0a020' },
    { level: '一般风险', count: 21, color: '#2080f0' },
    { level: '低风险', count: 35, color: '#18a058' },
  ],
  activeAlarms: [
    { id: 'ALM20260601001', level: '紧急', source: '硝化车间反应釜 R-102', content: '温度超过一级阈值', time: '2026-06-01 09:18', owner: '中控班组' },
    { id: 'ALM20260601002', level: '预警', source: '甲类仓库气体探头 G-08', content: '可燃气体浓度升高', time: '2026-06-01 09:32', owner: '仓储班组' },
    { id: 'ALM20260601003', level: '预警', source: '污水站液位计 L-04', content: '液位接近上限', time: '2026-06-01 10:05', owner: '公用工程' },
  ],
  todoTasks: [
    { title: '隐患整改验收', module: '双重预防', count: 7 },
    { title: '维保任务确认', module: '设备健康', count: 5 },
    { title: '作业票审批', module: '特殊作业', count: 4 },
    { title: '报警处置复核', module: '在线监测', count: 3 },
  ],
}

const roles = [
  { id: 1, roleName: '系统管理员', roleCode: 'super' },
  { id: 2, roleName: '安全负责人', roleCode: 'safety_manager' },
  { id: 3, roleName: '班组长', roleCode: 'team_leader' },
]

const users = [
  { id: 1, userName: 'super', nickName: '系统管理员', role: 'super', status: 'enabled' },
  { id: 2, userName: 'safety', nickName: '安全负责人', role: 'safety_manager', status: 'enabled' },
]

async function readMasterData() {
  return JSON.parse(await readFile(masterDataFile, 'utf8'))
}

async function writeMasterData(data) {
  await writeFile(masterDataFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

function normalizeText(value) {
  if (Array.isArray(value))
    return value.join(' ')
  if (value === null || value === undefined)
    return ''
  return String(value)
}

function matchesReference(value, targetName) {
  if (Array.isArray(value))
    return value.includes(targetName)
  return normalizeText(value).split(/[、,，\s]+/).includes(targetName)
}

function nextCode(items, meta) {
  const max = items.reduce((current, item) => {
    const raw = String(item[meta.codeField] || '')
    const numberPart = Number(raw.match(/(\d+)$/)?.[1] || 0)
    return Math.max(current, numberPart)
  }, 0)
  return `${meta.prefix}-${String(max + 1).padStart(3, '0')}`
}

function listSummary(records) {
  const disabledStatuses = ['禁用', '离职', '失效', '报废', '停产']
  const warningStatuses = ['停机', '检修', '需补充', '已过期', '缺货']
  return records.reduce((summary, record) => {
    if (disabledStatuses.includes(record.status))
      summary.disabled += 1
    else if (warningStatuses.includes(record.status))
      summary.warning += 1
    else
      summary.enabled += 1
    return summary
  }, { enabled: 0, disabled: 0, warning: 0 })
}

function filterRecords(records, searchParams) {
  const keyword = (searchParams.get('keyword') || '').trim().toLowerCase()
  const ignored = new Set(['page', 'pageSize', 'keyword'])
  return records.filter((record) => {
    if (keyword) {
      const haystack = Object.values(record).map(normalizeText).join(' ').toLowerCase()
      if (!haystack.includes(keyword))
        return false
    }
    for (const [key, value] of searchParams.entries()) {
      if (ignored.has(key) || value === '')
        continue
      const fieldText = normalizeText(record[key]).toLowerCase()
      if (!fieldText.includes(value.toLowerCase()))
        return false
    }
    return true
  })
}

function assertEntity(entity) {
  const meta = masterDataMeta[entity]
  if (!meta)
    throw Object.assign(new Error(`基础数据实体不存在: ${entity}`), { statusCode: 404 })
  return meta
}

async function handleMasterData(req, res, path, url) {
  const match = path.match(/^\/master-data\/([^/]+)(?:\/(\d+))?(?:\/status)?$/)
  if (!match)
    return false

  const entity = match[1]
  const id = match[2] ? Number(match[2]) : null
  const isStatusPath = path.endsWith('/status')
  const meta = assertEntity(entity)
  const db = await readMasterData()
  const records = db[entity] || []

  if (req.method === 'GET' && id === null) {
    const page = Number(url.searchParams.get('page') || 1)
    const pageSize = Number(url.searchParams.get('pageSize') || 10)
    const filtered = filterRecords(records, url.searchParams)
    const start = (page - 1) * pageSize
    send(res, 200, ok({
      page,
      pageSize,
      total: filtered.length,
      records: filtered.slice(start, start + pageSize),
      summary: listSummary(filtered),
    }))
    return true
  }

  if (req.method === 'POST' && id === null) {
    const body = await readBody(req)
    const code = String(body[meta.codeField] || '').trim() || nextCode(records, meta)
    if (records.some(record => record[meta.codeField] === code)) {
      send(res, 400, fail(`${meta.codeField} 已存在，请调整编号`))
      return true
    }
    const nextId = records.reduce((current, record) => Math.max(current, Number(record.id || 0)), 0) + 1
    const record = {
      ...body,
      id: nextId,
      [meta.codeField]: code,
      status: body.status || meta.statusDefault,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    records.unshift(record)
    db[entity] = records
    await writeMasterData(db)
    send(res, 200, ok(record))
    return true
  }

  const index = records.findIndex(record => Number(record.id) === id)
  if (index < 0) {
    send(res, 404, fail('记录不存在', 404))
    return true
  }

  if (req.method === 'PUT' && isStatusPath) {
    const body = await readBody(req)
    records[index] = { ...records[index], status: body.status || records[index].status, updatedAt: new Date().toISOString() }
    await writeMasterData(db)
    send(res, 200, ok(records[index]))
    return true
  }

  if (req.method === 'PUT') {
    const body = await readBody(req)
    const code = String(body[meta.codeField] || records[index][meta.codeField] || '').trim()
    if (code && records.some(record => Number(record.id) !== id && record[meta.codeField] === code)) {
      send(res, 400, fail(`${meta.codeField} 已存在，请调整编号`))
      return true
    }
    records[index] = { ...records[index], ...body, id, [meta.codeField]: code || records[index][meta.codeField], updatedAt: new Date().toISOString() }
    await writeMasterData(db)
    send(res, 200, ok(records[index]))
    return true
  }

  if (req.method === 'DELETE') {
    const targetName = records[index][meta.nameField]
    for (const guard of deleteGuards[entity] || []) {
      const referenced = (db[guard.entity] || []).some(record => matchesReference(record[guard.field], targetName))
      if (referenced) {
        send(res, 400, fail(guard.message))
        return true
      }
    }
    records.splice(index, 1)
    await writeMasterData(db)
    send(res, 200, ok(null))
    return true
  }

  send(res, 405, fail('请求方法不支持', 405))
  return true
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', chunk => raw += chunk)
    req.on('end', () => {
      if (!raw) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(raw))
      }
      catch (error) {
        reject(error)
      }
    })
  })
}

function send(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  })
  res.end(JSON.stringify(payload))
}

async function handle(req, res) {
  if (req.method === 'OPTIONS') {
    send(res, 204, null)
    return
  }

  const url = new URL(req.url || '/', `http://${req.headers.host}`)
  const path = url.pathname

  if (req.method === 'POST' && path === '/login') {
    const body = await readBody(req)
    const userName = body.userName || 'super'
    send(res, 200, ok({
      id: 1,
      userName,
      nickName: userName === 'super' ? '系统管理员' : '安全负责人',
      roles: [userName === 'super' ? 'super' : 'safety_manager'],
      avatar: '',
      accessToken: `dev-access-token-${Date.now()}`,
      refreshToken: `dev-refresh-token-${Date.now()}`,
    }))
    return
  }

  if (req.method === 'POST' && path === '/updateToken') {
    send(res, 200, ok({
      accessToken: `dev-access-token-${Date.now()}`,
      refreshToken: `dev-refresh-token-${Date.now()}`,
    }))
    return
  }

  if (req.method === 'GET' && path === '/getUserRoutes') {
    send(res, 200, ok([]))
    return
  }

  if (req.method === 'GET' && path === '/safety/overview') {
    send(res, 200, ok(overview))
    return
  }

  if (path.startsWith('/master-data/')) {
    if (await handleMasterData(req, res, path, url))
      return
  }

  if (req.method === 'GET' && path === '/dict/list') {
    const code = url.searchParams.get('code')
    send(res, 200, ok(code ? dictionaries.filter(item => item.code === code) : dictionaries))
    return
  }

  if (req.method === 'GET' && path === '/role/list') {
    send(res, 200, ok(roles))
    return
  }

  if (req.method === 'GET' && path === '/userPage') {
    send(res, 200, ok({
      page: 1,
      pageSize: 20,
      total: users.length,
      records: users,
    }))
    return
  }

  send(res, 404, fail(`接口不存在: ${req.method} ${path}`, 404))
}

createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(error)
    send(res, 500, fail('服务器内部错误', 500))
  })
}).listen(PORT, () => {
  console.log(`PSM API listening at http://localhost:${PORT}`)
})
