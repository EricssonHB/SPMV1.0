<script setup lang="ts">
import type { DataTableColumns, FormInst, FormRules, PaginationProps } from 'naive-ui'
import type { BusinessField, BusinessPageConfig, BusinessRecordValue } from '../types'
import {
  createMasterData,
  deleteMasterData,
  fetchMasterDataList,
  toggleMasterDataStatus,
  updateMasterData,
} from '@/service'
import { NButton, NPopconfirm, NSpace, NTag, useMessage } from 'naive-ui'
import { h } from 'vue'

const props = defineProps<{
  config: BusinessPageConfig
}>()

const message = useMessage()
const formRef = ref<FormInst>()
const loading = ref(false)
const saving = ref(false)
const modalVisible = ref(false)
const modalMode = ref<'create' | 'edit'>('create')
const keyword = ref('')
const rows = ref<Record<string, BusinessRecordValue>[]>([])
const total = ref(0)
const summary = ref({ enabled: 0, disabled: 0, warning: 0 })
const filterModel = reactive<Record<string, string>>({})
const formModel = reactive<Record<string, BusinessRecordValue>>({})
const relationOptions = shallowReactive<Record<string, Array<{ label: string, value: string }>>>({})
const relationLoading = reactive<Record<string, boolean>>({})
const pageConfig = computed<BusinessPageConfig>(() => props.config)
const transferVisible = ref(false)
const transferField = ref<BusinessField | null>(null)
const transferDraftValues = ref<string[]>([])
const pagination = reactive<PaginationProps>({
  page: 1,
  pageSize: 10,
  showSizePicker: true,
  pageSizes: [10, 20, 50],
  onChange: (page) => {
    pagination.page = page
    getList()
  },
  onUpdatePageSize: (pageSize) => {
    pagination.pageSize = pageSize
    pagination.page = 1
    getList()
  },
})

const requiredRules = computed<FormRules>(() => {
  return pageConfig.value.fields.reduce<FormRules>((rules, field) => {
    if (field.required) {
      rules[field.key] = {
        required: true,
        trigger: ['blur', 'change'],
        message: `请输入${field.label}`,
        type: field.type === 'number' ? 'number' : ['multiSelect', 'relationMultiSelect', 'relationTransfer'].includes(field.type) ? 'array' : undefined,
      }
    }
    return rules
  }, {})
})

const relationFields = computed(() => {
  return pageConfig.value.fields.filter(field => ['relationSelect', 'relationMultiSelect', 'relationTransfer'].includes(field.type))
})

const metrics = computed(() => {
  const base = [...pageConfig.value.metrics]
  base[0] = { ...base[0], value: total.value }
  base[1] = { ...base[1], value: summary.value.enabled }
  base[2] = { ...base[2], value: summary.value.disabled + summary.value.warning }
  return base
})

const tableColumns = computed<DataTableColumns<Record<string, BusinessRecordValue>>>(() => {
  const dataColumns = pageConfig.value.columns.map((column) => {
    const key = column.key
    return {
      ...column,
      render: (row: Record<string, BusinessRecordValue>) => renderCell(row, key),
    }
  })
  return [
    ...dataColumns,
    {
      title: '操作',
      key: 'actions',
      width: 210,
      fixed: 'right',
      render: row => h(NSpace, { justify: 'center', size: 8 }, () => [
        h(NButton, { size: 'small', onClick: () => openModal('edit', row) }, () => '编辑'),
        h(NButton, { size: 'small', secondary: true, onClick: () => toggleStatus(row) }, () => isDisabled(row.status) ? '启用' : '禁用'),
        h(NPopconfirm, { onPositiveClick: () => removeRecord(row) }, {
          default: () => `确认删除 ${formatValue(row[pageConfig.value.nameField])}？`,
          trigger: () => h(NButton, { size: 'small', type: 'error' }, () => '删除'),
        }),
      ]),
    },
  ]
})

watch(
  () => pageConfig.value.entity,
  () => {
    keyword.value = ''
    Object.keys(filterModel).forEach(key => delete filterModel[key])
    pagination.page = 1
    getList()
  },
  { immediate: true },
)

function renderCell(row: Record<string, BusinessRecordValue>, key: string) {
  const value = row[key]
  if (key === 'status') {
    const status = String(value || '')
    const type = ['启用', '在职', '有效', '正常', '运行'].includes(status)
      ? 'success'
      : ['禁用', '离职', '失效', '报废', '停产'].includes(status)
          ? 'default'
          : 'warning'
    return h(NTag, { size: 'small', bordered: false, type }, () => status || '-')
  }
  return formatValue(value)
}

function formatValue(value: BusinessRecordValue) {
  if (Array.isArray(value))
    return value.join('、')
  if (value === null || value === undefined || value === '')
    return '-'
  return String(value)
}

function isDisabled(status: BusinessRecordValue) {
  return ['禁用', '离职', '失效', '报废', '停产'].includes(String(status || ''))
}

function nextEnabledStatus(current: BusinessRecordValue) {
  const status = String(current || '')
  if (status === '在职')
    return '离职'
  if (status === '离职')
    return '在职'
  if (status === '有效')
    return '失效'
  if (status === '失效')
    return '有效'
  if (status === '运行')
    return '停机'
  if (status === '停机')
    return '运行'
  if (status === '正常')
    return '需补充'
  if (status === '需补充' || status === '已过期' || status === '缺货' || status === '停产')
    return '正常'
  return status === '启用' ? '禁用' : '启用'
}

function resetForm(row?: Record<string, BusinessRecordValue>) {
  Object.keys(formModel).forEach(key => delete formModel[key])
  pageConfig.value.fields.forEach((field) => {
    formModel[field.key] = normalizeFieldValue(field, row?.[field.key])
  })
  if (row?.id)
    formModel.id = row.id
}

function defaultFieldValue(field: BusinessField) {
  if (field.type === 'multiSelect' || field.type === 'relationMultiSelect' || field.type === 'relationTransfer')
    return []
  if (field.type === 'date')
    return null
  if (field.type === 'dateRange')
    return []
  if (field.type === 'number')
    return null
  if (field.key === 'status') {
    if (pageConfig.value.entity === 'employees')
      return '在职'
    if (pageConfig.value.entity === 'thirdParties')
      return '有效'
    if (pageConfig.value.entity === 'equipment')
      return '运行'
    if (pageConfig.value.entity === 'emergencySupplies' || pageConfig.value.entity === 'spareParts')
      return '正常'
    return '启用'
  }
  if (field.key === 'majorHazard' || field.key === 'dangerous' || field.key === 'batchManaged')
    return '否'
  return ''
}

function splitTextToArray(value: string) {
  return value
    .split(/[、,，\n\r]+/)
    .map(item => item.trim())
    .filter(Boolean)
}

function normalizeFieldValue(field: BusinessField, value: BusinessRecordValue) {
  if (value === undefined || value === null)
    return defaultFieldValue(field)
  if (field.type === 'multiSelect' || field.type === 'relationMultiSelect' || field.type === 'relationTransfer') {
    if (Array.isArray(value))
      return value
    if (typeof value === 'string')
      return splitTextToArray(value)
    return []
  }
  if (field.type === 'date')
    return typeof value === 'string' && value ? value : null
  if (field.type === 'dateRange')
    return Array.isArray(value) ? value : []
  if (field.type === 'number')
    return typeof value === 'number' ? value : null
  return value
}

function stringValue(key: string) {
  const value = formModel[key]
  return typeof value === 'string' ? value : ''
}

function numberValue(key: string) {
  const value = formModel[key]
  return typeof value === 'number' ? value : null
}

function selectValue(key: string) {
  const value = formModel[key]
  return typeof value === 'string' ? value : null
}

function dateValue(key: string) {
  const value = formModel[key]
  return typeof value === 'string' && value ? value : null
}

function multiValue(key: string) {
  const value = formModel[key]
  return Array.isArray(value) ? value : []
}

function dateRangeValue(key: string) {
  const value = formModel[key]
  return Array.isArray(value) && value.length === 2 ? value as [string, string] : null
}

function setFieldValue(key: string, value: BusinessRecordValue) {
  formModel[key] = value
}

function relationFieldKey(field: BusinessField) {
  return `${field.key}:${field.relationEntity || ''}`
}

function fieldPlaceholder(field: BusinessField, action: 'input' | 'select' | 'search' = 'input') {
  if (typeof field.placeholder === 'string' && field.placeholder)
    return field.placeholder
  if (action === 'select')
    return `请选择${field.label}`
  if (action === 'search')
    return `输入查询${field.label}`
  return `请输入${field.label}`
}

function filterPlaceholder(label: string) {
  return String(label || '')
}

function isCodeField(key: string) {
  return key === pageConfig.value.codeField
}

function showField(field: BusinessField) {
  return !(modalMode.value === 'create' && isCodeField(field.key))
}

function isFieldReadonly(field: BusinessField) {
  return modalMode.value === 'edit' && isCodeField(field.key)
}

function relationFieldOptions(field: BusinessField) {
  return relationOptions[relationFieldKey(field)] || []
}

function transferFieldTitle(field: BusinessField) {
  return field.transferTitle || `${field.label}选择`
}

function transferSummary(key: string) {
  const values = multiValue(key)
  return values.length ? values.join('、') : '未选择'
}

async function openTransferSelector(field: BusinessField) {
  transferField.value = field
  await loadRelationOptions(field)
  transferDraftValues.value = [...multiValue(field.key)]
  transferVisible.value = true
}

function saveTransferSelector() {
  if (!transferField.value)
    return
  setFieldValue(transferField.value.key, [...transferDraftValues.value])
  transferVisible.value = false
}

function closeTransferSelector() {
  transferVisible.value = false
}

function isRelationLoading(field: BusinessField) {
  return Boolean(relationLoading[relationFieldKey(field)])
}

async function loadRelationOptions(field: BusinessField, keyword = '') {
  if (!field.relationEntity)
    return

  const cacheKey = relationFieldKey(field)
  relationLoading[cacheKey] = true
  const { data, isSuccess } = await fetchMasterDataList(field.relationEntity, {
    page: 1,
    pageSize: 200,
    keyword: keyword || undefined,
  })
  if (isSuccess) {
    const labelField = field.relationLabelField || 'name'
    const valueField = field.relationValueField || labelField
    const options = data.records
      .map((record) => {
        const label = record[labelField]
        const value = record[valueField]
        if (!label || !value)
          return null
        return { label: String(label), value: String(value) }
      })
      .filter((option): option is { label: string, value: string } => Boolean(option))
    relationOptions[cacheKey] = options
  }
  relationLoading[cacheKey] = false
}

function loadAllRelationOptions() {
  relationFields.value.forEach(field => loadRelationOptions(field))
}

async function getList() {
  loading.value = true
  const params: Record<string, string | number | undefined> = {
    page: Number(pagination.page || 1),
    pageSize: Number(pagination.pageSize || 10),
    keyword: keyword.value || undefined,
  }
  Object.entries(filterModel).forEach(([key, value]) => {
    if (value)
      params[key] = value
  })
  const { data, isSuccess, message: msg } = await fetchMasterDataList(pageConfig.value.entity, params)
  if (isSuccess) {
    rows.value = data.records
    total.value = data.total
    summary.value = data.summary
  }
  else {
    message.error(msg || '数据加载失败')
  }
  loading.value = false
}

function search() {
  pagination.page = 1
  getList()
}

function openModal(mode: 'create' | 'edit', row?: Record<string, BusinessRecordValue>) {
  modalMode.value = mode
  resetForm(row)
  loadAllRelationOptions()
  modalVisible.value = true
}

async function saveRecord() {
  await formRef.value?.validate()
  saving.value = true
  const payload = { ...formModel }
  if (modalMode.value === 'create')
    delete payload[pageConfig.value.codeField]
  const result = modalMode.value === 'create'
    ? await createMasterData(pageConfig.value.entity, payload)
    : await updateMasterData(pageConfig.value.entity, Number(formModel.id), payload)
  saving.value = false
  if (result.isSuccess) {
    message.success('保存成功')
    modalVisible.value = false
    getList()
  }
  else {
    message.error(result.message || '保存失败')
  }
}

async function removeRecord(row: Record<string, BusinessRecordValue>) {
  const result = await deleteMasterData(pageConfig.value.entity, Number(row.id))
  if (result.isSuccess) {
    message.success('删除成功')
    getList()
  }
  else {
    message.error(result.message || '删除失败')
  }
}

async function toggleStatus(row: Record<string, BusinessRecordValue>) {
  const result = await toggleMasterDataStatus(pageConfig.value.entity, Number(row.id), nextEnabledStatus(row.status))
  if (result.isSuccess) {
    message.success('状态已更新')
    getList()
  }
  else {
    message.error(result.message || '状态更新失败')
  }
}
</script>

<template>
  <NSpace vertical :size="16">
    <n-card>
      <n-flex justify="space-between" align="center">
        <div>
          <n-text depth="3">
            {{ pageConfig.module }} / {{ pageConfig.category }}
          </n-text>
          <n-h2 class="mb-0 mt-2">
            {{ pageConfig.title }}
          </n-h2>
          <n-text depth="2">
            {{ pageConfig.description }}
          </n-text>
        </div>
        <NSpace>
          <NButton secondary @click="getList">
            <template #icon>
              <nova-icon icon="icon-park-outline:refresh" />
            </template>
            刷新
          </NButton>
          <NButton type="primary" @click="openModal('create')">
            <template #icon>
              <nova-icon icon="icon-park-outline:plus" />
            </template>
            新建
          </NButton>
        </NSpace>
      </n-flex>
    </n-card>

    <n-grid :x-gap="16" :y-gap="16" :cols="4" item-responsive responsive="screen">
      <n-gi v-for="metric in metrics" :key="metric.label" span="2 m:1">
        <n-card>
          <n-thing>
            <template #avatar>
              <n-icon-wrapper :size="42" :border-radius="6" :color="`var(--${metric.type || 'info'}-color)`">
                <nova-icon :size="24" :icon="metric.icon || 'icon-park-outline:analysis'" />
              </n-icon-wrapper>
            </template>
            <template #header>
              <n-statistic :label="metric.label">
                <n-number-animation v-if="typeof metric.value === 'number'" :from="0" :to="metric.value" show-separator />
                <span v-else>{{ metric.value }}</span>
                <template v-if="metric.unit" #suffix>
                  {{ metric.unit }}
                </template>
              </n-statistic>
            </template>
          </n-thing>
        </n-card>
      </n-gi>
    </n-grid>

    <n-card>
      <template #header>
        数据台账
      </template>
      <template #header-extra>
        <NSpace>
          <n-input v-model:value="keyword" placeholder="名称/编号关键词" clearable style="width: 220px" @keyup.enter="search">
            <template #prefix>
              <nova-icon icon="icon-park-outline:search" />
            </template>
          </n-input>
          <NButton secondary @click="search">
            查询
          </NButton>
        </NSpace>
      </template>

      <NSpace class="mb-4" :size="8" wrap>
        <template v-for="filter in pageConfig.filters" :key="filter.key">
          <n-select
            v-if="filter.type === 'select'"
            v-model:value="filterModel[filter.key]"
            :options="filter.options"
            :placeholder="filterPlaceholder(filter.label)"
            clearable
            style="width: 160px"
            @update:value="search"
          />
          <n-input
            v-else
            v-model:value="filterModel[filter.key]"
            :placeholder="filterPlaceholder(filter.label)"
            clearable
            style="width: 180px"
            @keyup.enter="search"
          />
        </template>
      </NSpace>

      <n-data-table
        :columns="tableColumns"
        :data="rows"
        :loading="loading"
        :pagination="{ ...pagination, itemCount: total }"
        :bordered="false"
        :scroll-x="1200"
      />
    </n-card>

    <n-modal v-model:show="modalVisible" preset="card" :title="modalMode === 'create' ? `新建${pageConfig.title}` : `编辑${pageConfig.title}`" style="width: min(920px, 92vw)">
      <n-form ref="formRef" :model="formModel" :rules="requiredRules" label-placement="left" label-width="130" require-mark-placement="right-hanging">
        <n-grid :x-gap="16" :y-gap="4" :cols="2" item-responsive responsive="screen">
          <n-form-item-gi v-for="field in pageConfig.fields" v-show="showField(field)" :key="field.key" :span="field.type === 'textarea' ? '2' : '2 m:1'" :label="field.label" :path="field.key">
            <n-input
              v-if="field.type === 'text'"
              :value="stringValue(field.key)"
              :maxlength="field.maxLength"
              :placeholder="fieldPlaceholder(field)"
              :disabled="isFieldReadonly(field)"
              clearable
              @update:value="value => setFieldValue(field.key, value)"
            />
            <n-input
              v-else-if="field.type === 'textarea'"
              :value="stringValue(field.key)"
              type="textarea"
              :maxlength="field.maxLength"
              :autosize="{ minRows: 3, maxRows: 6 }"
              :placeholder="fieldPlaceholder(field)"
              :disabled="isFieldReadonly(field)"
              show-count
              @update:value="value => setFieldValue(field.key, value)"
            />
            <n-input-number v-else-if="field.type === 'number'" :value="numberValue(field.key)" class="w-full" clearable :disabled="isFieldReadonly(field)" @update:value="value => setFieldValue(field.key, value)" />
            <n-select v-else-if="field.type === 'select'" :value="selectValue(field.key)" :options="field.options" clearable :placeholder="fieldPlaceholder(field, 'select')" :disabled="isFieldReadonly(field)" @update:value="value => setFieldValue(field.key, value)" />
            <n-select v-else-if="field.type === 'multiSelect'" :value="multiValue(field.key)" :options="field.options" multiple clearable :placeholder="fieldPlaceholder(field, 'select')" :disabled="isFieldReadonly(field)" @update:value="value => setFieldValue(field.key, value)" />
            <n-select
              v-else-if="field.type === 'relationSelect'"
              :value="selectValue(field.key)"
              :options="relationFieldOptions(field)"
              :loading="isRelationLoading(field)"
              filterable
              remote
              clearable
              :placeholder="fieldPlaceholder(field, 'search')"
              :disabled="isFieldReadonly(field)"
              @search="value => loadRelationOptions(field, value)"
              @update:value="value => setFieldValue(field.key, value)"
            />
            <n-select
              v-else-if="field.type === 'relationMultiSelect'"
              :value="multiValue(field.key)"
              :options="relationFieldOptions(field)"
              :loading="isRelationLoading(field)"
              filterable
              remote
              multiple
              clearable
              :placeholder="fieldPlaceholder(field, 'search')"
              :disabled="isFieldReadonly(field)"
              @search="value => loadRelationOptions(field, value)"
              @update:value="value => setFieldValue(field.key, value)"
            />
            <div v-else-if="field.type === 'relationTransfer'" class="w-full">
              <NSpace vertical :size="8" class="w-full">
                <n-flex justify="space-between" align="center" class="w-full">
                  <n-text depth="3" class="flex-1">
                    {{ transferSummary(field.key) }}
                  </n-text>
                  <NButton secondary type="primary" :disabled="isFieldReadonly(field)" @click="openTransferSelector(field)">
                    选择{{ field.label }}
                  </NButton>
                </n-flex>
              </NSpace>
            </div>
            <n-date-picker v-else-if="field.type === 'date'" :formatted-value="dateValue(field.key)" value-format="yyyy-MM-dd" type="date" class="w-full" clearable :disabled="isFieldReadonly(field)" @update:formatted-value="value => setFieldValue(field.key, value)" />
            <n-date-picker v-else-if="field.type === 'dateRange'" :formatted-value="dateRangeValue(field.key)" value-format="yyyy-MM-dd" type="daterange" class="w-full" clearable :disabled="isFieldReadonly(field)" @update:formatted-value="value => setFieldValue(field.key, value || [])" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-flex justify="end">
          <NButton @click="modalVisible = false">
            取消
          </NButton>
          <NButton type="primary" :loading="saving" @click="saveRecord">
            保存
          </NButton>
        </n-flex>
      </template>
    </n-modal>

    <n-modal v-model:show="transferVisible" preset="card" :title="transferField ? transferFieldTitle(transferField) : '穿梭选择'" style="width: min(960px, 94vw)">
      <n-transfer
        v-if="transferField"
        v-model:value="transferDraftValues"
        :options="relationFieldOptions(transferField)"
        source-title="候选项"
        target-title="已选项"
        filterable
      />
      <template #footer>
        <n-flex justify="end">
          <NButton @click="closeTransferSelector">
            取消
          </NButton>
          <NButton type="primary" @click="saveTransferSelector">
            保存
          </NButton>
        </n-flex>
      </template>
    </n-modal>
  </NSpace>
</template>
