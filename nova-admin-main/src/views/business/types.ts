export type BusinessRecordValue = string | number | boolean | string[] | null | undefined

export interface BusinessMetric {
  label: string
  value: string | number
  unit?: string
  type?: NaiveUI.ThemeColor
  icon?: string
}

export interface BusinessFilter {
  label: string
  key: string
  type: 'text' | 'select'
  value?: string
  options?: Array<{ label: string, value: string }>
}

export interface BusinessTodo {
  label: string
  count: number
  type?: NaiveUI.ThemeColor
}

export interface BusinessField {
  label: string
  key: string
  type: 'text' | 'textarea' | 'number' | 'select' | 'multiSelect' | 'relationSelect' | 'relationMultiSelect' | 'relationTransfer' | 'date' | 'dateRange'
  required?: boolean
  maxLength?: number
  placeholder?: string
  options?: Array<{ label: string, value: string }>
  relationEntity?: string
  relationLabelField?: string
  relationValueField?: string
  transferTitle?: string
}

export interface BusinessColumn {
  title: string
  key: string
  width?: number
  minWidth?: number
}

export interface BusinessPageConfig {
  entity: string
  title: string
  description: string
  module: string
  category: string
  codeField: string
  nameField: string
  metrics: BusinessMetric[]
  filters: BusinessFilter[]
  fields: BusinessField[]
  columns: BusinessColumn[]
  rows?: Record<string, BusinessRecordValue>[]
  todos: BusinessTodo[]
}
