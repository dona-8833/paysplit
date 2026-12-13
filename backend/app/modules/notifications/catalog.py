from dataclasses import dataclass


@dataclass(frozen=True)
class NotificationType:
    key: str
    label: str
    description: str
    category: str
    mandatory: bool
    default_enabled: bool
    channels: tuple[str, ...] = ("email",)
    template: str = ""
    subject: str = "PaySplit notification"


CATALOGUE = {
    row.key: row
    for row in (
        NotificationType(
            "verify_email",
            "Verify email",
            "Verify your email address.",
            "security",
            True,
            True,
            template="verify_email",
            subject="Verify your email",
        ),
        NotificationType(
            "password_reset",
            "Password reset",
            "A link to set a new password, when you ask for one.",
            "security",
            True,
            True,
            template="password_reset",
            subject="Reset your PaySplit password",
        ),
        NotificationType(
            "account_exists",
            "Account exists",
            "Information about an existing account.",
            "security",
            True,
            True,
            template="account_exists",
            subject="Your PaySplit account",
        ),
        NotificationType(
            "welcome",
            "Welcome",
            "Important information about getting started.",
            "service",
            True,
            True,
            template="welcome",
            subject="Welcome to PaySplit",
        ),
        NotificationType(
            "kyc_result",
            "Verification result",
            "Your identity verification result.",
            "compliance",
            True,
            True,
            template="kyc_result",
            subject="Your verification result",
        ),
        NotificationType(
            "salary_account_ready",
            "Salary account",
            "Updates about your salary account.",
            "service",
            True,
            True,
            template="salary_account_ready",
            subject="Your salary account is ready",
        ),
        NotificationType(
            "security_alert",
            "Security alerts",
            "Changes and alerts about account security.",
            "security",
            True,
            True,
            channels=("email", "in_app"),
            template="security_alert",
            subject="Security alert on your PaySplit account",
        ),
        NotificationType(
            "account_closure",
            "Account closure",
            "Updates about an account closure request.",
            "service",
            True,
            True,
            template="account_closure",
            subject="About your account closure",
        ),
        NotificationType(
            "salary_received",
            "Salary received",
            "A notification when salary arrives.",
            "transactional",
            False,
            True,
            channels=("email", "in_app"),
            template="salary_received",
            subject="Your salary has arrived",
        ),
        NotificationType(
            "transfer_receipt",
            "Transfer receipts",
            "Receipts for completed transfers.",
            "transactional",
            False,
            True,
            channels=("email", "in_app"),
            template="transfer_receipt",
            subject="Your transfer receipt",
        ),
        NotificationType(
            "transfer_failed",
            "Transfer failures",
            "Updates when a transfer does not complete.",
            "service",
            True,
            True,
            channels=("email", "in_app"),
            template="transfer_failed",
            subject="A transfer didn't go through",
        ),
        NotificationType(
            "wallet_target_reached",
            "Wallet target reached",
            "When a wallet reaches the target you set for it.",
            "transactional",
            False,
            True,
            channels=("email", "in_app"),
            template="wallet_target_reached",
            subject="You've reached your wallet target",
        ),
        NotificationType(
            "wallet_move",
            "Money moved from a wallet",
            "When you move money from a wallet back to your salary account.",
            "transactional",
            False,
            True,
            channels=("email", "in_app"),
            template="wallet_move",
            subject="You moved money from a wallet",
        ),
        NotificationType(
            "split_summary",
            "Split summaries",
            "A summary after your salary is split.",
            "transactional",
            False,
            True,
            channels=("email", "in_app"),
            template="split_summary",
            subject="Your split is complete",
        ),
    )
}

GROUPS = (
    ("security", "Account and security"),
    ("compliance", "Account and security"),
    ("service", "Account and security"),
    ("transactional", "Money updates"),
)
