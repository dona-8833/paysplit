from fastapi import APIRouter

from app.api.v1.meta import router as meta_router
from app.api.v1.system import router as system_router
from app.api.v1.webhooks import router as webhooks_router
from app.modules.admin.router import auth_router as admin_auth_router
from app.modules.admin.router import router as admin_router
from app.modules.audit.router import router as security_activity_router
from app.modules.auth.router import router as auth_router
from app.modules.beneficiaries.router import banks_router
from app.modules.beneficiaries.router import router as beneficiaries_router
from app.modules.demo.router import admin_router as demo_admin_router
from app.modules.demo.router import router as demo_router
from app.modules.kyc.router import router as kyc_router
from app.modules.notifications.router import log_router as notification_log_router
from app.modules.notifications.router import public_router as notification_public_router
from app.modules.notifications.router import router as notification_preferences_router
from app.modules.salary_account.router import router as salary_account_router
from app.modules.split_rules.router import router as split_rules_router
from app.modules.splits.router import router as splits_router
from app.modules.transactions.dashboard import router as dashboard_router
from app.modules.transactions.router import router as transactions_router
from app.modules.users.closure_router import router as closure_router
from app.modules.users.router import router as users_router
from app.modules.wallets.router import router as wallets_router

api_router = APIRouter()
api_router.include_router(webhooks_router, prefix="/webhooks", tags=["webhooks"])
api_router.include_router(meta_router)
api_router.include_router(system_router)
api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(closure_router)
api_router.include_router(security_activity_router)
api_router.include_router(kyc_router)
api_router.include_router(salary_account_router)
api_router.include_router(demo_router)
api_router.include_router(wallets_router)
api_router.include_router(beneficiaries_router)
api_router.include_router(banks_router)
api_router.include_router(split_rules_router)
api_router.include_router(splits_router)
api_router.include_router(transactions_router)
api_router.include_router(dashboard_router)
api_router.include_router(notification_preferences_router)
api_router.include_router(notification_log_router)
api_router.include_router(admin_auth_router)
api_router.include_router(admin_router)
api_router.include_router(demo_admin_router)
api_router.include_router(notification_public_router)
