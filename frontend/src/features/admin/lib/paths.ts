const id = encodeURIComponent

export const userPath = (userId: string, tab?: string) => `/admin/users/${id(userId)}${tab ? `?tab=${tab}` : ""}`
export const executionPath = (userId: string, executionId: string) => `/admin/users/${id(userId)}/executions/${id(executionId)}`
export const salaryPaymentPath = (paymentId: string) => `/admin/salary-payments/${id(paymentId)}`
export const payinPath = (runId: string) => `/admin/payins/${id(runId)}`
export const newPayinPath = (userId?: string) => (userId ? `/admin/payins/new?user_id=${id(userId)}` : "/admin/payins/new")
