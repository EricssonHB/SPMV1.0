import type { BusinessField, BusinessFilter, BusinessPageConfig } from './types'

const enabledOptions = ['启用', '禁用'].map(value => ({ label: value, value }))
const runningOptions = ['运行', '停机', '检修', '报废'].map(value => ({ label: value, value }))
const normalOptions = ['正常', '需补充', '已过期', '缺货', '停产'].map(value => ({ label: value, value }))
const yesNoOptions = ['是', '否'].map(value => ({ label: value, value }))
const safetyLevelOptions = ['A', 'B', 'C', 'D'].map(value => ({ label: value, value }))
const dangerLevelOptions = ['甲类', '乙类', '丙类', '丁类', '戊类'].map(value => ({ label: value, value }))
const fireLevelOptions = ['一级', '二级', '三级', '四级'].map(value => ({ label: value, value }))
const unitOptions = ['吨', '千克', '升', '立方米', '个', '套', '箱', '瓶', '件', '根'].map(value => ({ label: value, value }))
const deviceTypeOptions = ['压力容器', '储罐', '泵类', '压缩机', '反应釜', '监测仪表'].map(value => ({ label: value, value }))
const chemicalFeatureOptions = ['爆炸物', '易燃气体', '易燃液体', '有毒物质', '腐蚀性'].map(value => ({ label: value, value }))

function text(label: string, key: string, required = false, maxLength?: number): BusinessField {
  return { label, key, type: 'text', required, maxLength }
}

function textarea(label: string, key: string, required = false, maxLength = 500): BusinessField {
  return { label, key, type: 'textarea', required, maxLength }
}

function number(label: string, key: string, required = false): BusinessField {
  return { label, key, type: 'number', required }
}

function select(label: string, key: string, options: Array<{ label: string, value: string }>, required = false): BusinessField {
  return { label, key, type: 'select', options, required }
}

function relationSelect(label: string, key: string, relationEntity: string, required = false, relationLabelField = 'name'): BusinessField {
  return { label, key, type: 'relationSelect', relationEntity, relationLabelField, relationValueField: relationLabelField, required }
}

function relationMultiSelect(label: string, key: string, relationEntity: string, required = false, relationLabelField = 'name'): BusinessField {
  return { label, key, type: 'relationMultiSelect', relationEntity, relationLabelField, relationValueField: relationLabelField, required }
}

function relationTransfer(label: string, key: string, relationEntity: string, required = false, relationLabelField = 'name', transferTitle?: string): BusinessField {
  return { label, key, type: 'relationTransfer', relationEntity, relationLabelField, relationValueField: relationLabelField, required, transferTitle }
}

function date(label: string, key: string, required = false): BusinessField {
  return { label, key, type: 'date', required }
}

function dateRange(label: string, key: string, required = false): BusinessField {
  return { label, key, type: 'dateRange', required }
}

function columns(items: Array<[string, string, number?]>) {
  return items.map(([title, key, width]) => ({ title, key, width, minWidth: width ? undefined : 130 }))
}

function filters(items: Array<[string, string, BusinessFilter['type'], BusinessFilter['options']?]>): BusinessFilter[] {
  return items.map(([label, key, type, options]) => ({ label, key, type, options }))
}

function page(config: Omit<BusinessPageConfig, 'module' | 'metrics' | 'todos'>): BusinessPageConfig {
  return {
    module: '安全管理基础数据',
    metrics: [
      { label: '档案总数', value: 0, unit: '条', type: 'info', icon: 'icon-park-outline:database-network' },
      { label: '启用/有效', value: 0, unit: '条', type: 'success', icon: 'icon-park-outline:check-one' },
      { label: '停用/异常', value: 0, unit: '条', type: 'warning', icon: 'icon-park-outline:attention' },
      { label: '关联校验', value: '已启用', type: 'info', icon: 'icon-park-outline:connection-point' },
    ],
    todos: [
      { label: '必填字段完整性校验', count: 0, type: 'success' },
      { label: '下级数据删除保护', count: 0, type: 'info' },
      { label: '外部系统同步预留', count: 1, type: 'warning' },
    ],
    ...config,
  }
}

export const businessPages: Record<string, BusinessPageConfig> = {
  factory: page({
    entity: 'factories',
    category: '工厂模型',
    title: '厂区档案',
    description: '维护厂区编码、所属企业、地理位置、面积、负责人、安全等级和启停状态，作为工厂物理模型根节点。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['状态', 'status', 'select', enabledOptions], ['安全等级', 'safetyLevel', 'select', safetyLevelOptions]]),
    columns: columns([['厂区编号', 'code', 130], ['厂区名称', 'name'], ['所属企业', 'enterprise'], ['安全等级', 'safetyLevel', 100], ['状态', 'status', 90], ['负责人', 'manager', 100]]),
    fields: [text('厂区编号', 'code', false, 20), text('厂区名称', 'name', true, 50), text('所属企业', 'enterprise', true, 100), text('地理位置', 'location', false, 200), number('占地面积(㎡)', 'area'), relationSelect('负责人', 'manager', 'employees', true), text('联系方式', 'phone', false, 20), select('安全等级', 'safetyLevel', safetyLevelOptions), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  workshop: page({
    entity: 'workshops',
    category: '工厂模型',
    title: '车间档案',
    description: '维护车间、所属厂区、车间类型、生产工艺、负责人、安全管理员和危险等级。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['所属厂区', 'factoryName', 'text'], ['状态', 'status', 'select', enabledOptions], ['危险等级', 'dangerLevel', 'select', dangerLevelOptions]]),
    columns: columns([['车间编号', 'code', 130], ['车间名称', 'name'], ['所属厂区', 'factoryName'], ['危险等级', 'dangerLevel', 100], ['状态', 'status', 90], ['负责人', 'manager', 100]]),
    fields: [text('车间编号', 'code', false, 20), text('车间名称', 'name', true, 50), relationSelect('所属厂区', 'factoryName', 'factories', true), select('车间类型', 'workshopType', ['生产车间', '辅助车间', '仓储车间'].map(value => ({ label: value, value }))), textarea('生产工艺', 'process', false, 200), relationSelect('负责人', 'manager', 'employees', true), text('安全管理员', 'safetyManager', false, 20), select('危险等级', 'dangerLevel', dangerLevelOptions), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  building: page({
    entity: 'buildings',
    category: '工厂模型',
    title: '工房档案',
    description: '维护工房用途、防火等级、抗爆等级、负责人、定员和安全等级，支撑四色图、定位区域和监测点。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['所属车间', 'workshopName', 'text'], ['状态', 'status', 'select', enabledOptions], ['安全等级', 'safetyLevel', 'select', safetyLevelOptions]]),
    columns: columns([['工房编号', 'code', 130], ['工房名称', 'name'], ['所属车间', 'workshopName'], ['负责人', 'manager', 100], ['安全等级', 'safetyLevel', 100], ['状态', 'status', 90]]),
    fields: [text('工房编号', 'code', false, 20), text('工房名称', 'name', true, 50), relationSelect('所属车间', 'workshopName', 'workshops', true), select('用途分类', 'usageType', ['生产工房', '辅助工房', '库房', '配电室'].map(value => ({ label: value, value }))), number('建筑面积(㎡)', 'area'), select('防火等级', 'fireLevel', fireLevelOptions), text('抗爆等级', 'explosionProofLevel', false, 50), relationSelect('负责人', 'manager', 'employees', true), number('定员(人)', 'capacity'), select('安全等级', 'safetyLevel', safetyLevelOptions), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  equipment: page({
    entity: 'equipment',
    category: '工厂模型',
    title: '设备档案',
    description: '维护设备编码、设备类型、所属机型、安装工房、规格型号、安全附件、涉及危化品和责任人。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['安装工房', 'buildingName', 'text'], ['设备类型', 'deviceType', 'select', deviceTypeOptions], ['状态', 'status', 'select', runningOptions]]),
    columns: columns([['设备编号', 'code', 140], ['设备名称', 'name'], ['设备类型', 'deviceType'], ['所属机型', 'modelName'], ['安装工房', 'buildingName'], ['状态', 'status', 90]]),
    fields: [text('设备编号', 'code', false, 30), text('设备名称', 'name', true, 50), select('设备类型', 'deviceType', deviceTypeOptions, true), relationSelect('所属机型', 'modelName', 'machineModels'), relationSelect('安装工房', 'buildingName', 'buildings', true), text('安装位置', 'installLocation', false, 100), text('规格型号', 'specification', false, 50), text('制造厂商', 'manufacturer', false, 100), date('出厂日期', 'manufactureDate'), date('投用日期', 'serviceDate'), number('额定功率(kW)', 'ratedPower'), number('额定电压(V)', 'ratedVoltage'), textarea('安全附件', 'safetyAccessories'), textarea('涉及危化品', 'chemicals', false, 200), relationSelect('责任人', 'manager', 'employees', true), select('状态', 'status', runningOptions, true), textarea('备注', 'remark')],
  }),
  machineModel: page({
    entity: 'machineModels',
    category: '工厂模型',
    title: '机型档案',
    description: '维护机型编号、名称、所属设备类别、典型故障模式、推荐保养项和保养周期。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['状态', 'status', 'select', enabledOptions], ['设备类别', 'deviceCategory', 'text']]),
    columns: columns([['机型编号', 'code', 130], ['机型名称', 'name'], ['所属设备类别', 'deviceCategory'], ['推荐保养周期', 'maintenanceCycle'], ['状态', 'status', 90]]),
    fields: [text('机型编号', 'code', false, 20), text('机型名称', 'name', true, 50), text('所属设备类别', 'deviceCategory', false, 50), textarea('典型故障模式', 'faultModes'), textarea('推荐保养项', 'maintenanceItems'), text('推荐保养周期', 'maintenanceCycle', false, 50), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  operationRoom: page({
    entity: 'operationRooms',
    category: '工厂模型',
    title: '操作间档案',
    description: '维护工房下的操作间、罐区、配电间等最小空间单元，支撑电子围栏、风险点和监测点。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['所属工房', 'buildingName', 'text'], ['区域类型', 'areaType', 'select', ['操作间', '罐区', '配电间', '其他'].map(value => ({ label: value, value }))], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['操作间编号', 'code', 130], ['操作间名称', 'name'], ['所属工房', 'buildingName'], ['区域类型', 'areaType'], ['状态', 'status', 90]]),
    fields: [text('操作间编号', 'code', false, 20), text('操作间名称', 'name', true, 50), relationSelect('所属工房', 'buildingName', 'buildings', true), select('区域类型', 'areaType', ['操作间', '罐区', '配电间', '其他'].map(value => ({ label: value, value }))), number('区域面积(㎡)', 'area'), textarea('功能描述', 'description', false, 200), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  processArchive: page({
    entity: 'processes',
    category: '工艺信息',
    title: '工艺档案',
    description: '维护工艺编号、工艺类型、反应类型、涉及危化品、重大危险源、监控参数和作业步骤。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['工艺类型', 'processType', 'select', ['化学反应', '分离', '干燥', '混合', '输送'].map(value => ({ label: value, value }))], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['工艺编号', 'code', 140], ['工艺名称', 'name'], ['工艺类型', 'processType'], ['重大危险源', 'majorHazard', 110], ['状态', 'status', 90]]),
    fields: [text('工艺编号', 'code', false, 30), text('工艺名称', 'name', true, 100), select('工艺类型', 'processType', ['化学反应', '分离', '干燥', '混合', '输送'].map(value => ({ label: value, value })), true), text('反应类型', 'reactionType', false, 100), relationMultiSelect('涉及危化品', 'chemicalNames', 'hazardousChemicals'), select('是否重大危险源', 'majorHazard', yesNoOptions), textarea('重点监控单元', 'monitorUnit', false, 200), textarea('工艺简介', 'summary', false, 1000), textarea('工艺危险特点', 'hazardFeature'), textarea('重点监控参数', 'monitorParams'), textarea('现有安全控制手段', 'controlMeasures'), relationTransfer('作业步骤', 'workSteps', 'workSteps', false, 'name', '作业步骤选择'), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  workStepDict: page({
    entity: 'workSteps',
    category: '工艺信息',
    title: '作业步骤字典',
    description: '维护工艺档案可选的标准作业步骤条目，供工艺档案通过穿梭框多选引用。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['步骤分类', 'category', 'text'], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['步骤编号', 'code', 140], ['步骤名称', 'name'], ['步骤分类', 'category', 120], ['状态', 'status', 90], ['备注', 'remark', 180]]),
    fields: [text('步骤编号', 'code', false, 30), text('步骤名称', 'name', true, 100), text('步骤分类', 'category', false, 50), textarea('备注', 'remark', false, 200), select('状态', 'status', enabledOptions, true)],
  }),
  specialWorkArchive: page({
    entity: 'specialWorks',
    category: '工艺信息',
    title: '特殊作业档案',
    description: '维护八大特殊作业类型、风险等级、安全措施清单、监护要求和作业票有效时长。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['作业类型', 'workType', 'select', ['动火作业', '受限空间作业', '高处作业', '吊装作业', '盲板抽堵作业', '动土作业', '断路作业', '临时用电作业'].map(value => ({ label: value, value }))], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['作业编号', 'code', 130], ['作业类型', 'workType'], ['作业名称', 'name'], ['风险等级', 'riskLevel'], ['状态', 'status', 90]]),
    fields: [text('作业编号', 'code', false, 20), select('作业类型', 'workType', ['动火作业', '受限空间作业', '高处作业', '吊装作业', '盲板抽堵作业', '动土作业', '断路作业', '临时用电作业'].map(value => ({ label: value, value })), true), text('作业名称', 'name', true, 100), select('风险等级', 'riskLevel', ['一级', '二级', '三级'].map(value => ({ label: value, value })), true), textarea('安全措施清单', 'safetyMeasures', false, 1000), textarea('监护要求', 'guardianRequirements'), number('有效时长(小时)', 'validHours'), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  employee: page({
    entity: 'employees',
    category: '人员信息',
    title: '企业人员档案',
    description: '维护企业人员工号、姓名、部门、岗位、主要人员岗位、角色、联系方式和定位卡号。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['所属部门', 'department', 'text'], ['角色', 'role', 'text'], ['状态', 'status', 'select', ['在职', '离职'].map(value => ({ label: value, value }))]]),
    columns: columns([['人员工号', 'code', 130], ['人员姓名', 'name'], ['所属部门', 'department'], ['岗位', 'position'], ['角色', 'role'], ['状态', 'status', 90]]),
    fields: [text('人员工号', 'code', true, 20), text('人员姓名', 'name', true, 20), select('性别', 'gender', ['男', '女'].map(value => ({ label: value, value }))), text('所属部门', 'department', true, 100), text('岗位名称', 'position', false, 50), select('主要人员岗位', 'mainPost', ['负责人', '分管安全负责人', '专职安全人员', '注册安全工程师', '特种作业人员', '从业人员'].map(value => ({ label: value, value }))), text('角色', 'role', false, 50), text('联系方式', 'phone', false, 20), date('入职日期', 'entryDate'), text('定位卡号', 'locationCardNo', false, 30), select('状态', 'status', ['在职', '离职'].map(value => ({ label: value, value })), true), textarea('备注', 'remark')],
  }),
  thirdParty: page({
    entity: 'thirdParties',
    category: '人员信息',
    title: '第三方档案',
    description: '维护承包商、监理、供应商、访客等第三方人员的单位、身份证、来访事由、入厂时段和定位卡。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['类型', 'partyType', 'select', ['承包商', '监理', '供应商', '临时访客', '其他'].map(value => ({ label: value, value }))], ['状态', 'status', 'select', ['有效', '失效'].map(value => ({ label: value, value }))]]),
    columns: columns([['编号', 'code', 130], ['第三方名称', 'name'], ['类型', 'partyType'], ['所属单位', 'company'], ['状态', 'status', 90]]),
    fields: [text('编号', 'code', false, 20), text('第三方名称', 'name', true, 20), select('类型', 'partyType', ['承包商', '监理', '供应商', '临时访客', '其他'].map(value => ({ label: value, value })), true), text('所属单位', 'company', false, 100), text('身份证号', 'idCard', false, 18), textarea('来访事由', 'visitReason', false, 200), relationSelect('对接负责人', 'contactPerson', 'employees'), dateRange('入厂时段', 'entryPeriod'), text('定位卡号', 'locationCardNo', false, 30), select('状态', 'status', ['有效', '失效'].map(value => ({ label: value, value })), true), textarea('备注', 'remark')],
  }),
  responsibility: page({
    entity: 'responsibilities',
    category: '人员信息',
    title: '人员职责管理',
    description: '维护安全管理职责、关联人员、所属部门、分管区域、职责描述、应急职责和值班排序。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['所属部门', 'department', 'text'], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['职责编号', 'code', 130], ['职责名称', 'name'], ['关联人员', 'personName'], ['所属部门', 'department'], ['状态', 'status', 90]]),
    fields: [text('职责编号', 'code', false, 20), text('职责名称', 'name', true, 50), relationSelect('关联人员', 'personName', 'employees', true), text('所属部门', 'department', false, 100), text('分管区域', 'managedArea', false, 100), textarea('职责描述', 'description', false, 1000), textarea('应急职责', 'emergencyDuty'), number('值班排序', 'dutyOrder'), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  hazardousChemical: page({
    entity: 'hazardousChemicals',
    category: '物料信息',
    title: '危险化学品档案',
    description: '维护危化品编号、CAS/UN 号、危险特性、储存条件、最大储量、MSDS 文件和应急处置措施。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['危险特性分类', 'hazardClass', 'select', chemicalFeatureOptions], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['物料编号', 'code', 140], ['危化品名称', 'name'], ['CAS号', 'casNo'], ['危险特性分类', 'hazardClass'], ['单位', 'unit', 80], ['状态', 'status', 90]]),
    fields: [text('物料编号', 'code', false, 30), text('危化品名称', 'name', true, 100), text('CAS号', 'casNo', false, 20), text('UN号', 'unNo', false, 10), select('危险特性分类', 'hazardClass', chemicalFeatureOptions, true), textarea('储存条件', 'storageCondition'), number('最大储量', 'maxStorage'), select('单位', 'unit', unitOptions, true), text('MSDS文件', 'msdsFile', false, 200), textarea('应急处置措施', 'emergencyMeasures', false, 1000), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  emergencySupply: page({
    entity: 'emergencySupplies',
    category: '物料信息',
    title: '应急物品档案',
    description: '维护应急装备、防护器材、消防器材、急救药品等物资的库存、位置、有效期、维护周期和责任人。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['类型', 'supplyType', 'select', ['应急装备', '防护器材', '消防器材', '急救药品', '其他'].map(value => ({ label: value, value }))], ['状态', 'status', 'select', ['正常', '需补充', '已过期'].map(value => ({ label: value, value }))]]),
    columns: columns([['物品编号', 'code', 140], ['物品名称', 'name'], ['类型', 'supplyType'], ['规格型号', 'specification'], ['数量', 'quantity', 80], ['状态', 'status', 90]]),
    fields: [text('物品编号', 'code', false, 30), text('物品名称', 'name', true, 100), select('类型', 'supplyType', ['应急装备', '防护器材', '消防器材', '急救药品', '其他'].map(value => ({ label: value, value })), true), text('规格型号', 'specification', false, 50), select('单位', 'unit', unitOptions, true), number('数量', 'quantity'), text('存放位置', 'storageLocation', false, 100), date('有效期', 'expiryDate'), text('维护周期', 'maintenanceCycle', false, 100), relationSelect('责任人', 'manager', 'employees'), select('状态', 'status', ['正常', '需补充', '已过期'].map(value => ({ label: value, value })), true), textarea('备注', 'remark')],
  }),
  sparePart: page({
    entity: 'spareParts',
    category: '物料信息',
    title: '备品备件档案',
    description: '维护备件编号、规格型号、适配机型、库存、最小库存、采购周期、供应商和存放位置。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['状态', 'status', 'select', normalOptions], ['适配机型', 'modelNames', 'text']]),
    columns: columns([['备件编号', 'code', 140], ['备件名称', 'name'], ['规格型号', 'specification'], ['适配机型', 'modelNames'], ['当前库存', 'stock', 90], ['状态', 'status', 90]]),
    fields: [text('备件编号', 'code', false, 30), text('备件名称', 'name', true, 100), text('规格型号', 'specification', true, 50), relationMultiSelect('适配机型', 'modelNames', 'machineModels'), select('单位', 'unit', unitOptions, true), number('当前库存', 'stock'), number('最小库存', 'minStock'), text('采购周期', 'purchaseCycle', false, 50), text('供应商', 'supplier', false, 100), text('存放位置', 'storageLocation', false, 100), select('状态', 'status', ['正常', '缺货', '停产'].map(value => ({ label: value, value })), true), textarea('备注', 'remark')],
  }),
  productionMaterial: page({
    entity: 'productionMaterials',
    category: '物料信息',
    title: '生产物料档案',
    description: '维护原材料、辅料、包装材料、半成品等生产物料的规格、单位、危险属性和批号管理规则。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['类型', 'materialType', 'select', ['原材料', '辅料', '包装材料', '半成品'].map(value => ({ label: value, value }))], ['是否危险品', 'dangerous', 'select', yesNoOptions], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['物料编号', 'code', 140], ['物料名称', 'name'], ['类型', 'materialType'], ['规格', 'specification'], ['单位', 'unit', 80], ['状态', 'status', 90]]),
    fields: [text('物料编号', 'code', false, 30), text('物料名称', 'name', true, 100), select('类型', 'materialType', ['原材料', '辅料', '包装材料', '半成品'].map(value => ({ label: value, value })), true), text('规格', 'specification', false, 100), select('单位', 'unit', unitOptions, true), select('是否危险品', 'dangerous', yesNoOptions), relationSelect('关联危化品', 'chemicalName', 'hazardousChemicals'), select('批号管理', 'batchManaged', yesNoOptions), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  product: page({
    entity: 'products',
    category: '物料信息',
    title: '产品档案',
    description: '维护产成品、半成品、在制品的编号、规格、单位、危险属性、储存要求和关联危化品。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['类型', 'productType', 'select', ['产成品', '半成品', '在制品'].map(value => ({ label: value, value }))], ['是否危险品', 'dangerous', 'select', yesNoOptions], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['产品编号', 'code', 140], ['产品名称', 'name'], ['类型', 'productType'], ['规格', 'specification'], ['单位', 'unit', 80], ['状态', 'status', 90]]),
    fields: [text('产品编号', 'code', false, 30), text('产品名称', 'name', true, 100), select('类型', 'productType', ['产成品', '半成品', '在制品'].map(value => ({ label: value, value })), true), text('规格', 'specification', false, 100), select('单位', 'unit', unitOptions, true), select('是否危险品', 'dangerous', yesNoOptions), textarea('储存要求', 'storageRequirement'), relationSelect('关联危化品', 'chemicalName', 'hazardousChemicals'), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
  riskLibrary: page({
    entity: 'riskKnowledge',
    category: '风险隐患库',
    title: '风险隐患库',
    description: '沉淀风险源、风险事件案例、管控措施模板、隐患案例和整改任务知识条目，支持分类检索与引用。',
    codeField: 'code',
    nameField: 'name',
    filters: filters([['知识类型', 'knowledgeType', 'select', ['风险源配置', '风险事件案例', '管控措施模板', '隐患案例', '整改任务'].map(value => ({ label: value, value }))], ['分类标签', 'categoryTag', 'text'], ['状态', 'status', 'select', enabledOptions]]),
    columns: columns([['条目编号', 'code', 140], ['条目名称', 'name'], ['知识类型', 'knowledgeType'], ['分类标签', 'categoryTag'], ['风险等级', 'riskLevel'], ['状态', 'status', 90]]),
    fields: [text('条目编号', 'code', false, 30), text('条目名称', 'name', true, 100), select('知识类型', 'knowledgeType', ['风险源配置', '风险事件案例', '管控措施模板', '隐患案例', '整改任务'].map(value => ({ label: value, value })), true), text('分类标签', 'categoryTag', false, 100), text('所在位置/对象', 'locationObject', false, 100), select('风险等级', 'riskLevel', ['重大风险', '较大风险', '一般风险', '低风险'].map(value => ({ label: value, value }))), textarea('危险特性/问题描述', 'description', false, 1000), textarea('发生原因', 'cause'), textarea('影响后果', 'consequence'), textarea('管控/整改措施', 'measures', false, 1000), select('状态', 'status', enabledOptions, true), textarea('备注', 'remark')],
  }),
}
