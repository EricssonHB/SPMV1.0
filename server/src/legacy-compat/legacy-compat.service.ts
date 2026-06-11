import { Injectable, NotFoundException } from '@nestjs/common';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

type ApiResponse<T> = {
  code: number;
  message: string;
  data: T;
};

type MasterDataRecord = Record<string, unknown> & {
  id?: number;
  status?: string;
};

type MasterDataEntityMeta = {
  prefix: string;
  codeField: string;
  nameField: string;
  statusDefault: string;
};

const masterDataMeta: Record<string, MasterDataEntityMeta> = {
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
};

const deleteGuards: Record<
  string,
  Array<{ entity: string; field: string; message: string }>
> = {
  factories: [{ entity: 'workshops', field: 'factoryName', message: '请先删除该厂区下的车间档案' }],
  workshops: [{ entity: 'buildings', field: 'workshopName', message: '请先删除该车间下的工厂房档案' }],
  buildings: [
    { entity: 'equipment', field: 'buildingName', message: '该工厂房下存在设备档案，请先删除或迁移设备' },
    { entity: 'operationRooms', field: 'buildingName', message: '该工厂房下存在操作间档案，请先删除操作间' },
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
};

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
    { title: '作业票审核', module: '特殊作业', count: 4 },
    { title: '报警处置复核', module: '在线监测', count: 3 },
  ],
};

const dictionaries = [
  { id: 1, code: 'status', name: '状态', value: 'enabled', label: '启用' },
  { id: 2, code: 'status', name: '状态', value: 'disabled', label: '禁用' },
  { id: 3, code: 'riskLevel', name: '风险等级', value: 'major', label: '重大风险' },
  { id: 4, code: 'riskLevel', name: '风险等级', value: 'high', label: '较大风险' },
  { id: 5, code: 'riskLevel', name: '风险等级', value: 'normal', label: '一般风险' },
  { id: 6, code: 'riskLevel', name: '风险等级', value: 'low', label: '低风险' },
  { id: 7, code: 'alarmLevel', name: '报警等级', value: 'critical', label: '紧急' },
  { id: 8, code: 'alarmLevel', name: '报警等级', value: 'warning', label: '预警' },
];

const roles = [
  { id: 1, roleName: '系统管理员', roleCode: 'super' },
  { id: 2, roleName: '安全负责人', roleCode: 'safety_manager' },
  { id: 3, roleName: '班组长', roleCode: 'team_leader' },
];

const users = [
  { id: 1, userName: 'super', nickName: '系统管理员', role: 'super', status: 'enabled' },
  { id: 2, userName: 'safety', nickName: '安全负责人', role: 'safety_manager', status: 'enabled' },
];

@Injectable()
export class LegacyCompatService {
  getOverview(): ApiResponse<typeof overview> {
    return this.ok(overview);
  }

  getUserRoutes(): ApiResponse<unknown[]> {
    return this.ok([]);
  }

  getDictionaries(code?: string): ApiResponse<typeof dictionaries> {
    return this.ok(code ? dictionaries.filter((item) => item.code === code) : dictionaries);
  }

  getRoles(): ApiResponse<typeof roles> {
    return this.ok(roles);
  }

  getUserPage(): ApiResponse<{
    page: number;
    pageSize: number;
    total: number;
    records: typeof users;
  }> {
    return this.ok({
      page: 1,
      pageSize: 20,
      total: users.length,
      records: users,
    });
  }

  async listMasterData(entity: string, query: Record<string, string | undefined>) {
    const meta = this.assertEntity(entity);
    const db = await this.readMasterData();
    const records = Array.isArray(db[entity]) ? db[entity] : [];
    const page = Number(query.page ?? '1');
    const pageSize = Number(query.pageSize ?? '10');
    const filtered = this.filterRecords(records, query);
    const start = (page - 1) * pageSize;

    return this.ok({
      page,
      pageSize,
      total: filtered.length,
      records: filtered.slice(start, start + pageSize),
      summary: this.listSummary(filtered),
    });
  }

  async createMasterData(entity: string, body: MasterDataRecord) {
    const meta = this.assertEntity(entity);
    const db = await this.readMasterData();
    const records = Array.isArray(db[entity]) ? db[entity] : [];
    const code = this.normalizeText(body[meta.codeField]).trim() || this.nextCode(records, meta);

    if (records.some((record) => record[meta.codeField] === code)) {
      throw new Error(`${meta.codeField} 已存在，请调整编号`);
    }

    const nextId = records.reduce((current, record) => Math.max(current, Number(record.id ?? 0)), 0) + 1;
    const record = {
      ...body,
      id: nextId,
      [meta.codeField]: code,
      status: this.normalizeText(body.status).trim() || meta.statusDefault,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    records.unshift(record);
    db[entity] = records;
    await this.writeMasterData(db);
    return this.ok(record);
  }

  async updateMasterData(entity: string, id: number, body: MasterDataRecord) {
    const meta = this.assertEntity(entity);
    const db = await this.readMasterData();
    const records = Array.isArray(db[entity]) ? db[entity] : [];
    const index = records.findIndex((record) => Number(record.id) === id);

    if (index < 0) {
      throw new NotFoundException('记录不存在');
    }

    const code = this.normalizeText(body[meta.codeField] ?? records[index][meta.codeField]).trim();
    if (code && records.some((record) => Number(record.id) !== id && record[meta.codeField] === code)) {
      throw new Error(`${meta.codeField} 已存在，请调整编号`);
    }

    records[index] = {
      ...records[index],
      ...body,
      id,
      [meta.codeField]: code || records[index][meta.codeField],
      updatedAt: new Date().toISOString(),
    };
    db[entity] = records;
    await this.writeMasterData(db);
    return this.ok(records[index]);
  }

  async updateMasterDataStatus(entity: string, id: number, body: MasterDataRecord) {
    const db = await this.readMasterData();
    const records = Array.isArray(db[entity]) ? db[entity] : [];
    const index = records.findIndex((record) => Number(record.id) === id);

    if (index < 0) {
      throw new NotFoundException('记录不存在');
    }

    records[index] = {
      ...records[index],
      status: this.normalizeText(body.status).trim() || this.normalizeText(records[index].status),
      updatedAt: new Date().toISOString(),
    };
    db[entity] = records;
    await this.writeMasterData(db);
    return this.ok(records[index]);
  }

  async deleteMasterData(entity: string, id: number) {
    const meta = this.assertEntity(entity);
    const db = await this.readMasterData();
    const records = Array.isArray(db[entity]) ? db[entity] : [];
    const index = records.findIndex((record) => Number(record.id) === id);

    if (index < 0) {
      throw new NotFoundException('记录不存在');
    }

    const targetName = this.normalizeText(records[index][meta.nameField]);
    for (const guard of deleteGuards[entity] ?? []) {
      const references = Array.isArray(db[guard.entity]) ? db[guard.entity] : [];
      const referenced = references.some((record) => this.matchesReference(record[guard.field], targetName));
      if (referenced) {
        throw new Error(guard.message);
      }
    }

    records.splice(index, 1);
    db[entity] = records;
    await this.writeMasterData(db);
    return this.ok(null);
  }

  private assertEntity(entity: string): MasterDataEntityMeta {
    const meta = masterDataMeta[entity];
    if (!meta) {
      throw new NotFoundException(`基础数据实体不存在: ${entity}`);
    }
    return meta;
  }

  private normalizeText(value: unknown): string {
    if (Array.isArray(value)) {
      return value.join(' ');
    }
    if (value === null || value === undefined) {
      return '';
    }
    return String(value);
  }

  private matchesReference(value: unknown, targetName: string): boolean {
    if (Array.isArray(value)) {
      return value.includes(targetName);
    }
    return this.normalizeText(value).split(/[、,，\s]+/).includes(targetName);
  }

  private nextCode(items: MasterDataRecord[], meta: MasterDataEntityMeta): string {
    const max = items.reduce((current, item) => {
      const raw = this.normalizeText(item[meta.codeField]);
      const numberPart = Number(raw.match(/(\d+)$/)?.[1] ?? 0);
      return Math.max(current, numberPart);
    }, 0);

    return `${meta.prefix}-${String(max + 1).padStart(3, '0')}`;
  }

  private listSummary(records: MasterDataRecord[]) {
    const disabledStatuses = new Set(['禁用', '离职', '失效', '报废', '停产']);
    const warningStatuses = new Set(['停机', '检修', '需补充', '已过期', '缺货']);

    return records.reduce(
      (summary: { enabled: number; disabled: number; warning: number }, record) => {
        const status = this.normalizeText(record.status);
        if (disabledStatuses.has(status)) {
          summary.disabled += 1;
        }
        else if (warningStatuses.has(status)) {
          summary.warning += 1;
        }
        else {
          summary.enabled += 1;
        }
        return summary;
      },
      { enabled: 0, disabled: 0, warning: 0 },
    );
  }

  private filterRecords(records: MasterDataRecord[], query: Record<string, string | undefined>) {
    const keyword = (query.keyword ?? '').trim().toLowerCase();
    const ignored = new Set(['page', 'pageSize', 'keyword']);

    return records.filter((record) => {
      if (keyword) {
        const haystack = Object.values(record)
          .map((value) => this.normalizeText(value))
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(keyword)) {
          return false;
        }
      }

      for (const [key, value] of Object.entries(query)) {
        if (!value || ignored.has(key)) {
          continue;
        }

        const fieldText = this.normalizeText(record[key]).toLowerCase();
        if (!fieldText.includes(value.toLowerCase())) {
          return false;
        }
      }

      return true;
    });
  }

  private get masterDataFilePath(): string {
    return process.env.MASTER_DATA_FILE
      ? resolve(process.env.MASTER_DATA_FILE)
      : resolve(process.cwd(), 'src', 'data', 'masterData.json');
  }

  private async readMasterData(): Promise<Record<string, MasterDataRecord[]>> {
    return JSON.parse(await readFile(this.masterDataFilePath, 'utf8')) as Record<
      string,
      MasterDataRecord[]
    >;
  }

  private async writeMasterData(data: Record<string, MasterDataRecord[]>): Promise<void> {
    await writeFile(this.masterDataFilePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  }

  private ok<T>(data: T): ApiResponse<T> {
    return {
      code: 200,
      message: 'success',
      data,
    };
  }
}
